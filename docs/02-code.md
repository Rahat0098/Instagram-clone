# 02 - Code analysis (DEX / Java sources)

Target APK: `/data/user/0/ai.antigem/files/home/.antigem/uploads/9e3f119c7bac435b/Instagram_1.apk`
Extracted copy: `/data/user/0/ai.antigem/files/home/projects/autopilot-clone/rea-instagram/extracted`
Decompiled sources: `/data/user/0/ai.antigem/files/home/projects/autopilot-clone/rea-instagram/jadx-out/sources`

Scope: code only. Manifest *metadata* and signing are covered by other agents; the manifest is
quoted here only where the code's entry points depend on it.

All file references below are relative to the jadx sources root
(`jadx-out/sources/...`). Line numbers are from the decompiled output.

---

## 1. Method and tooling

- `jadx --no-res -d jadx-out Instagram_1.apk` (jadx from `/data/user/0/ai.antigem/files/usr/bin/jadx`).
- Manifest read via `jadx --no-src` resources output (`resources/AndroidManifest.xml`).
- DEX header and class list parsed directly from `classes.dex` with a small python3/struct reader.
- APK contents listed with `unzip -l`: **no assets/**, no native libs, no extra DEX; only
  `classes.dex`, resources, `META-INF`.

## 2. DEX facts

| Fact | Value | Evidence |
|---|---|---|
| DEX magic / version | `dex\n039\0` (DEX 039) | `classes.dex` header |
| File size | 40,784 bytes (matches header `file_size`) | header bytes 32..36 |
| Strings | 661 | `string_ids_size` |
| Types | 188 | `type_ids_size` |
| Protos | 224 | `proto_ids_size` |
| Fields | 84 | `field_ids_size` |
| Methods | 402 | `method_ids_size` |
| Class defs | 40 | `class_defs_size` |
| Data section | 29,420 bytes | header |

Class-defs (40) = 30 classes in the unnamed package (`Ldefpackage/*;`) + 10 classes in
`org.chromium.webapk.shell_apk` (including `h2o`). jadx emits 41 Java files: 30 `defpackage`,
10 `org.chromium.webapk.shell_apk`, and `R.java`; `R.java` is synthesized by jadx from
`resources.arsc` and has **no** corresponding DEX class (the DEX class list contains no `R`).

Build marker embedded in the DEX strings:

```
~~R8{"backend":"dex","compilation-mode":"release","has-checksums":false,"min-api":29,
"min-api-major":29,"min-api-minor":0,
"pg-map-id":"chromium-WebApk.apk-default-1 (org.chromium.webapk)",
"r8-mode":"full","sha-1":"engineering","version":"9.6.0-alpha14"}
```

Observation: the app was R8-full-mode optimized from the Chromium WebAPK shell sources
(`chromium-WebApk.apk-default-1`, package `org.chromium.webapk`), and the DEX was built with
R8 `min-api 29` (the manifest declares a lower `minSdkVersion`; that is manifest territory).
`sha-1":"engineering"` is the standard placeholder Chromium uses for non-official builds.

## 3. Package / class map

### 3.1 `org.chromium.webapk.shell_apk` (named classes)

| Class | File | Responsibility |
|---|---|---|
| `TransparentLauncherActivity` | `org/chromium/webapk/shell_apk/TransparentLauncherActivity.java` | Base "invisible" launcher: resolves host browser, computes launch URL, forwards to browser. |
| `h2o.H2OMainActivity` | `.../h2o/H2OMainActivity.java` | Fallback launcher when the host cannot provide an H2O splash; relaunch throttling. |
| `h2o.H2OOpaqueMainActivity` | `.../h2o/H2OOpaqueMainActivity.java` | LAUNCHER activity; shows splash, starts `SplashActivity`, or brings task to front. |
| `h2o.H2OTransparentLauncherActivity` | `.../h2o/H2OTransparentLauncherActivity.java` | Exported VIEW/BROWSABLE entry; chooses `SplashActivity` / `H2OMainActivity` / direct launch. |
| `h2o.SplashActivity` | `.../h2o/SplashActivity.java` | Renders the splash view, captures it to a bitmap, publishes it for the browser, starts the browser. |
| `h2o.SplashContentProvider` | `.../h2o/SplashContentProvider.java` | Exported content provider that serves the cached splash image to Chrome over a pipe. |
| `WebApkServiceFactory` | `.../WebApkServiceFactory.java` | Bound service (`WEBAPK_API`) that dex-loads Chrome's `WebApkServiceImpl` and wraps it as `IWebApkApi`. |
| `IdentityService` | `.../IdentityService.java` | Bound service (`org.webapk.IDENTITY_SERVICE_API`) returning the host browser package. |
| `ManageDataLauncherActivity` | `.../ManageDataLauncherActivity.java` | Opens the host browser's "site settings / manage data" UI for this WebAPK. |
| `NotificationPermissionRequestActivity` | `.../NotificationPermissionRequestActivity.java` | Requests `POST_NOTIFICATIONS` on Android 13+, reports result through a `Messenger`. |

### 3.2 `defpackage` (obfuscated, logically grouped)

| Group | Classes | Responsibility |
|---|---|---|
| Host browser resolution | `f`, `g`, `o`, `n`, `m`, `l`, `k`, `j`, `i` | `f` = {package, ComponentName}; `g` = resolve host browser; `o` = host-browser selection dialog; `i,j,k,l,m,n` = dialog plumbing. |
| Launch URL + Intent | `e`, `d`, `b`, `d0` | `e` = parse Intent/metadata into launch info; `d` = build and fire browser Intent; `b` = forward intent with URI grants to splash/relaunch activity; `d0` = metadata, URI grants, theme helpers. |
| Splash rendering | `w`, `x`, `s`, `p`, `q`, `r`, `t`, `u`, `v` | `w`/`x` inflate the pre-31 / API 31+ splash views; `s` captures the bitmap; `p` = 3-way gate; `q`/`t` = compress bitmap; `r` = splash callback; `u`/`v` = 10 s splash-bytes cache. |
| IPC | `a0`, `h` | `a0` = `IWebApkApi` Binder wrapper; `h` = `IIdentityService` Binder. |
| Dex loading | `c`, `a` | `c` = static `BaseDexClassLoader` cache; `a` = recursive file delete. |
| Misc | `b0`, `z`, `y`, `c0` | `b0` = SharedPreferences accessor; `z` = metadata long parser (`"123L"`); `y` = transparent-launcher callback; `c0` = synthetic placeholder. |

## 4. What the app actually does

This is the **Chromium WebAPK runtime shell** ("WebAPK minting" client APK). It contains no web
content, no WebView and no networking code. It is a thin bridge that hands URLs, splash
screens, notifications and identity requests between Android and the Chrome browser
(the "runtime host").

Observation: import analysis shows only `android.*`, `java.*`, `dalvik.system.BaseDexClassLoader`
and `org.chromium.webapk.*` dependencies - no third-party libraries, no `java.net`, no WebView.

## 5. Traced flows

### (a) Launch Intent -> URL selection -> host browser

1. Entry: exported `H2OTransparentLauncherActivity` (VIEW/BROWSABLE, manifest).
   `H2OTransparentLauncherActivity.a(e)` (`h2o/H2OTransparentLauncherActivity.java:17-55`) is the
   callback.
2. `TransparentLauncherActivity.onCreate` (`TransparentLauncherActivity.java:23-31`) runs the
   host-browser selector `o.a(n)` with callback `y`
   (`defpackage/o.java:29-80`).
3. Host resolution `g.a(Context)` (`defpackage/g.java:21-74`):
   - reads `org.chromium.webapk.shell_apk.runtimeHost` from `<application>` metadata
     (`g.java:24-25`, via `d0.e`, `defpackage/d0.java:69-75`);
   - if that package is missing/disabled, falls back to
     `resolveActivity(ACTION_VIEW + BROWSABLE + http://)` (`g.java:51`);
   - returns `f{packageName, ComponentName}`.
   - If no browser is found, `o.a` shows a dialog with a "install host browser" button that
     opens `market://details?id=<host>` (`o.java:42-79`, `defpackage/i.java:23`).
4. URL selection `e.a(Context, Intent, f, boolean, long, long)` (`defpackage/e.java:30-125`):
   - `startUrl` metadata (`e.java:89`) when the Intent has no data;
   - `intent.getDataString()` when it has data (`e.java:92`), plus
     `org.chromium.chrome.browser.webapp_source` (default 9) and
     `org.chromium.chrome.browser.webapk_force_navigation` (`e.java:93-94`);
   - share targets (`ACTION_SEND`/`SEND_MULTIPLE`) build a URL from share metadata
     `shareMethod`/`shareAction`/`shareParamTitle`/`shareParamText` (`e.java:41-87`);
   - optional `loggedIntentUrlParam` wraps the incoming URL as a query param of `startUrl`
     (`e.java:99-105`);
   - rejects anything that is not `http:`/`https:` (`e.java:109-111`).
5. Dispatch:
   - `H2OTransparentLauncherActivity` chooses between `SplashActivity`,
     `H2OMainActivity` and a direct launch depending on component-enabled state and
     `g.b(e)` (host is not ARC) (`H2OTransparentLauncherActivity.java:21-53`,
     `defpackage/g.java:76-80`);
   - direct path: `d.a(activity, e, bundle, flags, forResult)` (`defpackage/d.java:25-114`):
     - if the resolved host equals `runtimeHost` metadata it sends
       `com.google.android.apps.chrome.webapps.WebappManager.ACTION_START_WEBAPP`
       (`d.java:72-75`), else `ACTION_VIEW` with the URL (`d.java:76`);
     - sets `setPackage(host)` (or an explicit component) and a `http://` VIEW/BROWSABLE
       selector when a component is set (`d.java:78-83`);
     - copies original extras and adds
       `org.chromium.chrome.browser.webapp_url`,
       `...webapp_source`, `...webapk_package_name`,
       `...selected_share_target_activity_class_name`,
       `...webapk_force_navigation`, `...webapk_launch_time`,
       `org.chromium.webapk.new_style_splash_shown_time` (`d.java:85-103`);
     - `startActivity`/`startActivityForResult`, catching `ActivityNotFoundException`
       (`d.java:104-113`).
6. `H2OMainActivity.a` (`h2o/H2OMainActivity.java:18-41`): if the host supports H2O, and
   more than 20 s passed since `org.chromium.webapk.shell_apk.request_host_browser_relaunch_timestamp`
   (`H2OMainActivity.java:22`), it relaunches with `org.chromium.webapk.relaunch=true`, then
   enables `H2OOpaqueMainActivity` and disables `H2OMainActivity`
   (`H2OMainActivity.java:27-35`).

### (b) Notification / push handling

There is **no push receiver and no FCM** in this APK. Notifications are *delegated*: Chrome
shows the notification through the WebAPK's bound service so it appears under the web app's
identity.

1. `WebApkServiceFactory.onBind` (`WebApkServiceFactory.java:47-422`):
   - resolves host browser and rejects packages outside the Chrome allow-list
     (`g.a`, `g.java:18`; check at `WebApkServiceFactory.java:66-71`);
   - creates the host package context (`WebApkServiceFactory.java:73`), reads
     `webapk_dex_version.txt` from the host's assets (`...:107`) and loads
     `webapk<version>.dex` from `<host>/assets` into a `BaseDexClassLoader` cached in `c.a`
     (`...:128-155`, `...:214-217`, `defpackage/c.java:8`);
   - instantiates `org.chromium.webapk.lib.runtime_library.WebApkServiceImpl(Context, Bundle)`
     with `small_icon_id` = `R.drawable.notification_badge` and `host_browser_uid`
     (`...:223-234`, `...:405-412`);
   - returns `a0`, a Binder implementing `IWebApkApi`
     (`...:235-240`, `defpackage/a0.java:23`).
2. `a0.onTransact` (`defpackage/a0.java:142-165`): checks `Binder.getCallingUid()` against the
   host browser UID and throws `RemoteException("Unauthorized caller ...")` otherwise.
   Only `TRANSACTION_notifyNotification`, `TRANSACTION_checkNotificationPermission`,
   `TRANSACTION_requestNotificationPermission` are handled locally (`a0.java:148-149`);
   everything else is reflected to the dex-loaded `WebApkServiceImpl` (`a0.java:151-164`).
3. `a0.b` switch (`a0.java:43-139`):
   - case 2 `notifyNotification`: recreates the `Notification`, creates the channel
     (`NotificationChannel`, importance 4 for `default_channel_id_high`, else 3,
     `a0.java:56-67`), then reflectively calls `notifyNotification` on the host impl
     (`a0.java:68-77`);
   - case 7 `checkNotificationPermission`: returns 0 (enabled), 1 (disabled), or 2 (disabled
     and `POST_NOTIFICATIONS` never requested; reads `HAS_REQUESTED_NOTIFICATION_PERMISSION`
     from SharedPreferences `org.chromium.webapk.shell_apk.PrefUtils`, `a0.java:103-110`);
   - case 8 `requestNotificationPermission`: on API 33+ builds a **mutable** PendingIntent
     (`FLAG_MUTABLE` = 0x02000000, `a0.java:122`) for
     `NotificationPermissionRequestActivity`, with channel name/id (`a0.java:111-131`).
     Chrome fills in the `messenger` extra.
4. `NotificationPermissionRequestActivity` (`NotificationPermissionRequestActivity.java`):
   validates extras (`:29-36`), creates the channel if targetSdk < 33 (`:40-42`), calls
   `requestPermissions(POST_NOTIFICATIONS)` (`:43`); the result is persisted
   (`:53`) and sent back to Chrome via the `Messenger` as `permissionStatus`
   (`:48-75`).
5. `a0` also exposes host-side notification *cancel* / *permission enabled* / *finish task*
   transactions only as "Should NOT reach" stubs (`a0.java:80-102`) - they are forwarded to
   the real implementation.

### (c) Splash screen

1. `H2OOpaqueMainActivity.onCreate` (`H2OOpaqueMainActivity.java:16-37`):
   - normal launch: forwards the intent to `SplashActivity` through `b.a`
     (`H2OOpaqueMainActivity.java:22`, `defpackage/b.java:16-83`);
   - `org.chromium.webapk.bring_to_front`: `moveTaskToFront` and finish
     (`H2OOpaqueMainActivity.java:17-36`).
2. `SplashActivity` (`h2o/SplashActivity.java`):
   - `onCreate` (`:79-154`) applies theme/status-bar colors from metadata (`z.a`,
     `defpackage/z.java:8-18`), chooses the splash view (`x.a` on API 31+,
     `w.a` below, `SplashActivity.java:116-122`; `defpackage/x.java:18-38`,
     `defpackage/w.java:20-62`), and registers an `OnGlobalLayoutListener` (`:123-126`).
   - `s.onGlobalLayout` (`defpackage/s.java:16-43`) renders the view into an ARGB bitmap
     (downscaled to <= ~12.6 MP), then signals `p` (`defpackage/p.java:12-17`), a gate that
     waits for layout bitmap + activity resumed + host resolved.
   - `q.run` (`defpackage/q.java:13-22`) compresses the bitmap in `t` (`defpackage/t.java:22-59`:
     PNG if <= 1,048,576 px, else JPEG quality 100).
   - `SplashActivity.a(byte[], CompressFormat)` (`SplashActivity.java:52-68`) stores the splash
     width/height in SharedPreferences, publishes the bytes to
     `SplashContentProvider.a(...)`, and starts the browser with
     `org.chromium.chrome.browser.webapk.splash_provided_by_webapk=true`
     (`SplashActivity.java:64-66`).
3. `SplashContentProvider` (`h2o/SplashContentProvider.java`):
   - URI `content://<package>.SplashContentProvider/cached_splash_image`
     (`:110-113`);
   - `openFile` serves it via `openPipeHelper` (`:116-121`), `writeDataToPipe` writes the cached
     bytes or re-renders the splash (`:134-161`);
   - the cached bytes are kept in a static `AtomicReference` for at most 10 s
     (`:29`, `:32-50`, `defpackage/u.java:9-11`, `defpackage/v.java:7-10`).
   - Observation: the provider is `exported="true"` in the manifest and `openFile` performs
     only an exact-URI comparison (`SplashContentProvider.java:117`), so any app that knows the
     package name can read the splash image. This matches upstream WebAPK design (Chrome must
     read it) but is worth noting.

### (d) WebView / Chrome Custom Tabs binding

- No `WebView`, `CustomTabsIntent`, or `CustomTabsClient` usage exists in the DEX
  (import scan). The only "custom tabs" surfaces are:
  - `ManageDataLauncherActivity` (`ManageDataLauncherActivity.java:24-33`, `:47-73`), which
    queries for a `android.support.customtabs.action.CustomTabsService` with category
    `androidx.browser.trusted.category.LaunchWebApkSiteSettings` and launches
    `ACTION_MANAGE_TRUSTED_WEB_ACTIVITY_DATA` with `org.chromium.webapk.is_webapk=true`;
  - the dynamic shortcut in `d.a` (`defpackage/d.java:35-43`) using the same action
    (`d.java:37`).
- The actual web rendering is delegated to the host browser via the Intent in flow (a).

### (e) Hardcoded URLs, package names, keys, endpoints

| Value | Where | Notes |
|---|---|---|
| `com.google.android.apps.chrome`, `com.android.chrome`, `com.chrome.beta`, `com.chrome.dev`, `com.chrome.canary`, `org.chromium.chrome`, `org.chromium.chrome.tests`, `org.chromium.arc.intent_helper`, `org.chromium.arc.webapk` | `defpackage/g.java:18` | Allow-list of supported host browsers / notification-delegation hosts. |
| `com.android.chrome` / `Google Chrome` fallback | `defpackage/o.java:45-46` | Only used for the install-browser dialog. |
| `market://details?id=` | `defpackage/i.java:23` | Install browser button. |
| `http://` | `defpackage/d.java:79` | Intent selector for BROWSABLE resolution only (not the navigation URL). |
| `com.google.android.apps.chrome.webapps.WebappManager.ACTION_START_WEBAPP` | `defpackage/d.java:74` | Chrome-specific webapp start action. |
| `android.support.customtabs.action.ACTION_MANAGE_TRUSTED_WEB_ACTIVITY_DATA`, `android.support.customtabs.action.CustomTabsService` | `defpackage/d.java:37`, `ManageDataLauncherActivity.java:29`, `:63` | Site settings. |
| `androidx.browser.trusted.category.LaunchWebApkSiteSettings` | `ManageDataLauncherActivity.java:30` | Site settings capability. |
| `org.chromium.webapk.lib.runtime_library.IWebApkApi` | `defpackage/a0.java:46`, `:136` | AIDL interface name. |
| `org.chromium.webapk.lib.runtime_library.WebApkServiceImpl` | `WebApkServiceFactory.java:155`, `:223`, `:405` | Dex-loaded class from the host browser. |
| `org.chromium.webapk.lib.common.identity_service.IIdentityService` | `defpackage/h.java:16`, `:22` | Identity AIDL. |
| `webapk_dex_version.txt`, `webapk<version>.dex` | `WebApkServiceFactory.java:107`, `:128` | Host-browser asset names. |
| SharedPreferences `org.chromium.webapk.shell_apk` | `defpackage/b0.java:10` | Keys: `dex_version`, `version_code`, `splash_width`, `splash_height`, `request_host_browser_relaunch_timestamp` (`WebApkServiceFactory.java:85-96`, `SplashActivity.java:56-59`, `H2OMainActivity.java:22-26`). |
| SharedPreferences `org.chromium.webapk.shell_apk.PrefUtils`, key `HAS_REQUESTED_NOTIFICATION_PERMISSION` | `defpackage/a0.java:105`, `NotificationPermissionRequestActivity.java:53` | Notification permission bookkeeping. |
| Intent extras `org.chromium.chrome.browser.*`, `org.chromium.webapk.*` | `defpackage/d.java:90`, `e.java:37-94`, `b.java:25-28`, `a0.java:120-121` | Browser/WebAPK IPC contract. |
| `webapk_share` (ClipData label) | `defpackage/b.java:60` | Shared-URI forwarding. |
| `default_channel_id`, `default_channel_id_high` | `defpackage/a0.java:62-64`, `NotificationPermissionRequestActivity.java:41` | Notification channels. |

No target URL, API endpoint, token or key is hardcoded in the code. The site URL
(`startUrl`) is read from manifest metadata at runtime (`defpackage/e.java:89`), and the only
network-ish strings in the DEX are the generic `http://` selector, the Play Store URI and the
Chrome package names above.

## 6. IPC surface and trust boundaries

- `WebApkServiceFactory` (`WEBAPK_API`, exported): Binder `a0` enforces caller UID == host
  browser UID (`a0.java:143-147`). It loads code from the *host browser's* APK assets - the
  code being loaded is Chrome's, not this APK's (`WebApkServiceFactory.java:134-155`).
- `IdentityService` (exported): `h.onTransact` (`defpackage/h.java:20-32`) returns
  `g.a(context).a` (host package name) for transaction 1, with no caller check.
- `SplashContentProvider` (exported): serves the splash image for the exact URI only
  (`SplashContentProvider.java:117`), no permission check.
- `H2OTransparentLauncherActivity` (exported VIEW/BROWSABLE): any app can send it a URL; it is
  filtered to http(s) (`e.java:109-111`) and forwarded to the browser.

## 7. Observations vs inferences; unusual code

Observations (directly from code):
- The DEX contains only the standard Chromium WebAPK shell classes and helpers; the
  R8 marker names it `chromium-WebApk.apk-default-1 (org.chromium.webapk)`.
- There is no network client, no WebView, no push receiver, and no dynamic-code loading other
  than the host-browser `WebApkServiceImpl` dex (which is upstream design).
- All hardcoded package names are Chrome/Chromium/ARC variants (`g.java:18`).

Inferences (reasonable but not proven from code alone):
- This APK is an unmodified upstream WebAPK shell build (version 195 per manifest metadata was
  not analyzed here). The decompiled logic matches the documented Chromium WebAPK H2O splash
  and notification-delegation architecture; no shell-specific customization is visible.
- The "Instagram" branding of the APK is purely manifest/resource metadata (icon, name,
  startUrl); the code itself is generic and would behave identically for any WebAPK.

Notable but upstream-looking details:
- `SplashContentProvider` exposes the splash image to any app knowing the package name
  (`SplashContentProvider.java:116-121`).
- `a0` uses reflection into Chrome's `WebApkServiceImpl` and `IWebApkApi` transactions
  (`a0.java:28-41`, `:68-77`, `:151-164`) - expected for a shell/Chrome split where the real
  implementation lives in Chrome.

## 8. Limitations

- Line numbers refer to jadx's decompiled output; jadx collapsed some synthetic inner classes
  into named `defpackage` classes, so a few class names are jadx inventions, not original names.
- `WebApkServiceFactory.onBind` is heavily duplicated by jadx (warnings at
  `WebApkServiceFactory.java:28-45`); its control flow should be read as "extract/cache the
  host dex, then wrap `WebApkServiceImpl`", not as literal source structure.
- No runtime execution was performed; all statements are static-analysis findings.
