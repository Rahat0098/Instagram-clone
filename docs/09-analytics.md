# 09 — ANALYTICS / INSIGHTS screens (`/analytics*`) — deep static analysis

> **টার্গেট:** `instagram.ebhedhhe.online`-এর WebAPK-মিরর `rea-instagram/web-target/`।
> **ফাইল:** `AnalyticsScreen-BSjIyrY7.js` (8,753 B), `InsightsScreen-CeOp1nwm.js` (39,614 B), `FollowersDetailScreen-BbDhkH4B.js` (16,950 B), `InteractionsDetailScreen-D-3uj_Zz.js` (12,971 B), `CreatorSettingsScreen--am9orRZ.js` (1,415 B), `InsightDetailSkeleton-Pc2y8QQ3.js` (2,104 B), `insightTopReels-DayGRTCR.js` (2,426 B), মূল bundle `index-ImgSize07.js` (463,402 B), CSS `index-ImgSize02.css` (102,103 B)।
> **সীমা:** শুধু static reading — অ্যাপ বা তার JS একবারও execute করা হয়নি, কোনো টার্গেট ফাইল modify করা হয়নি। ফাইলগুলো এক-লাইনের minified; পড়ার সুবিধার্থে নিজের লেখা একটি টোকেনাইজার দিয়ে (শুধু লাইন ভেঙে) কপি pretty-print করা হয়েছে — কনটেন্ট অপরিবর্তিত।
> **কনভেনশন:** `[OBSERVED]` = কোডে সরাসরি দেখা; `[INFERRED]` = কোডের আচরণ থেকে যুক্তি। Byte offset: `AS@1495` = `AnalyticsScreen-BSjIyrY7.js`-এর byte 1495; `B@457282` = main bundle; `C@59196` = CSS। Chunk-এর ভিতরের ছোট detail-এ formatted line (`IS fmt L1517`) বা distinctive snippet উদ্ধৃত।

**সংক্ষিপ্ত ফাইল-নাম:**

| সংক্ষেপ | ফাইল |
|---|---|
| `B` | `index-ImgSize07.js` (main bundle) |
| `AS` | `AnalyticsScreen-BSjIyrY7.js` |
| `IS` | `InsightsScreen-CeOp1nwm.js` |
| `FD` | `FollowersDetailScreen-BbDhkH4B.js` |
| `ID` | `InteractionsDetailScreen-D-3uj_Zz.js` |
| `CS` | `CreatorSettingsScreen--am9orRZ.js` |
| `SK` | `InsightDetailSkeleton-Pc2y8QQ3.js` |
| `TR` | `insightTopReels-DayGRTCR.js` |
| `C` | `index-ImgSize02.css` |

---

## 0. Route map, shell ও entry points

**OBSERVED** — route table (`B@459394` থেকে):

```jsx
r.jsx(Fe,{path:"/analytics",element:r.jsx(Ow,{})}),
r.jsx(Fe,{path:"/analytics/views",element:r.jsx(zw,{})}),
r.jsx(Fe,{path:"/analytics/interactions",element:r.jsx(Uw,{})}),
r.jsx(Fe,{path:"/analytics/followers",element:r.jsx(Bw,{})}),
r.jsx(Fe,{path:"/analytics/settings",element:r.jsx($w,{})}),
```

- `/analytics` → `Ow` = `AnalyticsScreen` (`B@459504`-এ path string)।
- `/analytics/views` → `zw` = `InsightsScreen` (`B@459555`)।
- `/analytics/interactions` → `Uw` = `InteractionsDetailScreen` (`B@459612`)।
- `/analytics/followers` → `Bw` = `FollowersDetailScreen` (`B@459676`)।
- `/analytics/settings` → `$w` = `CreatorSettingsScreen` (`B@459737`)।

Lazy loading (`B@455632` অঞ্চলে): `Ow=d.lazy(()=>pt(()=>import("./AnalyticsScreen-BSjIyrY7.js"),...))`, `zw=d.lazy(()=>pt(()=>import("./InsightsScreen-CeOp1nwm.js"),...))`, `Bw=d.lazy(()=>...FollowersDetailScreen...)`, `$w=d.lazy(()=>...CreatorSettingsScreen...)`। [OBSERVED]

**Shell:** `Gw` (`B@456687`) — `div.app-scroll-shell.mx-auto.max-w-[430px]...`; bottom nav শুধু তখনই render হয় যখন `s=t.pathname.startsWith("/reel-insights/")||t.pathname.startsWith("/analytics")` **false** (`B@457282`)। অর্থাৎ `/analytics*`-এর সব screen-এ bottom navigation নেই। [OBSERVED]

**Entry points:** profile screen-এর "Professional dashboard" card (`B@443854`) tap করলে `l("/analytics")`; Edit-profile modal-এ "Professional dashboard — views (last 30 days)" field (`B@390400`)। [OBSERVED]

---

## 1. Shared building blocks

### 1.1 `InsightDetailSkeleton` (`SK`) — skeleton primitives

**OBSERVED** (`SK@383` "animate-pulse"):

```js
function e({className:d,...a}) { return s.jsx("div",{className:n("animate-pulse rounded-md bg-muted", d), ...a}) }
```

Export: `t as C` = lucide `Check` icon (path `M20 6 9 17l-5-5`), `x as I` = full-page skeleton, `e as S` = shimmer block।

Full-page skeleton `x` tree:

```
div.min-h-screen.bg-background.animate-fade-in
├─ div.sticky.top-0.z-40.flex.items-center.justify-between.px-4.h-[48px].bg-background
│  ├─ div.flex.items-center.gap-4
│  │  ├─ block h-6 w-6 rounded
│  │  └─ block h-4 w-32 rounded
│  └─ block h-6 w-6 rounded-full
└─ div.px-4.pt-4.space-y-6
   ├─ block h-8 w-36 rounded-full
   ├─ div.space-y-3  →  h-4 w-24 · h-10 w-40 · h-3 w-56
   ├─ block h-3 w-full rounded-full
   ├─ div.flex.items-center.gap-4 → h-3 w-20 · h-3 w-20
   ├─ div.pt-2.space-y-3 → h-4 w-40 · h-3 w-full · h-3 w-5/6 · h-3 w-4/6
   ├─ div.pt-2.space-y-3
   │  ├─ h-4 w-32
   │  └─ div.grid.grid-cols-4.gap-2 → 4 × aspect-[3/4] w-full rounded-md
   └─ 2 × div.space-y-3.pt-2
      ├─ h-4 w-36
      └─ 4 × div.flex.items-center.justify-between → h-3 w-32 · h-3 w-10
```

সব block-এ `bg-muted` + `animate-pulse`।

### 1.2 `insightTopReels` (`TR`) — top-reels helper + number formatter + decimal input

**OBSERVED** (exports `D`=decimal input, `M as f`=formatter, `R as g`=topReels):

- `D` (`TR` fmt L15-52): `<input type="text" inputMode="decimal">`, state string; `onChange`-এ regex `/^-?\d*\.?\d*$/` পাশ করলে `parseFloat` করে number হিসেবে onChange; `onBlur`-এ normalize; externally value বদলালে (focus না থাকলে) sync।
- Date pool `m = ["3 Apr","1 Apr","31 Mar","16 Mar","12 Mar","8 Mar"]`।
- `l(t)=t.replace(/\.?0+$/,"")`; `M` formatter: `>=1e12` T, `>=1e9` B, `>=1e6` M, `>=1e3` K (এক দশমিক, trailing zero বাদ), নাহলে `String(Math.max(0,Math.round(t)))`।
- `b(videoUrl, thumb)`: `streamable.com` হলে `https://cdn-cf-east.streamable.com/image/<id>.jpg`, নাহলে thumb বা `""`।
- `A(item)=item.thumbnail || b(item.videoUrl)`।
- `S()`: `localStorage["ig_connected_username"] || localStorage["ig_active_profile_username"] || "just4abhii"` (`TR@1277`/`TR@1324`/`TR@1355`)।
- `j(username)` = main account কিনা: `username==="just4abhii" || username.toLowerCase()===<main profile username>.toLowerCase() || accountRegistry[username]?.profile===<main profile>`।
- `V(metric, n)`: stored reels → `{image, videoUrl, value:M(metricValue), date: graphStartDate || m[index%6], sortValue}`; image/video না থাকলে বাদ; `sortValue` desc; প্রথম `n`টি।
- `$(username, metric, n)`: অন্য account-এর synthetic values — `base=max(500,round(followers*0.4))`, decay `1/(1+index*0.35)`, likes = `round(d*.08)`, follows = `max(1,round(d/12000))`।
- `R(metric, n=4)`: main account হলে `V`, নাহলে `$`।

### 1.3 CSS tokens ও analytics-সংশ্লিষ্ট class

**OBSERVED** (`C`):

| selector | exact value | offset |
|---|---|---|
| `.ig-bar-gradient` | `background:linear-gradient(90deg,#e040fa,#d502f9);border-radius:9999px` | `C@59196` |
| `.ig-bar-track` | `background:#f0f0f0` | `C@59284` |
| `.dark .ig-bar-track` | `background:#2a2b30` | `C@59323` |
| `.ig-bar-magenta` | `background:#f72fd8` | `C@59356` |
| `.ig-bar-pink` | `background:#f77be8` | `C@59391` |
| `.insights-summary-card` | `background:hsl(var(--insights-summary))` | `C@59993` |
| `.insights-loading-surface` | `overflow:hidden;background:hsl(var(--insights-loading));animation:insights-loading-settle 1.4s ease-out both` | `C@60056` |
| `.insights-loading-surface:after` | `content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 0%,hsl(var(--insights-loading-shine)/.6) 50%,transparent 100%);transform:translate(-100%);animation:insights-loading-sweep 1.25s linear infinite` | `C@60191` |
| `.insights-value-reveal` | `transition:opacity .1s ease-out` | `C@60452` |
| `@keyframes insights-loading-settle` | `0%{background-color:hsl(var(--insights-loading))}to{background-color:hsl(var(--insights-summary))}` | `C@60517` |
| `@keyframes insights-loading-sweep` | `to{transform:translate(100%)}` | `C@60651` |
| `@media (prefers-reduced-motion: reduce)` | `.insights-loading-surface,.insights-loading-surface:after{animation:none}.insights-value-reveal{transition:none}` | `C@60745` |
| `.hide-scrollbar` | scrollbar লুকায় (webkit + firefox) | `C@59536` |
| `.no-scrollbar` | `::-webkit-scrollbar{display:none};-ms-overflow-style:none;scrollbar-width:none` | `C@61179` |
| `*` | `scrollbar-width:none;-ms-overflow-style:none` (গ্লোবালি scrollbar লুকানো) | `C@61225` অঞ্চল |
| `.insight-image-viewport` / `.insight-sized-image` / `.insight-image-size-controls` / `.insight-image-save` | image-sizing helper styles | `C@101410` |

Token (`:root`/`.dark`) মান: `--ig-blue:204 93% 54%`, `--ig-like:0 100% 50%`, `--insights-summary:210 13% 94%` / dark `240 3% 11%`, `--insights-loading:180 14% 97%` / dark `213 18% 14%`, `--insights-loading-shine:0 0% 100%` / dark `213 14% 20%` (prior report 05-এ পূর্ণ টেবিল)।

`.dark` variant শুধু icon-এ: `dark:invert` (`AS` fmt L165,175,234,244,343)। বাকি সব theme token-ভিত্তিক।

### 1.4 Storage helpers ও scope

**OBSERVED**:

