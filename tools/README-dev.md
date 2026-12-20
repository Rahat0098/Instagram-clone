# Tools

## 1. Capture the UI

```bash
python3 capture_ui.py
```

Downloads the publicly served UI of the target into `../ui-mirror/` (git-ignored:
it is the target's own code, not ours). No key or login is needed - the assets
are public. `MIRROR_DIR` or an argument overrides the output/base.

## 2. Run it locally with the real API

```bash
cp .env.example .env    # fill SCRAP_API_KEY and SCRAP_DEVICE_FP
python3 serve.py 8000
# http://127.0.0.1:8000/?live=1
```

`serve.py`:

- serves `ui-mirror/` with SPA fallback,
- proxies `/api/*` to `SCRAP_API_BASE` (default: the real backend),
- seeds the session (`darksidex_auth_session`, `darksidex_device_id`) from `.env`
  through `/session-seed.js` when the page is opened with `?live=1`
  (`&reseed=1` forces it),
- refuses to forward `/api/telegram` unless `ALLOW_TELEGRAM=1` - that endpoint
  sends the operator an alert with key, device, IP and location.

`.env` is git-ignored. Never commit keys.

## 3. E2E checks (`e2e/`)

Selenium + chromedriver scripts:

- `e2e-clone.py <username> <port>` - clone flow, checks the toast and the
  localStorage cache.
- `e2e-like.py <port>` - double-tap like animation.
- `e2e-profile-view.py <username> <port>` - clone then profile/reels check.

They contain device-specific absolute paths (`chromedriver`, screenshot dir);
parameterize them for your machine first.
