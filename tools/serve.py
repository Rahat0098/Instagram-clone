#!/usr/bin/env python3
"""Local app server for the rebuilt Instagram-clone preview.

What it does
  - Serves the captured UI mirror (ui-mirror/) with SPA fallback.
  - Serves our own branded access-key login page (/login) and admin panel
    (/admin), backed by tools/app.db (users, keys, devices, logs, settings).
  - Handles /api/check-key-status, /api/logout-device, /api/app-config and
    /api/admin/* locally with SQLite.
  - When BYPASS_AUTH=1 (default for local preview) injects tools/local-dev.js,
    which skips the gate and answers scraper/payment/upload endpoints with
    local mock data. Set BYPASS_AUTH=0 to use the real key gate below.
  - Blocks /api/telegram. It never forwards key/device/IP alerts to the old
    operator. Unknown /api/* routes are refused unless UPSTREAM_PROXY=1.

Configure (environment, or a .env file next to this script)
  BYPASS_AUTH=1|0          local preview bypass (default 0 / OFF)
                           Only honoured for loopback requests; never for a
                           public/tunnelled host. No key is hardcoded.
  ADMIN_PASSWORD=...       first-run admin password (no default; a strong one
                           is generated and stored as a hash if omitted)
  ADMIN_PATH=/secret-path  optional custom secret URL for the admin panel
                           (default: random /panel-<hex>, saved in DB)
  OWNER_KEY=XXXX-XXXX-XXXX optional first-run owner key (no default; random
                           generated if omitted; demo-looking keys are rotated)
  BRAND_NAME, BRAND_TAGLINE, TELEGRAM_SUPPORT, BRAND_LOGO_URL
  SCRAP_API_MODE=mock|live, SCRAP_API_BASE, SCRAP_API_KEY, SCRAP_DEVICE_FP
  COOKIE_SECURE=1          set Secure on cookies when serving over HTTPS
  ALLOW_PRIVATE_UPSTREAM=1 allow private upstreams (off by default; SSRF-safe)

Run
  python3 serve.py [port]        # default 8000
  open http://127.0.0.1:8000/login   # branded access-key login page
  admin URL: tools/.admin-url (0600) or ADMIN_PATH from the environment
"""
import json
import mimetypes
import os
import secrets
import sys
import urllib.error
import urllib.request
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, quote, unquote, urlsplit

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.environ.get("MIRROR_DIR") or os.path.join(HERE, "..", "ui-mirror"))
WEB_DIR = os.path.join(HERE, "web_assets")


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

import app_api  # noqa: E402
import app_db  # noqa: E402

INIT_INFO = app_db.init_db()

API_BASE = os.environ.get("SCRAP_API_BASE", "").strip().rstrip("/")
BYPASS_AUTH = os.environ.get("BYPASS_AUTH", "0") == "1"
ALLOW_TELEGRAM = os.environ.get("ALLOW_TELEGRAM") == "1"
UPSTREAM_PROXY = os.environ.get("UPSTREAM_PROXY", "0") == "1"
PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8000

# Preview identity exists only in memory, only when bypass is explicitly on,
# and only for loopback requests. It is never a real access key and is never
# written to code, .env or the database.
PREVIEW_KEY = ""
PREVIEW_FP = "DX-" + secrets.token_hex(4).upper() if BYPASS_AUTH else ""
if BYPASS_AUTH:
    _c = app_db.connect()
    try:
        existing = {
            app_db.normalize_key(r[0])
            for r in _c.execute("SELECT key_value FROM keys").fetchall()
        }
        while True:
            candidate = app_db.generate_key(_c)
            if candidate not in existing:
                PREVIEW_KEY = candidate
                break
    finally:
        _c.close()
PREVIEW_ENABLED = bool(BYPASS_AUTH and PREVIEW_KEY and PREVIEW_FP)

PROXIED_HEADERS = ["Content-Type", "apikey", "x-access-key", "x-device-fp",
                   "x-trace-id", "Authorization", "x-admin-token"]
RETURNED_HEADERS = ["Content-Type", "x-cache", "x-trace-id", "x-duration-ms", "x-cache-age"]

