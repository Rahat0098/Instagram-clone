# REA Master Index — `Instagram_1.apk` and its web app

Date: 2026-12-20/21. All work is static analysis plus one authorized live API check with the
owner's own access key; the app itself was never executed in this session.

## Target identity (short verdict)

- The APK is a genuine, Chromium-minted **WebAPK runtime shell** (`org.chromium.webapk.ad6f164237dba6c60_v2`,
  shell version 195, runtime host `com.android.chrome`), 232 KB, no web assets, no native libs.
- It wraps **https://instagram.ebhedhhe.online/** (`manifest.webmanifest`), not instagram.com.
- That site is a **Lovable/Vite-built Instagram clone + "editor/analytics" tool** with an
  access-key gate. Internal prefix: `darksidex`. Branding claims "Instagram".
- APK provenance: APP key (`OU=WebAPK, O=Google`), Chrome's BROWSER cert, and the WebAPK
  minting-server ECDSA signature (verified against Chrome's embedded public key). The look-alike
  domain and Instagram branding are the notable impersonation pattern.

## Where things are

| path | contents |
|---|---|
| `rea-instagram/web-target/` | **Exact UI mirror** of the web app (HTML, CSS, all JS chunks, manifest, icons). Serve with `python3 -m http.server 8000` inside it. |
| `rea-instagram/api-dumps/` | Live API evidence: `discover.json` (40 accounts), `type-*.json`, `check-key-status*.json`, headers. Access key not stored in reports. |
| `rea-instagram/extracted/` | Extracted APK members (manifest, dex, resources, META-INF). |
| `rea-instagram/jadx-out/` | jadx decompilation of the shell DEX. |
| `rea-instagram/reports/` | The reports below. |

## Web mirror tooling (added during this investigation)

- `web-target/serve.py` - local dev server: SPA fallback, `/api/*` proxy to the real
  backend, session seeding from `.env`, `/api/telegram` blocked by default.
- `web-target/.env.example` - the placeholder for your own scrap API key
  (`SCRAP_API_KEY`, `SCRAP_DEVICE_FP`, `SCRAP_API_BASE`).
- `web-target/live-app.html` - the app with the session seed (captured `index.html`
  is untouched).
- `web-target/README-dev.md` - how to run it.
- `web-target/e2e-clone.py` - Selenium check of the clone-by-username flow.
- `web-target/__l5e/...` - the missing wordmark and pinned-account avatars; the header
  wordmark now renders exactly as in the APK's site.
- Verified: `?live=1` renders the feed with real API data, and `EXECUTE CLONE` for
  `leomessi` succeeded end-to-end (toast "Cloned @leomessi", data written to
  `discover_feed_v8_global`, `ig_profile_overrides_v3__*`, `discover_stories_v5_celebs`).

## Reports

| # | report | content |
|---|---|---|
| 01 | `01-manifest.md` | APK manifest: package `org.chromium.webapk.ad6f164237dba6c60_v2`, minSdk 24, targetSdk 33, only `POST_NOTIFICATIONS` + `REORDER_TASKS`, exported activities/provider/service, WebAPK metadata pointing at `instagram.ebhedhhe.online`, fullscreen/portrait, maskable icon hash. |
| 02 | `02-code.md` | DEX: 40 classes, 402 methods, stock Chromium shell (R8 marker `chromium-WebApk.apk-default-1`); intent→URL resolution, splash provider, delegated notifications, no target URL or keys hardcoded. |
| 03 | `03-resources-ui.md` | `resources.arsc`: 10 types, 85 IDs, 81 locales; splash layouts/themes; adaptive launcher icon (magenta→orange gradient, white camera glyph); 35 ARSC-referenced files absent; empty shortcuts. |
| 04 | `04-provenance-web.md` | Signing: JAR verified (APP + BROWSER signers), 4096-byte signing block with v2 pair only, WebAPK ECDSA signature in the zip comment verified with Chrome's key; web identity is the look-alike site. |
| 05 | `05-web-ui-spec.md` | Overall web UI: exact light/dark design tokens (HSL/hex), typography, 430px mobile shell, breakpoints, screen map, animations, key-screen layout, runtime overlays. |
| 06 | `06-web-logic-spec.md` | Overall logic: boot/gating, access-key auth, device fingerprint, storage keys, Telegram operator alerts, Instagram scraper pipeline, payment→key delivery, admin logs, embedded anon key. |
| 07 | `07-feed.md` | Feed screen: header, pull-to-refresh, stories tray, post cards, sheets/modals, local-only interactions, `discover_feed_v8_global` cache, dead elements, wireframes. |
| 08 | `08-reels-insights.md` | Reels + **Reel Insights Editor** (most detailed): `/reels` snap feed, grid, 3 insight tabs, long-press edit modes, graph editors (`Cw`/`va`, 25-point resampling), the long-press `Pw` sheet with Edit/Draw Graph, Y-axis Center/Top, start date, visibility, save/delete, localStorage/IndexedDB overrides, graph-scrub overlay, wireframes. |
| 09 | `09-analytics.md` | Analytics/Insights/Creator screens: routes, hardcoded defaults + localStorage overrides, edit modes with vibration, custom SVG charts, skeletons, anomalies, wireframes. |
| 10 | `10-key-page.md` | Access-key gate `D1`, `key-ui-11.js` restyle (pink/red palettes, selectors), payment page (Razorpay plan, contact save, get-key via Telegram), admin logs, storage/API/error tables, wireframes. |
| 11 | `11-api-observations.md` | Live API: key valid (expires 2027-04-19, 1 device), device binding enforced, discover schema (40 accounts), per-username schema (type ignored, byte-identical responses), broken image proxy. |

## Overall UI system (condensed from 05 + 07-10)

- Mobile-first app shell, `max-width: 430px`, centered with shadow on desktop; Tailwind +
  shadcn-style variables; `--radius: .75rem`; Instagram-blue `#0095F6`, like-red, story gradient
  `#ff70a6 → #ffd600`, `--ig-gradient: linear-gradient(45deg, hsl(45 100% 60%), hsl(340 90% 70%))`.
- Dark mode via `.dark` class: background `hsl(213 22% 6%)`, cards `hsl(213 24% 9%)`.
- Fonts: system stack; Grand Hotel for the wordmark; SF Mono for the device line.
- Screens: feed, search, create, reels, reel detail, reel insights + editors, profile, analytics
  (dashboard/views/followers/interactions/settings), payment, admin logs, not-found.
- Bottom nav hidden on analytics routes; many controls are decorative/inert (documented per report).

## Overall logic (condensed from 06 + 10 + 11)

- Gate: key `^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$` + device fingerprint `DX-XXXXXXXX`
  (canvas/UA hash, stored in localStorage and a 10-year cookie) → `POST /api/check-key-status`;
  session in `darksidex_auth_session`. Device binding enforced server-side (observed).
- On login/search/profile-view the client posts to `/api/telegram` with key, device, IP
  (ipapi.co) and location → operator Telegram alerts.
- Data: `POST /api/instagram-scraper` with `apikey`, `x-access-key`, `x-device-fp`,
  `x-trace-id`; discover returns 40 accounts; per-username returns profile + 15 reels + posts +
  highlights + cursors; responses cached (`x-cache`). Media proxied via `/api/ig-image-proxy`
  (currently returns 500 `fetch failed`).
- Monetization: access keys sold via `[external-store]`; Razorpay plan (₹100/day observed), key
  delivered through Telegram; admin webhook log viewer at `/admin/logs` gated by a Telegram
  admin chat id token.
- Embedded Supabase anon JWT (project `<redacted-project>`) used as the `apikey` header;
  no service key or bot token in the client.

## Unknowns

- Backend internals (key database, payment verification, admin token, server-side alerting).
- Whether the operator is notified server-side on any call (not observable from the client).
- Rendered screenshots were not captured (no browser attached); the mirror guarantees exactness.