- Scope key `es()` (`B@231770`): `k<keyHash>_a<account>`; `Hd(e)=` `` `${e}__${es()}` ``।
- `h1(e)` (`B@231770`): scoped raw localStorage getter; scoped key না থাকলে unscoped key দেখে, current account `"default-account"` হলে migrate করে; না পেলে `null`।
- `f1(e,t)` = scoped setter; `Js(e,t)` = `JSON.parse(h1(e))` else default `t` (`B@232488`); `$s(e,t)` = `f1(e, JSON.stringify(t))` (`B@232559`)।
- `qd()` (`B@249927`) = account-version hook: `useState(0)` + eventos `"active-username-changed"`, `"reel-insights-updated"`, `"ig-account-cloned"`, `"ig-avatar-updated"`, … শুনে counter বাড়ায়। এই screen-গুলো এটি দিয়ে account বদলালে data re-read করে।
- IndexedDB insights backup (`B@460053`): `qa="insights:ig_insights_v1:"`; `Jw()` সব entry Map `fr`-এ load; `h2()` current scope-এর snapshot `{savedAt,data}`; `f2(e,t)` `{savedAt:t,data:e}` localStorage-এর পাশাপাশি IndexedDB-তে রাখে (`qw=typeof indexedDB<"u"`); ব্যর্থ হলে `console.warn("[Insights] IndexedDB backup write failed")`।

---

## 2. `/analytics` — Professional dashboard (`AnalyticsScreen`, `AS`)

### 2.1 Component tree

`J` = default export (`AS` fmt L96-580)।

```
J (AnalyticsScreen)
├─ (f === true)  S  = InsightDetailSkeleton full page   ← 550 ms
└─ div.pb-4.min-h-screen.bg-background.select-none.overflow-x-hidden.relative.text-foreground
   ├─ header.sticky.top-0.z-40.flex.items-center.justify-between.px-4.h-[48px].bg-background
   │  ├─ div.flex.items-center.gap-4
   │  │  ├─ button → navigate("/profile") · ArrowLeft 24/2
   │  │  └─ h1 "Professional dashboard"  (onDoubleClick → edit toggle + vibrate)
   │  └─ div.flex.items-center.gap-3
   │     ├─ (edit mode) button → save&close · Check 18/3
   │     └─ button → navigate("/analytics/settings") · img gear 38×38
   ├─ div
   │  ├─ div.px-4.pt-5.pb-3
   │  │  ├─ div.flex.justify-between.items-center.mb-2  (h2 "Insights" + dateRangeLabel)
   │  │  ├─ div.h-px.bg-border/60.mb-1
   │  │  └─ j.map → div.flex.justify-between.items-center.h-[44px].cursor-pointer
   │  ├─ div.h-[6px].bg-secondary/50
   │  ├─ div.px-4.pt-4.pb-2   ("Your tools")
   │  ├─ div.h-[6px].bg-secondary/50
   │  └─ div.px-4.pt-4.pb-6   ("Tips and resources")
   └─ k (AnimatePresence)
      └─ (edit mode) y.div (motion) → button "SAVE CHANGES"
```

### 2.2 State

**OBSERVED** (fmt L96-127):

| state | initial | কাজ |
|---|---|---|
| `t` | `N("ig_dashboard_data_v2", R)` (`N`=`Js`) | dashboard data |
| `a` | `false` | edit mode |
| `f` | `true` | skeleton; `setTimeout(550)` পরে false |

Effect: `[t]` বদলালেই `h("ig_dashboard_data_v2", t)` (`h`=`$s`) → প্রতিটি keystroke-এ persist। `d()` = save + `c(false)` (edit বন্ধ)। `x(field,value)` = generic setter।

### 2.3 Default dataset

**OBSERVED** (`AS@1436` "10 Feb-11 Mar"):

```js
R = { views:"11.6K", interactions:"1.4K", newFollowers:"54", contentShared:"14", dateRangeLabel:"10 Feb-11 Mar" }
```

`interactions` কখনো render হয় না — **dead data** [OBSERVED]।

### 2.4 Exact UI

**Header** [OBSERVED, fmt L296-347]:
- `header` class `sticky top-0 z-40 flex items-center justify-between px-4 h-[48px] bg-background`।
- Back button `text-foreground`, `ArrowLeft` (`W`) size 24 strokeWidth 2 → `r("/profile")`।
- `h1` class `text-[17px] font-bold select-none`, text `"Professional dashboard"` (`AS@4463`), `onDoubleClick` → `c(s=>!s)` + `window.navigator.vibrate && window.navigator.vibrate(50)` (`AS@4440`)। Single tap-এ কিছুই হয় না।
- Edit mode-এ save button class `bg-[#0095f6] text-white p-1.5 rounded-full shadow-lg`, `Check` (`p`) 18 strokeWidth 3।
- Gear button class `w-[40px] h-[40px] flex items-center justify-center`; img `src="/assets/icon-settings-gear-BJLM9kXW.png"` alt `"Settings"` class `w-[38px] h-[38px] object-contain dark:invert`; tap → `/analytics/settings`।

**Insights block** [OBSERVED, fmt L350-436]:
- `h2` `text-[15px] font-bold text-foreground` text `"Insights"`।
- Date range: normal-এ `span.text-[13px].text-muted-foreground`; edit-এ `input.text-[13px].text-muted-foreground.bg-secondary.rounded.px-2.py-0.5.outline-none.text-right.w-28`।
- Divider `h-px bg-border/60 mb-1`।
- 3টি row, প্রতিটি `onClick` = `!a && s.route && r(s.route)`, class `flex justify-between items-center h-[44px] cursor-pointer`:
  - label `span.text-[14px].text-foreground`।
  - right `div.flex.items-center.gap-1`: `hasArrow && !a` হলে trending SVG (`width/height 24`, viewBox `0 0 24 24`, stroke `currentColor`, strokeWidth `1.6`, class `text-green-500`, line `10,14→18,6`, polyline `12 6 18 6 18 12`); value `span.text-[14px].font-semibold` বা edit-এ `input.bg-secondary.rounded.px-2.py-0.5.w-20.text-right.font-semibold.text-[14px].outline-none`; শেষে `ChevronRight` (`l`) size 15 strokeWidth 2 class `text-muted-foreground/60`।
  - Rows: `Views` → `/analytics/views` (hasArrow), `New followers` → `/analytics/followers` (hasArrow), `Content you shared` (hasArrow=false, route=null → inert)।

**Your tools** [OBSERVED, fmt L441-505]:
- Header: `h2.text-[15].font-bold` `"Your tools"` + `button.text-[14px].text-[#0095f6].font-semibold` `"See all"` (`AS@6794`) — **onClick নেই**।
- প্রতিটি item `div.flex.items-center.gap-4.h-[52px]`:
  - icon wrapper `text-foreground w-[28px] flex items-center justify-center shrink-0`।
  - `div.flex-1.flex.items-center.justify-between.min-w-0` → বাম `div.flex.flex-col.min-w-0.flex-1` (label `text-[14px]`, optional subtitle `text-[12px].text-muted-foreground.leading-tight.mt-0.5.truncate`) + ডান `div.flex.items-center.gap-2.ml-2.shrink-0` (optional badge + `ChevronRight` 15 muted)।
- Badge: `bg-[#4F46E5] text-white text-[11px] font-bold px-2 py-[1px] rounded-full`।
- Items (ক্রম অনুযায়ী): `Monthly recap` (History icon 24/2.2, badge `"New"`, subtitle `"See what you made happen last month."`), `Best practices` (`/assets/icon-bestpractices-D8f_aZSY.png`, `New`), `Inspiration` (`/assets/icon-inspiration-C98eFTY3.png`), `Partnership ads` (custom svg 24), `Ad tools` (custom svg 24), `Branded content` (`/assets/icon-branded-C7oaegCv.png`, subtitle `"Partner with a brand or creator for your next post"`), `Trial reels` (`/assets/icon-trial-reels-BpcErgr4.png` 22×22, `New`), `Gifts` (Gift icon), `Saved replies` (Send icon, subtitle `"Save replies to common questions"`)। img icon class `w-[24px] h-[24px] object-contain dark:invert`।
- সব item-ই plain `div` — **কোনো onClick নেই**।

**Tips and resources** [OBSERVED, fmt L510-547]: `h2.text-[15].font-bold.mb-2` `"Tips and resources"`; `Trending audio` (custom svg polyline `3 17 7 13 11 16 17 7 21 11`), `Other helpful resources` (Link2 icon `L`)। রো-স্টাইল আগের মতোই `h-[52px]`।

**Save bar** [OBSERVED, fmt L549-578]: `AnimatePresence` (`k`) → edit mode-এ `motion.div` class `fixed bottom-10 left-0 right-0 flex justify-center z-[60]`, `initial {y:100,opacity:0}` → `animate {y:0,opacity:1}` → `exit {y:100,opacity:0}`; button class `bg-[#0095f6] text-white font-bold py-3 px-10 rounded-full shadow-2xl active:scale-[0.98] flex items-center gap-2 text-[14px]`; ভিতরে Check 18 + `"SAVE CHANGES"` (`AS@8706`)।

### 2.5 Logic ও interactions

- Skeleton: mount-এ 550 ms [OBSERVED]।
- Edit mode শুধু header title-এ **double click/double tap**-এ; `navigator.vibrate(50)` [OBSERVED]।
- Edit mode-এ: date range input, 3 row value input, header Check button, floating SAVE CHANGES। সব value বদলালেই effect-এ localStorage-এ persist হয়; `d()` আবার save করে edit বন্ধ করে [OBSERVED]।
- Row tap শুধু non-edit mode-এ route করে; edit mode-এ input focus-এর জন্য click consume হয় না কিন্তু `!a` false হওয়ায় navigate হয় না [OBSERVED]।
- Pull-to-refresh নেই, swipe gesture নেই, long-press নেই, modal/sheet নেই (floating save bar ছাড়া) [OBSERVED]।

### 2.6 Wireframe

Default:

```
┌──────────────────────────────────────────────┐
│ ←   Professional dashboard                 ⚙ │ 48px sticky
├──────────────────────────────────────────────┤
│ Insights                       10 Feb-11 Mar │
│ ──────────────────────────────────────────── │
│ Views                                11.6K ↗›│
│ New followers                           54 ↗›│
│ Content you shared                        14 ›│
├──────────────────────────────────────────────┤ 6px
│ Your tools                          See all  │
│ 🕘 Monthly recap                    New  ›    │
│    See what you made happen last month.       │
│ 🖼 Best practices                   New  ›    │
│ 🖼 Inspiration                          ›    │
│ ✨ Partnership ads                      ›    │
│ 📈 Ad tools                             ›    │
│ 🖼 Branded content                      ›    │
│    Partner with a brand or creator…           │
│ 🖼 Trial reels                      New  ›    │
│ 🎁 Gifts                                ›    │
│ ↩ Saved replies                        ›    │
│    Save replies to common questions          │
├──────────────────────────────────────────────┤ 6px
│ Tips and resources                           │
│ 📈 Trending audio                       ›    │
│ 🔗 Other helpful resources               ›    │
└──────────────────────────────────────────────┘
```

Edit mode-এ: date range ও প্রতিটি value input হয়ে যায়; header-এ `✓` button; নিচে floating `[✓ SAVE CHANGES]` pill (`fixed bottom-10`, center)।

---

## 3. `/analytics/views` — Insights (`InsightsScreen`, `IS`)

এটি analytics-এর সবচেয়ে বড় screen: 3টি tab (Overview / Content / Audience), inline edit mode, দুটি graph editor modal।

### 3.1 Component tree

`hs` = default export (`IS` fmt L1151-2591)।

