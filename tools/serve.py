#!/usr/bin/env python3
"""Local dev server for the captured Instagram-clone UI mirror (web-target/).

What it does
  - Serves the mirror with SPA fallback (any unknown path -> index.html).
  - Proxies /api/* to the real backend so the app's own logic works locally
    (same-origin from the browser's point of view, no CORS problems).
  - Seeds the app session (access key + device fingerprint) from the
    environment through /session-seed.js, so you never edit captured files.
  - Refuses to forward /api/telegram by default, because that endpoint sends
    the operator a Telegram alert (key, device, IP, location). Set
    ALLOW_TELEGRAM=1 only if you really want that.

Configure (environment, or a .env file next to this script)
  SCRAP_API_BASE   backend origin        default https://instagram.ebhedhhe.online
  SCRAP_API_KEY    your access key      default empty (app shows the key gate)
  SCRAP_DEVICE_FP  device fingerprint   default DX-DEMO0000
  ALLOW_TELEGRAM   "1" to forward alerts

Run
  python3 serve.py [port]        # default 8000
  open http://127.0.0.1:8000/?live=1

The UI mirror is expected in ../ui-mirror (regenerate it with capture_ui.py) or
wherever MIRROR_DIR points. .env is read from this tools/ directory.
"""
import json
import os
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.environ.get("MIRROR_DIR") or os.path.join(HERE, "..", "ui-mirror"))


def load_dotenv():
    path = os.path.join(HERE, ".env")
    if not os.path.isfile(path):
        return
    for line in open(path, encoding="utf-8"):
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


load_dotenv()
API_BASE = os.environ.get("SCRAP_API_BASE", "https://instagram.ebhedhhe.online").rstrip("/")
API_KEY = os.environ.get("SCRAP_API_KEY", "").strip()
DEVICE_FP = os.environ.get("SCRAP_DEVICE_FP", "DX-DEMO0000").strip()
ALLOW_TELEGRAM = os.environ.get("ALLOW_TELEGRAM") == "1"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000

PROXIED_HEADERS = ["Content-Type", "apikey", "x-access-key", "x-device-fp",
                   "x-trace-id", "Authorization", "x-admin-token"]
RETURNED_HEADERS = ["Content-Type", "x-cache", "x-trace-id", "x-duration-ms", "x-cache-age"]


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    # quieter logs
    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def do_GET(self):
        if self.path.startswith("/session-seed.js"):
            return self._session_seed()
        if self.path.startswith("/api/ig-image-proxy") and os.environ.get("BLOCK_IMAGES") == "1":
            return self._tiny_png()
        if self.path.startswith("/api/"):
            return self._proxy()
        if self.path.split("?")[0] == "/" and "live=1" in self.path:
            return self._serve_file("live-app.html")
        rel = self.path.split("?")[0].lstrip("/")
        if rel and os.path.isfile(os.path.join(ROOT, rel)):
            return super().do_GET()
        return self._serve_index()

    def do_HEAD(self):
        return super().do_HEAD()

    def do_POST(self):
        if self.path.startswith("/api/"):
            return self._proxy()
        self.send_error(405, "POST only proxied under /api/")

    def _tiny_png(self):
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d494844520000000100000001080600000"
            "01f15c4890000000d49444154789c626001000000ffff03000006000557bfabd4"
            "0000000049454e44ae426082")
        self.send_response(200)
        self.send_header("Content-Type", "image/png")
        self.send_header("Content-Length", str(len(png)))
        self.end_headers()
        self.wfile.write(png)

    def _serve_file(self, name):
        data = open(os.path.join(ROOT, name), "rb").read()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _serve_index(self):
        self._serve_file("index.html")

    def _session_seed(self):
        script = f"""(() => {{
  try {{
    const KEY = {json.dumps(API_KEY)};
    const FP = {json.dumps(DEVICE_FP)};
    const cur = localStorage.getItem('darksidex_auth_session');
    const force = location.search.includes('reseed=1') ||
      (cur && JSON.parse(cur || '{{}}').key === 'DEMO-0000-0000');
    if (KEY && (!cur || force)) {{
      localStorage.setItem('darksidex_auth_session', JSON.stringify(
        {{ key: KEY, deviceFingerprint: FP, loginAt: new Date().toISOString() }}));
      localStorage.setItem('darksidex_device_id', FP);
    }}
  }} catch (e) {{ console.warn('session seed skipped', e); }}
}})();"""
        data = script.encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/javascript; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def _proxy(self):
        if self.path.startswith("/api/telegram") and not ALLOW_TELEGRAM:
            self.send_response(204)
            self.end_headers()
            return
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        url = API_BASE + self.path
        req = urllib.request.Request(url, data=body, method=self.command)
        for h in PROXIED_HEADERS:
            v = self.headers.get(h)
            if v:
                req.add_header(h, v)
        try:
            with urllib.request.urlopen(req, timeout=20) as resp:
                data = resp.read()
                self.send_response(resp.status)
                for h in RETURNED_HEADERS:
                    v = resp.headers.get(h)
                    if v:
                        self.send_header(h, v)
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)
        except urllib.error.HTTPError as e:
            data = e.read()
            self.send_response(e.code)
            self.send_header("Content-Type", e.headers.get("Content-Type", "application/json"))
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)
        except Exception as e:
            data = json.dumps({"error": f"local proxy: {e}"}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            self.wfile.write(data)


if __name__ == "__main__":
    print(f"serving {ROOT}")
    print(f"api base: {API_BASE}")
    print(f"session seed: {'yes' if API_KEY else 'no (SCRAP_API_KEY empty)'}  device: {DEVICE_FP}")
    print(f"telegram alerts: {'FORWARDED' if ALLOW_TELEGRAM else 'blocked locally'}")
    print(f"open: http://127.0.0.1:{PORT}/live-app.html")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
