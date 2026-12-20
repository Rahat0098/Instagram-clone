# 07 — FEED screen (`/` এবং `/index`) — deep static analysis

> Target: `rea-instagram/web-target/assets/index-ImgSize07.js` (463,402 bytes, minified, মূলত এক লাইনে), CSS `index-ImgSize02.css` (102,103 bytes), overlay scripts। পদ্ধতি: শুধু static reading — অ্যাপ চালানো হয়নি, JS execute করা হয়নি, কোনো ফাইল modify করা হয়নি।
> Bundle এক লাইনের minified বলে citation-এ **byte offset** ব্যবহার করা হয়েছে (file start থেকে)। যেমন `B@336008` = index-ImgSize07.js-এর byte 336008।
> সংক্ষেপ: **OBSERVED** = কোডে সরাসরি দেখা গেছে; **INFERRED** = কোডের আচরণ থেকে যুক্তি করে বলা।

---

## 0. Route entry ও app shell

**OBSERVED** (`B@275xxx`, route table; exact snippet `path:"/",element:r.jsx(rc,{})`):

```jsx
r.jsx(Fe,{path:"/",element:r.jsx(rc,{})}),
r.jsx(Fe,{path:"/index",element:r.jsx(rc,{})}),
```

- `Fe` = `Route`, `io` = `Routes`, `Bh` = `BrowserRouter` (react-vendor থেকে import; `B@275` import line)। `/` আর `/index` দুটোই একই `rc` component render করে।
- `rc`-এর definition `B@336008` — এটাই feed screen।
- Shell: `Gw` (`B@456687`) → `div.app-scroll-shell.mx-auto.max-w-[430px].min-h-screen.bg-background.relative.shadow-2xl.md:my-4.md:min-h-[calc(100vh-2rem)].md:rounded-2xl.md:border.md:border-border/30`; ভিতরে `j1` (কিছুই render করে না, `return null`), তারপর page, তারপর `w1` (bottom nav) — তবে path `/reel-insights/` বা `/analytics` দিয়ে শুরু হলে nav বাদ।
- `z1` = KeyGuard (`B@268301`): `/api/check-key-status` POST, প্রতি 60s interval + `visibilitychange`-এ recheck; key expire হলে logout করে `/`-এ redirect।
- `Yw` App root: theme (`?theme=` বা `localStorage.theme`) → `documentElement.classList`-এ `dark`; Telegram WebApp হলে `O1()` (`ready()`, `expand()`, colorScheme dark হলে `dark` class)। QueryClient default: `staleTime:6e4, gcTime:5*6e4, refetchOnWindowFocus:!1, retry:1` (`B@456687`-এর ঠিক আগে `Hw=new Mp({...})`)। **Feed নিজে react-query ব্যবহার করে না** (rc-তে `useQuery`/`queryKey` count = 0)।
- প্রথম session-এ splash `k1` (`B@255858`): full-screen সাদা `#ffffff`, 80×80 Instagram icon, নিচে `"from"` (15px, `#a8a8a8`) + Meta logo SVG; 800ms পরে fade-out (.3s), `sessionStorage["darksidex_splash_shown"]` সেট।

---

## 1. Feed component tree (exact render order)

**OBSERVED** (`rc`, `B@336008`–`345212`, root `return r.jsxs("div",{className:"pb-16", ...})`):

```
rc (FeedPage)
└─ div.pb-16  [onTouchStart/onTouchMove/onTouchEnd/onTouchCancel = pull-to-refresh]
   ├─ header.app-topbar.sticky.top-0.z-40.grid.min-h-16.grid-cols-[44px_minmax(0,1fr)_44px].items-center.bg-background.border-none.shadow-none
   │  ├─ We(Button ghost/icon, aria-label="Create") → e("/create")
   │  │  └─ svg 30×30 (stroke line +, strokeWidth 1.8)
   │  ├─ We(Button ghost, aria-label="Connect Instagram account") → p(!0) = clone modal
   │  │  └─ tw = img[src=Zb.url, alt="Instagram"]  (h-[30px] w-auto, dark:invert)
   │  └─ div.flex.items-center.justify-self-end
   │     └─ We(Button ghost/icon, aria-label="Notifications")   ← onClick নেই
   │        ├─ Lt = lucide Heart (size 30, strokeWidth 1.5)
   │        └─ span.absolute.right-1.top-1.h-[8px].w-[8px].rounded-full.bg-[hsl(var(--ig-like))]
   ├─ input[type=file][accept="video/*"].hidden  (ref L) ← UI থেকে trigger করার কোনো path নেই
   ├─ div.flex.items-center.justify-center.overflow-hidden.transition-[height].duration-200 [style height:S]
   │  └─ S>0 && _s = lucide LoaderCircle (size 22, animate-spin if refreshing, style rotate(S*3deg))
   ├─ div
   │  └─ div.flex.gap-2.overflow-x-auto.hide-scrollbar.px-3.pt-4.pb-3.animate-fade-in
   │     └─ z.map(...) → ভিতরের div (key=story.id) → vb (story avatar button)
   ├─ div
   │  ├─ W && B.length===0 && A.length===0 && Eb(count:3)   (skeleton)
   │  └─ div[className=se(Ce.length>0&&"animate-fade-in")]
   │     └─ Ce.map(...) → Ab(video) অথবা Tb(post, priority:K<3)
   ├─ t && Sb(stories:z.filter(!isOwn), initialIndex:max(0,n-1), onClose)
   ├─ l && [Message Count modal]      ← opener dead code (§11)
   └─ f && [Clone terminal modal]
```