```
hs
├─ (ye) $e = InsightDetailSkeleton full page            ← 500 ms
└─ div.min-h-screen.bg-background.text-foreground.select-none.pb-10.animate-fade-in
   ├─ header.sticky.top-0.z-40.bg-background
   │  ├─ div.flex.items-center.justify-between.px-4.h-[52px]
   │  │  ├─ div.flex.items-center.gap-4
   │  │  │  ├─ button → navigate("/analytics") · ArrowLeft 26/2
   │  │  │  └─ h1 "Insights" (onClick = Ie → edit toggle + vibrate)
   │  │  └─ div.flex.items-center.gap-3
   │  │     ├─ (edit) button onClick=re · Check 18/3
   │  │     └─ Info icon 24/1.8
   │  └─ div.grid.grid-cols-3.border-b.border-border
   │     └─ 3 × button "Overview" | "Content" | "Audience" (+ active underline)
   ├─ (tab !== audience) div.flex.items-center.justify-between.px-4.pt-5.pb-4
   │  ├─ button → contentFilter (edit-এ input)
   │  └─ button → dateRangeLabel + ChevronDown (edit-এ input)
   ├─ OVERVIEW
   │  ├─ (z) qe skeleton
   │  └─ div
   │     ├─ metric-card carousel (Te)
   │     ├─ follower% / non-follower% lines
   │     ├─ overview graph (as) + date labels + (edit) top-value
   │     ├─ div.h-[8px].bg-secondary/40
   │     ├─ section "Views by content type" (fe legend + ge rows)
   │     ├─ section "Top content by views" (ce carousel)
   │     ├─ section "Interactions by content type" (es pills + fe + ge)
   │     └─ section "Profile activity" (3 rows)
   ├─ CONTENT
   │  ├─ pills ss ("Latest" | "Views" | "Accounts reached" | "Follows")
   │  └─ (z ? Je 7-row skeleton : Ge list, max 12)
   ├─ AUDIENCE
   │  ├─ (z) Qe skeleton
   │  └─ div.px-[27px].pb-10
   │     ├─ section "Followers" + big number + growth
   │     ├─ section "Follower growth over time" (ns graph)
   │     ├─ section "Gender" (O header)
   │     ├─ section "Age range" (O)
   │     ├─ section "Top locations" (O)
   │     └─ section "Follower active times" (O)
   ├─ We (AnimatePresence) → (edit) save bar
   ├─ he graph editor modal (overview graph)     key `overview-graph-{open|closed}`
   └─ he graph editor modal (follower graph)      key `follower-graph-{open|closed}`
```

### 3.2 State (top-level hooks)

**OBSERVED** (fmt L1151-1319):

| state | initial | অর্থ |
|---|---|---|
| `t` | `useState(Y)` | পুরো dashboard data |
| `d` | `"overview"` | tab |
| `g` | `"views"` | selected metric card |
| `G` | `"All"` | interactions filter |
| `v` | `"Views"` | content list metric |
| `M` | `"Overall"` | follower-growth filter |
| `w` | `"Countries"` | location filter |
| `E` | `"Su"` | active day |
| `l` | `false` | edit mode |
| `D` | `false` | overview graph editor open |
| `y` | `false` | follower graph editor open |
| `ye` | `true` | full-page skeleton (500 ms) |
| `z` | `true` | tab-content skeleton (450 ms; `[d,v]` বদলালে আবার true) |
| `ne` | `useRef(de())` | scope key |
| `C` | `useRef(t)` | সর্বশেষ data |

### 3.3 Data model, storage ও defaults

**OBSERVED**:

- Defaults `K` (`IS` fmt L357-653) + module-load-এ দুটি reassignment:
  - `K.ageRanges` (L697-724) = `13-17 28.7, 18-24 27.2, 25-34 25.4, 35-44 9.9, 45-54 4.9, 55-64 2.5, 65+ 2.3` (আগের মানটি overwrite হয়)।
  - `K.topCountries` (L725-744) = `India 14.4, Brazil 9.8, United States 8.7, Mexico 6.8, Morocco 4.5`।
- `K`-এর মূল fields:

| field | default |
|---|---|
| `dateRangeLabel` / `contentFilter` | `"30 days"` / `"All content"` |
| `views` / `netFollowers` / `interactions` | `"4,912"` / `"--"` / `"277"` |
| `followerPct` / `nonFollowerPct` | `18.4` / `81.6` |
| `graph` | 23 point: 16×`0`, `2500,400,250,240,230,260,320` |
| `graphMax` | `2500` |
| `graphTopLabel` / `graphMidLabel` / `graphBottomLabel` | `"2.5K"` / `"1.3K"` / `"0"` |
| `graphStart` / `graphMid` / `graphEnd` | `"Jun 28"` / `"Jul 12"` / `"Jul 26"` |
| `followerGraph` | 27 point: `0,-2,-2,4,-7,-10,2,-6,-6,-7,-3,-1,-1,0,-4,-7,-10,-3,-7,-12,-8,-4,-5,-7,-5,-1,-1` |
| `followerGraphStart/Mid/End` | `"Jul 23"` / `"Aug 6"` / `"Aug 21"` |
| `followerGraphTop/Mid/BottomLabel` | `"12"` / `"0"` / `"-12"` |
| `accountsReached` | `"2,730"` |
| `viewsByType` | `Reels 8/62 "3.8K"`, `Posts 8/6 "639"`, `Stories 5/3 "443"`, `Live videos 0/0 "0"` |
| `interactionsByType` | key `All, Likes, Comments, Reposts, Shares, Saves, Replies`; প্রতিটি 4 content-type row |
| `profileVisits` / `bioLinkTaps` / `addressTaps` | `"332"` / `"31"` / `"0"` |
| `topCities` | `Delhi 1.7, Mumbai 1.1, New York 1, Hyderabad .8` |
| `gender` | `[{Women,27.1},{Men,72.9}]` |
| `audienceFollowers` / `audienceGrowthChange` / `audienceGrowthSince` | `"4,314"` / `"-2.7%"` / `"since Jul 22"` |
| `audienceActiveTimes` | `12a 82, 3a 68, 6a 60, 9a 50, 12p 59, 3p 80, 6p 95, 9p 98` |

- `I([[name, followers, nonFollowers, label], ...])` → `{name, followers, nonFollowers, label}`।
- `Y()` (`IS` fmt L654-667): `n = me("ig_insights_v1", K)`, `c = Be()` (IndexedDB snapshot), `t = c && c.savedAt >= (n.savedAt ?? 0) ? c.data : n`, `o = me(te, null)`; return `{...K, ...t, ...(o ?? {})}`। অর্থাৎ overview-graph key-এর graph fields সবশেষে override করে।
- Storage keys:
  - `"ig_insights_v1"` (`IS@7784`) — পুরো data (scoped `k<hash>_a<account>`), সঙ্গে IndexedDB `insights:ig_insights_v1:<scope>`।
  - `"ig_insights_overview_graph_v1"` (`te`, `IS@5506`) — শুধু `{graph, graphStart, graphMid, graphEnd}`।
- `Ze(n)` (L668-675): save করার আগে `contentItems`-এর `thumbnail:""`, `videoUrl:void 0` করে দেয়।
- `V(n)` (L676-696): `c={graph,graphStart,graphMid,graphEnd}`; `o={...Ze(n),savedAt:Date.now()}`; `d=Ve(o,t)` (IndexedDB), `x=Z(te,c)` (localStorage), `g=Z("ig_insights_v1",o)`; `!g && d && console.warn("[Insights] localStorage full; snapshot kept in IndexedDB")`; return `(x||d)&&(g||d)`।
- Auto-save (L1284-1299): edit mode-এ যেকোনো `t` পরিবর্তনে 300 ms debounce-এ `V(C.current)`; unmount-এ flush (L1300-1311)।
- `re()` (L1208-1218): `V(C.current)` ব্যর্থ হলে toast `"Changes could not be saved. Please try again."`; সফল হলে `Y()` re-read, edit বন্ধ, toast `"Changes saved"`।
- `Ie()` (L1312-1315): `S(s=>!s)` + `navigator.vibrate && navigator.vibrate(50)` (`IS@17347`)।

### 3.4 Loading / skeleton states

**OBSERVED**:

- `ye` (full page) = `InsightDetailSkeleton` `I`, 500 ms (L1183-1188)।
- `z` (tab skeleton) = 450 ms, `[d,v]` বদলালেই আবার (L1189-1196)। Mount-এ দুটো timer একসাথে চলে বলে 450 ms-এ `z` false, 500 ms-এ `ye` false → কার্যত full skeleton 500 ms, tab skeleton প্রথমবার দেখা যায় না [INFERRED: timer overlap]।
- Overview skeleton `qe` (L202-278): `div.animate-pulse` → 2 × card `shrink-0 w-[45%] min-w-[150px] rounded-[14px] px-4 py-3.5 bg-secondary/60 border-[3px] border-transparent` (ভিতরে h-[13px] w-20 + h-[22px] w-16), তারপর `px-4`-এ h-[150px] chart block + 3 × h-[11px] w-12 date labels, তারপর 2 × section `px-4 py-5 border-b` (h-[19px] w-44 title + 3 × row: h-[13px] w-20 + bar `flex-1 h-[8px] ig-bar-track` + h-[13px] w-10)।
- Content skeleton `Je` (L144-201): `px-3 sm:px-4`, 7 rows; প্রতিটি `flex items-start gap-2.5 sm:gap-3 py-3` → thumb `w-[48px] sm:w-[52px] h-[62px] sm:h-[68px] rounded-[4px] bg-muted`, মাঝে h-[15px] w-[70%] + 4 × h-[14px] w-10, ডানে h-[17px] w-12 + h-[12px] w-9।
- Audience skeleton `Qe` (L279-321): `px-4 pb-8 animate-pulse`, 4 × section (h-[19px] w-40 + 4 × row bar)।
- Empty state কিংবা error UI নেই [OBSERVED absence]; save error শুধু toast।

### 3.5 Header ও tabs

**OBSERVED** (fmt L1401-1470):

- `header.sticky.top-0.z-40.bg-background`; inner `flex items-center justify-between px-4 h-[52px]`।
- Back: `button.text-foreground`, ArrowLeft `De` 26 strokeWidth 2 → `n("/analytics")`।
- `h1` `text-[20px] font-bold leading-none cursor-pointer select-none` `"Insights"`, `onClick:Ie`।
- Edit mode-এ save button `bg-[hsl(var(--ig-blue))] text-primary-foreground p-1.5 rounded-full` + Check 18/3; সবসময় Info icon `U` 24/1.8 `text-foreground` (handler নেই)।
- Tabs: `div.grid.grid-cols-3.border-b.border-border`; button `N("h-[46px] text-[15px] relative", active ? "text-foreground font-semibold" : "text-muted-foreground")`; active underline `span.absolute.left-1/2.-translate-x-1/2.-bottom-px.w-[90px].h-[3px].bg-foreground`। Labels `Overview`, `Content`, `Audience`।

**Filter row** (audience ছাড়া সব tab-এ, L1471-1509): `div.flex.items-center.justify-between.px-4.pt-5.pb-4`; বাম button `flex items-center gap-1.5` → `span.text-[17px].font-bold` contentFilter (`"All content"`), edit-এ `input.bg-secondary.rounded.px-2.text-[17px].font-bold.outline-none.w-40`; ডান button `flex items-center gap-1.5.text-muted-foreground` → dateRangeLabel `text-[14px]` (edit input `w-24 text-right`) + `ChevronDown` `xe` 16 strokeWidth 2.5। কোনো button-এরই onClick নেই [OBSERVED]।

### 3.6 Overview tab

**OBSERVED** (fmt L1513-1912):

1. **Metric cards** `Te` (Views / Net followers / Interactions; fields `views, netFollowers, interactions`):
   - container `flex gap-3 overflow-x-auto hide-scrollbar px-4 pb-4`।
   - card button `N("shrink-0 w-[45%] min-w-[150px] max-w-[70vw] overflow-hidden text-left rounded-[14px] px-4 py-3.5 bg-secondary/60 border-[3px]", g===key ? "border-foreground" : "border-transparent")`।
   - label `block text-[13px] text-muted-foreground mb-1.5 truncate`।
   - value font-size length-এর উপর: `>18` → `text-[12px]`, `>15` → `text-[13px]`, `>12` → `text-[15px]`, `>9` → `text-[18px]`, নাহলে `text-[22px]`; class `block font-bold leading-tight whitespace-nowrap max-w-full`।
   - edit-এ value input `w-full min-w-0 bg-background/70 rounded text-[17px] font-bold outline-none px-1`।
   - card tap করলে শুধু `g` (active border) বদলায়; নিচের graph সবসময় `t.graph` দেখায় [OBSERVED: `as`-এ `points:t.graph`]।
