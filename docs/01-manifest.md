# 01 - AndroidManifest.xml and WebAPK metadata

Target APK: `/data/user/0/ai.antigem/files/home/.antigem/uploads/9e3f119c7bac435b/Instagram_1.apk`
SHA-256: `a8ec20a89e981dc7492b8ff1c1fe46d026f0ca1fb60bb5b46ae9db9d1766632c` (re-computed on the target; matches the given value)
Extracted copy: `rea-instagram/extracted`

## Method

- Decoded the binary `AndroidManifest.xml` twice and compared the results:
  1. `jadx --no-src -d work/jadx-res <apk>` -> `work/jadx-res/resources/AndroidManifest.xml`
  2. A standalone AXML parser (string pool + resource-map + element/attribute chunks) written for this task -> `work/manifest-axml-dump.txt`
- Both decodes agree element-for-element and attribute-for-attribute. All values below were cross-checked against the raw string pool of `extracted/AndroidManifest.xml` (126 strings).
- Resource values (`@string/...`, `@color/...`, etc.) come from `resources.arsc` decoded by jadx into `work/jadx-res/resources/res/...` (the `extracted/` copy only contains the compiled `res/` files, not the `values/` XML).
- No dex code and no signing material were analyzed. The APK's dex is `classes.dex` (40,784 bytes); this report does not look inside it.

Archive contents (from `unzip -l`): 31 entries - `AndroidManifest.xml`, `resources.arsc`, `res/...`, `classes.dex`, `META-INF/...`. There is no `assets/` directory and no native libraries: the shell carries no web content of its own.

## 1. Manifest identity

Source: `extracted/AndroidManifest.xml`; decoded at `work/jadx-res/resources/AndroidManifest.xml` lines 1-9.

| Attribute | Value |
|---|---|
| `package` | `org.chromium.webapk.ad6f164237dba6c60_v2` |
| `android:versionCode` | `1` |
| `android:versionName` | `1` |
| `android:compileSdkVersion` | `37` |
| `android:compileSdkVersionCodename` | `DEV` |
| `platformBuildVersionCode` / `platformBuildVersionName` | `37` / `DEV` |
| `uses-sdk android:minSdkVersion` | `24` |
| `uses-sdk android:targetSdkVersion` | `33` |

**Observed:** this is a Chromium WebAPK shell package (package prefix `org.chromium.webapk.`, hash `ad6f164237dba6c60`, suffix `_v2`). It was built against a pre-release/development SDK 37 (`compileSdkVersionCodename="DEV"`), targets API 33 and supports back to API 24.

## 2. Permissions and `<queries>`

**Observed** (manifest lines 11-40):

- `android.permission.POST_NOTIFICATIONS`
- `android.permission.REORDER_TASKS`

No `INTERNET` permission is declared (normal for a WebAPK shell: the page is rendered by the Chrome runtime host, not by this APK).

`<queries>` (for browser/trusted-web-activity discovery on API 30+):

1. `intent` -> `action android.intent.action.VIEW` + `category android.intent.category.BROWSABLE` + `data android:scheme="https"`
2. `intent` -> `action android.support.customtabs.action.ACTION_MANAGE_TRUSTED_WEB_ACTIVITY_DATA` + `data android:scheme="https"`

No `<uses-feature>`, no `<receiver>`, no `<instrumentation>` elements exist.

## 3. Components

`<application>` attributes: `android:label="@string/short_name"`, `android:icon="@mipmap/ic_launcher"`, `android:allowBackup="false"`, `android:supportsRtl="true"`. There is no `android:name` (no custom Application class), no `debuggable`, no `usesCleartextTraffic`, no `networkSecurityConfig`, no `extractNativeLibs`.

### Activities

| Component | Exported | Other attributes | Intent filters |
|---|---|---|---|
| `org.chromium.webapk.shell_apk.h2o.H2OTransparentLauncherActivity` | `true` | `theme=@android:style/Theme.Translucent.NoTitleBar`, `excludeFromRecents=true`, `relinquishTaskIdentity=true` | (1) `autoVerify=true`, `VIEW`, `DEFAULT`+`BROWSABLE`, `data: scheme=https, host=instagram.ebhedhhe.online, pathPrefix=""`; (2) `NDEF_DISCOVERED`, `DEFAULT`, same `https` host/pathPrefix data |
| `org.chromium.webapk.shell_apk.ManageDataLauncherActivity` | not set -> `false` | `theme=@android:style/Theme.Translucent.NoTitleBar` | none |
| `org.chromium.webapk.shell_apk.h2o.H2OOpaqueMainActivity` | `true` | `theme=@style/SplashTheme`, `enabled=true`, `screenOrientation=sensorPortrait`, `relinquishTaskIdentity=true` | `MAIN` + `LAUNCHER`; `<meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts"/>` |
| `org.chromium.webapk.shell_apk.h2o.SplashActivity` | not set -> `false` | `theme=@style/SplashTheme`, `launchMode=singleTask`, `screenOrientation=sensorPortrait` | none |
| `org.chromium.webapk.shell_apk.h2o.H2OMainActivity` | `true` | `theme=@android:style/Theme.Translucent.NoTitleBar`, `enabled=false`, `excludeFromRecents=true` | `MAIN` + `LAUNCHER`; `android.app.shortcuts` meta-data |
| `org.chromium.webapk.shell_apk.NotificationPermissionRequestActivity` | not set -> `false` | `theme=@style/PermissionRequestTheme` | none |