`Ce` (`B@339...`) = `[...A (uploaded videos, type:"video"), ...B (API posts, type:"post")]`; key `v_${id}` / `p_${id}`।

---

## 2. Wireframe (উপর থেকে নিচে)

```
┌──────────────────────────────────────────────┐ 430px max width (mobile full width)
│ [ + ]            IG wordmark           [ ♥ • ] │ header 64px, safe-area px 12
├──────────────────────────────────────────────┤
│  (pull indicator: height 0 → 100px, spinner)  │
│  ◯  ◯  ◯  ◯  ◯  ◯  ◯   → horizontal scroll    │ stories: gap-2  px-3 pt-4 pb-3
│  name name name ...      11px, 86px each       │ avatar 70px
├──────────────────────────────────────────────┤
│  ◯ 32   username ✓            ⋯              │ post header px-3 py-2
│          Suggested for you  11px              │
│ ┌──────────────────────────────────────────┐ │
│ │            1:1 square media              │ │ 430×430 (max)
│ │         (shimmer while loading)          │ │
│ │        double-tap → ♥ 90px white         │ │
│ └──────────────────────────────────────────┘ │
│  ♥ 24 123    💬 24 4    🔁 24    ↗ 22 2        │ actions gap-3 px-3 pt-3 pb-1
│  username   caption... more                  │ 13px leading-[18px]
│  View all N comments                        │ 13px muted
│  2h                                          │ 10px muted
├──────────────────────────────────────────────┤
│ ...পরের post...                               │ (post-এর মাঝে border নেই; Ab-তে border-b)
├──────────────────────────────────────────────┤
│   ⌂      ▷      ＋       ⌕       ◯            │ bottom nav fixed, backdrop-blur
└──────────────────────────────────────────────┘
```

Modals (hierarchy-wise সব feed-এর ভিতরে, fixed overlay):
`z-[100]` story viewer; `z-[90]` comments sheet, share sheet, clone terminal, edit modal, message-count modal।

---

## 3. Header

**OBSERVED** (`B@339540`):

- `header`: `app-topbar sticky top-0 z-40 grid min-h-16 grid-cols-[44px_minmax(0,1fr)_44px] items-center bg-background border-none shadow-none`
- `.app-topbar` CSS (`C@59049`): `padding-left:max(12px,env(safe-area-inset-left,0px)); padding-right:max(12px,env(safe-area-inset-right,0px)); touch-action:manipulation`
- Create button: Button base + `h-11 w-11 text-foreground active:scale-90 transition-transform [&_svg]:size-[30px]`; icon custom `svg` 30×30 viewBox 24, `stroke="currentColor" strokeWidth="1.8"`, দুটি line (`12,5→12,19`, `5,12→19,12`)।
- Logo button: `h-11 min-w-0 max-w-full px-2 justify-self-center active:scale-95 transition-transform [&_img]:max-w-full [&_img]:object-contain`; image `block h-[30px] w-auto select-none dark:invert`, `draggable:!1`; `src = Zb.url = "/__l5e/assets-v1/c92c8765-c77a-4d9d-a69d-992e0f29c436/ig-wordmark.png"` (`B@335...`)।
- Notification heart: `h-11 w-11 relative text-foreground active:scale-90 transition-transform [&_svg]:size-[30px]`; lucide `Heart` 30px + 8px red dot `bg-[hsl(var(--ig-like))]` `right-1 top-1`। **কোনো onClick নেই** (OBSERVED)।
- Button base class (`B@294...`): `inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium ring-offset-background transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0`; ghost variant: `hover:bg-accent hover:text-accent-foreground`।

---

## 4. Pull-to-refresh

**OBSERVED** (`rc`, `B@336253` onward):

- constant `N=70` (threshold), state `S` (pull distance), `T` (refreshing), `x` ref (start Y)।
- `onTouchStart`: `window.scrollY<=0 && !T` হলে `x.current = touches[0].clientY`, নাহলে `null`।
- `onTouchMove`: delta `K = clientY - x.current`; `K<=0` → 0; নাহলে `S = Math.min(100, K*0.5)` (max 100, damped 50%)।
- `onTouchEnd`/`onTouchCancel`: `S >= 35` (N*0.5) হলে refreshing: `T=true, S=48`, `await _b()`, শেষে `T=false, S=0`; নাহলে `S=0`।
- indicator: `transition-[height] duration-200`, spinner rotate `S*3deg`, refresh-এর সময় `animate-spin`।
- `_b()` (`B@333688`): `oh+=1` (shuffle seed counter), `localStorage.removeItem("discover_feed_v8_global")`, তারপর `await Qi()` (fresh discover fetch)।

---

## 5. Stories tray

**OBSERVED** (`B@341176`): container `flex gap-2 overflow-x-auto hide-scrollbar px-3 pt-4 pb-3 animate-fade-in`; প্রতিটি item `vb` (`B@295546`)।

`vb` (story avatar):
- outer `button`: `flex flex-col items-center gap-1 min-w-[86px] active:scale-95 transition-transform duration-150`
- ring wrapper `div.relative`; ভিতরের ring:
  - isOwn: `rounded-full border-[2px] border-muted-foreground/40 bg-background p-[2px]`
  - isLive: `rounded-full bg-gradient-to-bl from-[#FF70A6] via-[#FF70A6] to-[#FFD600] p-[2.5px]`
  - না হলে: `story-ring p-[2.5px]`