2. **Follower split** `px-4 pb-3` (L1547-1592): দুটি `p.text-[13px].text-foreground` — `<b>{followerPct.toFixed(1)}%</b> followers` ও `<b>{nonFollowerPct.toFixed(1)}%</b> non-followers`; edit-এ decimal input `w-16 bg-secondary rounded text-[13px] font-bold outline-none px-1`; একটি বদলালে অন্যটি `100 - value` (1 decimal) [OBSERVED: `nonFollowerPct:Math.round((100-s)*10)/10`]।
3. **Views over time graph** `px-4 pt-4` (L1593-1646):
   - `as` component (custom SVG, §3.10)।
   - date labels `flex justify-between pl-12 pt-2 pb-5`: `graphStart`, `graphMid`, `graphEnd`; normal-এ `text-[12px].text-muted-foreground`, edit-এ `input.w-16.bg-secondary.rounded.text-[12px].text-center`।
   - edit-এ অতিরিক্ত `pb-5 space-y-2` → `label.flex.items-center.gap-2.text-[11px].text-muted-foreground` `"Top value"` + input `w-24 bg-secondary rounded px-2 py-1 text-[12px]` (graphMax; non-digit strip)।
4. **Divider** `h-[8px] bg-secondary/40`।
5. **Views by content type** `section.px-4.py-6`:
   - header `flex items-center gap-2 mb-4`: `h2.text-[16px].font-bold` + Info 17/1.8 muted।
   - `Accounts reached` row `flex items-center justify-between pb-3`: span `text-[14px]` + value `text-[14px] font-semibold` বা edit input `w-24 bg-secondary rounded text-right text-[14px] font-semibold px-1`।
   - `div.h-px.bg-border.mb-4`।
   - legend `fe` (L1115-1150): `flex items-center gap-5 mb-4`; dot `h-[7px] w-[7px] rounded-full` background `#D500F9` (`q`) বা `#F583F0` (`ee`); label `text-[12px] text-muted-foreground` `"Followers"` / `"Non-followers"`।
   - rows `ge` (L998-1114): `space-y-3`; প্রতি row `div` → `p.text-[12px].text-foreground.mb-1` name (edit-এ input `mb-1 bg-secondary rounded px-1 text-[12px]`), তারপর `div.flex.items-center.gap-2`:
     - track `flex-1 h-[8px] rounded-full ig-bar-track overflow-hidden flex` → followers fill `h-full ig-bar-gradient` width `clamp(0,100,followers)%`, non-followers fill `h-full` background `#F583F0` width `clamp(...)%`।
     - value `span.text-[12px].font-semibold.shrink-0.whitespace-nowrap` label (edit-এ input `w-16 bg-secondary rounded text-right text-[12px] font-semibold px-1`)।
     - edit-এ অতিরিক্ত `mt-2 flex gap-4`: দুটি `flex items-center gap-2` → 2px dot (`#D500F9`/`#F583F0`) + decimal input `w-14 bg-secondary rounded text-[11px]`।
6. **Top content by views** `section.py-2`:
   - header `flex items-center justify-between px-4 mb-4`: `h2.text-[16px].font-bold` `"Top content by views"` + button `text-[14px] text-[hsl(var(--ig-blue))] font-medium` `"See all"` → `x("content")`।
   - carousel `flex gap-2 overflow-x-auto hide-scrollbar px-4 pb-4`; 6টি (`ce = Ue("views",6)`) `div.relative.shrink-0.w-[28%].aspect-[3/4].rounded-[8px].overflow-hidden.bg-secondary`:
     - `videoUrl` থাকলে video component (`w-full h-full object-cover`), `image` থাকলে `img`, নাহলে `div.w-full.h-full.bg-secondary.shimmer`।
     - overlay `absolute bottom-2 left-2 right-2 flex items-center gap-1.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)]`: eye SVG 16×13 viewBox `120 100` (path `M15 45 C30 8, 90 8, 105 45` stroke white width 10 round; circle `60,62 r26` white) + value `text-white text-[13px] font-bold` (edit-এ input `w-full min-w-0 bg-black/50 rounded px-1 text-white text-[13px] font-bold`; state `topContentValues`)।
7. **Interactions by content type** `section.px-4.py-6`:
   - header একই রকম (`Info` muted)।
   - pills `flex gap-2.5 overflow-x-auto hide-scrollbar -mx-4 px-4 pb-5`; `es = ["All","Likes","Comments","Reposts","Shares","Saves","Replies"]`; button `N("shrink-0 flex items-center gap-2 h-[44px] px-5 rounded-full text-[14px] border", active ? "bg-secondary border-transparent font-medium" : "border-border text-foreground")`; icon `ts(s)` 15px (`Likes` Heart, `Comments` MessageCircle `-scale-x-100`, `Reposts`, `Shares`, `Saves` Bookmark, `Replies` CornerUpLeft; `All` → null)।
   - legend `fe`; rows `ge` with `Fe = interactionsByType[G] || interactionsByType.All`।
8. **Profile activity** `section.px-4.py-6`:
   - header `mb-5` (h2 16px + Info 17 muted)।
   - rows `[{User icon, "Profile visits", "profileVisits"}, {ExternalLink, "Bio link taps", "bioLinkTaps"}, {Store, "Business address taps", "addressTaps"}]`; প্রতিটি `flex items-center gap-4 py-3`:
     - icon circle `w-[44px] h-[44px] rounded-full bg-secondary/70 flex items-center justify-center shrink-0`, icon 22 strokeWidth 1.8।
     - `div.flex-1.flex.items-center.justify-between`: label `text-[14px]`, value `text-[14px] font-semibold` বা edit input `w-20 bg-secondary rounded text-right text-[14px] font-semibold px-1`।

### 3.7 Content tab

**OBSERVED** (fmt L1913-2059):

- pills `ss = ["Latest","Views","Accounts reached","Follows"]`, container `flex gap-2.5 overflow-x-auto hide-scrollbar px-4 pb-4`; button `N("shrink-0 h-[44px] px-5 rounded-full text-[14px] border", active ? "bg-secondary border-transparent font-medium" : "border-border text-foreground")`।
- `z` হলে `Je` skeleton, নাহলে list (max 12, `Ge`)।
- প্রতিটি row `flex items-start gap-2.5 sm:gap-3 px-3 sm:px-4 py-3`:
  - thumb `w-[48px] sm:w-[52px] h-[62px] sm:h-[68px] rounded-[4px] overflow-hidden bg-secondary shrink-0` → video component (`videoUrl`, `fallbackThumbnail: thumbnail`)।
  - middle `flex-1 min-w-0`: title row `flex items-baseline gap-2` → caption `text-[13px] sm:text-[14px] truncate flex-1` (edit-এ input), age `text-[11px] sm:text-[12px] text-muted-foreground shrink-0` (edit-এ input `w-10`).
  - metrics row `flex items-center flex-wrap gap-x-2.5 sm:gap-x-3.5 gap-y-1 mt-2 text-muted-foreground`: `likes/comments/reposts/shares/saves` — প্রতিটি `span.flex.items-center.gap-1.text-[11px].sm:text-[12px]` + icon 14 (`Heart`, `MessageCircle -scale-x-100`, repost, share, `Bookmark`) + value (edit-এ input `w-12 bg-secondary rounded px-1`; digit-only parse)।
  - right `text-right shrink-0 pl-1 sm:pl-2`: metric `text-[15px] sm:text-[16px] font-bold leading-none whitespace-nowrap` = `H(s.metric)` (`M` formatter) বা edit input `w-16 ... font-bold`; নিচে label `text-[11px] sm:text-[12px] text-muted-foreground mt-1` = `Re` (`"Views"`/`"Accounts reached"`/`"Follows"`)।
- Data `X` (L1319-1348): `Pe()` = reels list → `{sourceId, videoUrl, thumbnail, caption: caption||"Reel", age: index<2 ? `${index+1}d` : `${Math.min(9,Math.ceil((index+1)/3))}w`, likes, comments, reposts, shares, saves, views, reached: accountsReached || round(views*.62), follows: follows || max(0,round(views/12000))}`; যদি stored `contentItems` থাকে ও `Xe()` majority sourceId match করে, তাহলে `Ye()` merge (thumbnail/videoUrl override)।
- `P = metric==="Accounts reached" ? "reached" : metric==="Follows" ? "follows" : "views"`; `Ge` = `[...s].sort((a,b)=>b[P]-a[P])` (Latest ছাড়া) → `.slice(0,12)` → `metric: r[P]`।

### 3.8 Audience tab

**OBSERVED** (fmt L2063-2529), container `px-[27px] pb-10`:

1. **Followers** `section.pt-6`:
   - header `flex items-center justify-between`: `h2.text-[17px].font-bold` `"Followers"` + button `flex items-center gap-1 text-[15px] text-muted-foreground` → dateRangeLabel (edit input `w-20`) + ChevronDown 17/2.5।
   - big value: `p.mt-8.text-[25px].font-bold.leading-none` (edit input `mt-8 w-36 bg-secondary rounded text-[24px] font-bold px-1`)।
   - growth `div.mt-2.flex.gap-1.text-[12px].text-muted-foreground`: `audienceGrowthChange` ( `+` দিয়ে শুরু হলে `text-green-500`) + `audienceGrowthSince`।
2. **Follower growth over time** `section.pt-12`:
   - `h2.text-[16px].font-bold.mb-5`।
   - pills `flex flex-wrap gap-2.5 mb-12` → `Overall | Follows | Unfollows`, button `N("h-[42px] px-5 rounded-full border text-[12px] font-semibold", active ? "bg-secondary border-transparent" : "border-border")`।
   - `ns` graph (`points: followerGraph`, labels top/mid/bottom) — edit mode-এ container-এ tap করলে (input ছাড়া) `k(!0)` → follower graph editor; container class edit-এ `cursor-pointer`।
   - dates `grid grid-cols-3 gap-1 pl-[52px] pt-2 text-[12px] text-muted-foreground`: followerGraphStart/Mid/End (মাঝেরটি center, শেষটি right); edit-এ input `w-full bg-secondary rounded text-center`।
3. **Gender** `section.pt-12`: header `O` (h2 16px bold + Info 17px `text-foreground`); rows `mt-5 space-y-1`: `p.text-[13px].mb-1` name; `div.flex.items-center.gap-2` → track `flex-1 h-[8px] rounded-full ig-bar-track overflow-hidden` + fill `h-full rounded-full` class index 0 → `ig-bar-magenta`, index 1 → `ig-bar-pink`, width `${pct}%`; value `w-[42px] text-right text-[13px] font-semibold` = `$(pct)%` (`toFixed(1)`) বা edit decimal input।
4. **Age range** `section.pt-12`:
   - `O` header।
   - legend `flex items-center gap-8 mt-5 mb-7 text-[12px] text-muted-foreground`: `Women` (`i.h-2.5.w-2.5.rounded-full.ig-bar-magenta`), `Men` (`ig-bar-pink`)।
   - rows `space-y-1`: `p.text-[13px].mb-1` name; track `flex-1 h-[8px] rounded-full ig-bar-track overflow-hidden` + inner `h-full flex rounded-full overflow-hidden` width = `clamp(0,100,age.pct)%` → `span.ig-bar-magenta` width `r%` + `span.flex-1.ig-bar-pink`, যেখানে `r = clamp(0,100, gender[0].pct ?? 30)` (সব age row-তে একই gender split) [OBSERVED]।
   - value 42px `$(pct)%` বা edit input।