### Services

| Component | Exported | Intent filter |
|---|---|---|
| `org.chromium.webapk.shell_apk.WebApkServiceFactory` | `true` | `action android.intent.action.MAIN` + `category android.intent.category.WEBAPK_API` |
| `org.chromium.webapk.shell_apk.IdentityService` | `true` | `action org.webapk.IDENTITY_SERVICE_API` |

### Providers

| Component | Exported | Authorities |
|---|---|---|
| `org.chromium.webapk.shell_apk.h2o.SplashContentProvider` | `true` | `org.chromium.webapk.ad6f164237dba6c60_v2.SplashContentProvider` |

No permission (`android:permission`, `readPermission`, `writePermission`) or `grantUriPermissions` is declared on the provider, and no permission is declared on the exported services.

## 4. `<meta-data>` entries (exact values)

All application-level entries, in manifest order (26 `meta-data` elements total including the two activity-level ones). "Type" is the AXML typed-value type from `work/manifest-axml-dump.txt`: `string`, `int`, `bool`, or `reference`.

| # | Name | Type | Exact value |
|---|---|---|---|
| 1 | `org.chromium.webapk.shell_apk.shellApkVersion` | int | `195` |
| 2 | `org.chromium.webapk.shell_apk.runtimeHost` | string | `com.android.chrome` |
| 3 | `org.chromium.webapk.shell_apk.runtimeHostApplicationName` | string | `Chrome` |
| 4 | `org.chromium.webapk.shell_apk.startUrl` | string | `https://instagram.ebhedhhe.online/` |
| 5 | `org.chromium.webapk.shell_apk.scope` | string | `https://instagram.ebhedhhe.online/` |
| 6 | `org.chromium.webapk.shell_apk.displayMode` | string | `fullscreen` |
| 7 | `org.chromium.webapk.shell_apk.orientation` | string | `portrait` |
| 8 | `org.chromium.webapk.shell_apk.themeColor` | string | `-1L` |
| 9 | `org.chromium.webapk.shell_apk.darkThemeColor` | string | `` (empty) |
| 10 | `org.chromium.webapk.shell_apk.backgroundColor` | string | `-16777216L` |
| 11 | `org.chromium.webapk.shell_apk.darkBackgroundColor` | string | `` (empty) |
| 12 | `org.chromium.webapk.shell_apk.defaultBackgroundColorId` | reference | `@color/webapp_default_bg` (0x7f030005) |
| 13 | `org.chromium.webapk.shell_apk.iconId` | reference | `@mipmap/app_icon` (0x7f070000) |
| 14 | `org.chromium.webapk.shell_apk.maskableIconId` | reference | `@mipmap/maskable_app_icon` (0x7f070009) |
| 15 | `org.chromium.webapk.shell_apk.splashId` | reference | `@drawable/splash_icon` (0x7f050007) |
| 16 | `org.chromium.webapk.shell_apk.isSplashIconMaskableBooleanId` | reference | `@bool/is_splash_icon_maskable` (0x7f020000) |
| 17 | `org.chromium.webapk.shell_apk.distributor` | string | `browser` |
| 18 | `org.chromium.webapk.shell_apk.iconUrlsAndIconMurmur2Hashes` | string | `https://instagram.ebhedhhe.online/icon-maskable-512.png 1111588995364324367` |
| 19 | `org.chromium.webapk.shell_apk.webManifestUrl` | string | `https://instagram.ebhedhhe.online/manifest.webmanifest` |
| 20 | `org.chromium.webapk.shell_apk.webManifestId` | string | `https://instagram.ebhedhhe.online/` |
| 21 | `org.chromium.webapk.shell_apk.appKey` | string | `https://instagram.ebhedhhe.online/` |
| 22 | `org.chromium.webapk.shell_apk.isArcChromeOs` | bool | `false` (raw token `False`) |
| 23 | `org.chromium.webapk.shell_apk.enableSiteSettingsShortcut` | bool | `true` |
| 24 | `org.chromium.webapk.shell_apk.hasCustomName` | bool | `false` |
| 25 | `android.app.shortcuts` (on `H2OOpaqueMainActivity`) | reference | `@xml/shortcuts` |
| 26 | `android.app.shortcuts` (on `H2OMainActivity`) | reference | `@xml/shortcuts` |