- ভিতরে `div.rounded-full.bg-background.p-[2px]` → `img` `h-[70px] w-[70px] rounded-full object-cover bg-secondary`, `loading:"eager" decoding:"async" draggable:false`; `onError` → `https://ui-avatars.com/api/?background=random&name=<username>` (একবারের জন্য `dataset.fallback`)।
- own badge: `absolute bottom-[2px] right-[2px] flex h-[18px] w-[18px] items-center justify-center rounded-full border-[2px] border-background bg-foreground text-background` + lucide Plus 10px strokeWidth 3।
- live badge: `absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-[3px] bg-gradient-to-bl ... px-[4px] py-[1px] text-[8px] font-bold text-white uppercase tracking-wide border-[1.5px] border-background`, text `"Live"`।
- username `span`: `w-[86px] truncate text-center text-[11px]`; live হলে `text-[hsl(var(--ig-like))] font-medium`, নাহলে `text-foreground`।

`.story-ring` (`C@59422`): `background:linear-gradient(to bottom left,#ff70a6 0% 45%,#ffd600); padding:2.5px; border-radius:9999px`।

Tray data `z` (`B@341...`): own story (Wl-এর isOwn entry, avatar `de.just4abhii?.profile?.avatar || re.avatar`) → pinned `nc` 4 জন (`imangadzhi, mambafx, whop, brezscales`; avatar `ew` map) → fetched stories `J` (unique profile) → `J` খালি হলে static `Wl`-এর 15 mock user। pinned list প্রতি `(3+random*2)*60*1000` ms (3–5 min) শুuffle হয় (`H` state, initial `nc`)। own story-তে tap করলে কিছুই হয় না (`q`: `z[R].isOwn || (a(R), s(!0))`)।

Story viewer modal খোলে `Sb` দিয়ে: `stories: z.filter(!isOwn)`, `initialIndex: Math.max(0, n-1)`।

---

## 6. Story viewer `Sb` (`B@302535`)

**OBSERVED**:
- `AnimatePresence` + `motion.div` `fixed inset-0 z-[100] bg-black flex items-center justify-center` (fade .2s)।
- progress bars: `absolute top-2 left-2 right-2 flex gap-[3px] z-10`; প্রতিটি `flex-1 h-[2px] rounded-full bg-white/30 overflow-hidden` + `motion.div.h-full.bg-white.rounded-full` width `x<n?100% : x===n? ${o}% : 0%`, transition .05s।
- header: avatar `h-8 w-8 rounded-full object-cover border border-white/50`, username `text-[13px] font-semibold text-white`, `"just now"` `text-[12px] text-white/50`; mute toggle (VolumeX/Volume2, 22px) শুধু video story-তে; close X 24px।
- media: video হলে `gs` (`h-full w-full object-cover`, playsInline autoPlay preload auto, poster `y.poster`, fallbackSrc); নাহলে `motion.img` `src:y.avatar.replace("150","600")`, alt `"Story"`, `h-full w-full object-cover`, initial `{opacity:0,scale:1.05}` → `{opacity:1,scale:1}` .3s।
- gradient overlay `absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/30`।
- tap zones: left `absolute left-0 top-0 bottom-16 w-1/3 z-10` (prev), right same (next)।
- bottom: Input `flex-1 h-[40px] rounded-full bg-transparent border border-white/40 text-white text-[14px] placeholder:text-white/50 focus-visible:ring-0 px-4`, placeholder `"Send message"`; heart (24) ও Send (24) — **দুটোরই onClick নেই**।
- desktop-only prev/next: `hidden md:flex h-10 w-10 ... rounded-full bg-white/20 text-white z-10` (ChevronLeft/Right 20)।
- auto-advance: 30ms interval; video duration জানা থাকলে `currentTime/duration*100`, নাহলে 5s countdown; >=99.5 বা 5s হলে next story, শেষ হলে close।
- next video preload: detached `document.createElement("video")`, `preload="auto"`, `muted`, `src`, `load()`।
- মিউট state `c` initial `false` → `video.muted = false` অর্থাৎ story video প্রথমে **শব্দসহ** চলে (autoplay block হলে `Ar` নিজেই muted-এ retry করে)। **INFERRED** icon state এর সাথে mismatch হতে পারে।

---

## 7. Post card `Tb` (`B@314648`, প্রায় 7.2KB)

### 7.1 Header
**OBSERVED**:
- `div.flex.items-center.justify-between.px-3.py-2`
- avatar: `div.story-ring` → `div.rounded-full.bg-background.p-[1.5px]` → `img.h-[32px].w-[32px].rounded-full.object-cover` (মোট ~40px)।
- username button `text-[13px] font-semibold text-foreground`, verified হলে `ms` (custom SVG badge, 14px, `text-[hsl(var(--ig-blue))]`, `aria-label="Verified"`)।
- subtitle `p.text-[11px].text-muted-foreground.leading-tight` text `"Suggested for you"`।
- right: ellipsis button `text-foreground p-1 active:opacity-50 transition-opacity` + `qc` (lucide Ellipsis, 20px) — **onClick নেই** (`B@317148`)।

### 7.2 Media
**OBSERVED** (`B@317228`):
- `div.relative.select-none` `onDoubleClick:q`, ref `F`।
- loading placeholder: `!O && div.w-full.aspect-square.shimmer`।
- video (যদি `post.videoUrl`): `gs` ref, `src`, `fallbackSrc`, `poster`, className `se("w-full aspect-square object-cover transition-opacity duration-300", O?"opacity-100":"opacity-0 absolute inset-0")`, `muted loop playsInline`, `preload: priority?"auto":"metadata"`, `onLoadedData/onError → O=true`।
- image: `img[src=e.image, alt="Post"]` একই className; `loading: priority?"eager":"lazy"`, `fetchPriority: priority?"high":"low"`, `decoding:"async"`, `onLoad/onError → O=true`।
  - `priority = K<3` (প্রথম ৩টি post)।