5. **Top locations** `section.pt-12`:
   - `O` header `"Top locations"`।
   - pills `flex gap-3 mt-5 mb-8`: `Countries | Cities` button `N("h-[42px] px-6 rounded-full border text-[12px] font-semibold", active ? "bg-secondary border-transparent" : "border-border")`।
   - rows `space-y-1` (`topCountries` বা `topCities`): name `p.text-[13px].mb-1` (edit-এ full-width input `mb-2 w-full bg-secondary rounded px-2 py-1 text-[14px]`); track h-[8px] `ig-bar-track` + fill `h-full ig-bar-magenta rounded-full` width `clamp(0,100,pct)%`; pct `w-[42px] text-right text-[13px] font-semibold`.
6. **Follower active times** `section.pt-12`:
   - `O` header।
   - subtitle `p.mt-1.text-[12px].text-muted-foreground` `"Based on your current time zone (IST)"` (`IS@37061`)।
   - day buttons `flex gap-3 mt-5 overflow-x-auto no-scrollbar -mx-[27px] px-[27px]`: `Su M Tu W Th F Sa`, button `N("shrink-0 h-[54px] w-[54px] rounded-full border text-[13px] font-semibold", active ? "bg-secondary border-transparent" : "border-border")`।
   - bar chart `h-[235px] grid grid-cols-8 items-end gap-2 mt-7`: প্রতি column `h-full flex-1 flex flex-col justify-end items-center` → bar `w-full ig-bar-magenta rounded-[6px]` height `${height}%`; edit-এ number input `mt-1 w-full bg-secondary text-center text-[9px] rounded` clamp 0–100।
   - labels `grid grid-cols-8 gap-2 mt-3 text-center text-[12px] text-muted-foreground` (12a,3a,6a,9a,12p,3p,6p,9p)।
   - "When followers are most active" `div.pt-9.pb-5`: `h3.text-[15px].font-bold.mb-6`; `Sundays`, `Fridays`, `Saturdays` প্রতিটি `div.mb-5` → `p.text-[14px].font-semibold` + `p.text-[14px].mt-1` `"9 PM - 11 PM"` (hardcoded)।

### 3.9 Edit mode, save ও graph editors

**OBSERVED**:

- Edit mode toggles: h1 `"Insights"` tap (`Ie`), graph tap (overview `as`-এর overlay button → `m(!0)`; audience follower graph tap শুধু edit mode-এ)।
- Edit mode-এ সব editable value input হয়ে যায়; header-এ Check save; নিচে floating `SAVE CHANGES`।
- Floating save bar (L2530-2559): `AnimatePresence` (`We`) → motion.div `fixed bottom-10 left-0 right-0 flex justify-center z-[60]`; button `bg-[hsl(var(--ig-blue))] text-primary-foreground font-bold py-3 px-10 rounded-full shadow-2xl flex items-center gap-2 text-[12px]` + Check 18 + `"SAVE CHANGES"` (`IS@38968`)।
- Overview graph editor (`he` = main bundle-এর `Cw`, `B@395665` থেকে শুরু; prior report 08 §7.3-এ বিস্তারিত):
  - open `D`; `initialData = t.graph.map((v,i)=>({day: i===0?graphStart : i===mid?graphMid : i===last?graphEnd : "", thisReel:v, typical:null}))`; `maxViews: oe`, `midViews: Ce`; `onSave: Me`।
  - `Me(points)`: `graph = points.map(p => p.thisReel==null ? null : max(0,round(p.thisReel)))`; `graphStart/Mid/End` = editor-এর day label; `Z(te, subset)` ব্যর্থ হলে throw; `V(i)`; toast `"Graph saved"`; ব্যর্থে `"Graph could not be saved. Please try again."`।
- Follower graph editor: open `y`; `initialData` followerGraph; `maxViews: le`, `midViews: Se`; `onSave: Le` (একই প্যাটার্ন, toast একই)।
- Graph editor-এর non-inline variant portal-এ render হয়: `fixed inset-0 z-[10000] bg-black/70 flex items-end justify-center` + sheet `w-full max-w-[420px] bg-background rounded-t-2xl pb-[max(2rem,env(safe-area-inset-bottom))] px-4 animate-in slide-in-from-bottom` (prior report 08 §7.3-এ সম্পূর্ণ spec)।

### 3.10 Chart/SVG specs (এই screen-গুলোর সব graph custom SVG; **কোনো Recharts component নেই**)

`[OBSERVED]` প্রতিটি analytics chunk-এ Recharts-এর একমাত্র উপস্থিতি side-effect import `import "./recharts-CYj5RDfw.js";` (প্রতি ফাইলে `grep recharts` = 1)।

**Overview views graph `as`** (fmt L798-890):
- Layout `div.grid.min-w-0.grid-cols-[2.5rem_minmax(0,1fr)].gap-2`।
- Y label column `div.flex.flex-col.justify-between.h-[150px].py-[2px].w-10.shrink-0.text-right`: top/mid/bottom; normal-এ `span.text-[10px].text-muted-foreground.leading-none`; edit-এ `input.w-10.bg-secondary.rounded.text-right.text-[10px].px-1`।
- SVG `viewBox="0 0 320 150" preserveAspectRatio="none" class="block w-full min-w-0 h-[150px]"`।
- 3টি horizontal grid line y = `10, 80, 150`, x1=0 x2=320, stroke `hsl(var(--border))`, strokeWidth `0.6`।
- Path: `M = max(1, parsedTopLabel>0 ? parsedTopLabel : maxOverride>0 ? maxOverride : max(points))`; x = `index * (320/(len-1))`; y = `150 - min(value,M)/M*140`; null হলে gap (পরেরটি `M`)।
- `path` fill none, stroke `#D500F9` (`q`), strokeWidth `2.5`, linejoin/linecap round, `vectorEffect:"non-scaling-stroke"`।
- Labels `top: topLabel ?? H(M)`, `mid: midLabel ?? H(M/2)`, `bottom: bottomLabel ?? H(0)` (`H` = `M` formatter)।
- `onChartClick` থাকলে full-cover `button` `absolute inset-0 z-10 touch-manipulation` aria-label `"Edit graph"`।

**Follower growth graph `ns`** (fmt L891-980):
- `div.grid.min-w-0.grid-cols-[2.5rem_minmax(0,1fr)].gap-3`।
- Label column `h-[116px] w-10 ... text-[11px].text-muted-foreground`: top/mid/bottom; default top `12`, bottom `-12`।
- SVG `viewBox="0 0 320 116" preserveAspectRatio="none" class="block h-[116px] w-full min-w-0 overflow-visible"`।
- Scales: `A = max(topValue, ...data)`, `w = min(bottomValue, ...data)`, `E = max(1, A-w)`; y = `10 + (A - value)/E*96`।
- 3 grid lines y = `10`, `l(0)`, `106`, stroke border width 0.6।
- Path stroke `#D500F9`, strokeWidth `3`, round caps/joins, non-scaling-stroke।

**Gender/Age/Location bars:** `.ig-bar-track` track; fills `ig-bar-magenta` `#f72fd8`, `ig-bar-pink` `#f77be8` (gender/age), `ig-bar-magenta` (locations); active-times bars `ig-bar-magenta` height%।

**Content thumbnails:** video component `pe` (main bundle `Iw`) `videoUrl`+`fallbackThumbnail`; না থাকলে `img`; না থাকলে `shimmer`।

### 3.11 Interactions ও motion inventory

- Tab tap → `d`; 450 ms skeleton।
- Metric-card tap → border highlight।
- Interaction-pill tap → `G`; content-pill → `v`; growth-pill → `M`; location-pill → `w`; day-circle → `E`।
- Horizontal scroll: metric cards, top-content carousel, interaction pills, content pills, day circles।
- Graph tap (overview) → editor; graph tap (audience, edit mode only) → editor।
- Edit title tap → edit mode + `navigator.vibrate(50)`।
- Edit inputs (সব field) → state update → 300 ms debounce auto-save।
- `animate-fade-in` root-এ; `animate-pulse` skeletons; `shimmer` image placeholder; motion save bar; graph editor `animate-in slide-in-from-bottom`।
- কোনো long-press, swipe gesture, pull-to-refresh নেই [OBSERVED]।

### 3.12 Wireframes

**Overview (default):**

```
┌────────────────────────────────────────────┐
│ ←  Insights                        ⓘ        │ 52px sticky
│ Overview │ Content │ Audience              │ 46px + underline 90×3
├────────────────────────────────────────────┤
│ All content                    30 days ⌄   │
│ ┌───────────┐ ┌───────────┐ ┌───────────┐  │
│ │ Views     │ │ Net foll. │ │Interactions│ →│ horizontal scroll
│ │ 4,912     │ │ --        │ │ 277       │  │ 45% min 150px, r14
│ └───────────┘ └───────────┘ └───────────┘  │
│ 18.4% followers                             │
│ 81.6% non-followers                         │
│  2.5K ─────────────────────────────────     │
│  1.3K ─────────────────────────────────     │
│     0 ─────────────────────────────────     │
│  Jun 28              Jul 12          Jul 26│
│ ─────────────────────────────────────────  │ 8px
│ Views by content type                    ⓘ │
│ Accounts reached                      2,730 │
│ ─────────────────────────────────────────  │
│ ● Followers   ● Non-followers              │
│ Reels                                       │
│ ▓▓▓▓▓▓░░░░░░░░░░░░░░░░░░           3.8K     │
│ Posts                                       │
│ ▓░░░░░░░░░░░░░░░░░░░░░░░            639     │
│ Stories                                     │
│ ▓░░░░░░░░░░░░░░░░░░░░░░░            443     │
│ Live videos                                 │
│                                      0      │
│ Top content by views              See all   │
│ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐ ┌──┐ →            │
│ │👁 │ │👁 │ │👁 │ │👁 │ │👁 │ │👁 │ 28% 3:4     │
│ └──┘ └──┘ └──┘ └──┘ └──┘ └──┘               │
│ Interactions by content type            ⓘ  │
│ (All) (Likes) (Comments) (Reposts) … →      │ 44px pills
│ ● Followers   ● Non-followers              │
│ Reels  ▓▓▓▓▓░ ▓ 177                        │
│ ─────────────────────────────────────────  │
│ Profile activity                        ⓘ  │
│ ◯ 👤 Profile visits                   332   │
│ ◯ ↗ Bio link taps                      31   │
│ ◯ 🏪 Business address taps              0   │
└────────────────────────────────────────────┘
```

**Audience (default):**

```
┌────────────────────────────────────────────┐
│ ←  Insights                        ⓘ        │
│ Overview │ Content │ Audience              │
├────────────────────────────────────────────┤
│ Followers                      30 days ⌄   │
│ 4,314                                      │ ← 25px bold
│ -2.7% since Jul 22                         │
│                                            │
│ Follower growth over time                  │
│ [Overall] [Follows] [Unfollows]             │
│ 12 ──────────────────────────────────      │
│  0 ──────────────────────────────────      │
│ -12 ─────────────────────────────────      │
│ Jul 23            Aug 6          Aug 21    │
│                                            │
│ Gender                                  ⓘ  │
│ Women                                      │
│ ▓▓▓▓░░░░░░░░░░░░░░░░░░             27.1%   │
│ Men                                        │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░              72.9%   │
│                                            │
│ Age range                               ⓘ  │
│ ● Women   ● Men                            │
│ 13-17                                      │
│ ▓▓░░░░░░░░░░░░░░░░░░░░               28.7% │
│ …                                          │
│                                            │
│ Top locations                           ⓘ  │
│ [Countries] [Cities]                       │
│ India                                      │
│ ▓▓▓▓░░░░░░░░░░░░░░░░░░               14.4% │
│ …                                          │
│                                            │
│ Follower active times                   ⓘ  │
│ Based on your current time zone (IST)      │
│ (Su)(M)(Tu)(W)(Th)(F)(Sa)  →                │
│        ▓                                   │
│   ▓    ▓   ▓                               │
│  ▓ ▓ ▓ ▓ ▓ ▓ ▓ ▓    ← 8 columns 235px       │
│ 12a 3a 6a 9a 12p 3p 6p 9p                   │
│ When followers are most active             │
│ Sundays                                    │
│ 9 PM - 11 PM                               │
│ Fridays … │ Saturdays …                    │
└────────────────────────────────────────────┘
```