There is no `runtimeHostPackage` entry; the runtime host package is carried by `...runtimeHost` = `com.android.chrome` (with `...runtimeHostApplicationName` = `Chrome`). There is no separate `webAppManifest`/shortcut URL metadata; shortcuts are only the `android.app.shortcuts` resource, which is empty (see below).

### Resource values backing the meta-data

Sources: `work/jadx-res/resources/res/values/strings.xml`, `values/colors.xml`, `values/styles.xml`, `values-xhdpi/bools.xml`, `values-v31/styles.xml`, `res/xml/shortcuts.xml`, `res/mipmap-*/...`, `res/drawable-xhdpi/splash_icon.xml`.

- `@string/short_name` = `Instagram`; `@string/name` = `Instagram` (the application label is the short name).
- `@xml/shortcuts` = `<shortcuts xmlns:android="http://schemas.android.com/apk/res/android"/>` - **empty**, i.e. no shortcuts. Generic strings `shortcut_1_name` ... `shortcut_4_short_name` ("Shortcut 1".."Shortcut 4") exist in `strings.xml` but are unused.
- `@bool/is_splash_icon_maskable` = `true` (defined in `values-xhdpi/bools.xml`; no default-config value was decoded).
- `@color/webapp_default_bg` = `#f8f9fa`; `@color/background_color_non_empty` = `#ff000000`; `@color/dark_background_color_non_empty` = `#ff000000`; `@color/white_adaptive_ic_launcher_background` = `#ffffff`.
- `@style/SplashTheme` (values): parent `@android:style/Theme.Holo.Light`, `windowBackground=@color/background_color_non_empty` (#ff000000), no title/action bar. The `values-v31` variant adds `windowIsTranslucent=true`.
- `@style/PermissionRequestTheme` exists only in `values-v31/styles.xml` (parent `Theme.Translucent.NoTitleBar`, floating window, no dim).
- `@mipmap/ic_launcher` (`mipmap-anydpi-v26/ic_launcher.xml`): adaptive icon, background `@color/white_adaptive_ic_launcher_background`, foreground `@mipmap/maskable_app_icon`.
- `@mipmap/maskable_app_icon` (`mipmap-xxxhdpi/maskable_app_icon.xml`): `<bitmap android:src="@mipmap/maskable_app_icon_xxxhdpi"/>`.
- `@mipmap/maskable_app_icon_xxxhdpi`: `res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png`, a 672x672 PNG (107,711 bytes) - the only raster icon in the APK.
- `@mipmap/app_icon` (`mipmap-mdpi/app_icon.xml`) and `@mipmap/ic_launcher` (`mipmap-mdpi/ic_launcher.xml`): bitmaps pointing at `@mipmap/maskable_app_icon`.
- `@drawable/splash_icon` (`drawable-xhdpi/splash_icon.xml`): `<bitmap android:src="@mipmap/maskable_app_icon_xxxhdpi"/>`.
- Splash layouts (`layout-v31/splash_screen_view.xml`, `layout-night-v31/...`, `layout/webapp_splash_screen_large.xml`, `layout/webapp_splash_screen_no_icon.xml`) render a centered `@drawable/splash_icon` (240dp on v31) over the splash background, plus the app name in `WebappSplashScreenText` (24sp, `sans-serif-condensed`, `@color/webapp_grey_900`).

## 5. What web app this WebAPK wraps, and how the shell is configured

**Observed facts:** the WebAPK is titled `Instagram` (`@string/short_name`), and every URL field points at `https://instagram.ebhedhhe.online/`:
- `webManifestUrl` = `https://instagram.ebhedhhe.online/manifest.webmanifest`
- `startUrl` = `scope` = `webManifestId` = `appKey` = `https://instagram.ebhedhhe.online/`
- icon list = `https://instagram.ebhedhhe.online/icon-maskable-512.png` with Murmur2 hash `1111588995364324367`
- display mode `fullscreen`, orientation `portrait`
- theme color `-1L`, background color `-16777216L`

**Inference:** this is a PWA installed through Chrome's "Add to Home screen"/WebAPK flow (distributor `browser`, not the Play Store) for a site hosted at `instagram.ebhedhhe.online`. It is not `instagram.com`: the host is a subdomain of `ebhedhhe.online`. The web manifest presumably declares the name "Instagram", a maskable 512px icon, fullscreen display, portrait orientation, a white theme color and a black background color - all of which are mirrored in the shell meta-data. The APK carries no web assets; at launch the shell hands off to the Chrome runtime host (`com.android.chrome`, shown to the user as "Chrome") to render the site in a trusted Web Activity.

**Shell configuration (observed):**
- Chromium "h2o" WebAPK shell (`shellApkVersion` 195), package `org.chromium.webapk.ad6f164237dba6c60_v2`.
- Runtime host: Chrome (`com.android.chrome`), display name `Chrome`.
- Distributor: `browser`.
- Launcher activity is `H2OOpaqueMainActivity` (opaque, `SplashTheme`, portrait); `H2OMainActivity` exists but is disabled.
- Splash: black (#ff000000) window background, the 672x672 maskable icon marked maskable, fallback background `#f8f9fa`.
- Deep-link/NFC entry through `H2OTransparentLauncherActivity`.
- Notifications: only `POST_NOTIFICATIONS` is requested; there is no receiver, and `NotificationPermissionRequestActivity` (API 31+ theme) handles the permission prompt.

## 6. Surprising / notable findings

**Observed:**
1. **The site is not Instagram's real domain.** The app is labelled "Instagram" and uses an Instagram-style maskable icon, but the manifest/start/scope host is `instagram.ebhedhhe.online`, a subdomain of `ebhedhhe.online`. There is no reference anywhere in the manifest or resources to `instagram.com`.
2. **App-link auto-verification is requested for that host:** the `VIEW` https filter on `H2OTransparentLauncherActivity` has `autoVerify=true` with `host=instagram.ebhedhhe.online` and `pathPrefix=""` (empty prefix, so the whole host).
3. **NFC entry point:** a second filter handles `android.nfc.action.NDEF_DISCOVERED` with the same `https` host, so an NFC tag carrying that URL can launch the app.
4. **Exported components without permissions:** the provider `...SplashContentProvider` is exported and unprotected, and so are the services `WebApkServiceFactory` and `IdentityService`.
5. **No `<receiver>` at all**, and `H2OMainActivity` is `exported=true` but `enabled=false`, while `H2OOpaqueMainActivity` is the enabled launcher.
6. **Color serialization is odd:** `themeColor` and `backgroundColor` are *strings* `-1L` and `-16777216L` (Java long-literal style, trailing `L`), not CSS colors or integers. The dark variants are empty strings. The numeric interpretation (inference) is `-1` = `0xFFFFFFFF` opaque white and `-16777216` = `0xFF000000` opaque black - the background matches `@color/background_color_non_empty` `#ff000000`, while the declared fallback `webapp_default_bg` is `#f8f9fa`.
7. **Version identity is minimal:** `versionCode=1`, `versionName="1"`.
8. **The shortcut resource is empty** (`<shortcuts/>`), despite shortcut name resources and a `public.xml` entry for shortcut icons existing.
9. **The shell was compiled with SDK 37 "DEV"** while targeting 33; `PermissionRequestTheme` and the v31 splash layout only exist in `-v31` configurations.
10. **`hasCustomName=false`** and the label comes from `@string/short_name` (`Instagram`), not from a user-customized name.

**Inference:** the combination of a well-known brand name ("Instagram"), Instagram-style iconography, a non-Instagram host, and an auto-verified deep-link filter is consistent with a look-alike/impersonation or phishing PWA wrapped as a WebAPK. This cannot be confirmed from the APK alone (the actual site content lives on the remote server and was not fetched); it is flagged here as a high-suspicion observation rather than a proven fact.

## Evidence index

- `extracted/AndroidManifest.xml` - binary AXML (13,968 bytes)
- `work/jadx-res/resources/AndroidManifest.xml` - jadx-decoded manifest
- `work/manifest-axml-dump.txt` - independent AXML decode with typed values and attribute resource IDs
- `work/jadx-res/resources/res/values/strings.xml`, `colors.xml`, `styles.xml`, `values-xhdpi/bools.xml`, `values-v31/styles.xml`
- `work/jadx-res/resources/res/xml/shortcuts.xml`
- `work/jadx-res/resources/res/mipmap-*/*.xml`, `res/drawable-xhdpi/splash_icon.xml`, `res/layout*/**.xml`
- `extracted/res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png` (672x672)
- `unzip -l` of the target APK (31 entries, no `assets/`, no native libs)