- video autoplay নিয়ন্ত্রণ (`B@315296`): IntersectionObserver `{rootMargin:"200px 0px", threshold:.35}`; visible হলে `Ar(video,{muted:!0})`, নাহলে pause। `Ar` (`B@301804`) হলো `play()` helper; `Pr` (`B@302475`) pause (+ optional currentTime=0)।
- double-tap like overlay: `AnimatePresence` + `motion.div` `initial {scale:0,opacity:0}`, `animate {scale:1,opacity:1}`, `exit {scale:1.5,opacity:0}`, `transition {duration:.5, ease:[.175,.885,.32,1.275]}`, `absolute inset-0 flex items-center justify-center pointer-events-none`; ভিতরে `Lt` Heart 90px `fill-white text-white drop-shadow-2xl`; `S` state 900ms পর্যন্ত।

### 7.3 Actions row
**OBSERVED**:
- container `flex items-center gap-3 px-3 pt-3 pb-1`।
- like: `motion.button` `whileTap:{scale:.7}`, className `se("flex items-center gap-1.5", C&&"ig-like-bounce")`; heart 24px, liked হলে `fill-[hsl(var(--ig-like))] text-[hsl(var(--ig-like))]`, নাহলে `text-foreground`, `transition-colors duration-200`; count `text-[13px] font-medium text-foreground`।
- comment: `whileTap .8`, MessageCircle 24px `text-foreground` + inline `style:{transform:"scaleX(-1)"}`; count 0 হলে `""`।
- repost: `whileTap .8`, onClick শুধু `stopPropagation` (no-op), custom 24×24 SVG (4 path, `strokeWidth 2`), count।
- share: `whileTap .8`, `Er` custom share icon 22px (viewBox `285 165 230 230`), count।
- সব count `Mr` দিয়ে formatted (`B@308115`): <10000 হলে `toLocaleString`, তারপর K/M/B/T এক দশমিক (trailing `.0` বাদ)।

### 7.4 Caption block
**OBSERVED**:
- `div.px-3.pb-3.pt-1`
- `p.mt-0.5.text-[13px].text-foreground.leading-[18px]`: `<span.font-semibold>{username}</span> ` + caption; caption 80 অক্ষরের বেশি হলে `slice(0,80)+"..."` + button `"more"` (`text-muted-foreground`)।
- comments>0 হলে button `mt-1 text-[13px] text-muted-foreground`: `"View all N comments"`।
- time `p.mt-0.5.text-[10px].text-muted-foreground`: `timeAgo` (e.g. `"2h"`)।

### 7.5 State/handlers
**OBSERVED** hooks: like `[n,a]`, likes `[o,i]`, comments `[l,u]`, reposts `[c,h]`, shares `[f,p]`, username `[m,v]`, caption `[g,y]`, like-overlay `[S,b]`, comments-sheet `[T,k]`, share-sheet `[x,N]`, caption-expanded `[I,j]`, bounce `[C,D]`, media-loaded `[O,A]`, edit-modal `[W,J]`, edit-value `[H,X]`; refs `F` (media container), `_` (video), `z` (long-press timer), `B` (long-press fired)।

- like (`ue`): liked না হলে +1, হলে -1; 350ms bounce; **কোনো API/localStorage নেই**।
- double-tap (`q`): liked না হলে like +1 + bounce; heart overlay 900ms।
- long-press 2s (`L`): username/likes/comments/reposts/shares/caption-এ `onPointerDown` → 2s পরে edit modal খোলে, `H`-এ বর্তমান value; `onPointerUp/Leave` timer clear।
- edit Done (`G`): local state update (likes/comments/reposts/shares/username/caption)। persist হয় না।
- bookmark `useState(e.isBookmarked)` result discarded; save button নেই।
- comments button → `qi`; share → `Ji`।
- `e.id` reference দুবার আছে কিন্তু শুধু expression statement `e.id,void 0` — no-op (minifier artifact)।

---

## 8. Uploaded video card `Ab` (`B@322634`)

**OBSERVED**: feed-এ প্রথমে দেখানো হয় `A` (localStorage `ig_feed_videos` থেকে `Bi()`)। `article.border-b.border-border`:
- header একই avatar/story-ring/username/verified + `"Suggested for you"`; ডানে **Follow** button `rounded-lg bg-[hsl(var(--ig-blue))] px-4 py-[5px] text-[13px] font-semibold text-white active:opacity-80 transition-opacity` (onClick নেই, `B@325022`) + ellipsis (onClick নেই)।
- media `div.relative.select-none` `onDoubleClick:F` → `gs` video `w-full aspect-square object-cover` `muted loop playsInline autoPlay preload:"auto"`; heart overlay একই (90px, .5s, easing একই)।
- actions: like (bounce), comment, repost (no-op), share; caption 80-char truncate; `"View all N comments"`; timeAgo।
- `qi`, `Ji`, edit modal একই রকম; edit Done `H` → local + optional `onEdit(id, field, value)` (feed `Ab`-কে onEdit pass করে না)।
- দুইটি IntersectionObserver: একটি `preload="auto"`+`load()`-এর জন্য, আরেকটি `{threshold:.35}` play/pause-এর জন্য।
- কোনো shimmer placeholder নেই; video না এলে কালো area।