**Content tab:** pills row (`Latest Views Accounts reached Follows`) + row list: `[thumb 48×62] caption…  age · ♥ n 💬 n ↻ n ↗ n 🔖 n` + ডানে বড় metric + নিচে metric label।

```
┌────────────────────────────────────────────┐
│ ←  Insights                        ⓘ        │
│ Overview │ Content │ Audience              │
├────────────────────────────────────────────┤
│ All content                    30 days ⌄   │
│ (Latest) (Views) (Accounts reached) (Follows)→
├────────────────────────────────────────────┤
│ ┌───┐ Reel caption here…              2d    │
│ │ ▣ │ ♥ 120  💬 11  ↻ 3  ↗ 8  🔖 2         │
│ └───┘                          4,912        │
│                                 Views       │
│ ┌───┐ Another reel caption…          1w    │
│ │ ▣ │ ♥ 88   💬 4   ↻ 0  ↗ 2  🔖 1         │
│ └───┘                          2,730        │
│                                 Views       │
│ … (সর্বোচ্চ 12 rows, metric desc)           │
└────────────────────────────────────────────┘
```

**Edit mode:** সব value input; header-এ `✓`; নিচে floating `[✓ SAVE CHANGES]`; overview graph-এ `Top value` field; graph editor modal (portal, `z-[10000]`, bottom sheet)।

---

## 4. `/analytics/followers` — Followers detail (`FollowersDetailScreen`, `FD`)

### 4.1 Component tree

`le` = default export (`FD` fmt L196-1091)।

```
le
├─ (R) Q = InsightDetailSkeleton full page               ← 550 ms
└─ div.pb-24.min-h-screen.bg-background.select-none.relative.text-foreground.animate-fade-in
   ├─ header.sticky.top-0.z-40.bg-background
   │  ├─ div.flex.items-center.justify-between.px-4.h-[44px]
   │  │  ├─ div.flex.items-center.gap-3
   │  │  │  ├─ button → navigate("/analytics") · ArrowLeft 24/2
   │  │  │  └─ h1 "Followers" (16px bold; onClick=$, onDoubleClick=N)
   │  │  └─ div.flex.items-center.gap-3
   │  │     ├─ (edit) button (Check 18/3) · bg-[#0095f6]
   │  │     └─ Info 22/1.5 (handler নেই)
   │  ├─ div.flex.items-center.justify-between.px-4.py-2.5
   │  │  ├─ button "Last 30 days ⌄" (pill)
   │  │  └─ span startDate - endDate (edit-এ 2 input)
   │  └─ div.h-[0.5px].bg-border
   ├─ div
   │  ├─ total followers block (centered)
   │  ├─ separator 6px
   │  ├─ Growth (Overall / Follows / Unfollows rows)
   │  ├─ separator
   │  ├─ Follower details (3 pills + 540×150 SVG + dates)
   │  ├─ separator
   │  ├─ Top content by follows (4-up carousel)
   │  ├─ separator
   │  ├─ Top locations (Towns/cities | Countries)
   │  ├─ separator
   │  ├─ Age range (All | Men | Women pills)
   │  ├─ separator
   │  ├─ Gender
   │  ├─ separator
   │  └─ Most active times (7 day circles + 8 bars)
   └─ J (AnimatePresence)
      └─ (edit) O.div (motion) → button "SAVE CHANGES"
```

### 4.2 State

**OBSERVED** (fmt L196-265):

| state | initial | কাজ |
|---|---|---|
| `p` (ref) | `!!w("ig_followers_detail_data_v3")` | stored data আছে কিনা |
| `s` | `y("ig_followers_detail_data_v3", k)` | সব data |
| `r` | `false` | edit mode |
| `T` | `"Overall"` | growth-chart pill |
| `_` | `"All"` | age-range pill (render-এ ব্যবহৃত হয় না) |
| `x` | `"Towns/cities"` | location pill |
| `E` | `"Su"` | active day |
| `R` | `true` | skeleton (550 ms) |
| `f` | `B()` | account-version hook |
| `b` (ref) | `C()` | scope key |

Effect `[f]`: scope বদলালে `p.current` refresh + data re-read।

### 4.3 Defaults (`k`)

**OBSERVED** (`FD@1702` onward):

`totalFollowers:"38,513"`, `growthChange:"-0.7%"`, `compareDateLabel:"vs Mar 6"`, `startDate:"7 Mar"`, `endDate:"5 Apr"`, `overall:-264`, `follows:82`, `unfollows:346`, `cities` 5 (Semnan 2.2 …), `countries` 4 (India 20.5, Iran 12.3, United States 8.1, Pakistan 5.2), `ageRanges` 7 (13-17 8.4 … 65+ 2.3), `gender: [{Men,76.5,#D946EF},{Women,23.5,#6C3AED}]`, `activeDays:["Su","M","Tu","W","Th","F","Sa"]`, `activeTimes` 8 (`12a 30 … 6p 100, 9p 55`), `chartData` 15 values (`130,110,100,105,140,85,110,95,110,110,105,85,115,100,130`), `chartAxis:{max:"19",mid:"0",min:"-19"}`, `chartDates:["8 Mar","21 Mar","4 Apr"]`, `topContent` 1 item (Unsplash image, `count:"1"`, `date:"1 Apr"`)।

### 4.4 Exact UI (section order)

**Header** [OBSERVED]:
- `h1` `text-[16px] font-bold text-foreground select-none` `"Followers"`; `onClick:$` যেখানে `$=()=>N()`, এবং `onDoubleClick:N`; `N()` = edit toggle + `window.navigator.vibrate && navigator.vibrate(50)` (`FD@2501`)। অর্থাৎ এখানে single tap-ই edit mode toggle করে [OBSERVED]।
- Edit-এ save button `bg-[#0095f6] text-white p-1.5 rounded-full shadow-lg` (Check 18/3) → `v()` = localStorage save + edit বন্ধ।
- Info icon (no handler)।
- Date pill `flex items-center gap-1 bg-secondary border border-border rounded-full px-3 py-1 text-[13px] font-medium` → `"Last 30 days "` + ChevronDown 14/2; edit-এ ভিতরে input `bg-transparent text-[13px] font-medium outline-none w-20`।
- ডানে `text-[13px] font-semibold`: `${startDate} - ${endDate}`; edit-এ দুটি input `w-12 bg-secondary rounded text-center text-[13px]`।

**Total followers block:** `flex flex-col items-center py-6`; value `text-[32px] font-bold tracking-tight` (edit input `w-48 text-center bg-secondary rounded`), label `text-[14px] font-semibold mt-0.5` `"Followers"`, growth row `flex items-center gap-1 mt-1 text-[13px] text-muted-foreground` → growthChange + compareDateLabel (edit-এ input `w-16`/`w-24 bg-secondary/50`)।

**Growth** `px-4 py-4`: `h3.text-[15].font-bold.mb-3` `"Growth"`; rows `flex justify-between items-center py-3.5 border-b border-border/30 last:border-b-0` → `Overall` (`overall`), `Follows`, `Unfollows`; value `text-[15px]` বা edit-এ `input[type=number] w-20 bg-secondary rounded text-right text-[15px]` (parseInt)।

**Follower details** `px-4 py-4`:
- `h3` `"Follower details"` mb-3.5।
- pills `flex gap-2 mb-6`: `Overall | Follows | Unfollows`, button `d("px-4 py-1.5 rounded-full text-[13px] font-medium border transition-colors", active ? "bg-secondary text-foreground border-border font-semibold" : "bg-transparent text-foreground border-border")` — শুধু `T` state বদলায়, chart data একই থাকে [OBSERVED]।
- chart `div.relative.h-[180px].w-full.mt-2.mb-4`:
  - axis column `absolute left-0 top-0 bottom-0 flex flex-col justify-between text-[12px] text-muted-foreground` → chartAxis max/mid/min (edit-এ 3 input `w-8 bg-secondary/50 rounded text-center`)।
  - plot `absolute left-10 right-0 top-0 bottom-0`: 3 grid line `h-[0.5px] bg-border/50` (top, top-1/2, bottom-0); `svg viewBox="0 0 540 150" class="w-full h-full overflow-visible"` → `path d="M0,<v0> L40,<v1> …"` stroke `#D946EF` strokeWidth `5` round; edit-এ overlay `absolute inset-0 flex justify-between items-center pointer-events-none` → প্রতি point-এ `input[type=range] min=0 max=150` class `h-full appearance-none bg-transparent opacity-0 cursor-pointer w-4 hover:opacity-10`।
  - dates `absolute left-10 right-0 bottom-[-24px] flex justify-between text-[11px] text-muted-foreground` → 3 label (edit-এ input `w-14 bg-secondary/50 rounded text-center`)।

**Top content by follows** `px-4 py-4`:
- header `flex justify-between items-center mb-3`: `h3` + `See All` button `text-[14px] text-[#3B82F6] font-semibold` (**onClick নেই**)।
- carousel `flex gap-2 overflow-x-auto hide-scrollbar pb-2`; item `flex-shrink-0` inline `width: calc((100% - 24px) / 4)`।
- tile `d("relative rounded-[10px] overflow-hidden aspect-[3/4.5]", editing && "cursor-pointer ring-2 ring-[#0095f6]")`; edit-এ tap → hidden file input (`accept="image/*"`, FileReader → dataURL)।
- image, top-right reels icon `w-[14px] h-[14px] invert`, bottom overlay eye SVG (mask `eye-flw-${i}`) + count `text-white text-[13px] font-bold`; নিচে date `text-[11px] text-muted-foreground`।

**Top locations** `px-4 py-4`: pills `Towns/cities | Countries`; rows `space-y-[2px]` → name `text-[13px] mb-1.5`, bar track `flex-1 h-[8px] bg-secondary rounded-full overflow-hidden` + fill `bg-[#D946EF]` width pct%, value `text-[13px] w-10 text-right` = `pct.toFixed(1)%`; edit-এ name input + decimal input grid `grid-cols-2 gap-2`।

**Age range** `px-4 py-4`: pills `All | Men | Women` (state `_` শুধু pill highlight-এ ব্যবহৃত; data সবসময় `s.ageRanges`) [OBSERVED]; rows: range label, #D946EF bar, `pct.toFixed(1)%`; edit-এ inputs।

**Gender** `px-4 py-4`: rows Men/Women; bar fill inline `backgroundColor: t.color` (`#D946EF` / `#6C3AED`) width pct; value `pct.toFixed(1)%` বা edit decimal input `w-10`।

**Most active times** `px-4 py-4`:
- day circles `flex gap-2 mb-6` → `w-9 h-9 rounded-full text-[12px] font-medium border flex items-center justify-center` active `bg-secondary font-semibold`।
- bars `flex items-end justify-between h-[140px] px-1 mb-6`; প্রতিটি column `flex flex-col items-center flex-1 h-full justify-end`; bar `w-[80%] bg-[#D946EF] rounded-[3px]` height `${height}%`; edit-এ bar-এর ভিতরে `input[type=number]` class `absolute -top-8 left-1/2 -translate-x-1/2 w-8 bg-foreground text-background text-[9px] rounded px-0.5 text-center font-bold outline-none` (bar-এ `relative` নেই → nearest positioned ancestor page root — [OBSERVED class; INFERRED misplaced])।
- time label `text-[10px] text-muted-foreground mt-2`।

