# Web UI Specification — instagram.ebhedhhe.online

Captured: 2026-12-20. Method: direct HTTP fetch of the live site (curl, mobile Chrome UA) + static
analysis of its shipped JS/CSS bundles. Nothing was executed.

## Identity (what the site claims vs. what it is)

- `<title>`: **Instagram**; `apple-mobile-web-app-title`: Instagram; `meta author`: Instagram;
  `meta application-name`: Instagram.
- `manifest.webmanifest`: name/short_name **Instagram**, description
  *"Instagram analytics & insights dashboard"*, `display: standalone`, orientation portrait,
  theme/background `#ffffff`, icons 192/512 + maskable 512.
- `meta description`: *"An Instagram clone application that displays user profiles, reels, and posts."*
- `og:image` points at a `*.lovable.app` preview image and `twitter:site` is `@Lovable` → the app was
  built with **Lovable.dev**, a React/Vite stack, and is deployed at the look-alike domain
  `instagram.ebhedhhe.online` (the domain the attached WebAPK wraps). It is **not** Instagram.

## Tech stack

- Vite build, ES-module `importmap` (chunks renamed: `index-BGngCqsG.js → index-ImgSize07.js`,
  `ReelInsightsScreen-BYrNgIlb.js → ReelInsightsScreen-ImgSize07.js`).
- React (react-vendor), Radix UI primitives, Recharts (charts), TanStack Query (data),
  Tailwind CSS + shadcn/ui-style CSS variables, React Router.
- Telegram Mini App SDK (`telegram.org/js/telegram-web-app.js?57`) is loaded on every page.
- Google font **Grand Hotel** (the Instagram wordmark font) for the logo.

## Exact UI is preserved in the mirror (primary deliverable)

`rea-instagram/web-target/` is a byte-for-byte copy of every file the site serves (HTML, CSS, all
JS chunks, manifest, icons, favicon, telegram SDK). Because the UI is the shipped code itself,
this is exact by construction — no reconstruction or approximation is involved.

To view it exactly (module scripts require HTTP, `file://` will not work):

```bash
cd rea-instagram/web-target
python3 -m http.server 8000
# open http://localhost:8000
```

Notes: data comes from the live backend `/api/*` (not available offline), and a few images are
external (pravatar.cc, streamable.com, unsplash, ui-avatars.com), so they load only with network.

Files: `index.html`, `manifest.webmanifest`, `assets/index-ImgSize02.css` (102 KB, all styles),
`assets/index-ImgSize07.js` (463 KB, app), `assets/ReelInsightsScreen-ImgSize07.js`,
`react-vendor`, `radix`, `recharts`, plus 15 lazy chunks (payment, admin logs, analytics,
followers, creator settings, reel detail, etc.), `telegram-web-app.js`, icons.

## Design tokens (exact, from `assets/index-ImgSize02.css`)

`:root` (light):

