# 10 · Access-Key / Payment / Admin স্ক্রিনের গভীর বিশ্লেষণ

ডোমেইন: `instagram.ebhedhhe.online` (WebAPK)। তারিখ: 2026-12-20।
পদ্ধতি: **শুধু static reading** — অ্যাপ বা JS চালানো হয়নি, কোনো network call করা হয়নি, target ফাইল পরিবর্তন করা হয়নি। সব offset হলো local exact copy-এর **0-based byte offset**; `N` মানে সেই offset থেকে শুরু হওয়া distinctive snippet।

Target ফাইল ও size:

| ফাইল | size (bytes) |
|---|---|
| `web-target/assets/index-ImgSize07.js` | 463,402 |
| `web-target/assets/PaymentPage-Local01.js` | 12,253 |
| `web-target/assets/AdminLogsPage-Local01.js` | 4,590 |
| `web-target/assets/key-ui-11.js` | 19,209 |
| `web-target/assets/index-ImgSize02.css` | 102,103 |

ট্যাগ: **[OBSERVED]** = কোড/ফাইলে সরাসরি দেখা গেছে; **[INFERRED]** = কোড থেকে যুক্তি করে অনুমান (render/runtime আচরণ)।

---

## 1. Access-key gate screen — component `D1`

### 1.1 কোথায় render হয়, কখন দেখায়

`D1` সংজ্ঞা: `index-ImgSize07.js @262508` → `const D1=({onLoginSuccess:e})=>{...}`।

Router গঠন `Yw` (`@457561`–`@460140`):

- `/pay` → lazy `PaymentPage-Local01.js` (`@458750`)
- `/admin/logs` → lazy `AdminLogsPage-Local01.js` (`@458846`)
- `*` (বাকি সব) → `a ? <sn/> : s ? <পুরো অ্যাপ + shell + KeyGuard> : i ? <PaymentPage/> : <D1/>` (`@460013`)

যেখানে:
- `s` = `Gl()` = `!!Ot()` → `darksidex_auth_session` আছে কি না (`@262481`)
- `i` = `L1()` = Telegram-এ `initData` আছে কি না
- `a` = একটি state যা কখনো `true` করা হয় না (`const[a,o]=d.useState(!1)`) → কার্যত dead branch **[OBSERVED]**

অর্থাৎ:
- session না থাকলে এবং Telegram `initData` না থাকলে → **D1 key screen**
- session না থাকলেও Telegram Mini App-এ খোলা হলে (`initData` আছে) → **সরাসরি PaymentPage** (key screen নয়)
- `/pay` ও `/admin/logs` **gate-এর বাইরে** — access key ছাড়াই খোলা যায়
- unauthenticated অজানা path (যেমন `/foo`) → D1 (NotFound নয়) **[OBSERVED]**

Boot-এ:
- Splash: `sessionStorage["darksidex_splash_shown"]` না থাকলে `k1` splash 800 ms, তারপর fade-out 300 ms; finish-এ sessionStorage-এ `"true"` (`@457561`, `@256221`)।
- পুরোনো session থাকলে `Hl()` দিয়ে `check-key-status` revalidate (10 s timeout); invalid/deactivated/expired হলে logout → D1।

Splash-এর z-index (`z-[9999]`) আর D1-এর z-index (`z-[99999]`) — তাই প্রথম visit-এ key screen থাকলে splash কার্যত ঢাকা পড়তে পারে **[INFERRED]** (কোডে দুই element-ই একই commit-এ render হয়; `key-ui-11.js` লাগলে z-index বদলাতে পারে — §2.6)।

### 1.2 সম্পূর্ণ component tree (exact)

```
div.fixed.inset-0.z-[99999].overflow-y-auto        style {background:"#0a0604"}
├─ div.pointer-events-none.absolute.inset-0        style {radial-gradient(...)}
├─ div.relative.min-h-full.flex.flex-col.items-center.justify-center
│     .px-5.pt-16.pb-10.max-w-md.mx-auto
│  ├─ div.w-full.text-center
│  │  ├─ h1                                      style {fontSize:26,fontWeight:700,
│  │  │                                                color:"#fff5e6",letterSpacing:"-0.4px"}
│  │  │                                            → "Enter Access Key"
│  │  └─ p.mt-2                                  style {fontSize:13,
│  │                                               color:"rgba(255,230,200,0.55)"}
│  │                                            → "Use the key you received from admin."
│  └─ div.w-full.mt-6
│     ├─ input[type=text]                        (কোনো className নেই; সব inline)
│     ├─ [o থাকলে] div.flex.items-start.gap-2.mt-3
│     │  ├─ svg  (_f = lucide TriangleAlert, size 14,
│     │  │        style {flexShrink:0,marginTop:1})
│     │  └─ span → {error message}
│     ├─ button.w-full.mt-4.flex.items-center.justify-center.gap-2
│     │  └─ [loading] div (16×16 spinner) | "Unlock " + svg (yf = ArrowRight, 16)
│     ├─ a.w-full.mt-5.flex.items-center.justify-center.gap-2
│     │     href="https://extipsinghtpro.store/" target="_blank" rel="noopener noreferrer"
│     │  ├─ svg (Cf = KeyRound, 15, style {flexShrink:0})
│     │  └─ span → "Don't have a key? View plans & buy — Monthly · Lifetime"
│     ├─ p.mt-2                                  → "extipsinghtpro.store"
│     └─ p                                       → "Device · " + span[SF Mono] {fingerprint}
└─ style                                         → @keyframes spin + .rzp-* rules
```

Icon-এর পরিচয়: `_f=ie("TriangleAlert",...) @29573`, `yf=ie("ArrowRight",...) @17666`, `Cf=ie("KeyRound",...) @22659` **[OBSERVED]**।

### 1.3 Layout, typography ও exact inline styles

`className` মোট ১০টি (D1 JSX অংশে `className` count = 10) **[OBSERVED]**:

| element | className (exact) |
|---|---|
| root | `fixed inset-0 z-[99999] overflow-y-auto` |
| glow layer | `pointer-events-none absolute inset-0` |
| inner container | `relative min-h-full flex flex-col items-center justify-center px-5 pt-16 pb-10 max-w-md mx-auto` |
| heading wrapper | `w-full text-center` |
| subtitle | `mt-2` |
| form column | `w-full mt-6` |
| error strip | `flex items-start gap-2 mt-3` |
| Unlock button | `w-full mt-4 flex items-center justify-center gap-2` |
| buy CTA | `w-full mt-5 flex items-center justify-center gap-2` |
| store domain | `mt-2` |

Inline style (exact):

| element | style |
|---|---|
| root | `background:"#0a0604"` |
| glow layer | `background:"radial-gradient(ellipse 70% 50% at 50% 0%, rgba(255,140,40,0.45) 0%, rgba(255,90,20,0.18) 35%, rgba(10,6,4,0) 70%)"` |
| `h1` | `fontSize:26, fontWeight:700, color:"#fff5e6", letterSpacing:"-0.4px"` |
| subtitle `p` | `fontSize:13, color:"rgba(255,230,200,0.55)"` |
| `input` | `width:"100%", padding:"14px", borderRadius:"12px", border:"1.5px solid rgba(255,150,60,0.35)", background:"rgba(255,255,255,0.04)", fontSize:"15px", fontFamily:"'SF Mono', monospace", letterSpacing:"2px", color:"#fff5e6", outline:"none", textAlign:"center"` |
| error strip | `padding:"10px 12px", borderRadius:8, background:"rgba(255,60,60,0.1)", border:"1px solid rgba(255,80,80,0.3)", fontSize:12, color:"#ff8888"` |
| alert icon | `flexShrink:0, marginTop:1` (size 14) |
| Unlock button | `padding:"14px", borderRadius:"999px", border:"none", background: disabled ? "rgba(255,150,60,0.3)" : "linear-gradient(90deg, #ff7a1a 0%, #ffb347 50%, #ff7a1a 100%)", color:"#1a0a04", fontSize:"15px", fontWeight:700, cursor: disabled ? "default" : "pointer"` |
| spinner | `width:16, height:16, border:"2px solid rgba(255,255,255,0.3)", borderTopColor:"white", borderRadius:"50%", animation:"spin 0.6s linear infinite"` |
| buy CTA | `padding:"13px 16px", borderRadius:"999px", border:"1.5px solid rgba(255,150,60,0.45)", background:"rgba(255,140,40,0.08)", color:"#ffc98a", fontSize:"13.5px", fontWeight:600, textDecoration:"none", letterSpacing:"0.2px"` |
| store domain `p` | `fontSize:11, color:"rgba(255,230,200,0.4)", textAlign:"center"` |
| device `p` | `marginTop:18, fontSize:10.5, color:"rgba(255,230,200,0.3)", textAlign:"center"` |
| device fingerprint `span` | `fontFamily:"'SF Mono', monospace"` |

Input-এর attributes: `type="text"`, `placeholder="XXXX - XXXX - XXXX"`, `autoFocus`, `spellCheck={false}`, `autoComplete="off"`, `value` controlled, `onKeyDown` Enter → submit। কোনো `maxLength`, `pattern`, `inputMode` নেই **[OBSERVED]**।

### 1.4 D1-এর ভিতরের `<style>` block (`@265811`–`@267875`)

- `@keyframes spin { to { transform: rotate(360deg); } }` — loading spinner-এর animation।
- `.rzp-direct-overlay`, `.rzp-overlay`, `.razorpay-payment-button` ইত্যাদির জন্য CSS (absolute inset-0, `z-index:3`, `opacity:0.001`, `border-radius:9999px`, child-দের `opacity:1 !important; pointer-events:auto !important`, `.animate-pulse` ও `[class*="text-red"]` hide)।

**[OBSERVED]** D1-এর JSX-এ `rzp-` বা `razorpay` কোনো element নেই (JSX segment `@262508`–`@265811`-এ count 0) — এগুলো পুরোনো Razorpay overlay-এর leftover, এই screen-এ inert।

### 1.5 States

