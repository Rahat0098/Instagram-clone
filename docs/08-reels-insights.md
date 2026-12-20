# 08 — REELS + REEL DETAIL + REEL INSIGHTS EDITOR

**টার্গেট:** `instagram.ebhedhhe.online` (WebAPK) — `rea-instagram/web-target/` মিরর।
**তারিখ:** 2026-12-20। **সীমা:** শুধুমাত্র static reading — অ্যাপ বা তার JS একবারও execute করা হয়নি, কোনো ফাইল modify করা হয়নি।
**কনভেনশন:** main bundle-এর জন্য byte offset (`index-ImgSize07.js@404815`); pretty-printed chunk-এর জন্য line number (`ReelInsightsScreen-ImgSize07.js:135`); CSS-এর জন্য selector + value; graph-scrub-এর জন্য line number। প্রতিটি বড় দাবির পাশে `[OBSERVED]` (কোডে সরাসরি দেখা) বা `[INFERRED]` (কোড থেকে যুক্তি করা) ট্যাগ আছে।

---

## 1. সারসংক্ষেপ (মূল আবিষ্কার)

- `/reels` (`xw`, `index-ImgSize07.js@375058`) একটি **full-screen vertical snap feed** (TikTok-স্টাইল), কোনো grid নয়; grid আছে profile screen-এর Reels tab-এ (`aspect-[2/3]`, `grid-cols-3`)। `[OBSERVED]`
- `/reel/:id` = `ReelDetailScreen-mfQFf46L.js`; প্রতিটি account-এর reel-এর full-screen snap feed, প্রতিটি card-এ like/comment/repost/send/save/more rail + caption + `views · View Insights` button যা `/reel-insights/:i`-তে নিয়ে যায়। `[OBSERVED]`
- `/reel-insights/:id` = `ReelInsightsScreen-BYrNgIlb.js` → mirror-এ `ReelInsightsScreen-ImgSize07.js` (166 KB pretty-printed; একই কোড 57 KB minified `ReelInsightsScreen-BYrNgIlb.js`-তেও আছে — `grep "Draw a curve freely"` দুই ফাইলেই ১টি)। import map (`index.html:45`) পুরনো নামকে নতুন নামে map করে। `[OBSERVED]`
- **গুরুত্বপূর্ণ:** ব্যবহারকারীর উল্লেখ করা "Edit Graph / Draw Graph / Views Over Time (5 Points) / Y-Axis Lines / Center / Top / Graph Start Date / Graph Visibility / Save Changes / Delete Reel" সবগুলো **main bundle-এর `Pw` component-এ** (`index-ImgSize07.js@404815–420336`) — এটি profile screen-এর reels grid-এ 2 সেকেন্ড long-press করলে খোলে (`so` → `Mn`, `@427181`, timer `2e3` ms)। ReelInsightsScreen chunk-এ এই full settings sheet নেই; সেখানে আছে long-press edit mode + inline value editor + দুটি graph editor। `[OBSERVED]`
- একই "views graph editor" (`Cw`) দুই জায়গায়: main bundle-এ `Cw` (`@395167`), এবং ReelInsightsScreen chunk-এ `ha` হিসেবে import করা (`ReelInsightsScreen-ImgSize07.js:3646`)। ReelInsightsScreen-এর নিজস্ব `va` editor (`:135–565`) শুধু retention/engagement curve-এর জন্য। `[OBSERVED]`
- সব insight data **client-side** — mock generator (`ya`, `:570`), hardcoded fallback (`ws` countries `:679`, `Ns` age groups `:686`), এবং localStorage/IndexedDB override। কোনো insight-specific backend API নেই; API শুধু media fetch (`/api/instagram-scraper`), upload (`/api/upload-media`), image proxy (`/api/ig-image-proxy`)। `[OBSERVED]`
- `graph-scrub-07.js` (index.html-এ globally loaded, line 55) প্রতিটি `.recharts-wrapper`-এ একটি overlay যোগ করে: finger dragে grey dashed vertical line + grey dot + dark tooltip; plain tap হলে কাছের editor button click করে। `[OBSERVED]`

---

## 2. ফাইল ম্যাপ

| ফাইল | আকার | ভূমিকা |
|---|---|---|
| `assets/index-ImgSize07.js` | 463,402 B | main bundle: app shell, `/reels` (`xw`), profile (`Lw`), **Edit Reel sheet `Pw`**, views graph editor `Cw`, route table, data/storage layer |
| `assets/ReelInsightsScreen-ImgSize07.js` | 166,475 B | `/reel-insights/:id` screen (`Oa`), pretty-printed; ৩ tab + inline edit mode + retention/engagement editor `va` |
| `assets/ReelInsightsScreen-BYrNgIlb.js` | 57,534 B | উপরেরটিরই minified original (একই কোড) |
| `assets/ReelDetailScreen-mfQFf46L.js` | 13,945 B | `/reel/:id` full-screen reel viewer |
| `assets/InsightsScreen-CeOp1nwm.js` | 39,614 B | `/analytics/views` insights overview (Overview/Content/Audience tabs, editable graph) |
| `assets/AnalyticsScreen-BSjIyrY7.js` | 8,753 B | `/analytics` professional dashboard |
| `assets/InsightDetailSkeleton-Pc2y8QQ3.js` | 2,104 B | skeleton primitives (`S`, `I`, `C`) |
| `assets/insightTopReels-DayGRTCR.js` | 2,426 B | top-reels helper + decimal input + number formatter |
| `assets/graph-scrub-07.js` | 14,718 B | global Recharts finger-scrub overlay |
| `assets/reels-icon-DjM74ryM.js` | 1,121 B | base64 PNG (32×50) reels icon |
| `assets/info-Gp2u2f0t.js` | 368 B | lucide `Info` icon |
| `assets/arrow-left-BpVb9JJH.js` | 333 B | lucide `ArrowLeft` icon |
| `assets/index-ImgSize02.css` | 102,103 B | সব Tailwind utility + custom classes/keyframes |

Route table (`index-ImgSize07.js@458711–459394`): `/` ও `/index` → `rc`; `/search` → `lw`; `/create` → `hw`; `/reels` → `xw`; `/profile` → `Lw`; `/analytics` → `Ow`; `/analytics/views` → `zw`; `/analytics/interactions` → `Uw`; `/analytics/followers` → `Bw`; `/analytics/settings` → `$w`; `/reel-insights/:id` → `Fw`; `/reel/:id` → `_w`; `*` → `Kw`. `Fw`/`_w`/`Ow` ইত্যাদি `React.lazy` (`@455632–456342`)।

App shell (`Gw`, `@456687`): `app-scroll-shell mx-auto max-w-[430px] min-h-screen bg-background relative shadow-2xl md:my-4 md:min-h-[calc(100vh-2rem)] md:rounded-2xl md:border md:border-border/30`। `/reel-insights/*` বা `/analytics*` path-এ bottom nav hidden।

---

## 3. ডিজাইন টোকেন, CSS ও অ্যানিমেশন

`index-ImgSize02.css` থেকে `[OBSERVED]`:

| token/class | মান |
|---|---|
| `--ig-blue` | `204 93% 54%` (= `#0095F6`) |
| `--ig-like` | `0 100% 50%` |
| `--insights-summary` (light / dark) | `210 13% 94%` / `240 3% 11%` |
| `--insights-loading` | `180 14% 97%` / `213 18% 14%` |
| `--insights-loading-shine` | `0 0% 100%` / `213 14% 20%` |
| `--radius` | `.75rem` |
| `.ig-bar-gradient` | `background:linear-gradient(90deg,#e040fa,#d502f9);border-radius:9999px` |
| `.ig-bar-track` | `background:#f0f0f0`; `.dark .ig-bar-track{background:#2a2b30}` |
| `.ig-bar-magenta` / `.ig-bar-pink` | `#f72fd8` / `#f77be8` |
| `.insights-summary-card` | `background:hsl(var(--insights-summary))` |
| `.insights-loading-surface` | `overflow:hidden;background:hsl(var(--insights-loading));animation:insights-loading-settle 1.4s ease-out both` |
| `.insights-loading-surface:after` | shine gradient `linear-gradient(90deg,transparent 0%,hsl(var(--insights-loading-shine) / .6) 50%,transparent 100%)`, `animation:insights-loading-sweep 1.25s linear infinite` |
| `.insights-value-reveal` | `transition:opacity .1s ease-out` |
| `@keyframes insights-loading-settle` | background `--insights-loading` → `--insights-summary` |
| `@keyframes insights-loading-sweep` | `to{transform:translate(100%)}` |
| `@media (prefers-reduced-motion: reduce)` | উপরের animation ও reveal transition বন্ধ |
| `@keyframes ig-like-bounce` | `0% scale(1) → 25% scale(1.3) → 50% scale(.95) → 100% scale(1)`; `.ig-like-bounce{animation:ig-like-bounce .35s ease-out}` |
| `@keyframes fade-in` | `0%{opacity:0;transform:translateY(4px)}` → `100%`; `.animate-fade-in{animation:fade-in .28s ease-out both}` |
| `@keyframes shimmer` | background-position `-200%` → `200%`; `.shimmer` 1.5s |
| `@keyframes enter` / `exit` | Radix `animate-in` / `animate-out` (`--tw-enter-*` vars), `.animate-in{animation-duration:.15s}`; `slide-in-from-bottom{--tw-enter-translate-y:100%}` |
| `@keyframes page-enter` | opacity 0 → 1 |
| `@keyframes accordion-down/up`, `pulse`, `spin`, `story-ring-spin`, `notif-pulse` | report 05-এ বিস্তারিত |

অতিরিক্ত literal রঙ (component-এ inline): `#E040FB` (pink graph line), `#9CA3AF` (typical line), `#D500F9` ও `#F583F0` (analytics overview graph), `#7B2BFF → #8B3DFF` (non-follower bar gradient), `#EEF0F2` / `#1C1C1E` (impact icon circle light/dark), `#262626` (comment pill, reel-detail video overlay elements), `#FF3040` (reel-detail liked heart), `#0095f6` / `#0081d6` (Save Changes button hover)।

---

## 4. `/reels` screen (`xw`)

### 4.1 Component tree

```
xw (ReelsScreen)
├─ useQuery-ish hooks: Ub() → {reels, loading}  (discover feed cache)
│   Bi() → feed videos (localStorage "ig_feed_videos")
├─ local state: e = custom reels (mw()), l = active index, c = muted
├─ header (absolute)
│  ├─ h1 "Reels"
│  └─ button camera (ni icon, 26) → file input video/*
├─ scroll container (ref f, scroll-snap y mandatory)
│  └─ i.map((reel, index) =>
│       virtualized: Math.abs(index - l) <= 2 ? <gw reel isActive isNear muted onToggleMute/> : <div bg-black/>
│     )
└─ bottom spacer h-[56px]
```

Data sources `[OBSERVED]`:
- `Ub()` (`@333908`) → `Zi()` cache (`discover_feed_v8_global`, fresh 30 min) → `ah(reels, seed)` seeded Fisher–Yates shuffle।
- `Bi()` (`@249581`) → `localStorage "ig_feed_videos"`।
- `mw()`/`pw()` (`@369031/369077`) → `localStorage "ig_custom_reels"`।
- Fallback demo list `fw` (`@367102`): 6টি reel (`money_mentor`, `hustle.king`, `crypto_guru`, `skill.factory`, `dropship_pro`, `ai_earner`) — শুধু `o.length===0` হলে যোগ হয়।

### 4.2 Exact UI

Root: `fixed inset-0 bg-black z-30 flex flex-col` `[OBSERVED @376658]`।

