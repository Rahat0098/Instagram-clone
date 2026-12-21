# Web Logic Specification — instagram.ebhedhhe.online

Captured 2026-12-20 from the live site's shipped bundles (static reading only; nothing executed).
Evidence: `rea-instagram/web-target/assets/index-ImgSize07.js`, the 15 lazy chunks, and the
three injected overlay scripts. The backend itself is not part of the shipped code, so server
behavior below is inferred from the client's requests and is marked as such.

## Architecture

Single-page React app (Vite) + React Router + TanStack Query (`staleTime: 60s`, `gcTime: 5min`,
`retry: 1`, no refetch on window focus) + Radix UI + Recharts + Tailwind. All backend calls are
same-origin `/api/*` (`C1 = ""`, `mn = ""`, `F1 = ""` in the bundle). The Telegram Mini App SDK is
loaded globally and, when present, `Telegram.WebApp.ready()/expand()` are called and
`colorScheme === "dark"` adds `.dark` to `<html>`.

## Boot & gating sequence

1. Splash once per tab session (`sessionStorage: darksidex_splash_shown`), then key gate.
2. If no stored session key → access-key login screen (`Enter Access Key`).
3. If a session exists, `check-key-status` is re-validated (10 s timeout). On `invalid_key`,
   `deactivated` or `expired` → logged out; on network failure the stored session is kept
   (fail-open to "true").
4. Theme: `localStorage.theme` (`dark`/`light`), and Telegram color scheme.
5. Protected routes render only when the gate passes. `/pay` and `/admin/logs` are outside the
   gate.

## Access-key / licensing logic (exact)

- Key format check: `^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$` (function `N1`), uppercased/trimmed.
- Device fingerprint (`ts()`): canvas text render → data URL tail (50 chars) combined with
  `navigator.userAgent`, `navigator.language`, `screen.width x height`, `screen.colorDepth`, then
  stored as `darksidex_device_id` in localStorage **and** cookie (10-year max-age, SameSite=Lax).
- Storage keys (exact):
  - `darksidex_auth_session` — JSON `{key, deviceFingerprint, loginAt}`
  - `darksidex_device_id` — fingerprint
  - `darksidex_manual_logout` — timestamp
  - `darksidex_logged_out_keys` — keys logged out on this device
  - `darksidex-auth-change` — auth change event
  - `ig_active_profile_username`, `msg-badge-count`, `theme`, `showHighlights` — app state
- Login: `POST /api/check-key-status` headers `{Content-Type: application/json, apikey: <Supabase anon JWT>}`,
  body `{key, deviceFingerprint}`. Success = HTTP OK and `valid === true`; otherwise show
  `error` from the response. Stored session then gets `ur({action:"Login Success"})`.
- Logout: sends `ur({action:"Logout"})`, then `POST /api/logout-device` body
  `{device_fp, key}`, clears the session, records manual logout timestamp.
- Key is bound to the device fingerprint; a key moved to another device is expected to be rejected
  server-side (inferred from the device fields and "logged-out keys" bookkeeping).

## Operator telemetry ("Telegram alerts")

Every login/logout/search/profile-view calls `POST /api/telegram` with
`{action, username, key, device_fp, ip, location}` where action ∈ `LOGIN`, `LOGOUT`, `SEARCH`,
`PROFILE_VIEW` (mapped from "Login Success", "Logout", "Search", "Profile View"). `ip` and
`location` come from `https://ipapi.co/json/` (`ip`, `city`, `country_name`). This means the
service operator receives a Telegram message with the user's key, device, IP and location on
those events.

## Instagram data pipeline

- `POST /api/instagram-scraper` with headers
  `{Content-Type, apikey: <anon JWT>, x-trace-id, x-access-key, x-device-fp}` and body
  `{username, type, force?, pages?, cursor?}`; `{discover: true}` returns `{accounts: [...]}`.
- Responses carry `x-trace-id`, `x-cache`, `x-cache-age`, `x-duration-ms`, `x-cache-stats`,
  `x-cache-heatmap` headers → the backend caches scraped results. 401 with reason
  `invalid_key`/`deactivated`/`expired` forces logout; 429 means rate limit.
- Media URLs are rewritten through `GET /api/ig-image-proxy?url=...` unless the host matches
  `cdninstagram.com`, `fbcdn.net`, `instagram.com`, `socialhubapi.com`, `clipssaver.com`.
- Counts are formatted compactly (K/M/B).

## Payment → key delivery

`PaymentPage-Local01.js`: `POST /api/register-payment-contact` (save phone/email before paying)
and `POST /api/tg-get-key` (fetch the key after a Razorpay payment, delivered via Telegram).
Copy advertises "Monthly · Lifetime" plans and a support link `/support`. The runtime overlay
`key-ui-11.js` redirects the buy CTA to `https://[external-store]/` (away from the
old operator store domain).

## Admin logs

`AdminLogsPage-Local01.js`: `GET /api/admin-logs?limit=100` with header `x-admin-token: <entered
token>` + anon `apikey`. Displays webhook events: Razorpay payments, key generation and Telegram
delivery status (Payment ID, Chat ID, Key, Expires). The admin token is entered manually and is
not stored.

## Credentials found in the client

- A Supabase **anon** JWT (role `anon`, project ref `<redacted-project>`, iss `supabase`,
  exp 2107929121) is embedded and used as the `apikey` header. Anon keys are public by design;
  no service-role key or secret is present.
- No API secret, bot token, admin token, or private key exists in the client bundles.

## Assessment notes

- The app impersonates Instagram (name, icon, meta tags) while being an unaffiliated paid
  "editor/analytics" tool gated by access keys sold via a store and delivered through Telegram.
- Client-side gating is convenience only: the backend must enforce key validity (the client
  sends the key to `/api/*`; nothing is signed locally, no client-side crypto).
- User data sent to the operator: access key, device fingerprint, IP, location, and the
  usernames viewed/searched.

## Unknowns

- Backend implementation, key database, and payment verification are not shipped in the client.
- Actual `/api/*` responses and rate limits could not be observed without a valid key (and were
  not exercised).
- The admin token was not available.