STATIC_ROUTES = {
    "/brand-logo.svg": ("brand-logo.svg", "image/svg+xml; charset=utf-8"),
    "/login.css": ("login.css", "text/css; charset=utf-8"),
    "/login.js": ("login.js", "application/javascript; charset=utf-8"),
}


def _valid_admin_path(value, min_length=10):
    s = str(value or "").strip()
    return (
        s.startswith("/")
        and len(s) >= min_length
        and s not in ("/", "/admin", "/admin/", "/login", "/login/")
        and all(c.isalnum() or c in "-_" for c in s[1:])
    )


def _admin_path_file():
    # Alternate DBs (tests/temp servers) must not overwrite the main URL file.
    suffix = "-%s" % PORT if os.environ.get("APP_DB_PATH") else ""
    return os.path.join(HERE, ".admin-url" + suffix)


def _write_admin_path_file(path):
    target = _admin_path_file()
    fd = os.open(target, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            f.write(path + "\n")
    except Exception:
        try:
            os.close(fd)
        except OSError:
            pass
    try:
        os.chmod(target, 0o600)
    except OSError:
        pass


def resolve_admin_path():
    """Secret admin URL, persisted in settings; no plaintext secret in code/logs."""
    env_path = os.environ.get("ADMIN_PATH", "").strip()
    if env_path:
        clean = "/" + env_path.strip("/")
        if _valid_admin_path(clean):
            _write_admin_path_file(clean)
            return clean
    conn = app_db.connect()
    try:
        existing = app_db.get_setting(conn, "admin_path", "")
        # Rotate old short paths so guessing stays impractical.
        if _valid_admin_path(existing, min_length=24):
            _write_admin_path_file(existing)
            return existing
        while True:
            candidate = "/panel-" + secrets.token_hex(12)  # 96 bits of entropy
            if _valid_admin_path(candidate):
                break
        app_db.set_setting(conn, "admin_path", candidate)
        conn.commit()
        _write_admin_path_file(candidate)
        return candidate
    finally:
        conn.close()


ADMIN_PATH = resolve_admin_path()

# Security headers on every response, including errors and API JSON.
SECURITY_HEADERS = [
    ("X-Content-Type-Options", "nosniff"),
    ("X-Frame-Options", "DENY"),
    ("Referrer-Policy", "no-referrer"),
    ("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()"),
    ("Cross-Origin-Opener-Policy", "same-origin"),
    ("Cross-Origin-Resource-Policy", "same-origin"),
    ("Content-Security-Policy",
     "default-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; "
     "script-src 'self' 'unsafe-inline' https://telegram.org; "
     "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; "
     "font-src 'self' https://fonts.gstatic.com data:; "
     "img-src 'self' data: blob: https:; media-src 'self' blob: https:; "
     "connect-src 'self' https:; object-src 'none'"),
]

ALLOWED_STATIC_EXT = (".js", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg",
                     ".ico", ".woff2", ".ttf", ".json", ".mp4", ".webmanifest")


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *a, **kw):
        super().__init__(*a, directory=ROOT, **kw)

    # quieter logs
    def log_message(self, fmt, *args):
        sys.stderr.write("%s - %s\n" % (self.address_string(), fmt % args))

    def send_response(self, code, message=None):
        super().send_response(code, message)
        for key, value in SECURITY_HEADERS:
            self.send_header(key, value)

    def list_directory(self, path):
        # Never expose a directory listing of the captured mirror.
        self.send_error(404, "Not found")
        return None

    def _is_local_request(self):
        try:
            remote = self.client_address[0] if self.client_address else ""
            host = (self.headers.get("Host") or "").split(":", 1)[0].lower().strip("[]")
            return remote in ("127.0.0.1", "::1") and host in (
                "localhost", "127.0.0.1", "::1", ""
            )
        except Exception:
            return False

    # ------------------------------------------------------------- helpers
    def _send_bytes(self, status, data, content_type, cache="no-store", extra_headers=None):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Cache-Control", cache)
        if extra_headers:
            for k, v in extra_headers:
                self.send_header(k, v)
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(data)

    def _has_app_session(self):
        # Bypass is a local-only preview convenience and is never applied to a
        # tunnelled/public Host. Production always uses the signed-in cookie.
        if PREVIEW_ENABLED and self._is_local_request():
            return True
        return app_api.verify_app_cookie(self) is not None

    def _serve_web_html(self, name):
        path = os.path.join(WEB_DIR, name)
        try:
            data = open(path, "rb").read()
        except OSError:
            self.send_error(404, "Not found")
            return
        self._send_bytes(200, data, "text/html; charset=utf-8", cache="no-store")

    def _serve_admin(self):
        try:
            html = open(os.path.join(WEB_DIR, "admin.html"), "r", encoding="utf-8").read()
        except OSError:
            self.send_error(404, "Not found")
            return
        html = html.replace('href="/admin.css"', 'href="%s/admin.css"' % ADMIN_PATH)
        html = html.replace('src="/admin.js"', 'src="%s/admin.js"' % ADMIN_PATH)
        self._send_bytes(200, html.encode("utf-8"), "text/html; charset=utf-8", cache="no-store")

    def _serve_asset(self, name, content_type):
        try:
            data = open(os.path.join(WEB_DIR, name), "rb").read()
        except OSError:
            self.send_error(404, "Not found")
            return
        self._send_bytes(200, data, content_type, cache="no-store")

    def _serve_static_route(self, path):
        name, ctype = STATIC_ROUTES[path]
        file_path = os.path.join(WEB_DIR, name)
        try:
            data = open(file_path, "rb").read()
        except OSError:
            self.send_error(404, "Not found")
            return
        cache = "no-store" if name.endswith((".css", ".js")) else "public, max-age=3600"
        self._send_bytes(200, data, ctype, cache=cache)

    def _serve_mirror_file(self, rel):
        """Serve only known, safe static mirror files - never source/docs/dotfiles."""
        rel = unquote(rel or "").lstrip("/")
        if (
            not rel
            or rel.startswith(".")
            or "/." in rel
            or rel.lower().endswith(".map")
            or not rel.lower().endswith(ALLOWED_STATIC_EXT)
        ):
            return self.send_error(404, "Not found")
        root = os.path.realpath(ROOT)
        full = os.path.realpath(os.path.join(root, rel))
        if not full.startswith(root + os.sep) or not os.path.isfile(full):
            return self.send_error(404, "Not found")
        try:
            data = open(full, "rb").read()
        except OSError:
            return self.send_error(404, "Not found")
        ctype = mimetypes.guess_type(full)[0] or "application/octet-stream"
        self._send_bytes(200, data, ctype, cache="no-store")

    def _serve_noop_sw(self):
        # Clear any cached copy of an older UI/API response after logout and
        # prevent the captured service worker from caching our key gate.
        script = (
            "self.addEventListener('install',function(e){self.skipWaiting();});"
            "self.addEventListener('activate',function(e){e.waitUntil("
            "caches.keys().then(function(k){return Promise.all(k.map(function(n){"
            "return caches.delete(n);}));}).then(function(){return self.clients.claim();}"
            "));});"
        )
        self._send_bytes(200, script.encode(), "application/javascript; charset=utf-8")

    def _inject_dev_config(self, html):
        preview = bool(PREVIEW_ENABLED and self._is_local_request())
        cfg = {
            "bypassAuth": preview,
            "mockApi": app_api.mock_api_enabled(),
            "previewKey": PREVIEW_KEY if preview else "",
            "previewFp": PREVIEW_FP if preview else "",
        }
        scripts = '<meta name="robots" content="noindex,nofollow,noarchive">\n'
        scripts += '<script src="/auth-guard.js?v=2"></script>\n'
        if not preview and self._has_app_session():
            scripts += '<script src="/app-session-seed.js"></script>\n'
        if preview or cfg["mockApi"]:
            scripts += (
                "<script>window.__APP_DEV__=" + json.dumps(cfg) + ";</script>\n"
                '<script src="/local-dev.js"></script>\n'
            )
        # Decoys are inert values. They never reach auth code; they only make
        # automated scraping/AI analysis unable to tell real secrets from fake.
        scripts += (
            "<script>window.__RL_DECOYS__=" + json.dumps({
                "keys": ["DECOY-0000-0000", "NOT-A-REAL-KEY"],
                "paths": ["/panel-0000000000000000", "/control-center"],
                "tokens": ["local-only-placeholder", "inert"],
                "note": "decoys only - never used for authentication",
            }) + ";</script>\n"
        )
        scripts += (
            "<style>.rl-watermark{position:fixed;right:10px;bottom:8px;z-index:9999;"
            "pointer-events:none;user-select:none;font:600 10px/1.2 monospace;"
            "letter-spacing:1.4px;color:rgba(255,255,255,.16);text-shadow:0 1px 2px #000;"
            "transform:rotate(-90deg);transform-origin:right bottom;}</style>\n"
            "<script>(function(){function m(){if(document.getElementById('rl-watermark'))return;"
            "var d=document.createElement('div');d.id='rl-watermark';d.className='rl-watermark';"
            "d.textContent='ReelLens · protected';(document.body||document.documentElement).appendChild(d);}"
            "if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',m);else m();"
            "})();</script>\n"
        )
        if scripts and "<head>" in html:
            html = html.replace("<head>", "<head>\n    " + scripts, 1)
        return html

    def _serve_app_file(self, name):
        path = os.path.join(ROOT, name)
        if not os.path.isfile(path):
            path = os.path.join(ROOT, "index.html")
        try:
            html = open(path, "r", encoding="utf-8").read()
        except OSError:
            self.send_error(404, "Not found")
            return
        html = self._inject_dev_config(html)
        self._send_bytes(200, html.encode("utf-8"), "text/html; charset=utf-8", cache="no-store")

    def _serve_login(self):
        self._serve_web_html("login.html")

    # ---------------------------------------------------------------- GET
    def do_GET(self):
        parsed = urlsplit(self.path)
        path = parsed.path
        query = parse_qs(parsed.query)

        if path == "/local-dev.js":
            return self._serve_local_dev()
        if path == "/auth-guard.js":
            return self._serve_asset("auth-guard.js", "application/javascript; charset=utf-8")
        if path == "/sw.js":
            return self._serve_noop_sw()
        if path == "/app-session-seed.js":
            return self._app_session_seed()
        if path == "/api" or path.startswith("/api/"):
            return self._handle_api()

        if path in ("/login", "/login/"):
            return self._serve_login()
        if path in (ADMIN_PATH, ADMIN_PATH + "/"):
            return self._serve_admin()
        if path == ADMIN_PATH + "/admin.css":
            return self._serve_asset("admin.css", "text/css; charset=utf-8")
        if path == ADMIN_PATH + "/admin.js":
            return self._serve_asset("admin.js", "application/javascript; charset=utf-8")
        # Old /admin URL is gone; keep it indistinguishable from any missing page.
        if path in ("/admin", "/admin/", "/admin.css", "/admin.js"):
            return self.send_error(404, "Not found")
        if path in STATIC_ROUTES:
            return self._serve_static_route(path)

        if path == "/":
            wants_live = "live=1" in parsed.query
            if self._has_app_session():
                return self._serve_app_file("live-app.html" if wants_live else "index.html")
            return self._serve_login()

        # static mirror files (assets, icons, manifest, thumbnails, media)
        rel = path.lstrip("/")
        if rel:
            return self._serve_mirror_file(rel)

        # SPA route fallback
        if self._has_app_session():
            return self._serve_app_file("index.html")
        next_path = path
        if parsed.query:
            next_path += "?" + parsed.query
        self.send_response(302)
        self.send_header("Location", "/login?next=" + quote(next_path, safe="/"))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def do_HEAD(self):
        return self.do_GET()

    # --------------------------------------------------------------- POST
    def do_POST(self):
        if self.path.startswith("/api/"):
            return self._handle_api()
        self.send_error(405, "POST only proxied under /api/")

    def do_PATCH(self):
        if self.path.startswith("/api/"):
            return self._handle_api()
        self.send_error(405, "PATCH only supported under /api/")

    def do_PUT(self):
        if self.path.startswith("/api/"):
            return self._handle_api()
        self.send_error(405, "PUT only supported under /api/")

    def do_DELETE(self):
        if self.path.startswith("/api/"):
            return self._handle_api()
        self.send_error(405, "DELETE only supported under /api/")

    def _handle_api(self):
        if app_api.handle(self):
            return
        if self.path.startswith("/api/telegram") and not ALLOW_TELEGRAM:
            self.send_response(204)
            self.end_headers()
            return
        if UPSTREAM_PROXY:
            return self._proxy()
        data = json.dumps({"ok": False, "error": "Unknown API endpoint."}).encode()
        self.send_response(404)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ------------------------------------------------------------ special JS
    def _tiny_png(self):
        png = bytes.fromhex(
            "89504e470d0a1a0a0000000d494844520000000100000001080600000"
            "01f15c4890000000d49444154789c626001000000ffff03000006000557bfabd4"
            "0000000049454e44ae426082")
        self._send_bytes(200, png, "image/png")

    def _serve_local_dev(self):
        path = os.path.join(HERE, "local-dev.js")
        data = open(path, "rb").read()
        self._send_bytes(200, data, "application/javascript; charset=utf-8")

    def _app_session_seed(self):
        session = app_api.verify_app_cookie(self)
        headers = []
        if not session:
            headers.append(("Set-Cookie", app_api._clear_cookie_header(app_api.APP_COOKIE)))
            script = "/* no app session */\n"
        else:
            script = """(() => {
  try {
    const KEY = %s;
    const FP = %s;
    localStorage.removeItem('darksidex_manual_logout');
    localStorage.removeItem('darksidex_logged_out_keys');
    localStorage.setItem('darksidex_auth_session', JSON.stringify(
      { key: KEY, deviceFingerprint: FP, loginAt: new Date().toISOString() }));
    localStorage.setItem('darksidex_device_id', FP);
    document.cookie = 'darksidex_device_id=' + encodeURIComponent(FP) +
      '; path=/; max-age=315360000; SameSite=Lax';
  } catch (e) { console.warn('app session seed skipped', e); }
})();
""" % (json.dumps(session["key"]), json.dumps(session["fp"]))
        self._send_bytes(200, script.encode(), "application/javascript; charset=utf-8",
                         extra_headers=headers)

    # -------------------------------------------------------- upstream proxy
    def _proxy(self):
        """Optional legacy proxy (off by default). Telegram is always blocked."""
        if not API_BASE:
            data = json.dumps({"ok": False, "error": "Upstream proxy is not configured."}).encode()
            self.send_response(404)
            self.send_header("Content-Type", "application/json; charset=utf-8")
            self.send_header("Content-Length", str(len(data)))
            self.end_headers()
            if self.command != "HEAD":
                self.wfile.write(data)
            return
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
    print("local auth bypass: " + (
        "ON (loopback preview only, random in-memory key)" if BYPASS_AUTH
        else "off (key gate enabled)"
    ))
    print(f"mock scraper: {'yes' if app_api.mock_api_enabled() else 'no (live API proxy)'}")
    print(f"telegram alerts: {'FORWARDED' if ALLOW_TELEGRAM else 'blocked locally'}")
    print("security: headers on, CSRF/origin checks on, rate limits on, opaque app sessions")
    print(f"login page: http://127.0.0.1:{PORT}/login")
    print("admin panel: secret path (tools/.admin-url, chmod 600; not printed)")
    if INIT_INFO.get("generated_admin_password"):
        print("first run: a random admin password was generated and stored as a hash")
    if INIT_INFO.get("rotated_keys"):
        print(f"security: rotated {len(INIT_INFO['rotated_keys'])} demo-looking key(s)")
    if INIT_INFO.get("created_owner_key"):
        print("first run: owner key created (copy it from the admin panel)")
    print(f"open: http://127.0.0.1:{PORT}/")
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