**Save bar:** `fixed bottom-10 left-0 right-0 flex justify-center z-[60]`, motion y:100→0; button `bg-[#0095f6] text-white font-bold py-3 px-10 rounded-full shadow-2xl active:scale-[0.98] flex items-center gap-2 text-[14px]` + Check + `"SAVE CHANGES"` (`FD@16902`)।

### 4.5 Logic

- `v()`: `V("ig_followers_detail_data_v3", s)` (`V`=`$s`), `p.current=true`, edit off।
- `j` (top content): edit mode বা stored data থাকলে `s.topContent`, নাহলে `H("follows",4).map(...)` (`H` = `insightTopReels`-এর `g`)।
- `N()`: edit শুরুতে computed `j` কে `s.topContent`-এ কপি করে, তারপর toggle + vibrate।
- সব edit inline; save ছাড়া data localStorage-এ যায় না [OBSERVED]।

### 4.6 Wireframe

```
┌──────────────────────────────────────────────┐
│ ←  Followers                    ✓   ⓘ        │ 44px sticky
│ [Last 30 days ⌄]              7 Mar - 5 Apr   │
│ ──────────────────────────────────────────── │ 0.5px
│                 38,513                       │ 32px bold
│                 Followers                    │
│            -0.7% vs Mar 6                    │
│ ──────────────────────────────────────────── │ 6px
│ Growth                                       │
│ Overall                                 -264 │
│ Follows                                   82 │
│ Unfollows                                346 │
│ ──────────────────────────────────────────── │
│ Follower details                             │
│ [Overall] [Follows] [Unfollows]               │
│ 19 ┤                                          │
│  0 ┤   ╱╲    ╱╲     ╱╲                        │
│ -19┤ ╱    ╲╱   ╲╱                             │
│    8 Mar       21 Mar      4 Apr              │
│ ──────────────────────────────────────────── │
│ Top content by follows              See All  │
│ ┌──┐ ┌──┐ ┌──┐ ┌──┐                          │
│ │▣ │ │▣ │ │▣ │ │▣ │  ← 4-up, 3:4.5           │
│ │👁1│ │  │ │  │ │  │                          │
│ └──┘ └──┘ └──┘ └──┘                          │
│ 1 Apr                                        │
│ ──────────────────────────────────────────── │
│ Top locations                                │
│ [Towns/cities] [Countries]                   │
│ India                                        │
│ ▓▓▓▓▓░░░░░░░░░░░░░░░░              20.5%     │
│ …                                            │
│ ──────────────────────────────────────────── │
│ Age range                                    │
│ [All] [Men] [Women]                          │
│ 13-17                                        │
│ ▓░░░░░░░░░░░░░░░░░░░░░░             8.4%     │
│ …                                            │
│ ──────────────────────────────────────────── │
│ Gender                                       │
│ Men                                          │
│ ▓▓▓▓▓▓▓▓▓▓▓▓▓▓▓░░░░░              76.5%     │
│ Women                                        │
│ ▓▓▓▓▓░░░░░░░░░░░░░░░              23.5%     │
│ ──────────────────────────────────────────── │
│ Most active times                            │
│ (Su)(M)(Tu)(W)(Th)(F)(Sa)                    │
│       ▓                                      │
│   ▓   ▓  ▓                                   │
│   ▓ ▓ ▓ ▓ ▓ ▓ ▓ ▓     ← 140px bars            │
│  12a 3a 6a 9a 2p 3p 6p 9p                    │
└──────────────────────────────────────────────┘
```

---

## 5. `/analytics/interactions` — Interactions detail (`InteractionsDetailScreen`, `ID`)

### 5.1 Component tree

`re` = default export (`ID` fmt L106-806)।

```
re
├─ (E) q = InsightDetailSkeleton full page               ← 550 ms
└─ div.pb-24.min-h-screen.bg-background.select-none.relative.text-foreground.animate-fade-in
   ├─ header.sticky.top-0.z-40.bg-background
   │  ├─ div h-[44px]: back · h1 "Interactions" · (edit) Check · Info
   │  ├─ date pill + start-end dates
   │  └─ divider 0.5px
   ├─ div
   │  ├─ donut chart (210×210, r=82)
   │  ├─ followers/non-followers legend
   │  ├─ sep 6px
   │  ├─ By content type (pills + stacked bars + legend)
   │  ├─ sep
   │  ├─ breakdown rows (Likes/Comments/Saves/Shares/Reposts)
   │  ├─ sep
   │  └─ Top reels (4-up carousel)
   └─ V (AnimatePresence) → save bar
```

### 5.2 State

**OBSERVED**:

| state | initial | কাজ |
|---|---|---|
| `u` (ref) | `!!y("ig_interactions_detail_data_v2")` | stored data আছে কিনা |
| `s` | `k("ig_interactions_detail_data_v2", R)` | data |
| `o` | `false` | edit mode |
| `_` | `"All"` | content-type pill (rows filter করে না) |
| `h` | `B()` | account-version hook |
| `E` | `true` | skeleton 550 ms |

### 5.3 Defaults (`R`)

**OBSERVED** (`ID@1429` onward): `interactions:4094`, `followerPct:.8`, `nonFollowerPct:99.2`, `dateRange:"Last 30 days"`, `startDate:"7 Mar"`, `endDate:"5 Apr"`, `contentTypes:[{Reels,.8,99.1,99.9},{Stories,.1,0,.1}]`, `breakdown` 5 rows (`Likes "2,383"`, `Comments "163"`, `Saves "376"`, `Shares "552"`, `Reposts "68"`), `topReels` 4 Unsplash items (`310/3 Apr`, `214/16 Mar`, `149/31 Mar`, `120/16 Mar`)।

### 5.4 Exact UI

**Donut** [OBSERVED]:
- wrapper `flex justify-center pt-4 pb-6` → `div.relative.w-[210px].h-[210px]`।
- `svg viewBox="0 0 200 200" class="w-full h-full -rotate-90"`: `r=82`, circumference `i=2π*82`, track circle stroke `hsl(var(--secondary))` strokeWidth `11`; non-followers circle stroke `#6C3AED` strokeWidth 11 dasharray `${N} ${i}` round; followers circle stroke `#D946EF` dasharray `${L} ${i}` dashoffset `${-N-W}` round, যেখানে `L=followerPct/100*i`, `N=nonFollowerPct/100*i`, `W=i*.005`।
- center `absolute inset-0 flex flex-col items-center justify-center`: label `text-[11px] text-muted-foreground mb-0.5` `"Interactions"`; value `text-[36px] font-bold tracking-tight` = `interactions.toLocaleString()` (`$`), edit-এ `input[type=number] text-[36px] font-bold bg-secondary rounded px-1 w-36 text-center`।

**Legend** `px-4 space-y-2.5 mb-3`: দুটি row `flex items-center justify-between` → বাম `flex items-center gap-2` + `h-[7px] w-[7px] rounded-full` (`#D946EF` Followers, `#6C3AED` Non-followers) + `text-[14px]`; ডান value `text-[14px]` = `toFixed(1)%` বা decimal input `w-16 bg-secondary rounded text-right`।

**By content type** `px-4 py-4`:
- `h3.text-[15].font-bold.mb-3.5`।
- pills `All | Followers | Non-followers` (`_` শুধু highlight; `contentTypes` সবসময় একই render) [OBSERVED]।
- rows `space-y-3.5`: header `flex justify-between items-center mb-1.5` → name 13px + total `text-[13px] font-semibold` = `total.toFixed(1)%` (edit input `w-12`); bar `h-[8px] w-full bg-secondary rounded-full flex overflow-hidden` → `div.bg-[#D946EF]` width followerPct%, `div.bg-[#6C3AED]` width nonFollowerPct%; edit-এ 2-col inputs + colored dots।
- নিচে centered legend `flex justify-center gap-6 mt-4`: 6px dot + `text-[11px] text-muted-foreground` Followers/Non-followers।

**Breakdown** `px-4 py-2`: rows `flex justify-between items-center py-3.5 border-b border-border/30 last:border-b-0` → label `text-[15px]`, value `text-[15px]` বা edit input `w-20 bg-secondary rounded text-right font-semibold text-[15px]`।

**Top reels** `px-4 py-4`:
- header `flex justify-between items-center mb-0.5` + `See All` (`#3B82F6`, no handler)।
- subtitle `p.text-[12px].text-muted-foreground.mb-3` `"Based on likes"` (`ID@10471`)।
- carousel 4-up (`width: calc((100% - 24px)/4)`, `aspect-[3/4.5]`, rounded-[10px])।
- edit-এ overlay `absolute inset-0 bg-black/40 flex flex-col items-center justify-center gap-1`: count input `w-14 bg-white text-black rounded text-center text-[9px] font-bold outline-none py-0.5` (`onClick` stopPropagation), নিচে `bg-white/90 p-1 rounded-full` + Camera icon 12 `text-[#0095f6]`।
- date নিচে `text-[11px] text-muted-foreground` বা edit input।

**Save bar:** Interactions-এও একই floating bar, button `bg-[#0095f6] ... rounded-full shadow-2xl ... text-[14px]` + Check + `"SAVE CHANGES"` (`ID@12923`)।

### 5.5 Wireframe

```
┌──────────────────────────────────────────────┐
│ ←  Interactions                 ✓   ⓘ        │
│ [Last 30 days ⌄]              7 Mar - 5 Apr   │
│ ──────────────────────────────────────────── │
│                 ╭────────╮                   │
│              ╭──┤        ├──╮                │
│              │  │ 4,094  │  │                 │
│              │  │Interact│  │  ← donut 210px   │
│              ╰──┤        ├──╯                │
│                 ╰────────╯                   │
│ ● Followers                          0.8%    │
│ ● Non-followers                     99.2%    │
│ ──────────────────────────────────────────── │
│ By content type                              │
│ [All] [Followers] [Non-followers]            │
│ Reels                                  99.9% │
│ ▓░████████████████████████████████████      │
│ Stories                                 0.1% │
│ ▓                                           │
│        ● Followers   ● Non-followers         │
│ ──────────────────────────────────────────── │
│ Likes                                2,383   │
│ Comments                               163   │
│ Saves                                  376   │
│ Shares                                 552   │
│ Reposts                                 68   │
│ ──────────────────────────────────────────── │
│ Top reels                          See All   │
│ Based on likes                               │
│ ┌──┐ ┌──┐ ┌──┐ ┌──┐                          │
│ │👁 │ │👁 │ │👁 │ │👁 │                       │
│ │310│ │214│ │149│ │120│                      │
│ └──┘ └──┘ └──┘ └──┘                          │
│ 3 Apr 16 Mar 31 Mar 16 Mar                   │
└──────────────────────────────────────────────┘
```

---

## 6. `/analytics/settings` — Creator settings (`CreatorSettingsScreen`, `CS`)

### 6.1 Structure

`u` = default export (`CS` fmt L16-84)।

```
u
└─ div.min-h-screen.bg-background.text-foreground
   ├─ header.sticky.top-0.z-40.flex.items-center.gap-4.px-4.h-[48px].bg-background.border-b.border-border/20
   │  ├─ button onClick → navigate("/analytics") · ArrowLeft 24/2
   │  └─ h1 "Creator" · text-[17px] font-bold
   └─ div.px-4
      └─ c.map → div.flex.items-center.justify-between.py-[14px].border-b.border-border/10.last:border-b-0
         ├─ span.text-[15px].text-foreground  ← label
         └─ (right থাকলে) span.text-[14px].text-muted-foreground
```

### 6.2 Item list (exact order)

**OBSERVED** (`CS` fmt L42-79): `Gifts`, `Subscriptions`, `Ads payments`, `Branded content`, `Partnership ads`, `Link profile to shops`, `Saved replies`, `{label:"Frequently asked questions", right:"Off"}`, `Welcome message`, `Minimum age`, `Monetisation status`, `Crossposting`, `View counts on profile`, `Switch account type`, `Add new professional account`, `Request verification`, `Appointment requests`।

