# API Observations (live) — instagram.ebhedhhe.online

Date: 2026-12-20. Authorized access: the APK owner supplied their own access key and asked for
extraction. All calls were made directly with curl from this machine; nothing in the app was
executed. The key itself is not written in this report.

## What was called (and what was not)

Called:
- `POST /api/check-key-status` (twice)
- `POST /api/instagram-scraper` with `{discover:true}` and with `{username, type, pages}` for
  type = profile, posts, reels, stories
- `GET /api/ig-image-proxy?url=...` (twice)

Deliberately NOT called: `/api/telegram` (the operator-alert endpoint), `/api/logout-device`,
`/api/admin-logs`, `/api/register-payment-contact`, `/api/tg-get-key`. No login flow was
replayed, so no client-side alert was sent.

## Auth model

Every call sends:
- `apikey: <Supabase anon JWT>` (public anon key, project ref `xkgjifugwislpbczoduy`)
- `x-access-key: <access key>` (scraper only)
- `x-device-fp: <device fingerprint>` (format `DX-` + 8 base36 chars)
- `x-trace-id: <uuid>` (scraper only)

CORS exposes `x-trace-id, x-cache, x-cache-age, x-duration-ms`; allowed headers include
`authorization, x-client-info, apikey, content-type, x-trace-id, x-access-key, x-device-fp`.

## Key validation

`POST /api/check-key-status` body `{key, deviceFingerprint}`.

- With a fingerprint different from the bound device:
  `HTTP 403 {"valid":false,"code":"device_limit","error":"Device limit reached. Log out on another device first."}`
- With the bound device fingerprint: `HTTP 200
  {"valid":true,"label":"WVR3-K9EV-CP99","expires_at":"2027-04-19T16:17:49.664Z","max_devices":1}`

Facts: the key is active, expires 2027-04-19, and is limited to 1 device. Device binding is
enforced server-side. The `label` is a display value; the key screen rejected it as a key when
typed in ("Invalid access key."), so label ≠ key.

## Scraper: discover

`POST /api/instagram-scraper {"discover":true}` → HTTP 200, 638,326 bytes,
`x-cache: DISCOVER`, content-type `application/json`.

Schema: `{"accounts":[ {profile, reels[], posts[]}, ... ]}` with 40 accounts in this response.

- `profile`: `username, fullName, bio, avatarUrl, isVerified, followers, following,
  postsCount, category, externalUrl`
- `reel`: `id, code, caption, thumbnail, videoUrl, duration, views, likes, comments, shares,
  reposts, takenAt, isVideo, width, height, src`
- `posts[]` items are post objects (media URL, caption, counts).

## Scraper: per-username

`POST /api/instagram-scraper {"username":"clips.foryu","type":"<t>","pages":1}` → HTTP 200,
37,146 bytes for every `t` in {profile, posts, reels, stories}; all four responses are
**byte-identical** (SHA-256 `cd190b16f49b527885fdb4d744b6bc23fcd5b3231f87c0970cb874b98e7022ee`),
so `type` is effectively ignored by this backend and a full profile dump is returned.

Schema: `{username, profile{...}, reels[15], posts[], highlights[], profileOk, reelsOk,
postsOk, highlightsOk, reelsHasMore, reelsNextCursor, postsHasMore, postsNextCursor}`.

## Image proxy

`GET /api/ig-image-proxy?url=<cdninstagram URL>` (no key header, as used by `<img>`):
HTTP 500 `{"error":"TypeError: fetch failed"}` for both an avatar and a reel thumbnail URL.
The proxy exists but its upstream fetch failed from this backend at capture time.

## Unobserved / unknown

- Server-side behavior inside `/api/check-key-status` and the scraper (rate limits, internal
  logging, whether the operator is alerted server-side) is not visible from the client.
- Rate limiting was not hit; the client handles 429.
- The admin token, payment verification, and key-generation backend were not accessible.