Header (`@376739`):
- `absolute top-0 left-0 right-0 z-40 flex items-center justify-between px-4 py-3 pointer-events-none`
- `h1`: `text-[22px] font-bold text-white pointer-events-auto` → `Reels`
- camera button: `text-white active:scale-90 transition-transform pointer-events-auto`, icon `ni` size 26।

Feed item wrapper: `w-full`, inline style `{height:"calc(100vh - 56px)", scrollSnapAlign:"start", scrollSnapStop:"always"}`। Bottom spacer: `h-[56px] bg-black flex-shrink-0`।

### 4.3 Reel card `gw` (`@369118`)

Root: `relative w-full h-full bg-black flex-shrink-0 overflow-hidden`, `onClick` = double-tap handler।
- Video (`gs` custom video component) `absolute inset-0 w-full h-full object-cover`, `muted`, `loop`, `playsInline`, `preload: t||s ? "auto" : "none"`, `poster: e.image`; না থাকলে `img` একই class।
- Gradient overlay: `absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/10 pointer-events-none`।
- Mute button (video থাকলে): `absolute top-14 right-4 z-[6] w-9 h-9 rounded-full bg-black/50 flex items-center justify-center active:scale-90 transition-transform`, `aria-label` `Unmute`/`Mute`, icon 18px white।
- Double-tap heart: `AnimatePresence` + `motion.div` (`initial{scale:0,opacity:0} animate{scale:1,opacity:1} exit{scale:1.5,opacity:0} transition{duration:.5,ease:[.175,.885,.32,1.275]}`), class `absolute inset-0 flex items-center justify-center pointer-events-none z-20`, heart `Lt` size 100 `fill-white text-white drop-shadow-2xl`।
- Right rail: `absolute bottom-24 right-3 flex flex-col items-center gap-5 z-[5]`; প্রতিটি action `flex flex-col items-center gap-1`, icon 26–28, count `text-[12px] text-white font-medium`:
  - Like (`Lt`): liked হলে `fill-[hsl(var(--ig-like))] text-[hsl(var(--ig-like))]`, নাহলে `text-white`; `whileTap{scale:.7}`; count `ra(O+(i?1:0))`।
  - Comment (`pr` icon), `whileTap{scale:.8}` → comments sheet `qi`।
  - Share (`Er` icon 26) → share sheet `Ji`।
  - Save (`Hc` bookmark), filled হলে `fill-white`।
  - More (`Nf` ellipsis-vertical, 24)।
  - Avatar: `relative z-0 mt-1 h-[28px] w-[28px] rounded-md border border-white/40 overflow-hidden`।
- Caption block: `absolute bottom-6 left-3 right-3 z-40 isolate`; avatar `h-9 w-9 rounded-full object-cover border-[1.5px] border-white`; username `text-[14px] font-bold text-white`; verified `ms` 13px `text-[hsl(var(--ig-blue))]`; caption `relative z-50 text-[13px] text-white leading-[17px] pr-12`, >45 chars হলে `slice(0,45)+"..."` + button `more` (`text-white/60`); audio pill `mt-2 flex items-center gap-2`, inner `flex items-center gap-1.5 rounded-full bg-white/15 px-2.5 py-[3px] backdrop-blur-sm`, music icon 10, text `text-[11px] text-white max-w-[180px] truncate`।
- Long-press: like/comment/share-এর count-এ `onPointerDown` → 1500 ms timer → edit dialog (`z(P,G)`, `@369182`); `onPointerUp/Leave` cancel।
- Edit count dialog: `fixed inset-0 z-[100] bg-black/50 flex items-center justify-center`; panel `w-[280px] rounded-2xl bg-background p-5`; title `text-base font-bold text-foreground text-center mb-4 capitalize` → `Edit likes`; input `type=number min=0`, `w-full bg-secondary rounded-lg px-4 py-2.5 text-[16px] text-foreground text-center outline-none`, autoFocus; button `w-full mt-3 py-2.5 rounded-lg bg-[hsl(var(--ig-blue))] text-white text-[14px] font-semibold` → `Done`। এটি শুধু local state আপডেট করে, persist করে না `[OBSERVED]`।

### 4.4 Bottom navigation (`w1`, `@252318`)

`fixed bottom-0 left-0 right-0 z-50 backdrop-blur-md transition-colors duration-200`; `/reels`-এ `border-t border-white/10 bg-black/90`, নাহলে `bg-background/95`। ৫টি item: `/`, `/reels`, `/create`, `/search`, `/profile`; active `/reels`-এ `text-white`, inactive `text-white/60`; অন্যত্র `text-foreground`। `motion.button whileTap{scale:.82}`। `/reel/` route-এ nav return null।
Long-press 2s: `search` → dark mode toggle; `create` → `prompt("Enter message count:", h)` এবং `localStorage "msg-badge-count"` `[OBSERVED @252318]`।

### 4.5 Profile Reels grid (editor-এর প্রবেশপথ)

`Lw` (`@423884`) profile screen-এ tab: `posts | reels | reposts | tagged` (`kh`, `@432428`)। Grid:
- posts: `grid grid-cols-3 gap-[1.5px]`, tile `aspect-[4/5]`
- reels: `grid grid-cols-3 gap-[1.5px] dark:gap-[3px]`, tile `aspect-[2/3]`

Tile `so` (`@432500`): `button relative overflow-hidden bg-secondary select-none <aspect>`, style `WebkitTouchCallout:"none"`, `onContextMenu` prevented। Main account হলে:
- `onTouchStart`/`onMouseDown` → `Mn`: 2 সেকেন্ড timer (`@427181`), শেষে `Pw` editor খোলে (`C(!0)`)
- `onClick` → `Rn`: long-press সবে হয়েছে হলে skip, নাহলে `/reel/${index}?account=${username}&media=${sourceId}`

### 4.6 Wireframe — `/reels`

```
┌────────────────────────────────────┐
│ Reels                         📷   │ ← absolute header, white 22px bold
│                                    │
│                                    │
│           [ VIDEO 9:16 ]           │
│                                    │
│                            ┌───┐   │
│                            │🔇 │   │ ← mute, top-14 right-4
│                            └───┘   │
│                                    │
│                        ❤  45.2K   │
│                        💬  1,230  │
│                        ↻   890    │
│                        ➤   456    │
│                        🔖  8      │
│                        ⋯         │
│                        ┌──┐       │
│                        │👤│       │
│                        └──┘       │
│  ┌──┐ money_mentor ✓              │
│  │👤│ 5 ways to earn ₹50K/month…  │
│  └──┘ more                       │
│  🎵 Money Mindset · trending     │
│────────────────────────────────────│
│  🏠   ▣    ➕    🔍    👤          │ ← bottom nav (black variant)
└────────────────────────────────────┘
   item height = calc(100vh - 56px)
```

### 4.7 Wireframe — Profile Reels tab

```
┌────────────────────────────────────┐
│  Organicsmm.pro             ⚙     │
│  avatar  stats  bio …             │
│  [ stories / highlights ]         │
│────────────────────────────────────│
│  ▦ Posts   ▶ Reels  ↻ Reposts  🏷 Tagged │ ← active underline
│────────────────────────────────────│
│  ┌────────┬────────┬────────┐      │
│  │  2:3   │  2:3   │  2:3   │      │
│  ├────────┼────────┼────────┤      │
│  │  2:3   │  2:3   │  2:3   │  ← tap = /reel/:i
│  └────────┴────────┴────────┘    long-press 2s = Edit Reel sheet
└────────────────────────────────────┘
```

### 4.8 Wireframe — comments ও share sheets

```
COMMENTS (qi)                        SHARE (Ji)
┌──────────────────────────┐         ┌──────────────────────────┐
│        ────              │         │        ────              │
│      Comments         ✕  │         │ [ Search               ] │
│  ┌────┐ sarah_j       ♡  │         │  ⬤    ⬤    ⬤    ⬤  →    │
│  │ 👤 │ stunning! 😍 1h  │         │ sarah mike priya alex    │
│  │    │ Reply            │         │ ─────────────────────────│
│  └────┘                  │         │  ⧉    ➤    💬    ⋯       │
│  … ৪টি default comment   │         │ Copy  Share  SMS  More    │
│                          │         │  link  to…               │
│ ──────────────────────── │         └──────────────────────────┘
│ 👤 [Add a comment for … ] │          spring y:100%→0
│                      Post│          (damping 28, stiffness 350)
└──────────────────────────┘
   fixed z-[90], max-h-[70vh]
```

---

## 5. `/reel/:id` — ReelDetailScreen

### 5.1 Component tree

```
Re (default export, ReelDetailScreen-mfQFf46L.js)
├─ useParams → id (index), URLSearchParams: account, media
├─ Yt[account] account registry, main-account check
├─ local reels list (main) + override merge via dy(be)
├── stale merged override effect (window event "reel-insights-updated")
├─ outer motion.div (fixed inset-0 bg-black z-50)
│  ├─ header (absolute, back → /profile, camera button)
│  └─ scroll container (scroll-snap y mandatory)
│     └─ F.map(item => Math.abs(i - D) <= 1 && <Se data isActive isNear onNavigateInsights/>)
│        └─ Se (per-reel card)
│           ├─ video / img + gradient
│           ├─ double-tap heart (AnimatePresence)
│           ├─ right rail (like, comment, repost, send, save, more, music cover)
│           ├─ caption block
│           ├─ divider + bottom row (eye views·View Insights | Boost Reel)
│           ├─ comment pill "Add comment..."
│           ├─ comments sheet qi
│           ├─ share sheet Ji
│           └─ edit dialog (likes/comments/sends/saves/reposts/views)
```

### 5.2 Exact UI `[OBSERVED]`

- Root: `fixed inset-0 bg-black z-50 flex flex-col`, motion `initial{opacity:0} animate{opacity:1} transition{duration:.2}`।
- Header: `absolute top-0 left-0 right-0 z-[60] flex items-center justify-between px-4 pt-10 pb-2 pointer-events-none`; back button `text-white active:opacity-60 p-1 pointer-events-auto` (`ArrowLeft` 24, strokeWidth 2) → `t("/profile")`; camera button একই class কিন্তু **কোনো onClick নেই** `[OBSERVED]`।
- Scroll: `flex-1 overflow-y-auto`, `scrollSnapType:"y mandatory"`, `WebkitOverflowScrolling:"touch"`; item `w-full` height `100vh`, snap।
- Card root: `relative w-full h-full bg-black overflow-hidden`, tap = double-tap like (300 ms window)।
- Video: custom `xe` video component, `absolute inset-0 w-full h-full object-cover`, `loop`, `playsInline`, `preload`, `muted`, `poster`।
- Gradient: `absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none`।
- Double-tap heart: same framer transition, heart 100 `fill-white text-white drop-shadow-2xl`।
- Right rail: `absolute right-5 bottom-[130px] flex flex-col items-center gap-5 z-[5]`:
  - Like `Lt` 30; liked `fill-[#FF3040] text-[#FF3040]`; count `text-[12px] text-white font-semibold`।
  - Comment: custom SVG 30 (speech bubble, `transform:scaleX(-1)`), count।
  - Repost `pe` 30, count শুধু `K>0` হলে।
  - Send `fe` 28, count।
  - Save: custom SVG 30, `path d="M4 2h16v20l-8-5.5L4 22V2z"`, saved হলে `fill:white`।
  - More `de` 24।
  - Music cover: `relative z-0 w-[30px] h-[30px] rounded-[6px] border-[1.5px] border-white/40 overflow-hidden`; `musicIcon` না থাকলে profile avatar।