`Frequently asked questions` (`CS@323`) ছাড়া কোনো item-এর right value নেই; `Monetisation status` (`CS@397`), `Appointment requests` (`CS@535`) শুধু label। সব row inert — কোনো onClick, toggle বা navigation নেই [OBSERVED]। কোনো data/storage নেই।

### 6.3 Wireframe

```
┌──────────────────────────────────────────────┐
│ ←   Creator                                  │ 48px
├──────────────────────────────────────────────┤
│ Gifts                                        │
│ Subscriptions                                │
│ Ads payments                                 │
│ Branded content                              │
│ Partnership ads                              │
│ Link profile to shops                        │
│ Saved replies                                │
│ Frequently asked questions             Off   │
│ Welcome message                              │
│ Minimum age                                  │
│ Monetisation status                          │
│ Crossposting                                 │
│ View counts on profile                       │
│ Switch account type                          │
│ Add new professional account                 │
│ Request verification                         │
│ Appointment requests                         │
└──────────────────────────────────────────────┘
```

---

## 7. Cross-cutting behaviour

### 7.1 Storage keys (এই screen-গুলোর সব persist)

| Screen | Key | Mechanism | Code |
|---|---|---|---|
| `/analytics` | `ig_dashboard_data_v2` | `Js`/`$s` (scoped localStorage) | `AS@1495` |
| `/analytics/views` | `ig_insights_v1` | `Js`/`$s` + IndexedDB `insights:ig_insights_v1:<scope>` | `IS@7784`, `B@460053` |
| `/analytics/views` | `ig_insights_overview_graph_v1` | `$s` শুধু `{graph, graphStart, graphMid, graphEnd}` | `IS@5506` |
| `/analytics/followers` | `ig_followers_detail_data_v3` | `h1`/`$s` | `FD@1702` |
| `/analytics/interactions` | `ig_interactions_detail_data_v2` | `Js`/`$s` | `ID@1429` |
| `/analytics/settings` | — | কিছুই persist করে না | — |
| top-reels helper | `ig_connected_username`, `ig_active_profile_username` | plain `localStorage.getItem` | `TR@1277/1324` |

সব scoped key-এর prefix `k<keyHash>_a<account>` (`es()`, `B@231770`) — ব্যতিক্রম `ig_connected_username`/`ig_active_profile_username`/`ig_dashboard...`-এর ভিতরের scope আচরণ helper-এর উপর নির্ভরশীল [OBSERVED code path]।

### 7.2 Haptics (`navigator.vibrate(50)`)

| Screen | Trigger | Offset |
|---|---|---|
| `AS` | header title `"Professional dashboard"` double-click | `AS@4440` |
| `IS` | header title `"Insights"` click | `IS@17347` |
| `FD` | header title `"Followers"` edit toggle / double-click | `FD@2501` |
| `ID` | header title `"Interactions"` edit toggle / double-click | `ID@2151` |

সব জায়গায় `window.navigator.vibrate && window.navigator.vibrate(50)` guard। Telegram `HapticFeedback` কোথাও নেই [OBSERVED]।

### 7.3 Loading timings

| Screen | Skeleton | Duration |
|---|---|---|
| `AS` | full InsightDetailSkeleton | 550 ms |
| `IS` | full page | 500 ms |
| `IS` | tab content (Overview/Content/Audience) | 450 ms (tab বা content metric বদলালে আবার) |
| `FD` | full page | 550 ms |
| `ID` | full page | 550 ms |

### 7.4 Number/percent formatting

| helper | কোথায় | আচরণ |
|---|---|---|
| `M` (insightTopReels `f`) | top reels value, content metric | T/B/M/K এক দশমিক trailing-zero বাদ, নাহলে rounded int |
| `$` (Insights) | pct display | `Number.isFinite(n) ? n.toFixed(1) : "0.0"` |
| `$(slides)` | Interactions | `t.toLocaleString()` |
| `toFixed(1)` | Followers/Interactions pct | `(Number(v)\|\|0).toFixed(1)+"%"` |
| decimal input `D`/`d`/`T` | edit fields | text input, regex `^-?\d*\.?\d*$`, parseFloat |
| `parseInt(...)||0` | Followers Growth number input | integer clamp |
| graph label formatter `Nw` | graph editor (main bundle) | ≥1000 → `1.5K` |

### 7.5 Dark mode

- সব রঙ CSS variable (`bg-background`, `text-foreground`, `border-border`, `bg-secondary`, `text-muted-foreground`) → `.dark` token-এ বদলায় (report 05 টেবিল)।
- Image icon-গুলোতে `dark:invert` (`AS` fmt L165/175/234/244/343)।
- `.dark .ig-bar-track` = `#2a2b30` (`C@59323`)।
- `.dark` insights loading/summary token আলাদা (`C@5427`, `C@6294`)।
- Donut/chart-এর hardcoded রঙ (`#D946EF`, `#6C3AED`, `#D500F9`, `#F583F0`) dark-এ বদলায় না [OBSERVED]।

### 7.6 Animations

`animate-fade-in` (IS/FD/ID root), `animate-pulse` (skeleton blocks), `shimmer` (top-content placeholder), `insights-loading-settle`/`insights-loading-sweep` (summary shimmer), motion save bar (`y:100→0`, exit), `animate-in slide-in-from-bottom` (graph editor sheet), `transition-colors` (pills/tabs)। `/analytics` root-এ fade-in নেই [OBSERVED]।

### 7.7 Data sources

- **কোনো analytics screen কোনো `/api/*` endpoint call করে না** [OBSERVED: chunks-এ `fetch`/`/api/` নেই]। সব data hardcoded default + localStorage override (+ Insights-এর IndexedDB snapshot)।
- Top-reels helper-এর values আসে main bundle-এর reels list (`Kn` → `just4abhii_reels_data_v6` + overrides `ig_reel_overrides_v2`) অথবা follower-count-derived synthetic।
- `InsightsScreen`-এর content list reels list (`Pe()` = `Kn`) থেকে।

### 7.8 Accessibility

- একমাত্র `aria-label` graph overlay-এ `"Edit graph"` (Insights `as`); back/save/title button-গুলোতে aria-label নেই, icon-গুলো SVG-only [OBSERVED]।
- সব interactive element `button`, row-গুলো `div`+onClick (Analytics row)।

---

## 8. OBSERVED anomalies / dead code

1. `AS`-এর default `interactions:"1.4K"` কোথাও render হয় না (dead field)।
2. `AS`-এ "Your tools"/"Tips and resources"-এর সব row এবং "See all" button inert (কোনো onClick নেই); শুধু header-এর back/gear ও Insights-এর 3টি row কাজ করে।
3. `IS`-এ content-filter ও date-range button-এর onClick নেই; audience-এর date-range button-ও inert।
4. `IS`-এ metric card select করলে graph data বদলায় না (শুধু border highlight)।
5. `IS`-এ overview graph-এর overlay button edit mode ছাড়াও editor খোলে; follower graph শুধু edit mode-এ।
6. `IS`-এ age-range প্রতিটি row-তে একই global gender split (`gender[0].pct`) ব্যবহার হয়।
7. `IS`-এ `K.ageRanges` ও `K.topCountries` module load-এ দুবার assign হয়; প্রথম মান dead।
8. `IS`-এ `$(...)` percent formatter string value-কে `0.0` দেখায় (`Number.isFinite("27.1")===false`); edit input number দিলে ঠিক থাকে [OBSERVED code; INFERRED consequence]।
9. `FD`-এ Age-range pill (`All/Men/Women`) ও `ID`-এ content-type pill (`All/Followers/Non-followers`) শুধু highlight বদলায়, data filter করে না।
10. `FD`-এ most-active-times edit input `absolute` কিন্তু bar/column-এ `relative` নেই → page root-এর সাপেক্ষে position হবে [OBSERVED classes; INFERRED visual bug]।
11. `FD` chart: path-এর y মান (130 ইত্যাদি) axis label scale (19/0/-19)-এর সাথে মেলে না; 15 point × 40 = 560 > viewBox width 540 (`overflow-visible`)।
12. `FD` ও `ID`-তে `i.useRef(0)`/`c.useRef(0)` dead।
13. `ID` donut ধরে নেয় `followerPct + nonFollowerPct = 100`; gap `W=i*.005` fixed।
14. `ID`-এ breakdown value-গুলো string (`"2,383"`); edit-এ string-ই 저장।
15. `AS`/`IS`/`FD`/`ID`-তে empty state বা inline error state নেই; error শুধু toast (Insights save)।
16. `FD`/`ID`-তে title-এ `onClick` ও `onDoubleClick` দুটোই আছে; double-click-এ ঠিক 3 toggle ঘটে → net 1 toggle [OBSERVED handlers; INFERRED event count]।
17. `CS`-এর সব row inert; কোনো toggle নেই।
18. `IS`-এ tab skeleton timer (450 ms) full-page skeleton (500 ms)-এর আগেই শেষ → প্রথম load-এ tab skeleton দেখা যায় না [INFERRED]।

---

## 9. INFERRED notes

- `W` (index `Se`) = toast API (`W.success`/`W.error`), সম্ভবত sonner; `"Changes saved"`, `"Graph saved"`, `"Graph could not be saved. Please try again."` ইত্যাদি toast হিসেবে দেখায়।
- `pe` = main bundle-এর video component (`Iw`); `videoUrl` থাকলে muted/loop/inline video, না হলে fallback thumbnail।
- Mobile-এ double-tap → ব্রাউজার-নির্ভর `dblclick` synthesis; তাই `AS`-এর double-click-only edit toggle সব ডিভাইসে নির্ভরযোগ্য নাও হতে পারে (report 07-এর একই সিদ্ধান্ত)।
- `FD`/`ID`-এর `absolute` edit input আসলে page root-এর সাপেক্ষে বসবে, bar-এর উপরে নয়।
- Graph editor modal-এর বন্ধ করা/overlay/ESC-এ auto-save কিনা তা `Cw`-এর controlled semantics-এর উপর নির্ভর (report 08 §7.3)।
- `insights` summary shimmer ১.৪ s settle + ১.২৫ s sweep; `prefers-reduced-motion`-এ বন্ধ।

---

## 10. সংক্ষিপ্ত সারমর্ম

`/analytics` হলো একটি "Professional dashboard": 550 ms skeleton → header (back → profile, gear → Creator settings, title double-tap-এ edit), Insights summary (Views 11.6K / New followers 54 / Content shared 14; date range 10 Feb-11 Mar) যা tap-এ `/analytics/views` ও `/analytics/followers`-এ যায়, তারপর 9টি "Your tools" ও 2টি "Tips and resources" row (সব inert)। Data `ig_dashboard_data_v2` localStorage-এ; edit mode-এ সব value inline input + floating SAVE CHANGES।

`/analytics/views` (InsightsScreen) সবচেয়ে বড়: 3 tab (Overview/Content/Audience), প্রতিটি metric hardcoded default `K` থেকে, `ig_insights_v1` + IndexedDB snapshot + `ig_insights_overview_graph_v1` override; সব graph custom SVG; title tap-এ edit mode (`vibrate(50)`), 300 ms debounce auto-save, দুটি graph editor modal (main bundle-এর `Cw`)। Content tab reels থেকে derived list; Audience tab-এ follower growth graph, gender/age/location bar ও active-times chart।

`/analytics/followers` ও `/analytics/interactions` একই প্যাটার্নে built: 550 ms skeleton, 44px header, title tap-এ edit mode + vibrate, inline-edit সব metric, `ig_followers_detail_data_v3` / `ig_interactions_detail_data_v2`-তে SAVE CHANGES-এ persist; Followers-এ 540×150 SVG line chart + 4-up top content, Interactions-এ 210px donut + stacked content-type bars + 4-up top reels। `/analytics/settings` শুধু 17টি inert "Creator" row। সব screen-এ bottom nav hidden, কোনো pull-to-refresh/long-press/swipe gesture নেই, কোনো insight-specific network API নেই।


