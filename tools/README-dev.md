# Tools

## Security model (read this first)

- **No default key, no default admin password, no secret in source.** First-run
  credentials are generated randomly; only their hashes/random values live in
  git-ignored `tools/app.db`. Old demo-looking keys are rotated on startup.
- `BYPASS_AUTH` defaults to **0** (real key gate). Preview bypass is only
  honoured for loopback requests; a public/tunnelled Host never bypasses, and
  even locally the preview identity is a random in-memory key.
- The admin panel sits at a random 96-bit secret path. It is **not printed** on
  every start; read `tools/.admin-url` (mode 0600) or set `ADMIN_PATH` in `.env`.
  `/admin`, `/admin.js`, `/admin.css` all return 404.
- App sessions are opaque server-side tokens (the cookie contains no key).
  Admin sessions are 24h, HTTP-only, SameSite=Strict and UA-bound.
- CSRF/origin checks, per-IP/per-key rate limits, strict security headers,
  SSRF-safe upstream validation and safe static-file routing are enabled.
- The captured mirror was sanitized: no operator JWT/project/host, no buy-store
  links, no IP/geolocation calls. A subtle watermark + inert decoy values make
  automated UI copying/AI analysis less reliable. These are deterrents, not a
  substitute for server-side access control.
- For production, put `tools/safeline/` (or another WAF) in front of port 8000.

## 1. Capture the UI (optional)

```bash
python3 capture_ui.py <target-base-url>   # or set TARGET_BASE
```

Downloads a public UI into `../ui-mirror/` (git-ignored). No default target URL
is stored in the code. `MIRROR_DIR` overrides the output directory.

## 2. Run the app server

```bash
cd tools
python3 serve.py 8000
# login page: http://127.0.0.1:8000/login
# app:        http://127.0.0.1:8000/       (needs a key/session)
# admin URL:  cat tools/.admin-url         (do not share it)
```

Persistent state lives in git-ignored `tools/app.db`: users, keys, bound
devices, usage logs, settings, admin sessions and opaque app sessions.

Environment / `.env` (template: `.env.example`):

- `BYPASS_AUTH=0` (default) enforces the key gate. `1` enables a loopback-only
  preview with a fresh random in-memory key and mock API.
- `ADMIN_PASSWORD` seeds the first-run hash only. Leave it empty to generate a
  strong one; afterwards change it in **API & Settings**. Never store the live
  password in `.env`.
- `OWNER_KEY` seeds the first-run owner key only. Empty = random. Demo-looking
  keys already in the DB are rotated at startup.
- `ADMIN_PATH` pins a custom secret URL; otherwise a random `/panel-<hex>` is
  generated, saved in the DB and written to `tools/.admin-url` (0600).
- Branding and Telegram link/username are edited in **API & Settings** and shown
  on `/login` (`@username` becomes `https://t.me/username`).
- Scraper API: `mock` uses browser-local fake data; `live` proxies
  `POST /api/instagram-scraper` server-side after validating the key + device.
  Only public http(s) upstreams are accepted (SSRF protection).
- `COOKIE_SECURE=1` for HTTPS deployments. `ALLOW_PRIVATE_UPSTREAM=1` only for
  a trusted local scraper test.

One key is locked to one device by default (`max_devices=1`). Reset/unbind from
**Keys → Unbind devices** or **Devices → Unbind**. Paused/revoked/deleted keys
and disabled users are pushed to the dashboard as a lock popup within ~2s.
`/api/telegram` is always blocked; unknown `/api/*` routes return 404.

## 3. Production WAF (SafeLine)

See `tools/safeline/README.md`. SafeLine needs Docker on a Linux VPS; this
workspace has no Docker, so it was reviewed and configured here but not run.
It should terminate 80/443 and forward to `127.0.0.1:8000`, with anti-bot,
rate limiting, auth challenge and dynamic JS/HTML protection enabled.

## 4. E2E checks (`e2e/`)

Selenium + chromedriver scripts: `e2e-clone.py`, `e2e-like.py`,
`e2e-profile-view.py`. They contain device-specific absolute paths
(`chromedriver`, screenshot dir); parameterize them for your machine first.