---

## 9. Comments sheet `qi` (`B@309202`)

**OBSERVED**:
- `AnimatePresence` → backdrop `fixed inset-0 z-[90] bg-black/50` (fade .2) → `motion.div` bottom sheet `absolute bottom-0 left-0 right-0 max-h-[70vh] rounded-t-xl bg-background flex flex-col`, spring `{damping:28, stiffness:350}`, initial/exit `{y:"100%"}`।
- handle `h-[4px] w-10 rounded-full bg-muted-foreground/20`।
- title bar `"Comments"` `text-[14px] font-bold text-foreground`, close X 20px `absolute right-4`।
- list: `flex-1 overflow-y-auto px-4 py-3 space-y-4`; প্রতিটি comment `flex gap-3`, avatar `h-8 w-8 rounded-full object-cover flex-shrink-0`, text `text-[13px]`, username bold, meta `mt-1 flex items-center gap-3 text-[11px] text-muted-foreground` (`timeAgo`, `N likes`, `Reply`), like heart 12px (liked হলে red fill)।
- composer: border-t, avatar 32px (hardcoded `https://i.pravatar.cc/150?img=47`), Input `flex-1 h-9 border-none bg-transparent text-[13px] focus-visible:ring-0 px-0`, placeholder `` `Add a comment for ${postUsername}...` ``, Enter → post; `"Post"` button `text-[hsl(var(--ig-blue))] font-semibold text-[14px]`।
- initial comments `kb` (`B@308424`, 6 mock comments from pravatar), নতুন comment user `"b4by_4ngel_"`, avatar `...img=47`।

---

## 10. Share sheet `Ji` (`B@312668`)

**OBSERVED**:
- backdrop `fixed inset-0 z-[90] bg-black/50`; bottom sheet `absolute bottom-0 left-0 right-0 rounded-t-xl bg-background pb-6`, spring একই।
- handle 4px; search row `h-[36px] rounded-[10px] bg-secondary flex items-center px-3` text `"Search"` (`text-[14px] text-muted-foreground`) — input নয়, শুধু span।
- contacts horizontal `flex gap-3 overflow-x-auto px-4 py-3 hide-scrollbar`; 6 জন (`sarah_j, mike.design, priya_k, alex.dev, nina_art, raj_photo`, pravatar)। avatar `h-[56px] w-[56px] rounded-full`, নাম `text-[11px] max-w-[64px] truncate`।
- divider `h-[0.5px] bg-border mx-4`।
- actions `flex justify-around px-4 py-4`: `Copy link` (Link icon), `Share to...` (`Er`), `SMS` (MessageCircle), `More` (Copy icon); icon circle `h-[56px] w-[56px] ... rounded-full bg-secondary`, icon 22px।
- যেকোনো tap → `Se.success(\`${label} — shared!\`)` + close (sonner toast)।

---

## 11. Modals

### 11.1 Clone terminal (header logo → `f=true`)
**OBSERVED** (`B@342716`):
- backdrop `fixed inset-0 z-[90] bg-black/80 flex items-center justify-center px-6`, click (loading না হলে) বন্ধ।
- card `w-full max-w-[340px] rounded-xl bg-black p-5 border border-[#22c55e]/40 shadow-[0_0_30px_rgba(34,197,94,0.25)] font-mono relative overflow-hidden`
- window dots: `w-2.5 h-2.5 rounded-full bg-red-500/80`, `bg-yellow-500/80`, `bg-[#22c55e]/80`; title `ml-2 text-[11px] text-[#22c55e]/70 tracking-wider` = `"root@insta:~$"`।
- lines: `p.text-[12px].text-[#22c55e]/80` → span `$` + `" ./clone_profile.sh"`; `p.text-[11px].text-[#22c55e]/60` → `"> enter target username to initialize clone..."`।
- input row `flex items-center gap-1 bg-[#22c55e]/5 border border-[#22c55e]/30 rounded px-3`: `">"`, `"@"` (15px), input `flex-1 bg-transparent py-2.5 text-[15px] text-[#22c55e] caret-[#22c55e] placeholder:text-[#22c55e]/30 outline-none font-mono`, placeholder `"target_user"`, Enter → clone; blinking cursor `w-2 h-4 bg-[#22c55e] animate-pulse`।
- Execute clone button: `w-full mt-3 py-2.5 rounded bg-[#22c55e] text-black text-[13px] font-bold tracking-wider flex items-center justify-center gap-2 disabled:opacity-60 hover:bg-[#16a34a] transition-colors shadow-[0_0_15px_rgba(34,197,94,0.4)]`; loading-এ LoaderCircle 14 `animate-spin` + `" [ EXECUTING... ]"`, নাহলে `"[ EXECUTE CLONE ]"`।
- Sync button: `w-full mt-2 py-2.5 rounded border border-[#22c55e]/40 bg-transparent text-[#22c55e] text-[13px] font-bold tracking-wider ... hover:bg-[#22c55e]/10`, title `"Clear cache and re-fetch live Instagram data"`, icon RefreshCw 14, text `"[ SYNC DATA ]"`।
- Abort: `w-full mt-2 py-2 text-[12px] text-[#22c55e]/50 hover:text-[#22c55e]/80 tracking-wider`, `"[ ABORT ]"`।
- Clone handler `D`: username validate `/^[a-zA-Z0-9._]{1,30}$/` → `await Ka(R)` → toast `` `Cloned @${R}` `` + `ur({action:"New Account Cloned",username:R})`; error toast `"Invalid username"` / `"Failed to clone account"` / server message।
- Sync handler `O`: `W1(username)` (localStorage থেকে `ig_cache_v26:<user>` মুছে) → `Ka(username,{force:!0})` → toast `` `Refreshed @${K}` `` + activity log। Input খোলার সময় `Zr()` (`ig_connected_username`) দিয়ে prefill।

