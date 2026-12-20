# Instagram-clone RE workspace

> **বাংলায় এক নজরে:** এই রিপোতে একটা Android APK রিভার্স-ইঞ্জিনিয়ারিং করার ফলাফল আছে।
> APK-টা আসল Instagram নয় — এটা Chrome-এর WebAPK শেল, যা `instagram.ebhedhhe.online`
> নামের একটা Instagram-সদৃশ ক্লোন ওয়েব অ্যাপ মোড়ায়। অ্যাপটার key-গেটেড access, analytics,
> reels insights editor, payment আর admin logs আছে। `docs/`-এ সব রিপোর্ট, `tools/`-এ লোকাল
> রানার ও টেস্ট, `data/`-এ ডেমো কাউন্ট। পরবর্তী কাজ: এখান থেকে নিজের একটা পরিষ্কার অ্যাপ
> পুনর্নির্মাণ করা (সেকশন ৯ দেখুন)।

## 1. What this repo is

This is the analysis workspace for an Android APK named `Instagram_1.apk`
(232,052 bytes, SHA-256 `a8ec20a89e981dc7492b8ff1c1fe46d026f0ca1fb60bb5b46ae9db9d1766632c`)
and the web app it wraps. It contains the reports, the reusable tooling and the
observed API schemas. It deliberately does **not** contain the target's own
minified code; `tools/capture_ui.py` fetches it from the public site into a
git-ignored `ui-mirror/` when needed.

Everything was established by static analysis plus one authorized live API check
with the APK owner's access key. The app was never executed in the analysis
environment (headless Chromium was only used to render the captured UI and to
verify the flows).

## 2. Target identity (established facts)

**The APK**

- A genuine Chromium-minted **WebAPK runtime shell** (R8 marker
  `chromium-WebApk.apk-default-1 (org.chromium.webapk)`), package
  `org.chromium.webapk.ad6f164237dba6c60_v2`, shell version 195, runtime host
  `com.android.chrome`, minSdk 24, targetSdk 33.
- Permissions: only `POST_NOTIFICATIONS` and `REORDER_TASKS`. 40 DEX classes,
  402 methods, no web assets, no native libraries.
- Exported components include `H2OTransparentLauncherActivity` (https app-link
  filters, `autoVerify=true`, NFC `NDEF_DISCOVERED`), `H2OOpaqueMainActivity`,
  `SplashContentProvider`, `WebApkServiceFactory`, `IdentityService`;
  `H2OMainActivity` is exported but disabled. No receivers.
- Signed with three identities: a per-app APP key (`OU=WebAPK, O=Google`,
  RSA-3072), Chrome's BROWSER certificate, and the WebAPK minting server's
  ECDSA P-256 signature in the ZIP comment (`webapk:00000:` + 71-byte DER),
  which verifies against Chrome's embedded public key. APK Signing Block:
  4096 bytes, v2 scheme only.
- Launch logic: resolve the intent to a URL (startUrl metadata or incoming
  http(s) data URI), then forward to Chrome (`ACTION_START_WEBAPP` /
  `ACTION_VIEW`). Splash bitmap served through the exported
  `SplashContentProvider`. Notifications are delegated to Chrome's
  `WebApkServiceImpl`.

**The wrapped web app** (`https://instagram.ebhedhhe.online/`)

- An Instagram-impersonating clone ("Instagram" name, icon, manifest), built
  with Lovable.dev on a React + Vite + Radix + Recharts + Tailwind stack, with
  the Telegram Mini App SDK loaded. Internal prefix: `darksidex`.
- It is a paid "editor/analytics" tool: access-key gate, Instagram data
  scraper backend, reels insight editor, analytics dashboards, Razorpay
  payment → key delivery via Telegram, and an admin webhook-log viewer.
- The APK's manifest metadata (startUrl, scope, appKey, icon hash, fullscreen,
  portrait) matches this site; `display` and background color have since
  drifted from the current live manifest.

## 3. Repo layout

```
README.md            this brief
docs/                all analysis reports (start with docs/00-INDEX.md)
data/                count tables derived from public API data (no key needed)
tools/
  capture_ui.py      download the public UI into ../ui-mirror (git-ignored)
  serve.py           local dev server: static UI + /api proxy + session seed
  .env.example       where to put an access key / backend base (never commit)
  README-dev.md      how to run and test the mirror
  e2e/               Selenium checks (clone flow, like animation, profile view)
```