- Caption block: `absolute bottom-0 left-0 right-0 z-40 isolate px-3`:
  - avatar `h-[28px] w-[28px] rounded-full object-cover border border-white/30 flex-shrink-0 mt-0.5`
  - username `text-[13px] font-semibold text-white leading-tight`
  - music `text-[11px] text-white/70 truncate` + 10px music-note SVG
  - caption `text-[13px] text-white/90 leading-[17px] break-words`, >50 chars হলে slice+`more` (`text-white/50`)
  - divider `border-t-[2px] border-white/25 mt-1`
  - bottom row `flex items-center justify-between pt-4 pb-2 px-4`:
    - eye SVG `width:13 height:11 viewBox:"0 0 120 100"` with `<mask id="eye-mask-${index}">`; text `text-[12px] text-white/90 font-normal` → `4,912 · View Insights`; onClick pause+mute video তারপর `/reel-insights/:i`
    - TrendingUp SVG 13 + `Boost Reel` (`text-[12px] text-white/90 font-normal`), **কোনো onClick নেই**
  - comment area: `bg-black -mx-3 px-3 pb-2.5 pt-3 mt-1.5`; pill `bg-[#262626] rounded-full px-4 py-2.5 flex items-center`; `Add comment...` (`text-[14px] text-white/40`), functional নয়।
- Edit dialog: same as reels feed but labels `likes|comments|sends|saves|reposts|views`; long-press 2s (`2e3`)।
- Persist (`w` callback): main account হলে localStorage reels `ne(X)` আপডেট + `CustomEvent("reel-insights-updated",{detail:{index,updates,scope}})` dispatch, এবং `ue(accountUsername,index,{sourceUsername,...s},sourceId)` (override persist) — console-এ "[ReelDetail] Supabase persist failed" লেখা হলেও বাস্তবে এটি local override `[OBSERVED]`।

### 5.3 Data logic `[OBSERVED]`

- `id` = route param index; `account` query param default `just4abhii`; `media` query param = sourceId।
- `a = G[p] || G.just4abhii || Object.values(G)[0]` (account registry `de`)।
- `c` = main account যদি `p === "just4abhii"` বা account profile === main profile বা username মিলে।
- `S` = local reels list (main হলে), `b` = media index (sourceId match) বা route index।
- account না থাকলে `useNavigate()("/profile")` এবং null।
- Effect: override map (`ge(y)` = `u2`) থেকে account-এর overrides merge করে local reels list আপডেট, `reel-insights-updated` event শুনে।
- `F` = প্রতিটি reel item: `{index, sourceId, thumbnail, videoUrl, videoFallbackUrl, caption, musicTitle, musicIcon, likes, comments, sends: shares, saves, reposts, viewsNum, accountUsername, profileAvatar, profileUsername, isMainAccount}`।
- Initial scroll: `o.scrollTo({top: b*i, behavior:"instant"})`; scroll listener `Math.round(scrollTop/clientHeight)` → `B(f)`।
- Only ±1 card mounted।

### 5.4 Wireframe

```
┌────────────────────────────────────┐
│  ←                            📷   │ ← top-10 pb-2 overlay
│                                    │
│                                    │
│           [ VIDEO 100vh ]          │
│                                    │
│                            ❤ 1.2K │
│                            💬 23  │
│                            ↻      │
│                            ➤ 5    │
│                            🔖 2    │
│                            ⋯     │
│                            ┌──┐   │
│                            │♪ │   │
│                            └──┘   │
│  ┌──┐ just4abhii                  │
│  │👤│ ♪ Sofia Camara • Ingrained…  │
│  └──┘ caption text… more          │
│  ──────────────────────────────    │
│  👁 4,912 · View Insights    📈 Boost Reel │
│  ┌──────────────────────────────┐  │
│  │ Add comment...               │  │ ← #262626 pill
│  └──────────────────────────────┘  │
└────────────────────────────────────┘
```

---

## 6. `/reel-insights/:id` — ReelInsightsScreen (`Oa`)

### 6.1 State machine ও lifecycle

`Oa` (`ReelInsightsScreen-ImgSize07.js:696`) `[OBSERVED]`:

1. **Staged loading** (`:699–707`): `W` state = `0`; 450 ms পরে `1`; 1400 ms পরে `2`। `W<1` → metric counts shimmer; `W<2` → summary card shimmer। `id` বদলালে reset।
2. **Query params** (`:708–712`): `?account=` (default `just4abhii`), `?media=` (sourceId)।
3. **Account resolve**: `G = Yt[A] || Yt.just4abhii || Object.values(Yt)[0]`।
4. **isMain** (`:713–717`): `A === "just4abhii" || G?.profile === hs || A.toLowerCase() === (hs.username||"").toLowerCase()` (hs = main profile `re`; `index-ImgSize07.js@238749` → username `"Organicsmm.pro"`)।
5. `C = oa(A,R)` = override scope (`ly`: main হলে `just4abhii:${username.slice(0,18)}`, নাহলে username)।
6. `P = la(username)` = localStorage scope (`d2` = `es`: `k${key}_a${username}`)।
7. `w = R ? ht() : null` = local reels list (main account হলে)।
8. `x` = index: `media` param থাকলে `w.findIndex(sourceId)`; else route id।
9. `b` = initial override (`ca(C,x,ae)`), `S = G.posts[x]`, `ye` = reel data, `c = da(ye,b)` = merged।
10. **Edit mode `d`** (default false)। Triggers: header title tap, TrendingUp button, 900 ms long-press on `#insights-main` (`:1410–1449`)। বন্ধ: `Done` button। Long-press target ignore করে `button`, `input`, `[data-no-longpress]`; scroll/touchmove cancel।
11. **Auto-save** (`:1397–1407`): প্রথম render skip; এরপর যেকোনো state change-এ 350 ms debounce → `Dt()` (localStorage reels persist) + `k()` (override persist)। Back arrow-ও `Dt(); k()` করে।
12. `ta` spinner branch (`:1450–1485`) — `Da` setter কখনো call হয় না, তাই কার্যত dead `[OBSERVED]`।
13. `console.log("[Insights] isMain:", R, "postIndex:", x, ...)` (`:742`)।

### 6.2 Header

`:1490–1552` `[OBSERVED]`:
- container `sticky top-0 z-40 flex items-center justify-between px-4 py-3.5 bg-background`
- left `flex items-center gap-5`: back button `text-foreground` (ArrowLeft 22, strokeWidth 1.8) → `history.length>1 ? navigate(-1) : navigate("/profile")`; `h1` `text-[17px] font-semibold text-foreground` → `Reel insights`
- right `flex items-center gap-3`:
  - edit button `p-1 text-foreground active:opacity-60` (`EllipsisVertical` নয় — `_t` = TrendingUp 22), `aria-label="Enable edit mode"`; edit mode-এ `hidden`
  - edit mode-এ `Done` button `text-[14px] font-bold text-[hsl(var(--ig-blue))] leading-none`; নাহলে `⋯` (`xa` = EllipsisVertical 21) `p-1 text-foreground active:opacity-60` → more sheet

### 6.3 Thumbnail

`:1553–1592`: wrapper `flex flex-col items-center pt-2 pb-3 px-4`; label `w-[120px] rounded-lg overflow-hidden shadow-md relative block`; edit mode-এ `cursor-pointer active:opacity-60` + hidden `input[type=file accept=image/*]`। ভিতরে `img` (`w-full aspect-[9/16] object-cover`) বা `video` (muted/playsInline/autoPlay/loop/preload auto) বা empty `div`। Edit mode-এ overlay `absolute inset-0 bg-black/20 flex items-center justify-center` + camera icon `Pe` 24 `text-white drop-shadow-lg`। Upload `Ae(file)` → `/api/upload-media`, toast `Uploading thumbnail...` → `Thumbnail updated!`।

### 6.4 Metrics row

`:1593–1685`: `flex justify-around px-4 py-4`; ৫টি: Likes (`gs` heart), Comments (`fs`, `-scale-x-100`), Reposts (`vs`), Shares (`bs`), Saves (`ys`); icon 22, strokeWidth 2.2, `text-foreground`; value container `relative flex h-4 min-w-7 items-center justify-center`; loading `W<1` → `insights-loading-surface absolute h-4 w-7 rounded-[4px]`; value `insights-value-reveal text-[13px] font-medium leading-4 text-foreground` + `W<1 && "opacity-0"`; formatted via `Ze`। Edit mode-এ tap → h({label,value,onSave})।

### 6.5 Tabs

`:1686–1714`: container `sticky top-[50px] z-30 bg-background`; inner `flex border-b border-border`; ৩টি `Overview`, `Engagement`, `Audience`; button `flex-1 py-3 text-[14px] font-medium text-center transition-colors relative`; active `text-foreground` নাহলে `text-muted-foreground`; active underline `absolute bottom-0 left-1/2 -translate-x-1/2 h-[2px] w-[97px] bg-foreground`।

### 6.6 Overview tab

`:1715–2756` `[OBSERVED]`:

**Summary** (`px-4 pt-8 pb-10`): title row `flex items-center gap-2 mb-9`, `h2 text-[16px] font-bold` `Summary` + Info icon 14 muted। 2×2 grid `grid grid-cols-2 gap-3`, card `insights-summary-card relative min-h-[85px] overflow-hidden rounded-xl p-4` (+ edit mode `cursor-pointer active:opacity-60`); shimmer `W<2` → `insights-loading-surface absolute inset-0`; label `text-[12px] text-muted-foreground block mb-1`, value `text-[20px] font-bold text-foreground`। কার্ড: `Views` (`Ze(views)`), `Viewers` (`Ze(accountsReached)`), `Average watch time` (string), `Follows`।

**Views over time** (`px-4 pb-2`): title `text-[16px] font-bold` + Info 14। `Gs` (graph visibility) true হলে:
- filter pills (`flex gap-2 mb-[60px]`): `All`, `Followers`, `Non-followers`; class `px-4 py-1.5 rounded-full text-[13px] font-semibold border transition-colors`, active `bg-secondary text-foreground border-transparent`, inactive `bg-transparent text-foreground border-border`।
- `re` (uploaded image) থাকলে `SizedInsightImage`; নাহলে Recharts (spec §6.10) + legend (`flex items-center gap-5 mt-2 px-1`): dot `w-2 h-2 rounded-full bg-[#E040FB]` + `This reel`; dot `bg-muted-foreground` + `Your typical reel`; text `text-[12px] text-foreground`।
- Edit mode-এ `Remove Image` (`text-[11px] font-bold text-red-500`) + `Upload Image` label (`text-[11px] text-[hsl(var(--ig-blue))] font-bold flex items-center gap-1 cursor-pointer active:opacity-60`, camera 12)।

**What impacts your views** (`px-4 pt-[42px] pb-2`): title `text-[16px] font-bold` + Info; subtitle `text-[12px] text-muted-foreground mb-3` → `Rates are listed in order of importance to reach.`; rows `flex items-center justify-between py-2.5` (edit mode `cursor-pointer active:opacity-60`):
- icon circle `w-9 h-9 rounded-full bg-[#EEF0F2] dark:bg-[#1C1C1E] flex items-center justify-center`, icon 20 strokeWidth 2.2
- label `text-[15px] text-foreground`
- right `flex min-w-[52px] flex-col items-end leading-tight`: pct `text-[15px] font-bold text-foreground` (`a.toFixed(1)` + `%`), comparison `text-[12px] font-normal text-muted-foreground` (`Lower`/`Higher`)
- rows: `Skip rate` (Clock), `Share rate` (share icon, `Lower`), `Like rate` (heart, `Higher`), `Save rate` (bookmark, `Lower`), `Repost rate` (repost, `Higher`), `Comment rate` (comment, `Lower`)।