### 11.2 Edit modal (`Tb`/`Ab` long-press)
**OBSERVED**: backdrop `fixed inset-0 z-[90] bg-black/50 flex items-center justify-center`; card `w-[280px] rounded-2xl bg-background p-5`; title `text-base font-bold text-foreground text-center mb-4 capitalize` = `"Edit <field>"`; caption হলে `textarea rows=3`, username হলে text input, নাহলে number input; সবই `w-full bg-secondary rounded-lg px-4 py-2.5 text-[14px]/[16px] text-foreground outline-none`, `autoFocus`; Done button `w-full mt-3 py-2.5 rounded-lg bg-[hsl(var(--ig-blue))] text-white text-[14px] font-semibold`।

### 11.3 Message Count modal (`l`)
**OBSERVED**: overlay + `w-[280px] rounded-2xl bg-background p-5`; heading `"Message Count"`; number input `w-full bg-secondary rounded-lg px-4 py-2.5 text-[16px] text-center`; Done → `i(Math.max(0,parseInt(c)||0))`।
**OBSERVED (anomaly)**: একে খোলার একমাত্র কোড `d.useCallback(()=>{...u(!0)},[o])` (`B@338628`) কোনো variable-এ assign করা নেই, তাই callback কখনো call হয় না → modal reachable নয়।

---

## 12. State/interaction inventory (feed root `rc`)

**OBSERVED** hooks:
| state | initial | কাজ |
|---|---|---|
| `t/s` | false | story viewer open |
| `n/a` | 0 | clicked story index |
| `o/i` | 2 | message count (unreachable modal) |
| `l/u` | false | message-count modal open |
| `c/h` | "" | message count input |
| `f/p` | false | clone terminal open |
| `m/v` | "" | clone username input |
| `g/y` | false | clone/sync loading |
| `S/b` | 0 | pull distance |
| `T/k` | false | refreshing |
| `x` ref | null | touch start Y |
| `A/F` | `Bi()` | uploaded videos (localStorage `ig_feed_videos`) |
| `H/X` | `nc` | pinned story order (shuffles 3–5 min) |

Effects: pinned shuffle timer; clone modal open হলে connected username prefill।
`Ce` memo: uploaded videos + posts combined।

---

## 13. Data logic (কোথা থেকে feed-এর ডেটা আসে)

**OBSERVED**:

### API endpoint
`Zd(username, type="all", opts)` (`B@271665`) → `POST ${mn}/api/instagram-scraper` যেখানে `mn=""` (`B@270784`, same-origin)। Body: `{username, type}` + optional `force`, `pages`, `cursor`। Headers: `Content-Type: application/json`, `apikey` (Supabase anon JWT const `As`), `x-trace-id`, `x-access-key` (license key), `x-device-fp`, + `Authorization: Bearer <anon JWT>`। Timeout `AbortSignal.timeout(15e4)` = 150s। Response headers log: `x-trace-id, x-cache, x-cache-age, x-duration-ms, x-cache-stats, x-cache-heatmap`; console prefix `[ig-scraper]`। In-flight dedupe `Map` key: `${username}::${type}::p${pages}::${force?"f":""}` / cursor variant।

### Discover (feed-এর source)
`J1()` (`B@274695`): `POST /api/instagram-scraper` body `{discover:!0}`, timeout 20s → `json.accounts[]`।
`Lb()` (`B@332336`): প্রতিটি account → `Db(account)` → posts+reels merge → `{fetchedAt:Date.now(), posts, reels}`।
`Db` (`B@331031`): profile `{username, fullName, avatar: Ke(avatarUrl), isVerified}`; posts `slice(0,8)` (thumbnail ছাড়া skip), reels `slice(0,8)` (videoUrl ছাড়া skip); প্রতিটিতে `likes/comments/shares/reposts/views/takenAt/timeAgo`, thumbnail ও video fallback `Ke()` proxy দিয়ে। `Ke` (`B@273...`): শুধু `cdninstagram.com|fbcdn.net|instagram.com|socialhubapi.com|clipssaver.com` host হলে `/api/ig-image-proxy?url=<encoded>`।