| state | trigger | যা দেখা যায় |
|---|---|---|
| **empty / idle** | প্রথম render | input খালি; error strip নেই; Unlock disabled (`background: rgba(255,150,60,0.3)`, `cursor:default`); `Device · DX-…` (mount-এর পরে `useEffect`-এ `ts()`) |
| **typing** | `onChange` | `n` আপডেট; error `i("")` → strip মুছে যায় |
| **invalid key / server error** | submit | error strip (লাল) দেখায়; Unlock আবার সক্রিয় |
| **loading** | valid submit চলছে | Unlock disabled; spinner 16×16; background `rgba(255,150,60,0.3)` |
| **success** | API `valid:true` | screen unmount; `onLoginSuccess` → `La()` + `n(true)` → main app। কোনো success message নেই |
| **network failure** | fetch throw | error strip-এ `"Server error. Please try again."` |

Error message-এর exact sources:

- input empty + Enter → `"Please enter your access key."` (`c()`-এর local check)
- format ভুল (N1 fail) → **একই** `"Please enter your access key."` (`I1`-এর ভিতরে)
- server `valid:false` → response-এর `error` field; না থাকলে `"Login failed. Please try again."`
- exception → `"Server error. Please try again."`
- `h.success` true কিন্তু `error` field না থাকলে fallback `"Login failed"` (outer ternary)

### 1.6 Logic (exact)

**Format validation** `N1` (`@257940`):

```js
function N1(e){return/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(e)}
```

`I1` প্রথমে `e.trim().toUpperCase()` করে, তারপর N1। অর্থাৎ lowercase ইনপুট গ্রহণযোগ্য (uppercase হয়ে যায়), কিন্তু placeholder-এ দেখানো `XXXX - XXXX - XXXX` (space সহ) **regex-এ fail করবে** কারণ regex-এ space নেই **[OBSERVED]**।

**Login** `I1` (`@261870`):

```js
async function I1(e){
  const t=e.trim().toUpperCase();
  if(!N1(t)) return {success:!1,error:"Please enter your access key."};
  try{
    const s=ts();
    const n=await fetch(kr("check-key-status"),{
      method:"POST",
      headers:{"Content-Type":"application/json",apikey:Sr},
      body:JSON.stringify({key:t,deviceFingerprint:s})
    });
    const a=await n.json();
    return n.ok&&a.valid
      ? (M1({key:t,deviceFingerprint:s,loginAt:new Date().toISOString()}),
         ur({action:"Login Success"}),
         {success:!0})
      : {success:!1,error:a.error||"Login failed. Please try again."};
  }catch(s){
    return console.error("[Auth] Login error:",s),
      {success:!1,error:"Server error. Please try again."};
  }
}
```

- `ur(...)` **await করা হয় না** (fire-and-forget Telegram alert)।
- `M1` session save করে এবং `darksidex-auth-change` event dispatch করে।
- Success মানে `HTTP ok && json.valid` (truthy)।

**Device fingerprint** `ts()` (`@258719`):

1. `localStorage["darksidex_device_id"]` থাকলে → cookie-তেও লিখে return
2. নাহলে cookie `darksidex_device_id` → localStorage-এ লিখে return
3. নাহলে canvas-এ `"fingerprint"` লিখে data URL-এর শেষ 50 char নেয়; তারপর array `[navigator.userAgent, navigator.language, screen.width+"x"+screen.height, screen.colorDepth, new Date().getTimezoneOffset(), navigator.hardwareConcurrency||"0", navigator.deviceMemory||"0", navigator.platform||"", canvasTail]` — এগুলো `"|"` দিয়ে join
4. 32-bit hash: `i=(i<<5)-i+charCode; i|=0`
5. ফল: `"DX-"+Math.abs(i).toString(36).toUpperCase().padStart(8,"0")`
6. `Qr(u)` → localStorage **এবং** cookie (`path=/; max-age=315360000; SameSite=Lax` = 10 বছর)

API observation-এর সাথে মেলে: `DX-` + 8 base36 chars **[OBSERVED]**।

**Session helpers** (`@258009` onward):

- `$i="darksidex_auth_session"`, `Va="darksidex_device_id"`, `Jd="darksidex_manual_logout"`, `Ki="darksidex_logged_out_keys"`, `Oa="darksidex-auth-change"`
- `Ot()` → localStorage session JSON parse, ব্যর্থ হলে `null`
- `M1(e)` → `key` trim+uppercase; `darksidex_manual_logout` ও `darksidex_logged_out_keys` remove; session save; event `true`
- `qt(e)` → manual logout হলে timestamp + key logged-out list-এ; session remove; event `false`
- `E1(e)`/`P1()` → logged-out keys list (max 20, newest first)
- `R1()` → logout: Telegram `Logout` alert → `POST /api/logout-device` (8 s timeout) → `qt({manual:true})`
- `Gl()` → `!!Ot()`

### 1.7 Login-এর পরে `KeyGuard` `z1` (`@268541`)

- mount-এ `check-key-status` (15 s timeout)
- প্রতিটি 60 s-এ এবং tab visible হলে আবার
- `expires_at` থাকলে expiry+1 s-এ re-check timer
- `code` ∈ `invalid_key`, `deactivated`, `expired` → `qt()` + redirect `/`
- network error বা অন্য error code → logged-in রাখে (fail-open)
- session না থাকলে `qt()` + pathname `/` নয় হলে redirect `/`

### 1.8 Wireframes — D1 (shipped)

**State: empty (default)**

```
┌──────────────────────────────────────────────────────────┐
│  (উপরে কমলা radial glow: rgba(255,140,40,.45))            │
│                                                          │
│                    Enter Access Key                      │  26px / 700 / #fff5e6 / -0.4px
│            Use the key you received from admin.          │  13px / rgba(255,230,200,.55)
│                                                          │
│   ┌──────────────────────────────────────────────────┐   │
│   │              XXXX - XXXX - XXXX                  │   │  r12 · 1.5px rgba(255,150,60,.35)
│   └──────────────────────────────────────────────────┘   │  bg rgba(255,255,255,.04) · SF Mono 15px
│                                                          │  letter-spacing 2px · centered
│   ┌──────────────────────────────────────────────────┐   │
│   │                   Unlock  →                      │   │  r999 · bg rgba(255,150,60,.3)
│   └──────────────────────────────────────────────────┘   │  (disabled) · text #1a0a04 15/700
│   ┌──────────────────────────────────────────────────┐   │
│   │ 🔑 Don't have a key? View plans & buy — Monthly ·  │   │  r999 · border rgba(255,150,60,.45)
│   │    Lifetime                                      │   │  bg rgba(255,140,40,.08) · #ffc98a
│   └──────────────────────────────────────────────────┘   │  13.5px / 600
│                    extipsinghtpro.store                  │  11px / rgba(255,230,200,.4)
│                                                          │
│                  Device · DX-XXXXXXXX                    │  10.5px / rgba(255,230,200,.3)
└──────────────────────────────────────────────────────────┘
```

**State: error (invalid format / server error / network)**

```
│   ┌──────────────────────────────────────────────────┐   │
│   │              XXXX - XXXX - XXXX                  │   │
│   └──────────────────────────────────────────────────┘   │
│   ┌──────────────────────────────────────────────────┐   │  pad 10/12 · r8
│   │ ⚠  Invalid access key.                           │   │  bg rgba(255,60,60,.1)
│   └──────────────────────────────────────────────────┘   │  border 1px rgba(255,80,80,.3)
│   ┌──────────────────────────────────────────────────┐   │  #ff8888 · 12px
│   │                   Unlock  →                      │   │  (সক্রিয়)
│   └──────────────────────────────────────────────────┘   │
```

**State: loading**

```
│   ┌──────────────────────────────────────────────────┐   │
│   │                      ◌                           │   │  16×16 · 2px rgba(255,255,255,.3)
│   └──────────────────────────────────────────────────┘   │  border-top white · spin .6s
```

**State: success** → screen unmount, `La()` + authenticated state; main app shell render।

---

## 2. `key-ui-11.js` — runtime overlay

### 2.1 পরিচয় ও load

- Header comment (`@0`): "Premium key-entry page overlay for Instagram + TikTok editor sites. Restyles the existing React key page in place (no DOM nodes moved or removed), points the buy CTA to https://larpfy.store/ and replaces the old extipsinghtpro.store domain text. Safe on other pages: it only acts when the key-entry elements are present."
- `index.html`-এ শেষে: `<script src="/assets/key-ui-11.js" defer></script>` (graph-scrub-07.js-এর পরে, perf-02.js-এর আগে) **[OBSERVED]**।
- Constants: `STORE_URL='https://larpfy.store/'` (`@370`), `OLD_DOMAIN='extipsinghtpro.store'` (`@413`), `NEW_DOMAIN='larpfy.store'` (`@456`)।
- `IS_TIKTOK = location.hostname.indexOf('tiktok') !== -1` (`@561`)। আমাদের host `instagram.ebhedhhe.online` → false → **Instagram/pink palette**।

### 2.2 Detection selectors (`findKeyPage`, `@11177`)

```js
function findKeyPage() {
  var input = document.querySelector('input[placeholder^="XXXX"], input[placeholder^="Enter access key"], input[placeholder^="Paste your access key"]');
  if (!input) return null;
  var headings = document.querySelectorAll('h1');
  var title = null;
  for (var i = 0; i < headings.length; i++) {
    var t = headings[i].textContent.trim();
    if (t === 'Enter Access Key' || t === 'Reels Lab') { title = headings[i]; break; }
  }
  if (!title) return null;
  var btn = null;
  var buttons = document.querySelectorAll('button');
  for (var j = 0; j < buttons.length; j++) {
    var bt = buttons[j].textContent.trim();
    if (bt.indexOf('Unlock') === 0 || bt.indexOf('Verify Key') === 0) { btn = buttons[j]; break; }
  }
  var cta = document.querySelector('a[href*="' + OLD_DOMAIN + '"], a[href*="larpfy.store"]');
  return { input: input, title: title, btn: btn, cta: cta };
}
```

D1-এ: input placeholder `XXXX - XXXX - XXXX` → match; `h1` = `Enter Access Key` → match; button text `Unlock →` → `indexOf('Unlock')===0` → match; CTA `a[href*="extipsinghtpro.store"]` → match। **তিনটিই OBSERVED (DOM code)**।

### 2.3 Theme palettes (সম্পূর্ণ, exact)

```js
var P = IS_TIKTOK ? { /* TikTok = red */ } : { /* Instagram = pink */ };
```