## 4. UI system (exact, from the shipped CSS)

- Mobile-first shell, `max-width: 430px`, centred with shadow on desktop;
  Tailwind + shadcn-style variables; `--radius: .75rem`.
- Light theme: background `0 0% 100%`, foreground/primary `0 0% 4%`,
  border/input `0 0% 90%`, muted `0 0% 96%`.
- Dark theme (`.dark`): background `213 22% 6%`, card `213 24% 9%`,
  border `215 21% 16%`, foreground `0 0% 98%`.
- Brand accents: `--ig-blue: 204 93% 54%` (#0095F6), `--ig-like: 0 100% 50%`,
  `--ig-gradient: linear-gradient(45deg, hsl(45 100% 60%), hsl(340 90% 70%))`,
  story ring `#ff70a6 → #ffd600`.
- Fonts: system stack for UI, Grand Hotel for the wordmark, SF Mono for the
  device id. Breakpoints 375/640/768/1400px.
- Screens: feed, search, create, reels, reel detail, reel insights (+ graph
  editors), profile, analytics dashboard/views/followers/interactions/settings,
  payment, admin logs, 404.
- Full token table: `docs/05-web-ui-spec.md`. Screen wireframes:
  `docs/07-feed.md`, `08-reels-insights.md`, `09-analytics.md`, `10-key-page.md`.

## 5. App logic (exact)

- **Gate**: key must match `^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$`; device
  fingerprint is `DX-` + 8 base36 chars (canvas + UA + locale + screen hash),
  stored as `darksidex_device_id` in localStorage and a 10-year cookie.
  Session: `darksidex_auth_session` = `{key, deviceFingerprint, loginAt}`.
  Validation: `POST /api/check-key-status {key, deviceFingerprint}`.
  Device binding is enforced server-side (a different fingerprint gets
  `403 device_limit`; the observed key allowed 1 device).
- **Operator telemetry**: on login/logout/search/profile-view/clone the client
  posts to `/api/telegram` with `{action, username, key, device_fp, ip, location}`
  (IP/location from ipapi.co). The operator receives Telegram alerts.
- **Clone by username**: header wordmark → terminal modal → `EXECUTE CLONE` →
  `POST /api/instagram-scraper {username, type}` → normalized account cached in
  `discover_feed_v8_global`, `ig_profile_overrides_v3__*`,
  `discover_stories_v5_celebs` → profile/reels/search screens. `SYNC DATA`
  re-fetches with `force: true` after clearing the cache.
- **Payment**: `/pay` → `POST /api/register-payment-contact` (save phone/email)
  → Razorpay → `POST /api/tg-get-key` (key delivered through Telegram) →
  session saved → redirect to `/`.
- **Admin**: `/admin/logs`, token in `darksidex_admin_token` (placeholder says
  it is the Telegram admin chat id), `GET /api/admin-logs?limit=100` with
  `x-admin-token`, shows Razorpay payments, key generation and Telegram
  delivery status.

## 6. Backend API (observed with the owner's key)

All calls are same-origin `/api/*` and carry `apikey: <Supabase anon JWT>`
(project ref `xkgjifugwislpbczoduy`; anon keys are public by design, no service
key exists in the client). Scraper calls add `x-access-key`, `x-device-fp`,
`x-trace-id`.

| endpoint | method | notes |
|---|---|---|
| `/api/check-key-status` | POST | `{key, deviceFingerprint}` → `{valid, label, expires_at, max_devices}` or `{valid:false, code, error}` |
| `/api/instagram-scraper` | POST | `{discover:true}` → `{accounts:[{profile, reels[], posts[]}]}` (40 accounts observed); `{username, type, pages, cursor, force}` → `{username, profile, reels[], posts[], highlights[], profileOk, reelsOk, postsOk, highlightsOk, reelsHasMore, reelsNextCursor, postsHasMore, postsNextCursor}`. The `type` value is effectively ignored (profile/posts/reels/stories returned byte-identical responses). |
| `/api/ig-image-proxy?url=` | GET | proxies media; flaky (500 `TypeError: fetch failed` for some URLs) |
| `/api/telegram` | POST | operator alerts (not called during this work except blocked) |
| `/api/logout-device` | POST | `{device_fp, key}` |
| `/api/register-payment-contact`, `/api/tg-get-key` | POST | payment flow |
| `/api/admin-logs?limit=100` | GET | needs `x-admin-token` |

Per-account fields: `profile` = username, fullName, bio, avatarUrl, isVerified,
followers, following, postsCount, category, externalUrl. Reels/posts carry
`thumbnail`, `videoUrl`, `duration`, `views`, `likes`, `comments`, `shares`,
`reposts`, `takenAt`, `isVideo`, `width`, `height`, `src`, `caption`, `code`.
**Save counts are not provided.** Shares came back as 0 in every fetched item.
Only counts are returned - never who liked or commented.

## 7. Running the UI locally

```bash
python3 tools/capture_ui.py          # fetch the public UI into ui-mirror/
cp tools/.env.example tools/.env     # add SCRAP_API_KEY + SCRAP_DEVICE_FP
python3 tools/serve.py 8000
# open http://127.0.0.1:8000/?live=1
```

`serve.py` proxies `/api/*` to the real backend, seeds the session from `.env`,
and **blocks `/api/telegram` by default** (that endpoint alerts the operator
with key, device, IP and location). `ALLOW_TELEGRAM=1` enables it.
`BLOCK_IMAGES=1` speeds up automated checks. See `tools/README-dev.md`.

Keys must never be committed: `tools/.env` is git-ignored.

## 8. Verified end-to-end (headless Chromium + Selenium)

- Feed renders with real API data (40 accounts discover), exact wordmark.
- `EXECUTE CLONE` for `leomessi`: toast "Cloned @leomessi", account written to
  the cache keys above.
- Profile view shows `leomessi ✓`, 1.6K posts, 515.4M followers, 373 following,
  bio, post grid with view counts and play badges.
- `/reels`: real playable videos (`readyState 4`, 720×1280, duration ~64s,
  CDN sources).
- Double-tap like: large white heart overlay, red heart and bounce animation.

## 9. Next steps (what the next agent should do)

1. **Capture and run the UI** (section 7) to have the exact reference running.
2. **Decide the product goal.** The current site impersonates Instagram; a
   rebuilt product should use its own name, icons and wordmark, and should not
   deploy as "Instagram". Treat the captured app as a UI/UX reference only.
3. **Rebuild screen by screen**, in this order (matching the owner's priority):
   1. Feed (`docs/07-feed.md`) - header, stories tray, post card, like
      animation, comments/share sheets.
   2. Profile + clone-by-username (`docs/10-key-page.md`, section 5) - profile
      header, stats, tabs, post grid, video playback.
   3. Reels + Reel Insights Editor (`docs/08-reels-insights.md`) - snap feed,
      3 insight tabs, long-press edit mode, the `Pw` sheet (Edit/Draw Graph,
      Y-axis Center/Top, start date, visibility, save/delete), 25-point graph
      resampling, graph-scrub tooltip.
   4. Analytics (`docs/09-analytics.md`) - dashboard, views, followers,
      interactions, creator settings, inline edit modes.
   5. Key/payment/admin (`docs/10-key-page.md`) - only if you run your own
      service; otherwise replace with a normal login.
4. **Backend**: implement your own service for the endpoints in section 6
   (or use official Instagram APIs where permitted). The client expects the
   exact JSON shapes; `docs/11-api-observations.md` has the schemas.
5. **Design tokens**: reuse the exact values in `docs/05-web-ui-spec.md`
   (light/dark HSL tables) for pixel fidelity.
6. **Tests**: adapt `tools/e2e/` (Selenium + chromedriver). They currently
   contain device-specific absolute paths - parameterize them first.
7. **Legal/safety**: do not publish the captured code or Instagram's
   trademarks/assets; do not run paid-key or payment flows against the
   original backend; never send `/api/telegram` unless you intend the operator
   alert.

## 10. Known unknowns

- Backend internals: key database, payment verification, admin token.
- Whether the backend alerts the operator on its own (not observable from the
  client); the client only alerts on the actions listed above.
- Actual rate limits; the client handles HTTP 429.
- The image proxy's failures are upstream; some media URLs return 500.

## 11. Reports

`docs/00-INDEX.md` is the master index. Reading order for a rebuild:

1. `05-web-ui-spec.md` - overall UI system and tokens
2. `06-web-logic-spec.md` - overall logic and storage
3. `07-feed.md`, `08-reels-insights.md`, `09-analytics.md`, `10-key-page.md` -
   per-screen detail with wireframes
4. `11-api-observations.md` - live API schemas
5. `01`-`04` - APK internals (manifest, DEX, resources, signing/provenance)