### Cache (localStorage + memory)
- key `Xi = "discover_feed_v8_global"`; TTL `rh = 30*60*1000` (30 min)।
- in-memory `Ps`, subscriber set `Wa`; `Vb` subscribe, `ec` notify।
- `Ha()` localStorage পড়ে; `Qi()` fetch করে localStorage-এ লেখে; `Fb()` memory/localStorage cache থাকলে সাথে সাথে return, stale হলে `requestIdleCallback(timeout 3s)`/`setTimeout 800ms`-এ background refresh; cache না থাকলে `Qi()` await।
- `Zi()` (`B@333288`) hook: `{cache, loading, error}`; error message `"Failed to load feed"`।
- `zb()` (`B@333767`): `cache.posts` → `ah(posts, ih()+oh*977)` deterministic shuffle; `loading = loading && posts.length===0`; `{posts,loading,error}`।
- `ah` = seeded Fisher-Yates (Lehmer LCG, `n*16807%2147483647`); `ih()` = `yyyyMMdd` (date seed) → প্রতিদিন order বদলায়, pull-refresh-এ `oh` increment-এও বদলায়।
- `$b()` (`B@334816`): stories = `Bb(cache)` → unique profiles posts+reels থেকে, `Ib` celebrity order অনুযায়ী sort; খালি হলে localStorage `discover_stories_v5_celebs` fallback (30 min-এর বেশি পুরোনো হলে videoUrl/videoFallbackUrl বাদ), নাহলে signature বদলালে সেই cache লেখে।
- `Ib` (`B@330105`): 20 accounts — `selenagomez, therock, kyliejenner, arianagrande, kimkardashian, mrbeast, realdonaldtrump, cristiano, leomessi, theclips.agency, getclipify, jannatzubair29, anushkasen0408, bhuvan.bam22, avneetkaur_13, mostlysane, lelepons, ashishchanchlani, barkhasingh03, ahsaaschanna_`।
- `Ka(username,{force})` (`B@289190`): clone/refresh → `Zd(username,"all",{pages:30,force})`, তারপর `Ey` cache/UI update, `K1` connected username, `Xn` reels save, `ig-account-cloned` event dispatch।

### Feed-এ কোনো pagination নেই
সব cached posts একবারে render হয়; infinite scroll নেই; feed interactions (like/comment/share) কোনো API-তে যায় না।

### Loading / empty / error
- Loading: `W && B.length===0 && A.length===0` → `Eb(count:3)` skeleton (`Pb`: header avatar 32 + line 32, square shimmer, দুটি লাইন)।
- Empty: skeleton-এর পরে কিছুই render হয় না — **কোনো empty state নেই**।
- Error: `zb()` error return করে, কিন্তু `rc` শুধু `{posts,loading}` destructure করে → **error UI নেই** (OBSERVED)।

---

## 14. CSS tokens ও class behavior

**OBSERVED** (`C` = index-ImgSize02.css):

`:root` (`C@4765`): `--background:0 0% 100%; --foreground:0 0% 4%; --secondary:0 0% 93%; --muted:0 0% 96%; --muted-foreground:0 0% 45%; --border:0 0% 90%; --radius:.75rem; --ig-blue:204 93% 54%; --ig-like:0 100% 50%`।
`.dark` (`C@5739`): `--background:213 22% 6%; --foreground:0 0% 98%; --secondary:213 21% 13%; --muted:213 21% 13%; --muted-foreground:215 14% 65%; --border:215 21% 16%`। `--ig-like`/`--ig-blue` dark-এ override হয় না।
`body` (`C@6695`): system font stack (`-apple-system, BlinkMacSystemFont, Segoe UI, Roboto, Helvetica, Arial, sans-serif`), `overscroll-behavior-y:none`, `padding-bottom:env(safe-area-inset-bottom,0px)`।

Custom classes:
- `.app-topbar` (`C@59049`): safe-area left/right `max(12px, env(...))`, `touch-action:manipulation`।
- `.story-ring` (`C@59422`): উপরে দেখানো gradient।
- `.hide-scrollbar` (`C@59583`): scrollbar লুকায়।
- `@keyframes shimmer` (`C@59728`) + `.shimmer` (`C@59809`): `linear-gradient(90deg,hsl(var(--secondary)) 25%,hsl(var(--muted)),hsl(var(--secondary)) 75%)`, `background-size:200% 100%`, `animation:shimmer 1.5s ease-in-out infinite`।
- `@keyframes ig-like-bounce` (`C@60857`) + `.ig-like-bounce` (`C@60978`): `0% scale(1) → 25% scale(1.3) → 50% scale(.95) → 100% scale(1)`, `.35s ease-out`।
- `.animate-fade-in` (`C@21690`): `fade-in .28s ease-out both`; keyframes `translateY(4px)→0`।
- `@keyframes story-ring-spin` (`C@...`): defined কিন্তু JS-এ কোথাও ব্যবহৃত নয় (OBSERVED)।
- `.app-scroll-shell` class JS-এ ব্যবহৃত কিন্তু CSS-এ কোনো rule নেই (OBSERVED)।

Tailwind utility-এর হিসাব: `pb-16`=64px, `min-h-16`=64px, `h-11/w-11`=44px, `px-3`=12px, `gap-2`=8px, `pt-4`=16px, `pb-3`=12px, `top-2`=8px, `h-[2px]`, `text-[11px]` ইত্যাদি।

---

## 15. Overlay scripts এই screen-এ কী করে

### 15.1 `perf-02.js` (global, defer)
**OBSERVED** (পুরো ফাইল, 94 lines):
- `MutationObserver(document.body,{childList:true,subtree:true})` → প্রতি DOM change-এ `apply()`।
- প্রতিটি `img:not([data-perf])`: `data-perf=1`; `getBoundingClientRect().top > innerHeight*1.5` হলে `loading="lazy"`, নাহলে `"eager"` (তবে আগে থেকে loading থাকলে override করে না); `decoding="async"`।
  - Feed-এ: stories-এর img আগে থেকেই eager; post image-এ priority অনুযায়ী eager/lazy; header wordmark-এ loading ছিল না → viewport-এ থাকায় eager হবে।