| key | Instagram (default, এই সাইট) | TikTok (`hostname`-এ `tiktok`) |
|---|---|---|
| `glow1` | `rgba(225,48,108,.34)` | `rgba(254,44,85,.32)` |
| `glow2` | `rgba(131,58,180,.22)` | `rgba(201,24,74,.16)` |
| `base1` | `#170510` | `#160409` |
| `base2` | `#0b0309` | `#0a0306` |
| `cardTint` | `rgba(225,48,108,.09)` | `rgba(254,44,85,.09)` |
| `cardBorder` | `rgba(255,130,185,.25)` | `rgba(255,100,125,.24)` |
| `cardGlow` | `rgba(225,48,108,.12)` | `rgba(254,44,85,.12)` |
| `titleMid` | `#ffb3d1` | `#ffb3c1` |
| `titleEnd` | `#ff5fa2` | `#fe2c55` |
| `badge` | `linear-gradient(145deg,#fa7e1e,#d62976 55%,#962fbf)` | `linear-gradient(145deg,#ff5c7a,#fe2c55 55%,#c9184a)` |
| `badgeShadow` | `rgba(214,41,118,.48)` | `rgba(254,44,85,.45)` |
| `sub` | `rgba(255,226,240,.62)` | `rgba(255,224,230,.62)` |
| `inputBorder` | `rgba(255,130,185,.32)` | `rgba(255,100,125,.32)` |
| `inputBg` | `rgba(225,48,108,.05)` | `rgba(254,44,85,.05)` |
| `inputText` | `#fff2f8` | `#fff2f4` |
| `placeholder` | `rgba(255,190,220,.34)` | `rgba(255,190,200,.34)` |
| `focusBorder` | `rgba(225,48,108,.9)` | `rgba(254,44,85,.9)` |
| `focusRing` | `rgba(225,48,108,.18)` | `rgba(254,44,85,.18)` |
| `btn` | `linear-gradient(135deg,#ff8fb8,#e1306c 52%,#b5179e)` | `linear-gradient(135deg,#ff6b81,#fe2c55 52%,#d90429)` |
| `btnShadow` | `rgba(225,48,108,.42)` | `rgba(254,44,85,.40)` |
| `ctaText` | `#ffc2da` | `#ffb3c1` |
| `ctaBorder` | `linear-gradient(120deg,#fa7e1e,#d62976,#962fbf)` | `linear-gradient(120deg,#ff6b81,#fe2c55,#c9184a)` |
| `ctaBg` | `rgba(38,7,24,.92)` | `rgba(38,6,14,.92)` |
| `domain` | `rgba(255,179,209,.8)` | `rgba(255,179,193,.8)` |
| `device` | `rgba(255,226,240,.38)` | `rgba(255,224,230,.38)` |

### 2.4 CSS rules (style element `id="keyui-style"`, `document.head`-এ inject)

| selector | exact declarations (সারমর্ম) |
|---|---|
| `body.keyui-active` | `background:P.base2 !important` |
| `html`; `body:not(.keyui-active)` | `background:#ffffff`; `background:#ffffff !important` |
| `@media (prefers-color-scheme:dark)` একই | `html`/`body` → `#000000` |
| `body.keyui-active::before` | fixed inset-0, `z-index:-1`, pointer-events none; 3-layer background: radial ellipse 90%×55% at 50% -10% (`glow1`, `glow2` 45%, transparent 72%), radial ellipse 70%×45% at 50% 115% (`glow2`, transparent 70%), linear 180deg (`base1` 0%, `base2` 60%) |
| `body.keyui-active::after` | fixed 340×340 circle, `z-index:-1`, top -120px right -100px, `background:glow1`, `filter:blur(90px)`, `opacity:.55`, `animation:keyui-float 9s ease-in-out infinite` |
| `@keyframes keyui-float` | `0%,100%{translateY(0)} 50%{translateY(36px)}` |
| `.keyui-card` | `position:relative; z-index:1;` background `linear-gradient(165deg, cardTint, rgba(255,255,255,.015) 45%, rgba(12,5,9,.55)) !important`; `border:1px solid cardBorder !important`; `border-radius:30px !important`; `padding:38px 30px 30px !important`; `box-shadow:0 30px 80px rgba(0,0,0,.65),0 0 60px cardGlow,inset 0 1px 0 rgba(255,255,255,.12) !important`; `opacity:1 !important; transform:none !important` |
| `@keyframes keyui-in` | `from{opacity:0; translateY(18px) scale(.985)} to{...}` — **কোথাও ব্যবহার হয়নি** |
| `.keyui-title` | `font-size:30px !important; font-weight:800 !important; letter-spacing:-.5px; text-align:center;` gradient text `linear-gradient(92deg,#ffffff 15%, titleMid 55%, titleEnd 100%)`; `-webkit-background-clip:text; -webkit-text-fill-color:transparent; color:transparent !important; margin:0 0 8px !important` |
| `.keyui-title::before` | `content:""; display:block; width:66px; height:66px; margin:0 auto 18px; border-radius:21px;` `box-shadow:0 14px 36px badgeShadow, inset 0 1px 0 rgba(255,255,255,.45), 0 0 0 6px cardTint;` background: data-URI white key SVG (circle cx8 cy15 r4.5; path M11.2 11.8 20 3; path M16.5 6.5l3 3) + `badge`; `background-position:center; background-size:33px 33px,cover; background-repeat:no-repeat` |
| `.keyui-sub` | `text-align:center !important; color:sub !important; font-size:14px !important; margin-bottom:6px !important` |
| `.keyui-input` | `width:100% !important; padding:16px 18px !important; border-radius:16px !important; border:1.5px solid inputBorder !important; background:inputBg !important; font-size:16px !important; letter-spacing:2.5px !important; text-align:center !important; text-transform:uppercase; color:inputText !important; outline:none !important; transition:border-color .25s,box-shadow .25s,background .25s !important; box-shadow:inset 0 2px 10px rgba(0,0,0,.35) !important` |
| `.keyui-input::placeholder` | `color:placeholder !important; letter-spacing:2px` |
| `.keyui-input:focus` | `border-color:focusBorder !important; box-shadow:0 0 0 4px focusRing, 0 0 28px cardGlow, inset 0 2px 10px rgba(0,0,0,.3) !important` |
| `.keyui-btn` | `position:relative; overflow:hidden; width:100% !important; padding:16px !important; border-radius:999px !important; border:none !important; background:btn !important; color:#ffffff !important; font-size:16px !important; font-weight:800 !important; letter-spacing:.4px !important; cursor:pointer !important; box-shadow:0 16px 38px btnShadow, inset 0 1px 0 rgba(255,255,255,.45) !important; transition:transform .18s,box-shadow .18s,filter .18s !important` |
| `.keyui-btn::after` | `content:""; position:absolute; top:0; left:-80%; width:55%; height:100%; transform:skewX(-22deg); background:linear-gradient(90deg,transparent,rgba(255,255,255,.35),transparent); animation:keyui-shine 3.2s ease-in-out infinite` |
| `@keyframes keyui-shine` | `0%,55%{left:-80%} 85%,100%{left:130%}` |
| `.keyui-btn:hover:not(:disabled)` | `transform:translateY(-1px); filter:brightness(1.07)` |
| `.keyui-btn:active:not(:disabled)` | `transform:scale(.985)` |
| `.keyui-btn:disabled` | `opacity:.5 !important; cursor:not-allowed !important; filter:saturate(.75)` |
| `.keyui-cta` | `display:flex !important; align-items:center; justify-content:center; gap:8px; width:100%; padding:15px 18px; border-radius:999px; text-decoration:none !important; color:ctaText !important; font-size:14px !important; font-weight:700 !important; letter-spacing:.2px; text-align:center; border:1.5px solid transparent !important;` background `linear-gradient(ctaBg,ctaBg) padding-box, ctaBorder border-box !important`; `box-shadow:0 10px 30px cardGlow !important; transition:...; animation:keyui-pulse 2.6s ease-in-out infinite` |
| `.keyui-cta:hover` | `transform:translateY(-1px); filter:brightness(1.12)` |
| `@keyframes keyui-pulse` | `0%,100%{box-shadow:0 10px 30px cardGlow} 50%{box-shadow:0 10px 40px btnShadow}` |
| `.keyui-domain` | `text-align:center !important; color:domain !important; font-size:13px !important; font-weight:600 !important; letter-spacing:.4px !important` |
| `.keyui-device` | `text-align:center !important; color:device !important; font-size:12px !important; letter-spacing:.6px !important` |
| `.keyui-feature` | `color:sub !important; letter-spacing:1.2px !important` — **কোথাও apply হয়নি** |
| `.keyui-cta-stack` | `display:block !important; border-radius:24px !important; padding:20px !important` |
| `.keyui-cta-stack>*` | `margin-left:auto !important; margin-right:auto !important` |
| `.keyui-cta-inner`, `.keyui-cta-inner *` | `background:btn !important; color:#ffffff !important; font-weight:800 !important; border-radius:999px !important; box-shadow:0 12px 30px btnShadow !important` |
| `.keyui-hide` | `display:none !important` |
| `html:has(body.keyui-active)`, `body.keyui-active` | `overflow-y:auto !important; height:auto !important` |
| `.keyui-scrollfix` | `height:auto !important; max-height:none !important; overflow:visible !important` |
| `.keyui-card` (দ্বিতীয় rule) | `justify-content:flex-start !important; min-height:0 !important` |
| `.keyui-fixedscroll` | `overflow-y:auto !important; -webkit-overflow-scrolling:touch` |
| `body.keyui-active #root`, `#root>*` | `height:auto !important; max-height:none !important; overflow:visible !important` |
| `@media (max-height:820px)` | card padding `24px 22px 20px`, margin `14px auto`; title `25px`; icon `50×50`, radius 16, margin-bottom 12, bg-size `25px 25px,cover`; input `13px 16px`; btn `13px`; cta `12px 16px`; `#keyui-features` gap `12px 12px`, margin-top 18; kf-icon `32×32`, radius 10 |
| `.keyui-card :not(button):not(a) > svg` | `color:titleEnd !important` |
| `#keyui-features` | `display:grid; grid-template-columns:1fr 1fr; gap:16px 14px; margin-top:26px; text-align:left` |
| `#keyui-features .kf` | `display:flex; align-items:center; gap:10px` |
| `#keyui-features .kf-icon` | `flex:0 0 auto; width:38px; height:38px; border-radius:12px; display:flex; align-items:center; justify-content:center; background:cardTint; border:1px solid cardBorder` |
| `#keyui-features .kf-icon svg` | `width:19px; height:19px; color:titleEnd` |
| `#keyui-features .kf-text` | `font-size:10.5px; font-weight:700; letter-spacing:1.1px; line-height:1.45; color:sub` |