**How long people watched your reel** (`px-4 py-4`): title `text-[16px] font-bold` + Info; centered mini player `relative w-[100px] h-[178px] rounded-[18px] overflow-hidden bg-black shadow-lg` (video/img + `absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-transparent` + play polygon `28×28` white); retention graph `h-[124px]` (spec §6.10)।
**Top sources of views** (`px-4 py-5`): title `mb-12`; শুধু প্রথম ৪টি source render হয় (`_s = ze.slice(0,4)`, `:1160`); rows `space-y-4`: name `text-[15px] font-medium text-foreground block mb-1.5 select-none` (edit mode `cursor-pointer active:bg-secondary/20 rounded px-1 -ml-1`); bar track `flex-1 h-[10px] rounded-full ig-bar-track overflow-hidden` + fill `h-full ig-bar-gradient` width `${pct}%`; pct `text-[15px] font-semibold ... min-w-[52px] text-right leading-none`।
**Ad** (`px-4 pt-4 pb-5`): `h3 text-[16px] font-bold text-foreground mb-3` `Ad`; button `w-full flex items-center justify-between py-2` (onClick empty); left TrendingUp 22 + `Boost this Reel` (`text-[15px]`), right ChevronRight 20 muted।

### 6.7 Engagement tab

`:2757–3226` `[OBSERVED]`:
- **Actions after viewing** (`px-4 pt-5 pb-3`): title `text-[16px] font-bold` + Info; rows `space-y-3` `flex items-center justify-between`: `Profile visits` (`Ze(He)`), `Follows` (`Ze(Rt)`)। Edit mode-এ tap → edit sheet।
- **Interactions** (`px-4 pt-4 pb-3`): title + Info; rows `space-y-3`: `Likes`, `Comments`, `Reposts`, `Shares`, `Saves` (`Ze`)।
- **When people liked your reel** (`px-4 pt-4 pb-6`): title + Info; mini player (same 100×178); engagement Recharts `h-[180px]`।
- প্রতিটি section-এ edit mode-এ `Remove Image` / `Upload Image` controls (image থাকলে)।

### 6.8 Audience tab

`:3227–3573` `[OBSERVED]`:
- **Who viewed your reel** (`px-4 py-5`): title + Info; rows `space-y-3`:
  - `Followers`: label `text-[14px] text-foreground block mb-1.5`; track `flex-1 h-[8px] rounded-full ig-bar-track overflow-hidden`; fill `h-full ig-bar-gradient` width `${followerPct}%`; value `text-[14px] ... w-[42px] text-right` → `toFixed(1)`+`%`।
  - `Non-followers`: fill inline `background:"linear-gradient(90deg, #7B2BFF 0%, #8B3DFF 100%)"`, width `100 - followerPct`।
- divider `h-[1px] bg-border mx-4`।
- **Audience details** (`px-4 py-5`): title + Info; pill tabs `Age`, `Country`, `Gender` (`px-5 py-2 rounded-full text-[14px] font-medium border transition-colors`); each row: label `text-[13px] text-foreground mb-1`, track `h-[8px] ig-bar-track`, fill `ig-bar-gradient`, pct `text-[14px] ... min-w-[48px] text-right` (`t.pct % 1 === 0 ? "${pct}%" : pct.toFixed(1)+"%"`)।
- Gender rows: `Men` = `genderMale`, `Women` = `100 - genderMale` (শুধু Men editable)।

### 6.9 Edit mode ও value editor

- Edit mode-এ সব editable value-এ tap → `h({label, value, isText?, onSave})` → bottom sheet `E` (`:3574–3645`):
  - `fixed inset-0 z-[90] bg-black/50 flex items-end justify-center`, click → `h(null)`
  - panel `w-full max-w-[420px] max-h-[85vh] overflow-y-auto rounded-t-2xl bg-background p-5 pb-8 animate-in slide-in-from-bottom`
  - title `text-base font-bold text-foreground text-center mb-4` = `E.label`
  - input `w-full bg-secondary rounded-lg px-4 py-2.5 text-[16px] text-foreground text-center outline-none`, `autoFocus`; `inputMode` = `text` যদি `isText` বা label-এ `Date`/`time` থাকে।
  - `Done` button `w-full mt-3 py-2.5 rounded-lg bg-[hsl(var(--ig-blue))] text-white text-[14px] font-semibold`
  - non-text input parse: comma stripped; regex `/^(-?\d*\.?\d+)\s*([kmbt])?$/i`; `k/m/b/t` multiplier; clamp `Math.max(0, a)`; onSave(value, rawString)।

### 6.10 Charts (Recharts) — exact specs

**Views over time** (`:1886–1996`) `[OBSERVED]`:
- Container: `h-[180px] -ml-2 relative [&_.recharts-wrapper]:pointer-events-none`; full-cover `button` `absolute inset-0 z-10 cursor-pointer touch-manipulation bg-transparent active:bg-secondary/10` `aria-label="Customize views over time graph"`, onClick → edit mode + graph editor।
- `ResponsiveContainer` (`Jt`) `width:"100%" height:"100%"` → `LineChart` (`Xt`) `data: i`, margin `{top:14,right:26,left:0,bottom:0}`।
- `XAxis` (`Kt`): `dataKey:"day"`, `fontSize:11`, `tickLine:false`, `axisLine:false`, `interval:0`, `padding:{left:2,right:2}`, `tick:{fill:"hsl(var(--muted-foreground))"}`।
- `YAxis` (`Ht`): `fontSize:11`, `tickLine:false`, `axisLine:false`, `width:42`, `domain:[0,2]`, `ticks:[0,1,2]`, `interval:0`, `tickFormatter:j`, `tick:{fill:"hsl(var(--muted-foreground))"}`।
  - `j(p)` = `p===0 ? "0" : p===1 ? (pe?.trim() || u(s)) : (he?.trim() || u(t))`, যেখানে `u` = `Math.round(p).toLocaleString("en-US")`, `s` = clamp(yCenter), `t` = max(1,yTop)।
- ৩টি `ReferenceLine` (`Qe`) `y:0/1/2`, `stroke:"hsl(var(--border))"`, `strokeOpacity:0.5`।
- `Line typical`: `type:"monotone"`, `dataKey:"typical"`, `stroke:"hsl(var(--muted-foreground))"`, `strokeWidth:2.5`, `strokeDasharray:"6 6"`, `dot:false`।
- `Line thisReel`: `type:"monotone"`, `dataKey:"thisReel"`, `stroke:"#E040FB"`, `strokeWidth:3`, `dot:false`।
- Data transform: `a(p)` piecewise normalize with center `s` and top `t` (same formula as graph editor); `thisReel`/`typical` → 0..2 normalized। `Qs` = `All` হলে raw; `Followers` হলে × followerPct/100; `Non-followers` হলে × (100-followerPct)/100।
- Edit-mode Y overlays: top `absolute z-20 left-0 top-[6px] w-[42px] h-[26px] bg-[hsl(var(--ig-blue))]/15 rounded`, middle `left-0 top-1/2 -translate-y-1/2` same size।

**Retention graph** (`:2409–2458`):
- `h-[124px] relative [&_.recharts-wrapper]:pointer-events-none`; `CartesianGrid` (`ga`) `horizontal:true vertical:false stroke:"hsl(var(--border))" strokeOpacity:0.3`।
- `XAxis dataKey:"t" fontSize:10`; `YAxis fontSize:10 width:46 domain:[0,ge] ticks:[0,Le,ge] tickFormatter: t===0 ? "0" : `${t}%``।
- `Line type:"linear" dataKey:"pct" stroke:"#E040FB" strokeWidth:5 dot:false`।

**Engagement graph** (`:3116–3176`):
- `h-[180px]`; XAxis `t`; YAxis `domain:[0,2] ticks:[0,1,2]`, tickFormatter `0%`, mid%, top%।
- ৩টি ReferenceLine opacity 0.3; `Line type:"linear" dataKey:"pct" stroke:"#E040FB" strokeWidth:3 dot:false`।
- Edit-mode overlay buttons top `top-0` ও `top-[66px]`, `w-[46px] h-[24px]`।

**InsightsScreen overview graph** (custom SVG, `InsightsScreen-CeOp1nwm.js` formatted):
- `viewBox "0 0 320 150"`, `preserveAspectRatio:"none"`, class `block w-full min-w-0 h-[150px]`; path stroke `#D500F9` (`q`), width 2.5, `vectorEffect:"non-scaling-stroke"`; ৩টি horizontal line `hsl(var(--border))` 0.6; Y max = parsed top label বা `maxOverride` বা data max।
- follower graph: `viewBox "0 0 320 116"`, stroke `#D500F9` width 3।
- Non-follower bar color `#F583F0` (`ee`)।

### 6.11 More sheet (`Ms`, `:3729–3835`)

`fixed inset-0 z-50 flex items-end justify-center bg-black/40`; backdrop `absolute inset-0` click → close; panel `w-full bg-background rounded-t-3xl shadow-lg pb-10 mt-auto z-10 relative`, inline `style={{animation:"slide-up 0.2s ease-out"}}`, সাথে `<style>` tag-এ `@keyframes slide-up { from { transform: translateY(100%); } to { transform: translateY(0); } }`; handle `w-10 h-1 rounded-full bg-border`; দুটি button `w-full flex items-center justify-between px-4 py-4 rounded-2xl bg-secondary/50 active:bg-secondary/70 transition-colors` → `Boost this reel` (TrendingUp 22) ও `View on Edits` (custom rect icon 22), প্রতিটির ডানে ChevronRight 20 muted।

### 6.12 ReelInsightsScreen-এর fallback ডেটা (exact)

| field | fallback |
|---|---|
| comments / shares / saves / reposts | `11 / 2 / 8 / 0` |
| followerViewsPct | `36` |
| genderMale | `56` |
| viewRatePast3Sec | `42` |
| watchTime / avgWatchTime | `"1h 3m 53s"` / `"6 sec"` |
| skipRate / typicalSkipRate | `28.2 / 54.7` |
| graphStartDate / displayDate / duration | `"23 Jan"` / `"5 February"` / `"0:10"` |
| typicalViewRate | `41.1` |
| accountsReached | `567` |
| countries (`ws`) | India 54.1, Iran 19.9, Uzbekistan 5.7, Türkiye 2.6, Kazakhstan 1.6 |
| ageGroups (`Ns`) | 13-17 32.3, 18-24 35.9, 25-34 20.2, 35-44 7.1, 45-54 2.3, 55-64 0.8, 65+ 1.4 |
| sources | Feed 63.4, Reels tab 11.1, Stories 10.6, Explore 7.4 |
| retentionCurve | `[{t:"0:00",pct:100},{t:"",pct:68},{t:"0:12",pct:42},{t:"",pct:2},{t:"0:19",pct:2}]` |
| engagementCurve | `[{t:"0:00",pct:68},{t:"",pct:0},{t:"",pct:18},{t:"",pct:0},{t:"0:30",pct:0}]` |
| typicalRetentionCurve | `[{t:"0:00",pct:100},{t:"",pct:55},{t:"",pct:32},{t:"",pct:15},{t:"0:19",pct:8}]` |
| audienceText | `"Audience demographics, such as top locations, age ranges and gender, are not available because fewer than 100 accounts interacted with your content during the selected time period."` |

### 6.13 Wireframe — Reel insights (Overview)