| token | value |
|---|---|
| --background / --card / --popover | `0 0% 100%` |
| --foreground / --primary | `0 0% 4%` |
| --secondary | `0 0% 93%` |
| --muted / --accent | `0 0% 96%` |
| --muted-foreground | `0 0% 45%` |
| --destructive | `0 84% 60%` |
| --border / --input | `0 0% 90%` |
| --ring | `0 0% 4%` |
| --radius | `.75rem` (12px) |
| --ig-gradient | `linear-gradient(45deg, hsl(45 100% 60%), hsl(340 90% 70%))` |
| --ig-blue | `204 93% 54%` (= #0095F6) |
| --ig-like | `0 100% 50%` |
| --insights-summary | `210 13% 94%` |
| --insights-loading | `180 14% 97%` |
| --insights-loading-shine | `0 0% 100%` |

`.dark`:

| token | value |
|---|---|
| --background | `213 22% 6%` |
| --foreground | `0 0% 98%` |
| --card / --popover | `213 24% 9%` |
| --primary | `0 0% 98%` |
| --secondary / --muted / --accent | `213 21% 13%` |
| --muted-foreground | `215 14% 65%` |
| --destructive | `0 62% 40%` |
| --border / --input | `215 21% 16%` |
| --ring | `0 0% 83%` |
| --insights-summary | `240 3% 11%` |
| --insights-loading | `213 18% 14%` |
| --insights-loading-shine | `213 14% 20%` |

Additional literal colors used in components: `#0095f6` / `#0095F6` (Instagram blue),
`#22c55e` (verified badge / success), `#E040FB`, `#FF70A6` (story/highlight gradients),
`#9CA3AF` (gray text). Key-entry screen uses a dark theme with cream text: `#fff5e6`,
`rgba(255,230,200,0.55)`, `rgba(255,230,200,0.4)`, `rgba(255,230,200,0.3)` and a pink glow
(`rgba(254,44,85,…)` for Instagram, red variant for TikTok in `key-ui-11.js`).

## Typography

- App font: `-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif`.
- Monospace (device ID): `'SF Mono', monospace` (also `ui-monospace, SFMono-Regular, Menlo, …`).
- Logo: **Grand Hotel** (Google Fonts).
- Key screen: 26px/700 heading, 13px subtitle, 11px store domain, 10.5px device line.

## Layout shell

Mobile-first, capped phone width, centered with shadow on desktop (exact classes from the router
shell component):

```
app-scroll-shell mx-auto max-w-[430px] min-h-screen bg-background relative shadow-2xl
md:my-4 md:min-h-[calc(100vh-2rem)] ...
```

Breakpoints used in the CSS: 375, 640, 768, 1400px, plus `prefers-reduced-motion`.

## Screens (React Router routes)

| route | chunk / role |
|---|---|
| `/`, `/index` | feed |
| `/search` | search |
| `/create` | create post/reel |
| `/reels` | reels feed |
| `/profile` | own profile |
| `/analytics`, `/analytics/views`, `/analytics/followers`, `/analytics/interactions`, `/analytics/settings` | insights dashboard |
| `/reel/:id` | reel detail |
| `/reel-insights/:id` | ReelInsightsScreen (separate chunk) |
| `/pay` | PaymentPage-Local01.js — plans / payment-contact / get key |
| `/admin/logs` | AdminLogsPage-Local01.js — "🛡️ Webhook Logs" (admin token gate) |
| `*` | NotFound |

Notable visible strings (exact): "Enter Access Key", "Use the key you received from admin.",
"Don't have a key? View plans & buy — Monthly · Lifetime", "Unlock", "Live", "Suggested for you",
"Professional dashboard", "Views in the last 30 days", "Edit Graph", "Draw Graph",
"Views Over Time (5 Points)", "Y-Axis Lines", "Profile Activity", "Gender", "Age Groups",
"Countries", "Accounts Reached", "Sources", "Watch Time", "Non-followers %", "View Rate Past 3 Sec",
"Available Accounts", "Edit profile", "Change photo", "Verified Badge ✓", "Story Note",
"Show Highlights", "Dark mode", "Settings and privacy", "Your activity", "Saved", "Favorites",
"Help", "Log out".
Payment page strings are Hinglish ("📖 Kaise use kare", "Pehle phone/email save karo",
"Abhi tak payment nahi hua", "🔑 Get Access Key"). Admin page: "Razorpay payments + key generation + Telegram delivery status", "Payment ID:", "Chat ID:", "Key:", "Expires:".

## Animations (exact keyframe names)

`accordion-down`, `accordion-up`, `enter`, `exit`, `fade-in`, `ig-like-bounce`,
`insights-loading-settle`, `insights-loading-sweep`, `notif-pulse`, `page-enter`, `pulse`,
`shimmer`, `spin`, `story-ring-spin`.

## Access-key screen (observed layout, from the owner's screenshot + code)

Centered dark screen with a warm brown/black radial glow: gradient app icon (rounded square,
magenta→orange with a white key glyph), gradient pink heading **Enter Access Key** (26px/700),
subtitle "Use the key you received from admin." (13px, cream at 55% opacity), a rounded key
input (placeholder key), an error strip (e.g. "Invalid access key." with a warning triangle),
a full-width pink gradient **Unlock →** button, an outlined gradient-border button
"Don't have a key? Buy at larpfy.store — Monthly · Lifetime →", a 2×2 feature grid
(SECURE KEY-BASED AUTHENTICATION, DEVICE-LOCKED ACCESS, TIME-LIMITED KEYS SUPPORTED,
ADMIN NOTIFIED VIA TELEGRAM), the store domain, and a faint `Device · DX-XXXXXXXX` line
(monospace). Attribution: the heading/subtitle/input/error/Unlock/device line come from the main
bundle; the badges, the "Buy at larpfy.store" wording and the store-domain override are injected
by `key-ui-11.js` at runtime (the shipped bundle still says "View plans & buy" and
`extipsinghtpro.store`). Exact colors/spacing are in the shipped CSS and the mirror.

## Extra UI overlays injected at runtime

- `graph-scrub-07.js`: finger-scrub tooltip overlay for every Recharts graph (vertical line, dot,
  dark tooltip with value + date), because the graph wrapper has pointer-events disabled.
- `key-ui-11.js`: restyles the key page in place (pink theme for Instagram host, red for TikTok),
  rewrites the store domain `extipsinghtpro.store → larpfy.store` and points the buy CTA to
  `https://larpfy.store/`.
- `perf-02.js`: lazy-loads below-the-fold images, paints a static first frame for grid thumbnail
  videos (muted, no controls, ≤420px), pauses off-screen videos.

## Caveats

- The mirror is exact at capture time; the site can change server-side later.
- Logged-in/data-driven views need the backend and a valid key; their static UI code is present.
- No browser is attached to this session, so no rendered screenshot was taken; the exact rendering
  is guaranteed by using the site's own HTML/CSS/JS.