### 2.5 JS যা করে (`apply()`, `@12531`)

1. `ensureStyle()` → style inject (থাকলে skip)
2. `findKeyPage()`; না পেলে `document.body.classList.remove('keyui-active')` → return
3. `document.body.classList.add('keyui-active')`
4. `h1` + `input` + (থাকলে) `Unlock` button-এ class
5. `input.placeholder === 'Enter access key...'` হলে `'Paste your access key'` (D1-এ প্রযোজ্য নয়)
6. `cardAncestor(page)` → card-এ `.keyui-card`; তার প্রতিটি ancestor-এ:
   - `position:fixed` হলে `.keyui-fixedscroll` + `scrollTop=0`
   - নাহলে `.keyui-scrollfix`
7. TikTok-specific: heading `Reels Lab` হলে heading-এর উপরে থাকা ছোট fingerprint SVG badge `.keyui-hide`
8. CTA থাকলে: `.keyui-cta`; `href` ≠ STORE_URL হলে `href="https://larpfy.store/"`; TikTok-এর stacked CTA-তে `.keyui-cta-stack` আর deepest "View Plans" element-এ `.keyui-cta-inner`
9. CTA-এর text node-এ `"Don't have a key"` থাকলে পুরো node → `"Don't have a key? Buy at larpfy.store — Monthly · Lifetime →"`
10. `document.body`-এর সব text node walk:
    - `extipsinghtpro.store` → `larpfy.store` (CTA-এর বাইরে হলে parent-এ `.keyui-domain`)
    - `trimmed === 'larpfy.store'` → `domainEl`
    - `'Access key nahi hai?'` → `"Don't have an access key?"`
    - `'Monthly & Lifetime plans dekhein aur website se kharidein'` → `'View Monthly & Lifetime plans and buy from our website'`
    - `trimmed === 'Use the key you received from admin.'` বা `'Enter your project access key to continue'` → parent-এ `.keyui-sub`
    - `trimmed` startsWith `'Device'` **এবং** contains `'DX-'` → parent-এ `.keyui-device`
11. Instagram host-এ (TikTok নয়) card থাকলে এবং `#keyui-features` না থাকলে 2×2 feature grid বানিয়ে `domainEl.parentElement.insertBefore(grid, domainEl)` (না পারলে `card.appendChild(grid)`)

Feature grid-এর exact labels:
- `SECURE KEY-BASED AUTHENTICATION` (shield + check)
- `DEVICE-LOCKED ACCESS` (phone)
- `TIME-LIMITED KEYS SUPPORTED` (clock)
- `ADMIN NOTIFIED VIA TELEGRAM` (paper plane)

প্রতিটি icon markup: `<span class="kf-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">…</svg></span>`।

### 2.6 React page-এর সাথে interaction

- **MutationObserver** `document.body`-তে `childList:true, subtree:true` (`@18846`) + `requestAnimationFrame` throttle (`schedule`, `@18578`) + `[300,1000,2500]` ms safety re-check (`@18997`)।
- React state/props ছোঁয় না; শুধু DOM class/attribute/text node বদলায়।
- নিজের করা text/attribute mutation observer-এ ধরা পড়ে না (attributeFilter/characterData observe করা হয়নি); grid insert একবার childList mutation ঘটায়, পরে `#keyui-features` থাকায় duplicate হয় না → idempotent।
- React route বদলালে key page unmount → observer fire → `keyui-active` remove।
- `cardAncestor` algorithm (`@158`-এর ফাংশন, `@13062`-এ call): `h1` থেকে উপরের দিকে উঠতে থাকে; যে ancestor input ও button দুটোই ধারণ করে এবং `offsetWidth` 280–580, সেটাই `best`; width > 580 হলে break। ফলে:
  - মোবাইল viewport (≤580px): `best` শেষে **root fixed `inset-0` div** হয় → `.keyui-card` পুরো overlay-এ লাগে (padding 38/30/30, radius 30) **[INFERRED from algorithm]**
  - desktop (>580px): root width > 580 → break; `best` = ভিতরের `max-w-md` div → `.keyui-card` সেখানে, আর fixed root-এ `.keyui-fixedscroll` **[INFERRED]**
- **Cascade side effect [INFERRED]:** runtime-এ inject হওয়া `#keyui-style` মূল stylesheet-এর পরে থাকে, তাই equal-specificity-তে `.keyui-card`-এর `position:relative` ও `z-index:1` (non-!important) root-এর Tailwind `.fixed` ও `.z-[99999]`-কে override করে। মোবাইলে root target হলে D1 আর fixed overlay থাকে না, বরং in-flow padded gradient card হয়; `background`, `border-radius`, `padding` !important হওয়ায় D1-এর inline `background:#0a0604`-ও হারায়। desktop-এ target ভিতরের div হওয়ায় এই পরিবর্তনটি শুধু card-এ সীমিত।
- `.keyui-device` কার্যত apply হয় না: D1-এর device line দুই text node-এ ভাগ (`"Device · "` + span-এ `"DX-…"`); কোনো একক node-ই একসাথে `Device` দিয়ে শুরু + `DX-` ধারণ করে না **[INFERRED from React text-node splitting]**।
- `.keyui-card :not(button):not(a) > svg` rule-এ error strip-এর TriangleAlert icon `#ff5fa2` (titleEnd) হয়ে যায়; CTA-এর KeyRound (`a`-এর ভিতরে) ও Unlock-এর ArrowRight (`button`-এর ভিতরে) বাদ পড়ে **[INFERRED cascade]**।

### 2.7 Global side effects (key page ছাড়াও)

- CSS সব page-এ inject হয় (findKeyPage fail করলেও style থাকে): `body:not(.keyui-active){background:#ffffff !important}` এবং OS dark scheme-এ `#000000 !important`। অর্থাৎ Payment/Admin/feed page-এও html/body background জোর করে সেট হয় (app content `#root`-এর ভিতরে থাকায় সাধারণত শুধু overscroll area-তে দেখা যায়) **[OBSERVED rule; impact INFERRED]**।

### 2.8 Wireframe — D1-এ overlay লাগার পরে (Instagram/pink)

```
┌──────────────────────────────────────────────────────────┐
│                ╭───────────────╮                         │  ::before 66×66 r21
│                │      🔑       │                         │  badge gradient
│                ╰───────────────╯                         │  #fa7e1e→#d62976→#962fbf
│                  Enter Access Key                        │  30px/800 gradient text
│          Use the key you received from admin.            │  .keyui-sub 14px
│                                                          │
│   ┌──────────────────────────────────────────────────┐   │  .keyui-input r16
│   │              XXXX - XXXX - XXXX                  │   │  16px · uppercase · ls 2.5
│   └──────────────────────────────────────────────────┘   │
│   ┌──────────────────────────────────────────────────┐   │
│   │                   Unlock  →                      │   │  .keyui-btn pill + shine
│   └──────────────────────────────────────────────────┘   │
│   ╭──────────────────────────────────────────────────╮   │
│   │ 🔑 Don't have a key? Buy at larpfy.store —         │   │  .keyui-cta gradient border
│   │    Monthly · Lifetime →                           │   │
│   ╰──────────────────────────────────────────────────╯   │
│   ┌──────────────────┐  ┌──────────────────┐             │  #keyui-features 2×2
│   │ 🛡 SECURE KEY-   │  │ 📱 DEVICE-       │             │  10.5px/700 · ls 1.1
│   │    BASED AUTH    │  │    LOCKED        │             │
│   └──────────────────┘  └──────────────────┘             │
│   ┌──────────────────┐  ┌──────────────────┐             │
│   │ ⏱ TIME-LIMITED   │  │ ✈ ADMIN NOTIFIED │             │
│   │    KEYS SUPPORTED│  │    VIA TELEGRAM  │             │
│   └──────────────────┘  └──────────────────┘             │
│                      larpfy.store                        │  .keyui-domain 13px/600
│                  Device · DX-XXXXXXXX                    │  (unstyled; see 2.6)
└──────────────────────────────────────────────────────────┘
```

TikTok variant (কোডে আছে, এই host-এ inactive): red palette, heading `Reels Lab`, button `Verify Key`, CTA `Access key nahi hai? …`, stacked CTA, ছোট badge hide। **[OBSERVED code; not active here]**

---

## 3. PaymentPage — route `/pay`

### 3.1 Route, imports, module wiring

- Lazy chunk: `lc=d.lazy(()=>pt(()=>import("./PaymentPage-Local01.js"),__vite__mapDeps([16,1,2,5])))` (`index-ImgSize07.js @456954`)।
- Route `/pay` gate-এর বাইরে (`@458750`)।
- `PaymentPage-Local01.js` line 1-এ: `import{U as O,W as X,Y as D,Z as _,_ as J,$ as H}from"./index-BGngCqsG.js";` + radix/react-vendor/recharts imports।
- Main bundle export map (`index-ImgSize07.js @462952`): `c2 as U, V1 as W, O1 as Y, L1 as Z, M1 as _, ts as $` → তাই PaymentPage-এ:
  - `O()` = `c2()` = Telegram `initDataUnsafe.user.id` (string) বা `""`
  - `X()` = `V1()` = Telegram user object বা `null`
  - `D()` = `O1()` = `Telegram.WebApp.ready()/expand()` + dark হলে `.dark`
  - `_()` = `L1()` = `initData` আছে কি না (boolean)
  - `J(...)` = `M1(...)` = session save
  - `H()` = `ts()` = device fingerprint
- `A()` = `useSearchParams()` (react-vendor import `j as A` — আসলে `useSearchParams`; `const[o]=A()` এবং `o.get("chat_id")`) **[OBSERVED usage]**।

### 3.2 UI structure (exact)