```
┌──────────────────────────────────────┐
│ ←   Reel insights          ↗   ⋯     │ ← sticky header
│                                      │
│           ┌──────────┐               │
│           │ 9:16     │  thumb 120px  │
│           │ thumb    │               │
│           └──────────┘               │
│    ❤ 45K   💬 1.2K  ↻ 3  ➤ 8  🔖 2   │ ← metrics row
├──────────────────────────────────────┤
│ Overview │ Engagement │  Audience     │ ← sticky top-[50px]
│ ─────────                             │
│ Summary ⓘ                            │
│ ┌─────────────┐ ┌─────────────┐      │
│ │ Views       │ │ Viewers     │      │
│ │ 4,912       │ │ 567         │      │
│ └─────────────┘ └─────────────┘      │
│ ┌─────────────┐ ┌─────────────┐      │
│ │ Average     │ │ Follows     │      │
│ │ watch time  │ │ 0           │      │
│ │ 6 sec       │ │             │      │
│ └─────────────┘ └─────────────┘      │
│                                      │
│ Views over time ⓘ                    │
│ [All] [Followers] [Non-followers]     │
│ ┌──────────────────────────────────┐ │
│ │ 2.5K ─────────────────────────── │ │
│ │ 1.3K ─────────────────────────── │ │
│ │    0 ─────────────────────────── │ │
│ │    23 Jan      4 Feb     14 Feb  │ │
│ └──────────────────────────────────┘ │
│ ● This reel   ● Your typical reel    │
│                                      │
│ What impacts your views ⓘ            │
│ Rates are listed in order of…        │
│ ⭕ Skip rate              28.2% Lower│
│ ⭕ Share rate              2.4% Lower│
│ ⭕ Like rate              12.1% Higher│
│ ⭕ Save rate               1.8% Lower│
│ ⭕ Repost rate             0.4% Higher│
│ ⭕ Comment rate            0.9% Lower│
│                                      │
│ How long people watched your reel ⓘ  │
│          ┌────────┐                  │
│          │ 100×178│                  │
│          └────────┘                  │
│ ┌──────────────────────────────────┐ │
│ │ retention graph (124px)          │ │
│ └──────────────────────────────────┘ │
│                                      │
│ Top sources of views ⓘ               │
│ Feed                                 │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░        63.4% │
│ Reels tab                            │
│ ▓▓▓░░░░░░░░░░░░░░░░░░░░        11.1% │
│                                      │
│ Ad                                   │
│ ↗ Boost this Reel                 ›  │
└──────────────────────────────────────┘
```

### 6.14 Wireframe — Engagement / Audience

```
ENGAGEMENT                          AUDIENCE
┌────────────────────────┐          ┌────────────────────────┐
│ Actions after viewing ⓘ│          │ Who viewed your reel ⓘ │
│ Profile visits     123 │          │ Followers              │
│ Follows            4   │          │ ▓▓▓▓▓░░░░░░░░░░░░ 36.0%│
│                        │          │ Non-followers          │
│ Interactions ⓘ         │          │ ▓▓▓▓▓▓▓▓▓▓░░░░░░ 64.0%│
│ Likes            120   │          │ ─────────────────────  │
│ Comments         11    │          │ Audience details ⓘ     │
│ Reposts          3     │          │ [Age] [Country] [Gender]│
│ Shares           8     │          │ 13-17                  │
│ Saves            2     │          │ ▓▓▓▓▓▓▓░░░░░░░░░ 32.3% │
│                        │          │ 18-24                  │
│ When people liked ⓘ    │          │ ▓▓▓▓▓▓▓▓░░░░░░░ 35.9%  │
│       ┌────────┐       │          │ …                      │
│       │100×178 │       │          └────────────────────────┘
│       └────────┘       │
│ ┌────────────────────┐ │
│ │ engagement 180px   │ │
│ └────────────────────┘ │
└────────────────────────┘
```

---

## 7. INSIGHT EDITOR (বিস্তারিত)

### 7.1 Edit Reel sheet — `Pw` (`index-ImgSize07.js@404815–420336`)

**কোথা থেকে খোলে:** profile-এর reels grid tile-এ 2s long-press (`Mn`, `@427181`; `Pw` render `@450866`)। props: `{open, onClose, reel, reelIndex, onSave, onDelete}`; `onDelete` শুধু main account হলে (`Xe ? Rr : void 0`); reel না থাকলে `return null`।

**Shell:** Radix Sheet (`bw`/`ph`): overlay `fixed inset-0 z-50 bg-black/80 data-[state=open]:animate-in data-[state=open]:fade-in-0`; content `side:"bottom"`, `className:"h-[85vh] overflow-y-auto rounded-t-2xl bg-background"`, base sheet class `fixed z-50 gap-4 bg-background p-6 shadow-lg transition ease-in-out data-[state=open]:animate-in data-[state=open]:duration-500 ...`। `onOpenAutoFocus` prevented। Keyboard-এর জন্য `meta[name=viewport]`-এ `interactive-widget=resizes-content` যোগ, `visualViewport` resize-এ sheet height `D.height*.85` px (maxHeight `D.height`)।

**Header (sticky):** `flex items-center justify-between px-1 pb-2 border-b border-border sticky top-0 bg-background z-10`
- বাম: `Cancel` button `text-foreground text-sm` → `onClose`
- মাঝ: `SheetHeader` `flex-1 text-center` + `SheetTitle` `text-[16px] font-bold` → `Edit Reel #${n+1}`
- ডান: `Done` button `text-sm font-bold`; enabled হলে `text-[hsl(var(--ig-blue))]`, disabled হলে `text-muted-foreground`; label `f||m ? "Uploading..." : g ? "Saving..." : "Done"`; onClick `I()` = save।

**Save flow `I`:** `onSave(n, C)` call; `C = {...reel}`; `genderFemale = 100 - genderMale`; musicTitle/musicIcon/caption copy; streamable video-এর thumbnail fallback `https://cdn-cf-east.streamable.com/image/<id>.jpg`; console log `[ReelEdit] Saving reel ...`। ব্যর্থ হলে `Se.error("Changes could not be saved. Please free some device storage and try again.")`।
`onOpenChange` false হলে (overlay/ESC/close) এবং uploading/saving না হলে auto `I()`। `Cancel` সরাসরি `onClose` ডাকে (তাই Cancel-এ save হয় না) `[INFERRED]` Radix controlled semantics থেকে।

**Body:** `div.pb-8.space-y-1` (sheet-এর `p-6` padding এর ভিতরে)। প্রতিটি section heading `Ie`: `text-[14px] font-bold text-foreground mt-4 mb-2 uppercase tracking-wide`।

Section-by-section `[OBSERVED]`:

| # | heading | content |
|---|---|---|
| 1 | `Caption` | `textarea` `w-full rounded-md px-3 py-2 text-[13px] bg-secondary border border-border resize-none focus:outline-none focus:ring-2 focus:ring-ring`, rows 3, placeholder `Enter caption...` |
| 2 | `Music` | `Input` placeholder `e.g. Sofia Camara • Ingrained (DN...`; title থাকলে `Music Cover Art` label (`text-[12px] text-muted-foreground`), 40×40 cover preview (`relative w-10 h-10 rounded-md overflow-hidden border border-border`), remove `×` button `absolute top-0 right-0 bg-black/60 rounded-full p-0.5`; hidden file input (max 5MB, alert `Image must be under 5MB`); `Upload Music Cover` Button (`variant outline size sm gap-2 text-[13px]`) + `Upload` icon 16; URL input placeholder `Or paste music cover URL here...` |
| 3 | `Video` | preview `relative w-full rounded-md overflow-hidden border border-border bg-black` + video `w-full aspect-[9/16] object-cover` muted playsInline preload metadata + remove `×`; hidden file input video/* (max 100MB, alert `Video must be under 100MB`); `Upload Video from Gallery` Button (spinner `_s animate-spin` + `Uploading... N%`); URL input `Or paste video URL here...` |
| 4 | `Duration` | `Input` placeholder `0:10` |
| 5 | `Thumbnail` | preview `relative w-20 h-28 rounded-md overflow-hidden border border-border` + remove; hidden file (max 10MB, alert `Image must be under 10MB`); `Upload Thumbnail` Button; URL input `Or paste URL here...` |
| 6 | `Engagement` | `st` rows: `Views`, `Likes`, `Comments`, `Shares`, `Reposts` (`x.reposts||0`), `Saves` |
| 7 | `Watch Time` | `Total Watch Time` (`type:"text"`), `Avg Watch Time` (`type:"text"`) |
| 8 | `Views Split` | `Followers %` editable; `Non-followers %` computed read-only `100-x.followerViewsPct` (`text-[13px] text-muted-foreground w-[120px] text-right`) |
| 9 | `View Rate Past 3 Sec` | `Rate %` |
| 10 | `Sources` | rows `flex items-center gap-2 py-1`: name input `flex-1 h-8 text-[13px] bg-secondary border-border` placeholder `Source name`; pct number input `w-[80px] ... text-right`; `%` `text-[12px] text-muted-foreground` |
| 11 | `Accounts Reached` | `Reached` |
| 12 | `Gender` | `Male %` (clamped 0–100; female auto `100-C`); `Female %` read-only |
| 13 | `Countries` | name + pct + `%` rows (placeholder `Country`) |
| 14 | `Age Groups` | range + pct + `%` rows (placeholder `Age range`) |
| 15 | `Profile Activity` | `Follows` |
| 16 | `Graph Start Date` | `Input type=text` placeholder `23 Jan`, value `graphStartDate || viewsOverTime[0].day || "23 Jan"`, class `h-8 text-[13px] bg-secondary border-border` |
| 17 | `Graph Visibility` | row `flex items-center justify-between py-2`: `Show Graph` (`text-[13px] text-foreground`) + toggle button `w-[44px] h-[24px] rounded-full transition-colors ${k ? "bg-[hsl(var(--ig-blue))]" : "bg-muted"}`; knob `w-[20px] h-[20px] rounded-full bg-white shadow transition-transform mx-[2px] ${k ? "translate-x-[20px]" : "translate-x-0"}`; helper `text-[11px] text-muted-foreground -mt-1 mb-2` → `Toggle off only on this device` |
| 18 | `Views Over Time (5 Points)` | `viewsOverTime.map` rows `flex items-center gap-2 py-1`: day input `w-[80px] h-8 ...` placeholder `Label`; thisReel number input `flex-1 ... text-right` placeholder `This Reel`; typical number input `w-[70px] ... text-right` placeholder `Typical` |
| 19 | `Y-Axis Lines` | `Center` label `text-[12px] text-muted-foreground w-[80px]` + `oc` (placeholder `500 or 500k`); `Top` + `oc` (placeholder `1000 or 1m`) |
| 20 | `Draw Graph` | `<Cw open:true inline:true initialData:viewsOverTime maxViews:views onSave: update viewsOverTime onClose: noop/>` |
| 21 | — | `Save Changes` Button `w-full mt-6 bg-[#0095f6] hover:bg-[#0081d6] text-white font-semibold` |
| 22 | — | `Delete Reel` Button (`variant ghost`) `w-full mt-2 text-destructive hover:text-destructive hover:bg-destructive/10 font-semibold`, শুধু `onDelete` থাকলে; onClick `onDelete(index); onClose()` |

`st` row (`@404464`): `flex items-center justify-between gap-3 py-1.5`; label `text-[13px] text-foreground flex-shrink-0`; input `w-[120px] h-8 text-[13px] bg-secondary border-border text-right`।
`oc` (`@404045`): `Input type=text inputMode=text` class `flex-1 h-8 text-[13px] bg-secondary border-border text-right`; `ic` parser (`@403744`) regex `/^(-?\d*\.?\d+)\s*([kmbt])?$/i`, `k/m/b/t` = 1e3/1e6/1e9/1e12, commas removed; onChange-এ parse হলে commit, onBlur-এও commit; value prop বদলালে sync।

### 7.2 Wireframe — Edit Reel sheet (`Pw`)

```
┌────────────────────────────────────────┐
│ Cancel        Edit Reel #3        Done  │ ← sticky, border-b
├────────────────────────────────────────┤
│ CAPTION                                │
│ ┌────────────────────────────────────┐ │
│ │ Enter caption...                   │ │
│ └────────────────────────────────────┘ │
│ MUSIC                                  │
│ [ e.g. Sofia Camara • Ingrained (DN… ]  │
│ Music Cover Art                        │
│ ┌──┐×                                  │
│ │🎵│                                   │
│ └──┘                                   │
│ [ ⬆ Upload Music Cover ]               │
│ [ Or paste music cover URL here...   ]  │
│ VIDEO                                  │
│ ┌────────────────────────────────────┐ │
│ │        video 9:16 preview      ×   │ │
│ └────────────────────────────────────┘ │
│ [ ⬆ Upload Video from Gallery ]        │
│ [ Or paste video URL here...        ]  │
│ DURATION                               │
│ [ 0:10                              ]  │
│ THUMBNAIL                              │
│ ┌────┐×                                │
│ │    │  [ ⬆ Upload Thumbnail ]        │
│ └────┘  [ Or paste URL here...      ]  │
│ ENGAGEMENT                             │
│ Views               [ 12345        ]    │
│ Likes               [ 120          ]    │
│ Comments            [ 11           ]    │
│ Shares              [ 8            ]    │
│ Reposts             [ 3            ]    │
│ Saves               [ 2            ]    │
│ WATCH TIME                             │
│ Total Watch Time    [ 1h 3m 53s    ]    │
│ Avg Watch Time      [ 6 sec        ]    │
│ VIEWS SPLIT                            │
│ Followers %         [ 36           ]    │
│ Non-followers %              64%       │
│ VIEW RATE PAST 3 SEC                   │
│ Rate %              [ 42           ]    │
│ SOURCES                                │
│ [ Feed       ] [ 63.4 ] %               │
│ [ Reels tab  ] [ 11.1 ] %               │
│ ACCOUNTS REACHED                       │
│ Reached             [ 567          ]    │
│ GENDER                                 │
│ Male %              [ 56           ]    │
│ Female %                     44%       │
│ COUNTRIES                              │
│ [ India       ] [ 54.1 ] %              │
│ …                                      │
│ AGE GROUPS                             │
│ [ 13-17       ] [ 32.3 ] %              │
│ …                                      │
│ PROFILE ACTIVITY                       │
│ Follows             [ 0            ]    │
│ GRAPH START DATE                       │
│ [ 23 Jan                            ]  │
│ GRAPH VISIBILITY                       │
│ Show Graph                    [ ●──]   │
│ Toggle off only on this device          │
│ VIEWS OVER TIME (5 POINTS)             │
│ [23 Jan] [ 2500  ] [ 1400   ]           │
│ [4 Feb ] [ 900   ] [ 700    ]           │
│ [14 Feb] [ 400   ] [ 350    ]           │
│ Y-AXIS LINES                           │
│ Center   [ 500 or 500k ]                │
│ Top      [ 1000 or 1m  ]                │
│ DRAW GRAPH                             │
│ ┌ Edit Graph   [Draw ●]        ✕ ────┐  │
│ │ … graph editor inline …           │  │
│ └───────────────────────────────────┘  │
│ ┌────────────────────────────────────┐ │
│ │           Save Changes             │ │
│ └────────────────────────────────────┘ │
│           Delete Reel                  │
└────────────────────────────────────────┘
        height 85vh, sheet p-6, scrollable
```

### 7.3 Views graph editor — `Cw` (`index-ImgSize07.js@395167–403396`; export alias `G`)

**Props:** `{open, onClose, onSave, initialData, maxViews, midViews, inline=false, onDatesChange, controlledDates}`।

**Geometry constants (`@394989`):** `Qn=320` (viewBox width), `Zn=200` (height), `bs=40` (left margin), `vh=12` (right margin), `er=14` (top), `kw=30` (bottom), `ia = Qn-bs-vh = 268`, `nn = Zn-er-kw = 156`। (ReelInsights-এর local `va`-তে `et=42`, তাই `qt=266` — সামান্য ভিন্ন version।)

**State ও logic:**
- `c` = ৩টি date label: `initialData[0].day || "23 Jan"`, middle `|| "4 Feb"`, last `|| "14 Feb"`; `f = controlledDates || c`।
- `p(V)` date বদলালে `h(V); onDatesChange?.(V)`।
- `m = Math.max(1, maxViews || 1)`; `v = clamp(midViews ?? m/2, 0, m)`।
- `g(value)` piecewise normalize: `value<=v ? value/v : 1+(value-v)/(m-v)`; তারপর `Math.min(1, .../2)` → 0..1।
- `y(norm)` inverse।
- `S("thisReel"/"typical")` = initialData → `[{x: i/(len-1), y: g(value)}]`, non-finite বাদ।
- `[b,T]` = thisReel points; `[k,x]` = typical points; `[N,I]` = active line `"reel" | "typical"`; `[j,C]` = Draw toggle; `[D,O]` = saving।
- **Pointer events:** `onMouseDown/Move/Up/Leave` + `onTouchStart/Move/End` (React synthetic; actual Pointer Events নয়)।
  - `G(event)` = client coords → viewBox 320×200 coordinate (rect scale)।
  - `ue` (down): Draw off হলে কিছুই নয়; `preventDefault`; নতুন stroke শুরু `_.current=[{x,y}]`, `F.current=true`। 600 ms-এর মধ্যে mouse event এলে ignore (`J(V) = "touches" in V ? false : Date.now()-W.current < 600` — touch-এর duplicate mouse event দমন)।
  - `R` (move): stroke চললে point যোগ; `>2` হলে sort করে active line-এ 25 point-এ resample (`Ce(points, 25)`)।
  - `K` (up/leave): stroke-এ `>2` হলে sort+25 resample; ১টি হলে active line-এ append+sort; তারপর reset।
- **Save `ce()`:** প্রতিটি line-কে x-domain-এ 25 point-এ linear interpolate (domain-এর বাইরে `null`); `day` label শুধু index `0`, `12`, `24`-এ (`f[0], f[1], f[2]`); `onSave(Me)`; `false` না ফেরালে `onClose()`।
- `q` = active line points; `Clear` → `q([])`।

**Render (inline `ve`):**
- Header `flex items-center justify-between ${inline ? "pt-3 pb-2" : "px-4 pt-4 pb-2"}`: Pencil 14 muted + `Edit Graph` (`text-[13px] font-semibold`) + Draw pill (`text-[9px] font-medium px-1.5 py-0.5 rounded-full border border-border text-muted-foreground` → `Draw`); right: `Draw` label 11px + switch (`w-8 h-[18px] rounded-full transition-colors relative`, on `bg-foreground` off `bg-secondary`; knob `absolute top-[2px] w-[14px] h-[14px] rounded-full ... on: bg-background translate-x-[16px], off: bg-muted-foreground translate-x-[2px]`) + X close 16।
- Hint `text-[10px] text-muted-foreground mb-2`: Draw on → `Draw the curve freely with one continuous swipe`; off → `Turn on Draw, then swipe across the graph to customize it`।
- ৩টি date input `flex gap-1.5 mb-2`, each `flex-1`, input `w-full bg-secondary rounded-lg px-2 py-1 text-[11px] text-foreground outline-none text-center` placeholder `23 Jan`।
- Line selector `flex gap-1.5 mb-2`: `This reel` button (`flex-1 py-1.5 rounded-lg text-[12px] font-semibold border transition-all flex items-center justify-center gap-1`) active `border-[#E040FB] bg-[#E040FB]/10 text-[#E040FB]`, inactive `border-border bg-secondary/50 text-muted-foreground`; dot `w-1.5 h-1.5 rounded-full bg-[#E040FB]`। `Typical` same with `#9CA3AF`।
- SVG card `rounded-xl overflow-hidden border border-border bg-secondary/20 mb-2`; `svg viewBox="0 0 320 200"` class `w-full touch-none select-none`, `style:{minHeight: inline?150:180}`।
  - ৩টি horizontal grid line `x1=bs x2=Qn-vh`, stroke `hsl(var(--border))` opacity .3 width .5; Y label `x=bs-5`, fontSize 9, fill muted-foreground, opacity .7, `Nw(Math.round(y(V)))` (K formatter)।
  - Border rect `x=bs y=er width=ia height=nn`, no fill, stroke border opacity .2 width .5।
  - ৩টি X label at `L(0)`, `L(.5)`, `L(1)`, y `Zn-6`, fontSize 9, `f[Y]`।
  - Active line solid (`strokeWidth 2.5`, halo 8px opacity .15, dots r=7 halo/r=4/r=16 hit), inactive line opacity .35 (`strokeWidth 1.5`, dash `6 4` if typical, dots r=3 opacity .5)।
- Footer `flex gap-2`: `Clear` (`px-3 py-2 rounded-lg border border-border text-foreground text-[13px] font-semibold`); `Done` (`flex-1 py-2 rounded-lg bg-[hsl(var(--ig-blue))] text-white text-[13px] font-semibold`), saving-এ `Saving…`, disabled `D`।

**Container variants:** `inline` → `div.mt-3.pt-3.border-t.border-border/30`; non-inline → `Xa.createPortal(<div className="fixed inset-0 z-[10000] bg-black/70 flex items-end justify-center" onClick=onClose><div className="w-full max-w-[420px] bg-background rounded-t-2xl pb-[max(2rem,env(safe-area-inset-bottom))] px-4 animate-in slide-in-from-bottom" onClick=stopPropagation>ve</div></div>, document.body)`।

**ReelInsights-এ ব্যবহার** (`ReelInsightsScreen-ImgSize07.js:3646–3693`): `open:kt`, `initialData:qe`, `maxViews:xe`, `midViews:me`, `controlledDates:[ie,oe,le]`, `onDatesChange` sets the 3 dates, `onSave`:
1. `Es(t)` = customGraphData state
2. `t.length>=3` হলে `Vt.current=!0` এবং `t[0].day → ie`, `t[mid].day → oe`, `t[last].day → le` (state + graphStartDate `Cs`)
3. `ea(t,[s,a,i])` = localStorage reels-এ viewsOverTime persist
4. `k({customGraphData:t, graphStartDate:s, xDate1..3, yCenter:me, yTop:xe, yCenterLabel:pe, yTopLabel:he})`
5. success → toast `Graph saved`; failure → `Graph could not be saved. Please try again.`

**Pw-তে ব্যবহার:** `open:true`, `inline:true`, `initialData:viewsOverTime`, `maxViews:views`; onSave শুধু local `viewsOverTime` আপডেট করে; persistence হয় বাইরের `Save Changes`/auto-save দিয়ে। Draw করার পরে ২৫-point array সেভ হয়, তাই `Pw`-এর `Views Over Time (5 Points)` section-এ শিরোনাম "5 Points" থাকলেও ২৫টি row দেখানো হতে পারে (`x.viewsOverTime.map`)। `[OBSERVED]`

### 7.4 Wireframe — Views graph editor (`Cw`)

```
┌────────────────────────────────────────────┐
│ ✎ Edit Graph  (Draw)   Draw  [●   ]     ✕  │
│ Draw the curve freely with one continuous…  │
│ [ 23 Jan ] [ 4 Feb  ] [ 14 Feb ]            │
│ ┌─────────────────┐ ┌─────────────────┐    │
│ │ ● This reel     │ │ ● Typical       │    │
│ └─────────────────┘ └─────────────────┘    │
│ ┌────────────────────────────────────────┐ │
│ │ 2.5K ───────────────────────────────── │ │
│ │ 1.3K ───────────────────────────────── │ │
│ │    0 ───────────────────────────────── │ │
│ │   23 Jan         4 Feb        14 Feb   │ │
│ │        ╭───╮                           │ │
│ │   ╭────╯   ╰──╮                        │ │
│ │ ──╯           ╰────────                │ │
│ └────────────────────────────────────────┘ │
│  [ Clear ]              [ Done ]           │
└────────────────────────────────────────────┘
   inline: mt-3 pt-3 border-t
   modal : portal, z-[10000], bg-black/70, sheet max-w-[420px]
```

### 7.5 Retention / Engagement editor — `va` (`ReelInsightsScreen-ImgSize07.js:135–565`)

**Props:** `{open, onClose, onSave, initialData, initialTypical, inline=false, threeLineScale=false, yCenter=50, yTop=100}`।

**Constants (`:127–134`):** `Ft=320`, `bt=200`, `et=42`, `Ss=12`, `zt=14`, `fa=30`, `qt=266`, `gt=156`।

**State:** `C` = points `[{x,y}]` (`initialData` → `x=i/(len-1)`, `y=pct`); `w` = Draw toggle (default `true`!); `ae` = saving; `be` = start time label (`initialData[0].t || "0:00"`), `ye` = end label (`last.t || "0:19"`)।

**Three-line scale:** `threeLineScale` true হলে (engagement) `re(value)` center `B`-কে ভাগ করে 0..1 normalize (0..center = 0..0.5, center..top = 0.5..1); `tt(norm)` inverse। `false` হলে linear `value / D`।

**Pointer logic:** `we` = client → 320×200; `ce(x,y)` = nearest point, threshold 22; `st(points, n)` = resample।
- `Ve` (down): Draw off হলে return; double-tap detection `Date.now()-Oe.current < 350`; nearest point থাকলে + double-tap + `C.length>2` → সেই point delete; nearest থাকলে drag শুরু (`F.current = index`); নাহলে freehand stroke শুরু।
- `Ne` (move): dragging হলে point-কে `K(x), X(y)`-তে সরায়; stroke হলে যোগ করে sort+resample 15।
- `Se` (up): stroke `>2` হলে sort+resample 12; reset।
- `$e` (save): sort; `>=2` point না হলে বা saving হলে return; ২৫ point interpolate (`pct` rounded); `t` label শুধু first/last; `onSave(U, initialTypical)`; `false` না ফেরালে `onClose()`।

**Render:**
- Header (same as `Cw`) + Draw pill + toggle + X।
- Hint: Draw on → `Draw a curve freely • Tap points to adjust • Double-tap to remove`; off → `Auto-generated from retention • Turn on Draw to edit manually`।
- ২টি time input (`flex-1 bg-secondary rounded-lg px-2 py-1 text-[11px] ... text-center`, placeholder `0:00` / `0:19`)।
- SVG: same 320×200, minHeight inline 150 / 180; ৩টি grid line; Y labels `${Math.round(value)}%` (0 হলে `0`); border rect; ২টি X label নিচে (`be`, `ye`); path stroke `#E040FB` width 2.5 (halo 8 opacity .12 শুধু Draw on), points r=7 halo / r=4 (r=3 draw off) / r=16 hit।
- Footer: `Cancel` (`flex-1 py-2 rounded-lg border border-border text-foreground text-[13px] font-semibold`), `Save Changes`/`Saving…` (`flex-1 py-2 rounded-lg bg-[hsl(var(--ig-blue))] text-white text-[13px] font-semibold disabled:opacity-60`, disabled `ae || C.length<2`)।
- Container: inline → `mt-3 pt-3 border-t border-border/30`; modal → `fixed inset-0 z-[100] bg-black/70 flex items-end justify-center` + sheet `w-full max-w-[420px] bg-background rounded-t-2xl pb-8 px-4 animate-in slide-in-from-bottom`।

**ReelInsights-এ ব্যবহার** (`:3694–3728`): `open:Mt`, `initialData: Xe==="engagement" ? Je : Be`, `initialTypical:dt`, `threeLineScale: Xe==="engagement"`, `yCenter/yTop` = engagement বা retention values; onSave:
- engagement → `Ds(t)` + `xs({engagementCurve:t})` + `k({engagementCurve:t})`
- retention → `Rs(t)`, `Ls(s)`, `xs({retentionCurve:t, typicalRetentionCurve:s})`, `k({retentionCurve:t, typicalRetentionCurve:s})`
- success → `Graph saved`, failure → `Graph could not be saved. Please try again.`

### 7.6 Wireframe — Retention/Engagement editor (`va`)

```
┌────────────────────────────────────────────┐
│ ✎ Edit Graph  (Draw)   Draw  [●   ]     ✕  │
│ Draw a curve freely • Tap points to adjust… │
│ [ 0:00 ]                        [ 0:19 ]   │
│ ┌────────────────────────────────────────┐ │
│ │ 100% ───────────────────────────────── │ │
│ │  50% ───────────────────────────────── │ │
│ │    0 ───────────────────────────────── │ │
│ │  0:00                          0:19    │ │
│ │  ●╮                                    │ │
│ │    ╰──●───●                            │ │
│ │            ╰────●───────●              │ │
│ └────────────────────────────────────────┘ │
│ [ Cancel ]        [ Save Changes ]         │
└────────────────────────────────────────────┘
   modal in ReelInsights: z-[100], bg-black/70
```

### 7.6b Wireframe — value editor (`E`) ও more sheet (`Ms`)

```
VALUE EDITOR (E)                     MORE SHEET (Ms)
┌──────────────────────────┐         ┌──────────────────────────┐
│                          │         │           ──             │
│          Views           │         │ ┌──────────────────────┐ │
│  ┌────────────────────┐  │         │ │ ↗ Boost this reel  › │ │
│  │  12345             │  │         │ └──────────────────────┘ │
│  └────────────────────┘  │         │ ┌──────────────────────┐ │
│  ┌────────────────────┐  │         │ │ ▭ View on Edits    › │ │
│  │        Done        │  │         │ └──────────────────────┘ │
│  └────────────────────┘  │         └──────────────────────────┘
└──────────────────────────┘          bg-black/40, rounded-t-3xl
 z-[90], bg-black/50, items-end       slide-up .2s ease-out
```

### 7.7 Graph visibility (`Ya`, `@403473`)

```js
Ya = "reel_graph_visibility_v1"
yh = (username, index) => `${username}:${index}`
Tw = (username, index) => Js(Ya, {})[yh(username, index)] ?? true
Aw = (username, index, value) => { const n = Js(Ya, {}); $s(Ya, {...n, [yh(username,index)]: value}) }
```
`Js/$s` = localStorage JSON get/set (`@232488`/`@232559`, with `f1` quota fallback)। `Pw`-তে toggle-এর exact literal `Aw("just4abhii", n, !k)` (`@417792`), অর্থাৎ **hardcoded `"just4abhii"`**, viewed account নয় `[OBSERVED]`। ReelInsights-এ `ua(C,x)` scope দিয়ে পড়ে (`ReelInsightsScreen-ImgSize07.js:911`)।

### 7.8 Persistence map

| কী | Storage | Key | Code |
|---|---|---|---|
| Reels list (20 mock/default + edits) | localStorage + IndexedDB | `just4abhii_reels_data_v6`; IDB `reels:just4abhii_reels_data_v6:<scope>` | `Kn` `@287133`, `Xn` `@287337`, `Ua` `@286939` |
| Reel overrides (insights edits) | localStorage + IndexedDB | `ig_reel_overrides_v2`; IDB `overrides:ig_reel_overrides_v2` | `Nr` `@275866`, `_a` `@276338`, `Cr`/`iy`/`sy` |
| Graph visibility | localStorage | `reel_graph_visibility_v1` → `{ "just4abhii:<index>": bool }` | `Ya` `@403473` |
| Discover feed cache | localStorage | `discover_feed_v8_global` (30 min fresh) | `Xi` `@330407` |
| Feed videos | localStorage | `ig_feed_videos` | `Bi` `@249581` |
| Custom reels (uploaded in /reels) | localStorage | `ig_custom_reels` | `mw/pw` `@369031/369077` |
| Active profile username | localStorage | `ig_active_profile_username` | `Lw` |
| Highlights visibility | localStorage | `showHighlights:<username>` fallback `showHighlights` | `Lw` |
| Theme | localStorage | `theme` | shell |
| Insights overview graph | localStorage | `ig_insights_overview_graph_v1` | `InsightsScreen` |
| Insights cache | IndexedDB | `insights:ig_insights_v1:<key>` | `qa` `@459546` |
| Access session | localStorage | `darksidex_auth_session`, `darksidex_device_id`, … | report 06 |

All storage is namespaced per access key + account by `es()`: `k<keyHash>_a<account>` (`@231770`)।

---

## 8. `graph-scrub-07.js` (global overlay)

`index.html:55`-এ loaded (defer ছাড়া, body-এর শেষে)। IIFE, `'use strict'` `[OBSERVED]`:

- `PINK = '#E040FB'` (line 17) — target line identify করতে।
- `parseNum(str)` (21–33): commas stripped, `%` flag, `K/M/B` multiplier.
- `fmtNum(v,isPct)` (35–41): pct → `Math.round(v)+'%'`; `B/M/K` এক দশমিক (trailing `.0` থাকে না — `trimNum` 42–45); else `Math.round(v)`।
- `parseXLabel` (47–59): `Jun 28`, `28 Jun`, `0:12`, সংখ্যা — date/time/num।
- `fmtX` (60–73) ও `fmtXLabel` (74–78): দুটি tick-এর মধ্যে interpolation; month/day বা mm:ss বা number।
- `dayDiff`/`addDays` (79–88): 2026 base year।
- `getTicks(svg, axisClass)` (90–106): `.recharts-yAxis .recharts-cartesian-axis-tick` text ও transform থেকে x/y।
- `samplePath(path,n)` (108–120): `getTotalLength()` + `getPointAtLength` → 240 sample।
- `nearestByX` (122–129), `valueAtY` (131–145) Y ticks থেকে linear interpolate, `labelAtX` (147–159)।
- `attach(wrapper)` (161–306):
  - শুধু `.recharts-wrapper`-এ একবার (`dataset.scrubAttached`), SVG না থাকলে পরে retry (MutationObserver)।
  - overlay `position:absolute;inset:0;z-index:20;touch-action:none;cursor:crosshair;pointer-events:auto` (173)।
  - line: `1px dashed #9CA3AF` (176); dot: `14px`, `background:#D1D5DB`, `border:2px solid #fff`, `box-shadow:0 1px 6px rgba(0,0,0,.45)` (179); tooltip: `background:rgba(28,28,30,.94)`, `color:#fff`, `border-radius:8px`, `padding:4px 8px`, `box-shadow:0 2px 10px rgba(0,0,0,.35)`, `white-space:nowrap`, ভিতরে value `12px/700` ও date `10px` opacity `.75` (181–182)।
  - `readChart()` (189–227): `.recharts-line-curve`-এর মধ্যে `stroke === '#e040fb'` প্রাধান্য, না পেলে প্রথম curve; Y/X ticks; SVG viewBox বা width/height; bounding rect।
  - `show(clientX, clientY)` (228–256): SVG coordinate-এ convert, nearest x sample, line/dot position, value = `valueAtY`, date = `labelAtX`; tooltip x clamped 34..width-34; tooltip সবসময় dot-এর উপরে `py - 45`, সর্বনিম্ন `-38` (chart-এর বাইরেও উঠতে পারে)।
  - `pointerdown` (266–277): chart readable হলে pointer capture, `show`; না হলে tap forward করার জন্য state রাখে।
  - `pointermove` (278–283): >6px movement হলে `moved=true`, তারপর `show`।
  - `end` (284–302): drag না হলে (plain tap) ancestor-এ `button[aria-label*="graph" i]` খুঁজে (`6` level পর্যন্ত) `btn.click()`; না পেলে grandparent-এর প্রথম button। অর্থাৎ graph-এ tap করলে editor খোলে, drag করলে tooltip দেখা যায়।
  - `pointercancel`/`pointerleave` reset।
- `scan(root)` (308–313): সব `.recharts-wrapper` attach; `init` (314–334) প্রথমে scan, তারপর 800 ms ও 2500 ms পরে আবার, এবং `MutationObserver(document.body,{childList:true,subtree:true})` দিয়ে dynamically added chart ধরে।

**প্রভাব:** ReelInsights-এর চার্ট wrapper-এ Tailwind `[&_.recharts-wrapper]:pointer-events-none` থাকায় normal tooltip কাজ করত না; এই overlay সেটি override করে `pointer-events:auto` দিয়ে drag/scrub চালু করে, আর tap editor button-এ forward করে। `[OBSERVED]`

---

## 9. ডেটা লজিক

### 9.1 API calls

| endpoint | method/payload | কোথায় |
|---|---|---|
| `/api/instagram-scraper` | POST `{username, type, force?, pages?, cursor?}`; headers `Content-Type, apikey, x-trace-id, x-access-key, x-device-fp` (+ `Authorization: Bearer` যদি apikey `sb_publishable_` না হয়); 20s timeout | `Zd`, `@271671` |
| `/api/instagram-scraper` | POST `{discover:true}` → `{accounts:[...]}` 20s timeout | `J1`, `@274435` |
| `/api/upload-media` | POST binary; headers `Authorization: Bearer <anon JWT>`, `apikey`, `Content-Type`, `X-Access-Key`, `X-Device-Fp`, `X-File-Name`; response `{url}` (Cloudinary) | `aa`, `@394095` |
| `/api/ig-image-proxy?url=` | GET image proxy | `cy`/media rewrite |
| `/api/telegram` | POST `{action, username, key, device_fp, ip, location}` | operator telemetry |
| `/api/check-key-status`, `/api/logout-device` | auth | report 06 |

Insights-এর কোনো endpoint নেই `[OBSERVED]` — সব local override/mock।

### 9.2 Override merge (`dy`, `@278716`)

1. `{...reel, insights:{...reel.insights, viewsOverTime: cloned}}`
2. scalar fields: `thumbnail, videoUrl, caption, duration, musicTitle, musicIcon, graphStartDate, displayDate, yCenter, yTop, yCenterLabel, yTopLabel, profileVisits, audienceText, typicalViewRate, monetisationStatus, editTypicalTop, timeRangeMode, retentionImage, sourcesImage, imageSizes, interactions` — null/undefined বাদ; `cdninstagram|fbcdn|ig-image-proxy` URL হলে existing reel URL রাখা হয়।
3. `engagementYCenter/Top`, `retentionYCenter/Top` আলাদা।
4. `ey` list (27টি insight field) merge; `ty` set (`views, likes, comments, accountsReached`)-এ নতুন মান `<=0` হলে পুরনো positive মান রাখা হয় (`ty.has(n) && !(Number(t[n])>0) && Number(e.insights?.[n])>0` → skip)।
5. `customGraphData` থাকলে `insights.viewsOverTime` = তার copy।
6. `viewsOverTime.length>=3` হলে `xDate1/2/3` দিয়ে first/middle/last `day` লেবেল rewrite।

### 9.3 Reels storage (`Kn`/`Xn`)

- `Kn()`: `za` (20 mock reel) → IndexedDB map `hr` → localStorage `dr` → `uy(e, oy())` override merge → প্রতিটি reel-এ `views` না থাকলে `vy()` estimate (`sh(sourceId, likes)` = `8000 + hash%5000`, বা `likes*8`)।
- `Xn(e)`: blob URL পরিষ্কার → memory map → IDB `Hi` → localStorage `$s`; quota fail হলে graph data বাদ দিয়ে retry; console log `[SaveReels] Saved N reels...`; success boolean।
- `za` (`@286635`): `Array.from({length:20})` with `wy[t]` thumbnail, first two streamable/screenpal URL, `jy[t]` caption, `duration:"0:10"`, `musicTitle/musicIcon` first 3, `insights: by(t)` — views/likes/comments/shares/reposts/saves/watchTime arrays।

### 9.4 Number formatting

| fn | কোথায় | আচরণ |
|---|---|---|
| `Mr` (`ra`, `@308115`) | reels card counts | `<1e4` locale (`9,999`), `<1e6` `12.3K`, `1.2M`, `1.2B`, `1.2T` |
| `Ze` (`:1203`) | insights screen | `>=1e12` T, `>=1e9` B, `>=1e3` `toLocaleString()` (M/K নেই!), else `String` |
| `Nw` (`@395044`) | `Cw` Y-axis | `>=1e3` → `1.5K`; else rounded |
| `M` (insightTopReels) | top reels | T/B/M/K one decimal, trailing zeros trimmed |
| `$` (`InsightsScreen`) | percentages | `toFixed(1)` |
| `se` (`InsightsScreen`) | parse K/M | `M`=1e6, `K`=1e3 |
| `fmtNum` (graph-scrub) | scrub tooltip | pct বা K/M/B |

### 9.5 Computed values

- `Non-followers %` = `100 - followerViewsPct` (ReelInsights `:1156`; `Pw` `:592`; gender female = `100 - genderMale`)।
- rates fallback (ReelInsights `:839–843`): `shareRate = shares/views*100`, `likeRate = likes/views*100`, `saveRate = saves/views*100`, `repostRate = reposts/views*100`, `commentRate = comments/views*100`, `toFixed(2)`।
- `Views over time` follower/non-follower scaling: curve × pct/100 (`:1186–1202`)।
- Seeded shuffle for feeds: Park–Miller LCG `n = n*16807 % 2147483647` (`ah`, `@330739`), seed `YYYYMMDD + offset`।
- `ya` seeded 5-point generator: seed `views + index + 7`, factors উপরে §6.12-এ।

### 9.6 Caching / query keys

- TanStack: `new QueryClient({defaultOptions:{queries:{staleTime:6e4, gcTime:3e5, refetchOnWindowFocus:false, retry:1}}})` (`@456588`)।
- Manual Instagram cache: `ea` Map key `${username}::${type}::p${pages}::${force?"f":""}` বা `...::cursor:${cursor.slice(0,24)}` (`Zd`, `@271671`)।
- Feed cache: 30 মিনিট `discover_feed_v8_global`।
- Overrides/reels: localStorage + IndexedDB দুই-স্তরের backup।

---

## 10. ইন্টারঅ্যাকশন, মোশন, হ্যাপটিক্স, Telegram

| interaction | কোথায় | আচরণ |
|---|---|---|
| Vertical swipe/snap | `/reels`, `/reel/:id` | `scrollSnapType:"y mandatory"`, `scrollSnapAlign:"start"`, `scrollSnapStop:"always"` |
| Double tap like | reel card (`gw`, `Se`) | 300 ms window; heart burst animation |
| Long press 1.5 s | like/comment/share counts | edit-count dialog |
| Long press 2 s | profile grid tile | Edit Reel sheet |
| Long press 900 ms | ReelInsights body | toggle edit mode |
| Long press 2 s | bottom nav search/create | dark mode / message-count prompt |
| Tap graph | ReelInsights chart | opens graph editor + edit mode |
| Tap graph (graph-scrub) | any Recharts | forwarded to editor button if no drag |
| Drag graph | graph editor | draw/drag points |
| Tap points | `va` editor | drag point; double-tap removes (350 ms) |
| Swipe down/overlay tap | sheets | Radix close |
| Framer Motion | splash, hearts, nav taps, sheets | `initial/animate/exit`, `whileTap` |
| Animations | `ig-like-bounce`, `insights-loading-settle/sweep`, `animate-in slide-in-from-bottom`, `slide-up`, `fade-in`, `shimmer`, `pulse`, `spin` | |

**Haptics:** reels/detail/insights-এ কোনো `HapticFeedback`/`impactOccurred`/`notificationOccurred`/`selectionChanged` call নেই (`grep` = 0); শুধু `/analytics/views`-এর edit toggle-এ `navigator.vibrate && navigator.vibrate(50)` আছে (`InsightsScreen` `Ie` handler)। `[OBSERVED]`
**Telegram WebApp:** শুধু `window.Telegram?.WebApp` থেকে `ready()`, `expand()`, `colorScheme === "dark"` → `<html>.dark`, `initData` ও `initDataUnsafe.user` পড়া (`@267679–268040`)। reels/insights-এ কোনো direct Telegram call নেই। `[OBSERVED]`

---

## 11. `/analytics` ও `/analytics/views` সংক্ষেপে

- `/analytics` (`AnalyticsScreen-BSjIyrY7.js`): professional dashboard; state `ig_dashboard_data_v2` localStorage (default `{views:"11.6K", interactions:"1.4K", newFollowers:"54", contentShared:"14", dateRangeLabel:"10 Feb-11 Mar"}`); header `Professional dashboard`, cards `Views`, `New followers`, `Content you shared`, quick links (Monthly recap, Best practices, Inspiration, Partnership ads, Ad tools, Branded content, Trial reels), bottom floating `SAVE CHANGES` button `bg-[#0095f6] ... rounded-full shadow-2xl`।
- `/analytics/views` (`InsightsScreen-CeOp1nwm.js`): Overview/Content/Audience tabs; header `Insights`; শিরোনামে tap করলে edit mode toggle (`Ie` handler: `S(s=>!s)` + `navigator.vibrate(50)`); graph edit modal `ha` (`maxViews`, `midViews`) follower graph-এর জন্য; custom SVG line graphs (§6.10); audience sections Gender/Age range/Top locations; data default `K` (`:348`)।
- `InsightDetailSkeleton` = shimmer skeleton page (header, avatar, title lines, graph block, 4-col media grid, list rows)।
- `insightTopReels` = top reels helper: main account হলে stored reels থেকে metric অনুযায়ী sort; অন্য account হলে follower count থেকে synthetic values।

---

## 12. OBSERVED vs INFERRED সারসংক্ষেপ / অজানা

**OBSERVED**
- উপরের সব literal string, className, color, offset, storage key, state flow।
- `/reels` feed, `/reel/:id`, `/reel-insights/:id` route mapping ও lazy chunks।
- `Pw` editor-এর সম্পূর্ণ field list ও save path; `Cw` ও `va`-এর pointer logic ও save interpolation।
- graph-scrub-07-এর সম্পূর্ণ আচরণ।
- কোনো haptic নেই; Telegram শুধু theme/init।

**INFERRED**
- Radix controlled sheet-এ overlay/ESC বন্ধ করলে `onOpenChange(false)` → auto-save, কিন্তু `Cancel` button সরাসরি `onClose` ডাকে → save হয় না।
- `SizedInsightImage`-এর exact rendering (মডিউল `instagram-image-sizing-v1.js` মিররে নেই); CSS `.insight-image-viewport`, `.insight-image-size-controls`, `.insight-image-save` থেকে বোঝা যায় এটি image viewport + range slider + value + Save।
- `/api/*` backend behavior (server-side), কারণ backend code shipped নয়।
- কিছু dead state (`ta` spinner, `timeRangeMode` setter) ভবিষ্যতের feature-এর অবশিষ্ট হতে পারে।
- `dark:` variant-এর actual visual রেন্ডারিং (CSS values থেকে)।

**অজানা**
- `SizedInsightImage`/`setImageSize` source module।
- backend rate limits, actual API responses।
- admin token।
