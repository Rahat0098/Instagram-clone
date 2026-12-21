#!/usr/bin/env python3
"""Download the publicly served UI of the target web app into ../ui-mirror.

The target (see README) is an Instagram-impersonating clone. This script only
fetches what the site serves publicly - no access key, no login, no execution.

Usage:
  python3 capture_ui.py [base_url]

It follows index.html references, then JS/CSS references (asset chunks,
/__l5e/ images), so the mirror contains everything needed to render the UI
offline. The result is git-ignored: it is the target's own code, not ours.
"""
import os
import re
import sys
import urllib.request

BASE = (sys.argv[1] if len(sys.argv) > 1
        else os.environ.get("TARGET_BASE", "")).rstrip("/")
if not BASE:
    raise SystemExit("Usage: python3 capture_ui.py <target-base-url> (or set TARGET_BASE)")
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.abspath(os.environ.get("MIRROR_DIR") or os.path.join(HERE, "..", "ui-mirror"))
UA = ("Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) "
      "Chrome/131.0.0.0 Mobile Safari/537.36")
KEEP_EXT = (".js", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".json", ".ico", ".woff2", ".ttf")


def fetch(path):
    url = path if path.startswith("http") else BASE + path
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read()


def save(path, data):
    dest = os.path.join(OUT, path.lstrip("/"))
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with open(dest, "wb") as f:
        f.write(data)
    print(f"  {path}  {len(data)} bytes")


def wanted(p):
    return p.startswith("/") and not p.startswith("//") and p.endswith(KEEP_EXT)


html = fetch("/").decode("utf-8", "replace")
save("/index.html", html.encode("utf-8"))

queue = []
for m in re.finditer(r'(?:src|href)="(/[^"]+)"', html):
    if wanted(m.group(1)):
        queue.append(m.group(1))
for m in re.finditer(r'"(/assets/[^"]+\.js)"', html):  # importmap
    queue.append(m.group(1))

seen = set()
while queue:
    path = queue.pop(0)
    if path in seen:
        continue
    seen.add(path)
    try:
        data = fetch(path)
    except Exception as e:  # noqa: BLE001 - report and continue
        print(f"  SKIP {path}: {e}")
        continue
    save(path, data)
    if path.endswith((".js", ".css")):
        text = data.decode("utf-8", "replace")
        for m in re.finditer(r'["\'](/[^"\']+\.(?:js|css|png|jpg|jpeg|webp|svg|json|ico|woff2|ttf))["\']', text):
            if m.group(1) not in seen:
                queue.append(m.group(1))
        for m in re.finditer(r'["\'](assets/[\w.-]+\.js)["\']', text):
            p = "/" + m.group(1)
            if p not in seen:
                queue.append(p)

print(f"\ndone: {len(seen)} files -> {OUT}")
print("serve it with:  MIRROR_DIR=%s python3 tools/serve.py 8000" % OUT)