```
div.min-h-screen.bg-background.flex.items-center.justify-center.p-4
└─ div.w-full.max-w-md
   ├─ div.text-center.mb-6.relative
   │  ├─ button (Help)  "❓ Help"
   │  │    className: absolute right-0 top-0 text-xs font-medium text-primary
   │  │               bg-primary/10 hover:bg-primary/20 px-3 py-1.5 rounded-full transition
   │  ├─ h1.text-2xl.font-bold.text-foreground.mb-2   → "🔑 Get Access Key"
   │  └─ p.text-sm.text-muted-foreground
   │       → _() && n?.first_name ? `Hi ${first_name}! Choose a plan.`
   │                              : "Choose a plan. Payment ke baad key Telegram bot pe mil jayegi."
   │       └─ [t থাকলে] p.text-xs.text-muted-foreground.mt-2
   │            → "Telegram ID: " + code.bg-muted.px-2.py-0.5.rounded {t}
   ├─ l (top-level error) থাকলে:
   │    div.rounded-lg.border.border-destructive/40.bg-destructive/10.p-4.text-sm.text-destructive.text-center {l}
   ├─ নাহলে div.space-y-4
      ├─ div.rounded-xl.border.border-border.bg-card.p-5.shadow-sm.space-y-3
      │  ├─ div
      │  │  ├─ div.font-semibold.text-foreground → "Payment details link karo"
      │  │  └─ p.text-xs.text-muted-foreground.mt-1
      │  │       → "Razorpay me jo phone/email use karoge wahi yaha daalo, tab key user ko automatic milegi."
      │  ├─ div.grid.gap-2
      │  │  ├─ input [Phone number]  (inputMode numeric, maxLength 10)
      │  │  │    className: w-full rounded-lg border border-border bg-background px-3 py-2
      │  │  │               text-sm text-foreground outline-none focus:ring-2 focus:ring-primary/30
      │  │  └─ input [Email (optional)] (inputMode email, একই class)
      │  ├─ button
      │  │    className: w-full rounded-xl bg-primary text-primary-foreground font-semibold
      │  │               py-3 text-sm hover:opacity-90 disabled:opacity-50 transition
      │  │    disabled: b || (!d.trim() && !h.trim())
      │  │    text: b ? "Saving…" : N ? "✅ Details saved" : "Save details before payment"
      │  └─ [I থাকলে] p.text-xs.text-muted-foreground.leading-relaxed {I}
      ├─ Object.entries(V).map(plan):
      │    div.rounded-xl.border.border-border.bg-card.p-5.shadow-sm
      │    ├─ div.flex.items-center.justify-between.mb-3
      │    │  ├─ div
      │    │  │  ├─ div.font-semibold.text-foreground {label}
      │    │  │  └─ div.text-xs.text-muted-foreground → "Valid for {days} day{s}"
      │    │  └─ div.text-xl.font-bold.text-foreground → "₹{price}"
      │    └─ [plan.id && N]  <RazorpayButton/>
      │       [plan.id && !N] div.text-center.text-xs.text-muted-foreground.py-3
      │                     .border.border-dashed.rounded-lg → "Pehle phone/email save karo"
      │       [!plan.id]     একই dashed div → "Coming soon"
      ├─ button (check paid)
      │    className: w-full rounded-xl border border-primary/40 bg-primary/10 text-primary
      │               font-semibold py-3 text-sm hover:bg-primary/20 disabled:opacity-50 transition
      │    disabled: C ; text: C ? "Checking…" : "✅ I already paid — log me in"
      ├─ [f==="success" && x] div.rounded-xl.border.border-emerald-500/40.bg-emerald-500/10
      │      .p-3.text-sm.text-emerald-600.dark:text-emerald-400.text-center.font-medium
      │      → "✅ {x}"
      ├─ [f==="not_found"] div.rounded-xl.border-2.border-amber-500/50.bg-amber-500/10
      │      .p-4.text-center.space-y-2
      │      ├─ div.text-2xl → "⚠️"
      │      ├─ div.text-sm.font-bold.text-amber-700.dark:text-amber-400
      │      │    → "Abhi tak payment nahi hua"
      │      ├─ p.text-xs.text-amber-700/80.dark:text-amber-400/80.leading-relaxed
      │      │    → "Tumhari Telegram ID " + code{t} + " ke liye koi active key nahi mili." <br>
      │      │      span.font-semibold → "Pehle upar koi plan select karke pay karo," + " phir ye button dabao."
      │      └─ p.text-[10px].text-amber-700/70.dark:text-amber-400/70.pt-1
      │           → "Already pay kar diya? 30 second wait karke dobara try karo — webhook process hone me time lagta hai."
      ├─ [f==="error" && x] div.rounded-xl.border.border-destructive/40.bg-destructive/10
      │      .p-3.text-sm.text-destructive.text-center → "❌ {x}"
   ├─ p.text-[10px].text-muted-foreground.text-center.mt-6.leading-relaxed
   │    → "Secure payment by Razorpay. Key auto-deliver via Telegram bot after successful payment."
   ├─ button.block.mx-auto.mt-3.text-xs.text-primary.underline.underline-offset-2.hover:opacity-80
   │    → "Pehli baar use kar rahe ho? Step-by-step guide dekho →"
   └─ <HelpModal open={P} onClose={()=>k(!1)}/>
```

### 3.3 Plans (`V`, `@4327`)

```js
const V={
  1:  {id:"pl_Szngac4ikm4EcE", price:100,  label:"1 Day Access",  days:1},
  7:  {id:"",                  price:500,  label:"7 Days Access", days:7},
  30: {id:"",                  price:1000, label:"30 Days Access",days:30}
};
```

- শুধু 1-day plan-এ Razorpay payment button id আছে; 7/30 দিন "Coming soon"।
- Help text-এ একই দাম: "₹100 (1 day), ₹500 (7 days) ya ₹1000 (30 days)" (`@200`)।

### 3.4 Razorpay button component `q` (`@4503`)

- `form` (ref) className `flex justify-center`
- effect deps `[o,i,t]`: form খালি করে hidden inputs যোগ করে:
  - `input type=hidden name="notes[telegram_chat_id]" value={chatId}`
  - `input type=hidden name="notes[plan_days]" value={plan}`
  - `script src="https://checkout.razorpay.com/v1/payment-button.js" async data-payment_button_id={buttonId}`
- কোনো cleanup নেই; deps বদলালে `innerHTML=""` করে আবার বানায়।
- Amount/price client থেকে পাঠানো হয় না — শুধু `notes[telegram_chat_id]` ও `notes[plan_days]`; actual charge Razorpay payment button-এর server-side configuration-এ নির্ধারিত হয় **[INFERRED]**।

### 3.5 Help modal `U` (`@1523`)

- `open` হলে: `Escape` → close; `document.body.style.overflow="hidden"`; close-এ reset।
- Backdrop: `fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-sm animate-in fade-in`, click → close।
- Panel: `w-full max-w-md max-h-[90vh] overflow-y-auto bg-card border border-border rounded-t-3xl sm:rounded-3xl shadow-2xl`, click stopPropagation।
- Sticky header: `sticky top-0 bg-card pt-3 pb-2 border-b border-border/40 z-10`; mobile handle `mx-auto h-1 w-10 rounded-full bg-muted sm:hidden mb-3`; flex row: `h2.text-lg.font-bold.text-foreground` "📖 Kaise use kare" + close button `✕` (`aria-label="Close"`, class `text-muted-foreground hover:text-foreground text-xl leading-none`)।
- Body `p-5 space-y-5`:
  - 5 steps (`Z`): প্রতিটি `div.rounded-xl.border.border-border.bg-background/50.p-4.flex.gap-3`; icon `span.text-2xl.shrink-0`; title `div.font-semibold.text-foreground.text-sm`; body `p.text-xs.text-muted-foreground.mt-1.whitespace-pre-line.leading-relaxed`।
  - FAQ (`R`): `h3.text-sm.font-bold.text-foreground.mb-2` "❓ FAQ"; প্রতিটি native `<details class="rounded-lg border border-border bg-background/50 px-3 py-2 [&_summary::-webkit-details-marker]:hidden">`; `<summary class="cursor-pointer text-xs font-semibold text-foreground flex items-center justify-between gap-2">` question + `＋`; উত্তর `p.text-xs.text-muted-foreground.mt-2.leading-relaxed`।
  - Help box: `div.rounded-xl.border.border-primary/30.bg-primary/10.p-4.text-center` → `p.text-xs.text-foreground.font-medium.mb-1` "Aur help chahiye?" + `p.text-[11px].text-muted-foreground` "Bot me " + `code.bg-muted.px-1.rounded` `/support` + " bhejo — admin reply karega."
  - Footer button: `w-full rounded-xl bg-primary text-primary-foreground font-semibold py-3 text-sm hover:opacity-90 transition` "Got it 👍"।

Exact step/FAQ strings (`@200`, `@1002`):

1. `1️⃣` **Plan choose karo** — "₹100 (1 day), ₹500 (7 days) ya ₹1000 (30 days) me se apna plan select karo."
2. `2️⃣` **Razorpay se pay karo** — "Button dabate hi Razorpay popup khulega. UPI / PhonePe / GPay / Card — kuch bhi use kar sakte ho."
3. `3️⃣` **Telegram pe key milegi** — "Payment success hote hi 5–30 second me bot pe message aayega:\n✅ Payment Successful\n🔑 XXXX-XXXX-XXXX"
4. `4️⃣` **Auto login** — `Wapas Mini App me aake "✅ I already paid — log me in" dabao. App khul jayegi — koi key copy-paste karne ki zarurat nahi.`
5. `5️⃣` **Plan expire hone par** — "Expiry ke baad app lock ho jayegi. Dobara Mini App kholo aur naya plan le lo — purani key se duplicate charge nahi hoga."

FAQ:
- "Payment ho gaya but Telegram pe key nahi aayi?" → "30 second wait karo. Phir bhi na aaye to \"I already paid — log me in\" button dabao, auto-login ho jayega."
- "Doosre device pe login kar sakte hai?" → "Nahi. Ek key sirf 1 device par chalegi (security ke liye)."
- "Refund milega?" → "Digital access key hai — payment ke baad refund possible nahi. Issue ho to admin se contact karo."
- "Chat ID kaise milegi?" → "Tumhari Telegram ID automatic detect ho jati hai Mini App me. Manually kuch nahi karna."

### 3.6 Logic (exact, `Y` `@5110`)

State:

| state | initial | অর্থ |
|---|---|---|
| `o` (searchParams) | `useSearchParams()` | `?chat_id=` override |
| `i` | `O()` = Telegram user id | fallback chat id |
| `t` | `o.get("chat_id")||i||""` | effective Telegram chat id |
| `n` | `X()` = Telegram user | greeting-এর জন্য |
| `l` / `c` | `""` | top-level error message |
| `d` / `S` | `""` | phone |
| `h` / `T` | `""` | email |
| `N` / `p` | `false` | details saved |
| `b` / `w` | `false` | saving |
| `I` / `y` | `""` | save message |
| `C` / `g` | `false` | checking key |
| `x` / `m` | `""` | check message |
| `f` / `u` | `"idle"` | `idle \| success \| not_found \| error` |
| `P` / `k` | `false` | help modal |

Mount effect: `D()` (Telegram init) এবং `t` না থাকলে `l = "Open this page from the Telegram bot (/buy) or inside the Mini App."`। `t` থাকলে কিছুই না।

**Save contact `E()`** (`@5491`):

```js
if (!t || b) return;
w(true); y(""); p(false);
fetch("/api/register-payment-contact", {
  method:"POST",
  headers:{"Content-Type":"application/json", apikey:<anon JWT>},
  body: JSON.stringify({telegram_chat_id:t, phone:d, email:h})
});
// json: j
if (!res.ok || !j?.ok) throw new Error(j?.error || "Details save nahi hui");
p(true);
y("✅ Details saved. Ab same phone/email se payment karo — key automatic Telegram pe aa jayegi.");
catch(r){ y(`❌ ${r instanceof Error?r.message:"Details save nahi hui"}`) }
finally{ w(false) }
```

**Check paid key `M()`** (`@6216`):

```js
if (!t) return;
const r = window.Telegram?.WebApp?.initData || "";
if (!r) { g(false); u("not_found");
         m("Open this page inside the Telegram Mini App to check your key."); return; }
g(true); m(""); u("idle");
const v = await (await fetch("/api/tg-get-key", {
  method:"POST",
  headers:{"Content-Type":"application/json", apikey:<anon JWT>},
  body: JSON.stringify({init_data:r})
})).json();
if (v?.found && v.key) {
  J({key:v.key, deviceFingerprint:H(), loginAt:new Date().toISOString()});   // M1
  u("success"); m("Active key mil gayi — login ho rahe ho…");
  setTimeout(()=>{ window.location.href="/" }, 600);
} else { u("not_found"); m(""); }
catch { u("error"); m("Network issue. Thodi der baad try karo.") }
finally { g(false) }
```

**উল্লেখযোগ্য detail [OBSERVED]:** `initData` না থাকলে `m(...)`-এ message সেট হয় কিন্তু `f==="not_found"` UI সেটি দেখায় না (amber box নিজের fixed text দেখায়) → user misleading "Abhi tak payment nahi hua" দেখে।

**`?chat_id=` override [OBSERVED]:** URL parameter থাকলে Telegram-এর নিজের id-কে override করে। `register-payment-contact` এবং Razorpay `notes[telegram_chat_id]`-এ এই value যায়; কিন্তু `/api/tg-get-key` শুধু `init_data` পাঠায় (Telegram-signed)।

### 3.7 PaymentPage wireframes

**State A — `chat_id` নেই (Telegram-এর বাইরে, `?chat_id=` ছাড়া)**

```
┌──────────────────────────────────────────────────────────┐
│                                              [❓ Help]   │
│                       🔑 Get Access Key                  │
│      Choose a plan. Payment ke baad key Telegram bot…    │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │ Open this page from the Telegram bot (/buy) or       │  │  destructive box
│  │ inside the Mini App.                                │  │
│  └────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────┘
   (plans, buttons কিছুই render হয় না)
```

**State B — default (Telegram-এ, chat id আছে)**

```
┌──────────────────────────────────────────────────────────┐
│                                              [❓ Help]   │
│                       🔑 Get Access Key                  │
│      Hi Rahul! Choose a plan.  (অথবা generic Hinglish)   │
│              Telegram ID: 123456789                      │
│                                                          │
│  ┌────────────────────────────────────────────────────┐  │
│  │ Payment details link karo                          │  │
│  │ Razorpay me jo phone/email use karoge wahi yaha…    │  │
│  │ [ Phone number                        ]            │  │
│  │ [ Email (optional)                    ]            │  │
│  │ [ Save details before payment        ]             │  │
│  │ <save message I>                                   │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 1 Day Access                              ₹100     │  │
│  │ Valid for 1 day                                    │  │
│  │ [ Razorpay payment button ]                        │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 7 Days Access                             ₹500     │  │
│  │ Valid for 7 days                                   │  │
│  │ ┌───────────── dashed ─────────────┐               │  │
│  │ │ Coming soon                      │               │  │
│  │ └──────────────────────────────────┘               │  │
│  └────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────┐  │
│  │ 30 Days Access                            ₹1000    │  │
│  │ Valid for 30 days                                  │  │
│  │ ┌───────────── dashed ─────────────┐               │  │
│  │ │ Coming soon                      │               │  │
│  │ └──────────────────────────────────┘               │  │
│  └────────────────────────────────────────────────────┘  │
│  [ ✅ I already paid — log me in ]                       │
│                                                          │
│  Secure payment by Razorpay. Key auto-deliver via …     │
│  Pehli baar use kar rahe ho? Step-by-step guide dekho → │
└──────────────────────────────────────────────────────────┘
```

1-day card-এ details save না হলে "Pehle phone/email save karo"; save হলে Razorpay button।

**State C — key check result**

```
│  [ ✅ I already paid — log me in ]                       │
│  ┌────────────────────────────────────────────────────┐  │
│  │ ✅ Active key mil gayi — login ho rahe ho…          │  │  success (600ms পরে redirect /)
│  └────────────────────────────────────────────────────┘  │
```
```
│  ┌────────────────────────────────────────────────────┐  │
│  │ ⚠️                                                 │  │
│  │ Abhi tak payment nahi hua                          │  │  amber, border-2
│  │ Tumhari Telegram ID 123456789 ke liye koi active    │  │
│  │ key nahi mili.                                     │  │
│  │ Pehle upar koi plan select karke pay karo, phir ye  │  │
│  │ button dabao.                                      │  │
│  │ Already pay kar diya? 30 second wait karke dobara   │  │
│  │ try karo — webhook process hone me time lagta hai.  │  │
│  └────────────────────────────────────────────────────┘  │
```
```
│  ┌────────────────────────────────────────────────────┐  │
│  │ ❌ Network issue. Thodi der baad try karo.          │  │  destructive
│  └────────────────────────────────────────────────────┘  │
```

**State D — Help modal:** উপরের 3.5-এর structure (sticky header, 5 steps, 4 FAQ details, /support box, Got it 👍)।