- প্রতিটি `video:not([data-perf])` যেখানে `muted && !controls && offsetWidth>0 && offsetWidth<=420`: `autoplay` remove, `preload="metadata"`, pause, far offscreen (`top>2*innerHeight || bottom<-innerHeight`) এবং `readyState===0` হলে `src` সরিয়ে `data-perfSrc`-এ রাখে, IntersectionObserver-এ observe, এবং first frame paint করে (readyState>=1 হলে `currentTime=0.1`)।
  - Feed-এর `gs` video muted, controls নেই, width ≤430 → বেশিরভাগ ফোনে (≤420px width) match করে। ফলে feed video-গুলো metadata-only preload + first-frame seek পায়। অ্যাপের নিজের IO (threshold .35) visible হলে আবার play করে — দুটো observer একসাথে চলে (INFERRED: bandwidth বাঁচে, কিন্তু pause/play race সম্ভব)।
  - Story viewer-এর video শুরুতে unmuted (muted=false) তাই প্রথমে match করে না; mute করলে match করবে (INFERRED)।
- কোনো DOM node সরায় না, শুধু attribute বদলায়।

### 15.2 `key-ui-11.js` (defer)
**OBSERVED**: এটা key-entry পেজের premium overlay। Feed-এ এর প্রভাব শুধু global CSS (lines 40–41): `html{background:#ffffff;} body:not(.keyui-active){background:#ffffff !important;}` এবং `@media (prefers-color-scheme:dark){html{background:#000000;} body:not(.keyui-active){background:#000000 !important;}}`। ফলে feed-এ body background theme variable-এর বদলে জোর করে সাদা/কালো হয়; ভিতরের `Gw` shell-এর `bg-background` দৃশ্যমান অংশ ঠিক থাকে।

### 15.3 `graph-scrub-07.js`
**OBSERVED**: শুধু Recharts SVG graph-এ finger scrub/tooltip যোগ করে। Feed-এ কোনো graph নেই → এই screen-এ কোনো প্রভাব নেই।

### 15.4 `telegram-web-app.js`
HTML-এ load হয়; `O1()` Telegram colorScheme dark হলে `dark` class দেয় → feed-এর dark variant চালু হতে পারে। `L1()` initData থাকলে auth গেটে ব্যবহার হয়।

---

## 16. OBSERVED anomalies / dead code

1. `Message Count` modal খোলার callback (`B@338628`) কোনো variable-এ assign করা নেই → unreachable।
2. `input[type=file][accept="video/*"]` (`B@340803`) hidden; `ref.click()` কোথাও নেই → upload path unreachable।
3. Post header ellipsis (`Tb`, `B@317148`), header notification heart, `Ab`-এর Follow (`B@325022`) — onClick নেই।
4. Repost button শুধু `stopPropagation` করে — no-op (long-press edit ছাড়া)।
5. Like/comment/share/repost/caption edits শুধু local state; reload-এ হারিয়ে যায় (কোনো API/localStorage call নেই)।
6. `useState(e.isBookmarked)`-এর result discarded; save/bookmark UI নেই।
7. `rc` error state ignore করে; empty state নেই।
8. Story viewer-এর heart ও send button-এ handler নেই।
9. কোনো modal/overlay body scroll lock করে না (OBSERVED কোনো `overflow:hidden` set নেই)।
10. `story-ring-spin` keyframes unused; `app-scroll-shell` class CSS-হীন।
11. `Tb`-এর article-এ কোনো border/divider নেই; `Ab`-তে `border-b border-border` আছে।
12. `rc`-তে `e.id,void 0` দুবার no-op expression।

---

## 17. INFERRED notes

- `Qa`/`Hs` = react-router-এর `useLocation`/`useNavigate` (usage: `t.pathname`, `e("/create")`); exact export names react-vendor import line থেকে।
- `se` = `clsx` + `tailwind-merge` ভিত্তিক `cn` helper।
- `le` = framer-motion-এর `motion` factory (`motion.div/button/img`), `mt` = `AnimatePresence` (`B@118297`)।
- Mobile double-tap → `dblclick` synthesis browser-ভেদে ভিন্ন হতে পারে; তাই double-tap like mobile-এ সবসময় কাজ করবে এমন নিশ্চয়তা কোডে নেই।
- Story video প্রথমে শব্দসহ চলে; autoplay policy block করলে `Ar` muted retry করে, কিন্তু UI icon ততক্ষণ unmuted দেখায়।
- `/profile-pic.png` asset list-এ নেই; own story avatar 404 হলে `ui-avatars` fallback পায়, bottom nav profile avatar initials-এ fallback পায়, কিন্তু অন্য কিছু জায়গায় broken image হতে পারে।

---

## 18. সংক্ষিপ্ত সারমর্ম

Feed screen (`rc`, `B@336008`) হলো একটি Instagram-ক্লোন home feed: sticky 64px header (create +, IG wordmark → clone terminal, heart), horizontal stories tray (70px ring avatar, 86px columns), pull-to-refresh (threshold 35px, max 100), তারপর full-width square post cards (image/video, double-tap like heart, like/comment/repost/share counts, 80-char caption truncate), bottom nav-এর জন্য 64px padding। ডেটা আসে `discover_feed_v8_global` localStorage/memory cache থেকে, যা `/api/instagram-scraper`-এ `{discover:true}` POST করে 20টি account-এর posts/reels (per account max 8+8) normalize (`Db`) করে বানায়; TTL 30 মিনিট, stale-while-revalidate, deterministic দৈনিক shuffle। সব social interaction local-only, কোনো persist নেই; clone/refresh ছাড়া কোনো write API নেই। `perf-02.js` image lazy-loading ও muted thumbnail-video-এর first-frame/bandwidth optimization যোগ করে; `key-ui-11.js` শুধু body background override করে; `graph-scrub-07.js`-এর কোনো প্রভাব নেই।