**Lazy-load state:** `/pay` chunk load না হওয়া পর্যন্ত `sn` spinner — `fixed inset-0 z-[100] bg-background`, 32×32 SVG spin (#e5e5e5 ring, #b0b0b0 arc) **[OBSERVED]**।

---

## 4. AdminLogsPage — route `/admin/logs`

### 4.1 Route ও UI

- Lazy: `Ww=d.lazy(()=>pt(()=>import("./AdminLogsPage-Local01.js"),__vite__mapDeps([17,1,2])))` (`index-ImgSize07.js @457040`)।
- Route gate-এর বাইরে (`@458846`)।
- কোনো in-app link নেই (পুরো bundle-এ `admin/logs` শুধু route definition-এ একবার) → direct URL লিখে ঢুকতে হয় **[OBSERVED]**।

Structure (`AdminLogsPage-Local01.js @0`):

```
div.min-h-screen.bg-background.p-4.md:p-8
└─ div.max-w-6xl.mx-auto
   ├─ div.flex.items-center.justify-between.mb-6
   │  ├─ div
   │  │  ├─ h1.text-2xl.font-bold.text-foreground → "🛡️ Webhook Logs"
   │  │  └─ p.text-sm.text-muted-foreground
   │  │       → "Razorpay payments + key generation + Telegram delivery status"
   │  └─ button  → d ? "Loading…" : "🔄 Refresh"
   │       className: rounded-lg border border-border bg-card px-4 py-2 text-sm
   │                  font-medium hover:bg-muted disabled:opacity-50
   │       disabled: d || !s
   ├─ div.flex.gap-2.mb-6
   │  ├─ input[type=password] value=s
   │  │    placeholder "Admin token (your Telegram admin chat id)"
   │  │    className: flex-1 rounded-lg border border-border bg-card px-3 py-2 text-sm
   │  └─ button "Unlock"
   │       className: rounded-lg bg-primary text-primary-foreground px-4 py-2
   │                  text-sm font-semibold disabled:opacity-50
   │       disabled: !s || d
   ├─ [a থাকলে] div.mb-4.rounded-lg.border.border-destructive/40.bg-destructive/10
   │             .p-3.text-sm.text-destructive {a}
   ├─ [h && l.length===0 && !a] div.rounded-lg.border.border-dashed.border-border.p-8
   │             .text-center.text-sm.text-muted-foreground
   │             → "No webhook events yet. Make a test payment to see logs here."
   └─ div.space-y-3
      └─ l.map(log):
         div.rounded-xl.border.border-border.bg-card.p-4.shadow-sm
         ├─ div.flex.items-start.justify-between.gap-3.flex-wrap
         │  ├─ div.flex.items-center.gap-2.flex-wrap
         │  │  ├─ span.text-[10px].uppercase.font-bold.px-2.py-0.5.rounded.border {j(status)} → status
         │  │  ├─ span.text-lg.font-bold.text-foreground → "₹{rupees??'—'}"
         │  │  ├─ [plan_label] span.text-xs.px-2.py-0.5.rounded.bg-muted.text-muted-foreground
         │  │  └─ span.text-[10px].font-semibold.px-2.py-0.5.rounded
         │  │       {telegram_sent ? "bg-emerald-500/15 text-emerald-600"
         │  │                      : "bg-red-500/15 text-red-600"}
         │  │       → telegram_sent ? "📨 TG sent" : "❌ TG not sent"
         │  └─ span.text-xs.text-muted-foreground → x(created_at)
         ├─ div.grid.grid-cols-1.md:grid-cols-2.gap-x-6.gap-y-1.mt-3.text-xs
         │  ├─ "Payment ID: " + code.font-mono.text-foreground {payment_id||"—"}
         │  ├─ "Chat ID: "    + code {telegram_chat_id||"—"}
         │  ├─ "Key: "        + code {generated_key||"—"}
         │  └─ "Expires: "    + span.text-foreground {x(expires_at)}
         └─ [error থাকলে] div.mt-2.text-xs.text-destructive.bg-destructive/10
                          .border.border-destructive/30.rounded.px-2.py-1
                          → "⚠️ {error}"
```

### 4.2 Token input + persistence

- Constant: `const g="darksidex_admin_token"` (`@82`)।
- Initial state: `r.useState(()=>localStorage.getItem(g)||"")` (`@153`)।
- Fetch success হলেই `localStorage.setItem(g,t)` (`@685`) — ভুল token বা fail হলে persist হয় না।
- Mount-এ stored token থাকলে auto-fetch: `r.useEffect(()=>{s&&o(s)},[])` (`@784`)।
- কোনো clear/logout button নেই; নতুন সফল token পুরোনোটা overwrite করে।
- Input `type="password"`; placeholder থেকে বোঝা যায় token = admin-এর Telegram chat id **[INFERRED from placeholder]**।

### 4.3 API call

```js
const n = await fetch("/api/admin-logs?limit=100", {
  headers: {
    "x-admin-token": t,
    apikey: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.…PcvrhH0C8lGMCUXnWmkdiHzwPoMUjWePqnwOvrmAKd0"
  }
});
const p = await n.json();
if (!n.ok) throw new Error(p?.error || `HTTP ${n.status}`);
i(p.logs || []);
localStorage.setItem(g, t);
f(true);
```

- `Authorization` header নেই; শুধু `x-admin-token` + `apikey`।
- কোনো timeout/AbortSignal নেই।
- `logs` array-ই render হয়; কোনো client-side filter/search/sort/pagination নেই — শুধু server-side `limit=100`।
- প্রতিটি entry-র key: `t.id`।

### 4.4 States

| state | UI |
|---|---|
| token খালি (localStorage-এ কিছু নেই) | input খালি; Refresh disabled; Unlock disabled; নিচে কিছু নেই |
| stored token আছে, mount | auto fetch; Refresh "Loading…"; Unlock disabled |
| loading | Refresh button "Loading…", disabled; Unlock disabled |
| error | লাল box (message), logs `[]`; empty state দেখায় না (error truthy) |
| unlocked কিন্তু logs খালি | dashed empty box |
| logs আছে | list of cards |
| refresh error (আগে unlocked) | `h` true থাকে, কিন্তু error থাকায় empty state hide; পুরোনো logs `[]` হয়ে যায় |

### 4.5 Log entry rendering

- Status badge color (`j(t)`):
  - `success` → `bg-emerald-500/15 text-emerald-600 border-emerald-500/30`
  - `duplicate` → `bg-blue-500/15 text-blue-600 border-blue-500/30`
  - `success_no_chat` → `bg-amber-500/15 text-amber-600 border-amber-500/30`
  - অন্য যেকোনো (failed/unknown) → `bg-red-500/15 text-red-600 border-red-500/30`
- তারিখ: `new Date(t).toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour12:!1})`, না থাকলে `"—"` (`@839`)।
- `telegram_sent` truthy → সবুজ chip `📨 TG sent`, নাহলে লাল `❌ TG not sent` (`@3328`)।

### 4.6 Wireframe

```
┌──────────────────────────────────────────────────────────────────────┐
│  🛡️ Webhook Logs                                        [🔄 Refresh]  │
│  Razorpay payments + key generation + Telegram delivery status       │
│                                                                      │
│  [ Admin token (your Telegram admin chat id)        ]  [ Unlock ]    │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ (error message)                                                │  │  লাল box
│  └────────────────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │        No webhook events yet. Make a test payment to see logs  │  │  dashed empty
│  │        here.                                                   │  │
│  └────────────────────────────────────────────────────────────────┘  │
│                                                                      │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ [SUCCESS] ₹100 [1 Day Access] [📨 TG sent]   20/12/2026, 23:59  │  │
│  │ Payment ID: pay_XXXXXXXX      Chat ID: 123456789                │  │
│  │ Key: XXXX-XXXX-XXXX           Expires: 21/12/2026, 23:59        │  │
│  │ ⚠ (error থাকলে)                                                │  │
│  └────────────────────────────────────────────────────────────────┘  │
│  ┌────────────────────────────────────────────────────────────────┐  │
│  │ [DUPLICATE] ₹100 [1 Day Access] [❌ TG not sent]  20/12/2026 …  │  │
│  │ Payment ID: pay_YYYYYYYY      Chat ID: 123456789                │  │
│  │ Key: XXXX-XXXX-XXXX           Expires: —                        │  │
│  └────────────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────────────┘
```

---

## 5. Storage keys, API payloads/headers, error codes ও fallbacks

### 5.1 Storage keys (এই screen-গুলোতে involved)

| key | storage | লেখে | পড়ে | value / lifetime |
|---|---|---|---|---|
| `darksidex_auth_session` | localStorage | `M1` (login, PaymentPage auto-login) | `Ot`, `Gl`, `Hl`, `z1`, cache-namespace `d1` | JSON `{key, deviceFingerprint, loginAt}`; manual logout/expiry পর্যন্ত |
| `darksidex_device_id` | localStorage **+ cookie** | `Qr` | `ts`, cookie reader `T1` | `"DX-XXXXXXXX"`; cookie `path=/; max-age=315360000; SameSite=Lax` (10 বছর) |
| `darksidex_manual_logout` | localStorage | `qt({manual:true})` | `M1`-এ remove | epoch ms string |
| `darksidex_logged_out_keys` | localStorage | `E1` | `P1` | JSON string[], max 20, newest first |
| `darksidex-auth-change` | window `CustomEvent` (storage নয়) | `Xd` | `A1` | `detail:{authenticated:boolean}` |
| `darksidex_splash_shown` | **sessionStorage** | splash finish callback | `Yw` initializer | `"true"`; tab session |
| `darksidex_admin_token` | localStorage | AdminLogsPage (শুধু successful fetch-এ) | AdminLogsPage initializer | raw admin token |
| `theme` | localStorage | theme effect | boot script | `"dark"` / `"light"` |

Context-এর অন্যান্য app keys (এই screen-এর scope নয়): `ig_connected_username`, `ig_active_profile_username`, `msg-badge-count`, `showHighlights`, `ig_cache_v26:*`, IndexedDB `ig_backup_v1`।

**সতর্কতা:** access-key session `sessionStorage`-এ নয়, **localStorage**-এ। `sessionStorage` শুধু splash flag-এর জন্য।

### 5.2 API calls

`apikey` (সব জায়গায় একই public Supabase anon JWT):

```
eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhrZ2ppZnVnd2lzbHBiY3pvZHV5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTIzNTMxMjEsImV4cCI6MjEwNzkyOTEyMX0.PcvrhH0C8lGMCUXnWmkdiHzwPoMUjWePqnwOvrmAKd0
```

| # | Method + path | Headers | Body | Response (client যা ব্যবহার করে) |
|---|---|---|---|---|
| 1 | `POST /api/check-key-status` | `Content-Type: application/json`, `apikey` | `{"key":"XXXX-XXXX-XXXX","deviceFingerprint":"DX-XXXXXXXX"}` | `{valid, error?, code?, expires_at?, label?, max_devices?}` |
| 2 | `POST /api/logout-device` | same | `{"device_fp":"DX-…","key":"XXXX-…"}` | ignored; 8s timeout |
| 3 | `POST /api/telegram` | same | `{"action":"LOGIN\|LOGOUT\|SEARCH\|PROFILE_VIEW","username":"","key":"…","device_fp":"…","ip":"…","location":"city, country"}` | ignored; `ip`/`location` `https://ipapi.co/json/` থেকে (`ip`, `city`, `country_name`) |
| 4 | `POST /api/register-payment-contact` | same | `{"telegram_chat_id":"…","phone":"…","email":"…"}` | `{ok:true}` বা `{error:"…"}` |
| 5 | `POST /api/tg-get-key` | same | `{"init_data":"<Telegram.WebApp.initData>"}` | `{found:true, key:"XXXX-XXXX-XXXX"}` বা found false |
| 6 | `GET /api/admin-logs?limit=100` | `x-admin-token: <token>`, `apikey` | — | `{logs:[…]}`; entry fields: `id,status,rupees,plan_label,telegram_sent,created_at,payment_id,telegram_chat_id,generated_key,expires_at,error` |
| 7 | external `https://checkout.razorpay.com/v1/payment-button.js` | — | `data-payment_button_id=pl_Szngac4ikm4EcE`; hidden `notes[telegram_chat_id]`, `notes[plan_days]` | Razorpay payment button iframe |

`kr(e)` = `` `${C1}/api/${e}` `` যেখানে `C1=""` (`@258375`) → same-origin relative path।

### 5.3 Error codes, messages, fallbacks

| source | code/message | client behavior |
|---|---|---|
| `/api/check-key-status` | `valid:true` | login success |
| | `code:"device_limit"` + `error:"Device limit reached. Log out on another device first."` (HTTP 403) | red strip-এ server error দেখায় |
| | `code:"invalid_key"`, `"deactivated"`, `"expired"` | `Hl`/`z1` → logout; login `I1` → server `error` দেখায় |
| | অন্য non-OK | `Hl`/`z1` → logged-in রাখে (fail-open); login → error দেখায় |
| | network/abort | `I1` → `"Server error. Please try again."`; `Hl`/`z1` → fail-open |
| client validation | format fail | `"Please enter your access key."` |
| client | empty submit (Enter) | `"Please enter your access key."` |
| client | `valid` false, `error` নেই | `"Login failed. Please try again."` |
| D1 render fallback | `h.error` absent | `"Login failed"` |
| PaymentPage | `!res.ok || !j.ok` | `"Details save nahi hui"` বা server `error`; UI-তে `❌ …` |
| PaymentPage | no initData | state `not_found` + (অদৃশ্য) message `"Open this page inside the Telegram Mini App to check your key."` → amber box |
| PaymentPage | key পাওয়া যায়নি | `not_found` → amber `"Abhi tak payment nahi hua"` |
| PaymentPage | fetch throw | `error` → `"Network issue. Thodi der baad try karo."` |
| PaymentPage | no chat id | `"Open this page from the Telegram bot (/buy) or inside the Mini App."` |
| Admin | `!res.ok` | server `error` বা `"HTTP <status>"` |
| Admin | catch fallback | `"Failed to load logs"` |
| Admin | `logs` absent | `[]` |

### 5.4 CSS tokens (Payment/Admin screens-এ ব্যবহৃত)

`:root` (`index-ImgSize02.css @4765`): `--background:0 0% 100%`, `--foreground:0 0% 4%`, `--card:0 0% 100%`, `--primary:0 0% 4%`, `--primary-foreground:0 0% 98%`, `--secondary:0 0% 93%`, `--muted:0 0% 96%`, `--muted-foreground:0 0% 45%`, `--destructive:0 84% 60%`, `--border:0 0% 90%`, `--radius:.75rem`, `--ig-blue:204 93% 54%`।

`.dark` (`@5739`): `--background:213 22% 6%`, `--foreground:0 0% 98%`, `--card:213 24% 9%`, `--primary:0 0% 98%`, `--primary-foreground:213 22% 6%`, `--muted-foreground:215 14% 65%`, `--destructive:0 62% 40%`, `--border:215 21% 16%`।

অর্থাৎ dark mode-এ primary button সাদা হবে, light mode-এ প্রায় কালো। `Telegram.WebApp.colorScheme === "dark"` হলে `O1()` `<html>`-এ `.dark` যোগ করে। PaymentPage/AdminLogs-এ ব্যবহৃত সব Tailwind utility (যেমন `max-h-[90vh]` @14212, `border-amber-500/50` @29349, `text-[10px]` @42426, `animate-in` @58228) compiled CSS-এ উপস্থিত **[OBSERVED]**।

---

## 6. Security ও আচরণগত observation

1. **Gate bypass:** `/pay` ও `/admin/logs` key gate-এর বাইরে; `/admin/logs` শুধু server-side admin token দিয়ে সুরক্ষিত (token client-এ localStorage-এ plaintext)।
2. **Admin token weakness [INFERRED]:** placeholder অনুযায়ী token সম্ভবত admin-এর Telegram chat id (সংখ্যা) — অনুমানযোগ্য হলে ঝুঁকি।
3. **Chat-id spoofing:** `/pay?chat_id=…` URL দিয়ে যেকোনো chat id সেট করা যায় এবং সেটাই contact registration ও Razorpay notes-এ যায়; তবে key delivery `/api/tg-get-key`-এ signed `init_data` দিয়ে হয়।
4. **Device binding:** server-side enforced (`device_limit`, `max_devices:1`)।
5. **Telemetry:** login/logout-এ key + device fingerprint + IP + location (`ipapi.co`) `/api/telegram`-এ পাঠানো হয়; user টের পায় না।
6. **Client-only convenience:** key validation local নয়; কোনো client-side crypto/signature নেই।
7. **Payment verification client-এ নেই:** key delivery Telegram identity-ভিত্তিক এবং server-side webhook (admin logs-এ `status`, `telegram_sent`, `generated_key` fields থেকে) **[INFERRED]**।
8. **Fail-open session:** network error-এ stored session রাখা হয়, কিন্তু server-side data requests 401-এ logout করায়।

---

## 7. Evidence index (byte offsets)

`index-ImgSize07.js` (463,402 B):

| offset | snippet |
|---|---|
| 257940 | `function N1(e){return/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(e)}` |
| 258009 | `const $i="darksidex_auth_session",Va="darksidex_device_id",Jd="darksidex_manual_logout",Ki="darksidex_logged_out_keys",Oa="darksidex-auth-change"` |
| 258375 | `function kr(e){return` `${C1}/api/${e}` `}` |
| 258719 | `function ts(){` (fingerprint) |
| 259656 | `function Ot(){` |
| 260067 | `function M1(e){` |
| 260244 | `function qt(e){` |
| 260375 | `async function R1(){` (logout) |
| 260727 | `async function Hl(){` (10s revalidate) |
| 261203 | `async function ur(e){` (Telegram alert) |
| 261870 | `async function I1(e){` (login) |
| 262481 | `function Gl(){return!!Ot()}` |
| 262508 | `const D1=({onLoginSuccess:e})=>{` |
| 263349 | heading style `fontSize:26,fontWeight:700,color:"#fff5e6"` |
| 263735 | `placeholder:"XXXX - XXXX - XXXX"` |
| 264864 | spinner `animation:"spin 0.6s linear infinite"` |
| 265811 | D1 `<style>` block start |
| 268541 | `function z1({children:e}){` (KeyGuard) |
| 457561 | splash `sessionStorage.getItem("darksidex_splash_shown")` |
| 458750 | `path:"/pay"` |
| 458846 | `path:"/admin/logs"` |
| 460013 | `r.jsx(D1,{onLoginSuccess:u})` |
| 462952 | `export{ts as $,…,c2 as U,…,V1 as W,O1 as Y,L1 as Z,M1 as _,…}` |

`PaymentPage-Local01.js` (12,253 B):

| offset | snippet |
|---|---|
| 0 | `import{…}from"./radix-C00f4FfC.js";…` |
| 143 | `from"./index-BGngCqsG.js"` |
| 200 | `const Z=[` (5 steps) |
| 1002 | `R=[{q:"Payment` (FAQ) |
| 1523 | `function U({open:o,onClose:i}){` (help modal) |
| 4327 | `const V={1:{id:"pl_Szngac4ikm4EcE",price:100,…}` |
| 4503 | `function q({buttonId:o,chatId:i,plan:t}){` |
| 4703/4827 | `notes[telegram_chat_id]` / `notes[plan_days]` |
| 4928 | `https://checkout.razorpay.com/v1/payment-button.js` |
| 5110 | `function Y(){` (page) |
| 5415 | `"Open this page from the Telegram bot (/buy) or inside the Mini App."` |
| 5491 | `async function E(){` (save contact) |
| 5566 | `/api/register-payment-contact` |
| 5895 | `telegram_chat_id:t,phone:d,email:h` |
| 6216 | `async function M(){` (check key) |
| 6450 | `/api/tg-get-key` |
| 6765 | `init_data:r` |
| 6789 | `if(v?.found&&v.key)` |
| 6949 | `setTimeout(()=>{window.location.href="/"},600)` |
| 724 | `"I already paid"` |
| 10133 | `"Pehle phone/email save karo"` |
| 10278 | `"Coming soon"` |
| 11034 | `"Abhi tak payment nahi hua"` |
| 11896 | `"Secure payment by Razorpay. …"` |

`AdminLogsPage-Local01.js` (4,590 B):

| offset | snippet |
|---|---|
| 82 | `const g="darksidex_admin_token"` |
| 153 | `localStorage.getItem(g)||""` |
| 316 | `fetch("/api/admin-logs?limit=100"` |
| 360 | `"x-admin-token":t` |
| 616 | `if(!n.ok)throw new Error(p?.error||`HTTP ${n.status}`)` |
| 671 | `i(p.logs||[])` |
| 685 | `localStorage.setItem(g,t)` |
| 784 | `r.useEffect(()=>{s&&o(s)},[])` |
| 839 | `toLocaleString("en-IN",{timeZone:"Asia/Kolkata",hour12:!1})` |
| 910 | status color mapping |
| 1471 | `"🛡️ Webhook Logs"` |
| 1969 | `"Admin token (your Telegram admin chat id)"` |
| 2553 | `"No webhook events yet. Make a test payment to see logs here."` |
| 3328 | `telegram_sent` chip |
| 3739–4299 | `"Payment ID:"`, `"Chat ID:"`, `"Key:"`, `"Expires:"` |

`key-ui-11.js` (19,209 B):

| offset | snippet |
|---|---|
| 0 | header comment |
| 370 | `var STORE_URL = 'https://larpfy.store/'` |
| 413 | `var OLD_DOMAIN = 'extipsinghtpro.store'` |
| 561 | `var IS_TIKTOK = location.hostname.indexOf('tiktok') !== -1` |
| 649 | TikTok palette start (`glow1: 'rgba(254,44,85,.32)'`) |
| 1533 | Instagram palette start (`glow1: 'rgba(225,48,108,.34)'`) |
| 2716 | `body.keyui-active::before` |
| 3088 | `body.keyui-active::after` |
| 3452 | `.keyui-card{` |
| 4019 | `.keyui-title{` |
| 4405 | `.keyui-title::before` |
| 5228 | `.keyui-input{` |
| 6042 | `.keyui-btn{` |
| 7134 | `.keyui-cta{` |
| 8099 | `.keyui-domain{` |
| 8269 | `.keyui-device{` |
| 9477 | `@media (max-height:820px)` |
| 9909 | `#keyui-features{` |
| 10049 | `.keyui-card :not(button):not(a) > svg` |
| 11177 | `function findKeyPage()` |
| 11242 | `input[placeholder^="XXXX"]` |
| 11560 | `if (t === 'Enter Access Key' || t === 'Reels Lab')` |
| 11856 | `bt.indexOf('Unlock') === 0` |
| 12531 | `function apply()` |
| 13062 | `var card = cardAncestor(page);` |
| 14381 | `if (page.cta) {` |
| 15484 | `node.nodeValue = "Don't have a key? Buy at larpfy.store — Monthly · Lifetime →"` |
| 17195 | `if (!IS_TIKTOK && card && !document.getElementById('keyui-features'))` |
| 18846 | `new MutationObserver(schedule)` |

`index-ImgSize02.css` (102,103 B): `:root{` @4765, `.dark{` @5739, `@keyframes spin` @21844, `@keyframes enter` @57714, `.animate-in` @58228, `@media (prefers-reduced-motion` @60704.

---

## 8. Unknowns / যাচাই করা যায়নি

- Rendered screenshot নেই; সব layout inference code থেকে (browser চালানো হয়নি)।
- `/api/admin-logs`, `/api/register-payment-contact`, `/api/tg-get-key`-এর actual server response/status code (deliberately call করা হয়নি)।
- Admin token-এর প্রকৃত মান/format (placeholder থেকে অনুমান)।
- Server-side payment verification, webhook, key generation, Telegram delivery-এর implementation shipped code-এ নেই।
- `key-ui-11.js`-এর `.keyui-card` কোন element-এ পড়বে তা viewport width-এর উপর নির্ভর করে; mobile-এ root overlay হওয়ার যুক্তি কোড-ভিত্তিক INFERRED।
