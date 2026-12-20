# 03 - Resources & UI

**Target APK:** `/data/user/0/ai.antigem/files/home/.antigem/uploads/9e3f119c7bac435b/Instagram_1.apk`
**Extracted copy (read-only source):** `rea-instagram/extracted/`
**Scope:** `resources.arsc`, all `res/` XML + image assets, launcher icons, `res/xml/shortcuts.xml`.
**Not in scope:** dex code, signing/META-INF, manifest metadata (the decoded manifest is only quoted for UI context).

**Method (observations):**
- Resources decoded with jadx 1.5.7: `jadx --no-src -d work/jadx-res <apk>` (output in `rea-instagram/work/jadx-res/resources/`).
- `resources.arsc` additionally parsed with a purpose-written Python parser (`rea-instagram/work/parse_arsc.py`), full entry dump saved to `rea-instagram/work/arsc-entries.txt`, table summary to `rea-instagram/work/arsc-summary.txt`.
- PNG dimensions/colour data read from the raw PNG headers and IDAT streams; the large icon was also rendered and viewed.
- androguard was **not** needed (no network installs were attempted).

Legend: **O** = observation (directly read from files), **I** = inference (reasoned from names/structure).

---

## 1. `resources.arsc` - resource table

### 1.1 File / table structure (O)

| Item | Value |
|---|---|
| Chunk type | `0x0002` (`RES_TABLE_TYPE`) |
| Header size | `0x0c` (12 bytes) |
| Table size | `0x11bd4` = **72,660 bytes** - exactly the whole `resources.arsc` file |
| Package count | **1** |
| Global value string pool | **753 strings** |
| Package id | `0x7f` |
| Package name | **`org.chromium.webapk.ad6f164237dba6c60_v2`** (same as manifest `package=`; a WebAPK shell package, *not* an Instagram package) |
| Package chunk header | `0x120` (288 bytes = 8 chunk header + 4 id + 256-byte UTF-16 name + 5×4-byte pool offsets) |
| Package chunk size | `0x87f0` = 34,800 bytes |
| Type string pool | 10 types: `id, bool, color, dimen, drawable, layout, mipmap, string, style, xml` |
| Key string pool | 85 keys |
| `typeIdOffset` | 0 |

The 753-string global pool contains only resource values: English UI strings, 81 translated copies of them, the `sans-serif-condensed` font name, and APK-relative file paths such as `res/layout-v31/splash_screen_view.xml`. **There are no URL strings in the resource table** (the only URLs in the APK live in manifest `<meta-data>`, see §5).

### 1.2 Types, entry counts and configuration variants (O)

Every type is present; **85 defined resource IDs** in 86 entry slots (`0x7f010001` … `0x7f0a0000`, enumerated in `work/jadx-res/resources/res/values/public.xml` - the `id` type reserves 8 slots but only 7 ids are named).

| Type id | Type | Entries | Config variants found in the table |
|---|---|---|---|
| 1 | `id` | 8 (7 defined) | default |
| 2 | `bool` | 1 | **only `density=320`** (`is_splash_icon_maskable`) |
| 3 | `color` | 9 | default |
| 4 | `dimen` | 12 | default (11), sw600dp (3), `sdk=31` (1), `sdk=31`+`night` (1) |
| 5 | `drawable` | 8 | densities 160 / 240 / 320 / 480 / 640 |
| 6 | `layout` | 4 | default (3), `sdk=31`, `sdk=31`+`night` |
| 7 | `mipmap` | 19 | 160 (4), 640 (1), `anydpi-v26` (1), **nodpi** (14) |
| 8 | `string` | 20 | default + **81 locale configs** (82 total) |
| 9 | `style` | 4 | default (3), night (1), `sdk=31` (2), `sdk=31`+night (2) |
| 10 | `xml` | 1 | default |

Locales for `string` (81): af, am, ar, ar-XB, as, az, be, bg, bn, bs, ca, cs, da, de, el, en-XA, es, es-US, et, eu, fa, fi, fr, fr-CA, gl, gu, hi, hr, hu, hy, in, is, it, iw, ja, ka, kk, km, kn, ko, ky, lo, lt, lv, mk, ml, mn, mr, ms, my, nb, ne, nl, or, pa, pl, pt, pt-PT, ro, ru, si, sk, sl, sq, sr, sr-Latn (`b+sr+Latn`), sv, sw, ta, te, th, tl, tr, uk, ur, uz, vi, zh-CN, zh-HK, zh-TW, zu. The app-name strings (`name`, `short_name` = "Instagram") are **not** translated - only 9-10 of the 20 strings exist per locale.

### 1.3 Values of interest

**Colors** (`res/values/colors.xml`, identical in the table) (O):

| Name | Value |
|---|---|
| `background_color_non_empty` | `#ff000000` (black) - splash window background (light theme) |
| `dark_background_color_non_empty` | `#ff000000` (black) - splash window background (night) |
| `webapk_black_alpha_38` | `#61000000` |
| `webapk_black_alpha_54` | `#8a000000` |
| `webapk_black_alpha_87` | `#de000000` (host-browser name text) |
| `webapp_default_bg` | `#f8f9fa` (the `defaultBackgroundColorId` in the manifest) |
| `webapp_grey_900` | `#202124` (splash title text) |
| `webapp_splash_title_light` | `@android:color/white` (`0x0106000b`) |
| `white_adaptive_ic_launcher_background` | `#ffffff` |

**Dimensions** (`res/values/dimens.xml`) (O): `dialog_content_padding` 24dp, `dialog_content_top_padding` 6dp, `headline_size_medium` 20sp, `list_column_padding` 16dp, `title_bottom_padding` 6dp, `webapk_text_size_large` 16sp, `webapk_text_size_medium_dense` 12sp, `webapp_splash_image_size_ideal` 128dp, `webapp_splash_image_size_minimum` 16dp, `webapp_splash_large_title_margin_bottom` 16dp, `webapp_splash_offset` 32dp.
`res/values-sw600dp/dimens.xml`: `webapp_splash_image_size_minimum` 48dp, `webapp_splash_large_title_margin_bottom` 8dp, `webapp_splash_offset` 48dp.
`res/values-v31/dimens.xml` and `values-night-v31/dimens.xml`: `oom_splash_icon_size` 240dp.

**User-facing strings** (English default, `res/values/strings.xml`) (O):

| Key | Value |
|---|---|
| `name`, `short_name` | **`Instagram`** (manifest `android:label="@string/short_name"`) |
| `choose_host_browser` | `Choose a browser that supports this app:` |
| `choose_host_browser_dialog_title` | `%1$s requires a web browser` |
| `choose_host_browser_dialog_quit` | `CLOSE` |
| `host_browser_item_not_supporting_webapks` | `%1$s\nUnsupported` |
| `install_host_browser_dialog_title` | `%1$s requires the following app:` |
| `install_host_browser_dialog_install_button` | `INSTALL` |
| `no_support_for_launch_settings` | `To open site settings, update or reinstall %1$s` |
| `notification_channel_name` | `General` |
| `site_settings_long_label`, `site_settings_short_label` | `Site settings` |
| `shortcut_1_name` … `shortcut_4_short_name` | `Shortcut 1` … `Shortcut 4` |

**Styles** (`res/values/styles.xml`, `values-v31/styles.xml`, `values-night/styles.xml`, `values-night-v31/styles.xml`; map entries in the ARSC confirm them) (O):

- `SplashTheme` (default, parent `@android:style/Theme.Holo.Light`): `windowBackground=@color/background_color_non_empty`, `windowNoTitle=true`, `windowActionBar=false`.
  - night: parent `@android:style/Theme.Holo`, `windowBackground=@color/dark_background_color_non_empty`.
  - v31 (and night-v31): same plus `windowIsTranslucent=true`.
- `PermissionRequestTheme` **only exists in `sdk=31` configs** (parent `@android:style/Theme.Translucent.NoTitleBar`, `windowIsFloating=true`, `backgroundDimEnabled=false`).
- `WebappSplashScreenText` (parent `@android:style/TextAppearance`): `textSize=24sp`, `textColor=@color/webapp_grey_900`, `fontFamily=sans-serif-condensed`.
- `WebappSplashScreenTextTheme`: `textAppearance=@style/WebappSplashScreenText`, `ellipsize=END(3)`, `gravity=0x11` (center), `maxLines=2`.

**`bool`** (O): `is_splash_icon_maskable` = `true`, defined **only** in `res/values-xhdpi/bools.xml` (density 320). Since density is only a best-match axis, the single variant resolves on every device (I).

### 1.4 Resource-file mapping and a packaging quirk (O)

The table references **58** files; only **23** of them exist in the APK zip - **35 referenced files are absent**. Examples of absent files: all `shortcut_*_icon.png`, `mipmap-nodpi-v4/app_icon_{m,h,x,xx,xxx}dpi.png`, `maskable_app_icon_{m,h,x,xx}dpi.png`, `maskable_splash_icon_*`, `splash_icon_xxhdpi/xxxhdpi`, `mipmap-mdpi-v4/ic_launcher_background.png` / `ic_launcher_foreground.png`.

The present files are exactly the ones reachable from the manifest entry points; the absent ones are declared in the table but referenced by no live resource chain (I). The realised chains are:

- `@mipmap/app_icon` (mdpi) → `<bitmap @mipmap/maskable_app_icon>` → `mipmap-xxxhdpi-v4/maskable_app_icon.xml` → `<bitmap @mipmap/maskable_app_icon_xxxhdpi>` → `res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png`
- `@mipmap/ic_launcher` (v26+) → `res/mipmap-anydpi-v26/ic_launcher.xml` (adaptive icon) → foreground `@mipmap/maskable_app_icon` → same PNG as above
- `@drawable/splash_icon` (xhdpi) → `res/drawable-xhdpi-v4/splash_icon.xml` → `<bitmap @mipmap/maskable_app_icon_xxxhdpi>` → same PNG

---

## 2. Layouts (all binary AXML decoded; verified against the ARSC file strings)

### 2.1 `res/layout/host_browser_list_item.xml` (O)
Horizontal `LinearLayout` (`match_parent` × `wrap_content`, no padding of its own) used as a row in the host-browser chooser list:
- `ImageView @id/browser_icon`, 36dp × 36dp, 8dp top/bottom margins, `contentDescription="@null"` (decorative).
- `TextView @id/browser_name`, `textSize=@dimen/webapk_text_size_large` (16sp), `textColor=@color/webapk_black_alpha_87` (`#de000000`), `layout_gravity=center`, `wrap_content`, 8dp top/bottom margins.

Purpose: the "Choose a browser that supports this app:" dialog lists installed browsers (icon + name). `last_resort_runtime_host_logo` (§4) is the fallback icon for that row (I).

### 2.2 `res/layout/webapp_splash_screen_large.xml` (O)
`RelativeLayout @id/webapp_splash_screen_layout` (`match_parent`², `layout_marginBottom=@dimen/webapp_splash_offset` = 32dp; 48dp on sw600dp):
- `ImageView @id/webapp_splash_screen_icon`: `wrap_content`, `scaleType=centerInside`, `adjustViewBounds=true`, `maxWidth`/`maxHeight=@dimen/webapp_splash_image_size_ideal` (128dp), `layout_centerInParent=true`. No `src` - the icon is set at runtime (I).
- `TextView @id/webapp_splash_screen_name`: bottom-centre (`alignParentBottom`, `centerHorizontal`), `marginBottom=@dimen/webapp_splash_large_title_margin_bottom` (16dp; 8dp sw600dp), style `@style/WebappSplashScreenTextTheme` (24sp condensed, grey-900, max 2 lines, ellipsized, centred).

This is the **splash screen with icon**: large app icon centred, app name at the bottom.

### 2.3 `res/layout/webapp_splash_screen_no_icon.xml` (O)
`RelativeLayout @id/webapp_splash_screen_layout` (`match_parent`²):
- `Space @id/webapp_splash_space`: `wrap_content` × `@dimen/webapp_splash_offset` (32dp), `centerInParent=true` (acts as an anchor point).
- `TextView @id/webapp_splash_screen_name`: `layout_above="@+id/webapp_splash_space"`, `centerHorizontal=true`, style `@style/WebappSplashScreenTextTheme`.

This is the **splash screen without icon**: only the app name, placed just above the vertical centre.

### 2.4 `res/layout-v31/splash_screen_view.xml` (O)
`FrameLayout` with `background=@color/background_color_non_empty` (black), `match_parent`²:
- `ImageView @id/splashscreen_icon_view`, `layout_gravity=center`, size `@dimen/oom_splash_icon_size` (**240dp**, v31 only), `src=@drawable/splash_icon`.

Android 12+ splash layout: a 240dp icon centred on black. The `oom_` prefix suggests it is the "out of memory"/fallback splash variant (I); it is inflated by the splash activity when the platform splash screen is not used (I).

### 2.5 `res/layout-night-v31/splash_screen_view.xml` (O)
Byte-for-byte the same structure as 2.4 except `background=@color/dark_background_color_non_empty` - which is also `#ff000000`, so visually identical (both black); only the resource reference differs.

### 2.6 Other decoded XML assets
- `res/drawable-xhdpi-v4/splash_icon.xml`: `<bitmap android:src="@mipmap/maskable_app_icon_xxxhdpi"/>` (the splash icon is the maskable launcher PNG).
- `res/mipmap-anydpi-v26/ic_launcher.xml`: adaptive icon, `<background @color/white_adaptive_ic_launcher_background>` + `<foreground @mipmap/maskable_app_icon>`.
- `res/mipmap-mdpi-v4/ic_launcher.xml` and `app_icon.xml`: `<bitmap android:src="@mipmap/maskable_app_icon"/>` (legacy fallbacks).
- `res/mipmap-xxxhdpi-v4/maskable_app_icon.xml`: `<bitmap android:src="@mipmap/maskable_app_icon_xxxhdpi"/>`.

---

## 3. `res/xml/shortcuts.xml` (O)

Decoded content is an **empty root**: `<shortcuts xmlns:android="http://schemas.android.com/apk/res/android"/>` (232-byte AXML). There are **no `<shortcut>` elements**, no `shortcutId`, no intents, no `categories`.

Consequences (I): despite the declared resources `shortcut_1_icon` … `shortcut_4_icon`, `shortcut_1_name` … `shortcut_4_short_name` and the four icon slots, the launcher exposes no static shortcuts. The file is referenced from both launcher activities via `<meta-data android:name="android.app.shortcuts" android:resource="@xml/shortcuts"/>` (`H2OOpaqueMainActivity` and the disabled `H2OMainActivity`). The "Site settings" entry (`site_settings_*` strings + gear icon) is added dynamically by the WebAPK shell, not from this XML (I).

---

## 4. Launcher icons and image assets

### 4.1 Icon resource graph (O)
- Manifest: `android:icon="@mipmap/ic_launcher"`; metadata `iconId=@mipmap/app_icon`, `maskableIconId=@mipmap/maskable_app_icon`, `splashId=@drawable/splash_icon`, `isSplashIconMaskableBooleanId=@bool/is_splash_icon_maskable`.
- `@mipmap/ic_launcher` on API 26+ is the adaptive icon with a **white background** (`#ffffff`) and the maskable PNG as foreground.
- The only packaged artwork is `res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png`; everything else chains to it.

### 4.2 Packaged PNGs (O - dimensions from PNG headers)

| File | Size | Colour type |
|---|---|---|
| `res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png` | **672 × 672** | RGBA8 |
| `res/drawable-mdpi-v4/ic_site_settings.png` | 36 × 36 | RGBA8 |
| `res/drawable-hdpi-v4/ic_site_settings.png` | 54 × 54 | RGBA8 |
| `res/drawable-xhdpi-v4/ic_site_settings.png` | 72 × 72 | RGBA8 |
| `res/drawable-xxhdpi-v4/ic_site_settings.png` | 108 × 108 | RGBA8 |
| `res/drawable-xxxhdpi-v4/ic_site_settings.png` | 144 × 144 | palette |
| `res/drawable-mdpi-v4/notification_badge.png` | 24 × 24 | grey+alpha |
| `res/drawable-hdpi-v4/notification_badge.png` | 36 × 36 | grey+alpha |
| `res/drawable-xhdpi-v4/notification_badge.png` | 48 × 48 | grey+alpha |
| `res/drawable-xxhdpi-v4/notification_badge.png` | 72 × 72 | grey+alpha |
| `res/drawable-xxxhdpi-v4/notification_badge.png` | 96 × 96 | grey+alpha |
| `res/drawable-hdpi-v4/last_resort_runtime_host_logo.png` | 36 × 36 | RGBA8 |

### 4.3 Visual descriptions (O, viewed)

- **App icon (`maskable_app_icon_xxxhdpi.png`, 672×672):** fully transparent outside a centred **512×512** rounded-square (alpha bbox x/y 80-591). Inside is a magenta→orange gradient (magenta `(252,6,206)` near the top-left, hot pink/red `(254,9,99)` at the centre, yellow-orange at the bottom-left) with a thick white Instagram-style camera outline (rounded square + lens circle + flash dot). It is a maskable icon: 512/672 ≈ 76 % of the canvas, within the 80 % safe zone. It reads as an Instagram-lookalike logo, not the official one.
- **`ic_site_settings`:** a solid black gear (settings cog) with a transparent centre hole, on transparency; drawn at 36/54/72/108/144 px for mdpi…xxxhdpi.
- **`notification_badge`:** a monochrome **white** alpha mask - a filled disc with a small tail at the bottom (speech-bubble/notification-dot silhouette), grey channel = 255 everywhere, only alpha varies. This is the classic small-icon/badge mask that the system tints.
- **`last_resort_runtime_host_logo`:** the Chrome logo (red/green/yellow segments around a blue centre) at 36×36; name implies it is the fallback icon shown when the runtime host's real icon cannot be loaded (I). Only hdpi is packaged.

---

## 5. Visual identity and UI behaviour the shell can present

**Identity (O):** The app presents itself as **"Instagram"** (`@string/short_name` / `@string/name`) with the gradient camera icon above. But the WebAPK is a shell for the web app at **`https://instagram.ebhedhhe.online/`** (`startUrl`, `scope`, `webManifestId`, `appKey` metadata) - a look-alike domain, not `instagram.com`. Runtime host is Chrome (`com.android.chrome`), shell APK version 195. Display mode `fullscreen`, orientation `portrait` (`sensorPortrait` on the activities).

**Launcher icon (O):** adaptive icon on API 26+ (white background + maskable gradient camera); legacy `<bitmap>` wrapper to the same PNG below 26.

**Splash screens (O):**
- Two programmatic splash layouts: **with icon** (`webapp_splash_screen_large`: 128dp max icon centred, name bottom-centre) and **without icon** (`webapp_splash_screen_no_icon`: name only, above the centre line).
- The splash window background is **black** in both light and night themes (`#ff000000`); text is grey-900 24sp condensed.
- On Android 12+ the splash activity inflates `splash_screen_view` (v31/night-v31): 240dp splash icon centred on black. The splash icon is the 672px maskable Instagram icon (`@drawable/splash_icon` → `maskable_app_icon_xxxhdpi`).
- v31 `SplashTheme` sets `windowIsTranslucent=true` (night too), so the platform splash can hand off to the web content.

**Theme colours (O):** splash black `#ff000000`; default background `#f8f9fa` (`webapp_default_bg`, also the manifest `defaultBackgroundColorId`); text `#202124`; adaptive-icon background white; overlay blacks `#61000000`, `#8a000000`, `#de000000`. Manifest context: `themeColor=-1L` (white), `backgroundColor=-16777216L` (black), `darkThemeColor`/`darkBackgroundColor` empty.

**Dark mode (O):** full `night` resource set - `values-night/styles.xml`, `values-night-v31/{styles,dimens}.xml`, `layout-night-v31/splash_screen_view.xml`. The night differences are: parent `Theme.Holo` instead of `Theme.Holo.Light`, and the `dark_background_color_non_empty` reference - which is also pure black, so the rendered splash is identical (I).

**Site settings (O):** gear icon `ic_site_settings` (all densities) + label `Site settings` (`site_settings_long_label` / `site_settings_short_label`); manifest metadata `enableSiteSettingsShortcut=true`. The fallback message `To open site settings, update or reinstall %1$s` is used when the runtime host cannot open the settings intent.

**Notification badge (O):** white monochrome badge mask (`notification_badge.png`, all densities) and notification channel name `General`; `POST_NOTIFICATIONS` is requested.

**Host browser list (O):** the chooser dialog is built from `host_browser_list_item` (36dp browser icon + 16sp `#de000000` name), with title `%1$s requires a web browser`, helper text `Choose a browser that supports this app:`, `CLOSE`/`INSTALL` buttons and the `%1$s\nUnsupported` marker for browsers that cannot host WebAPKs. The `last_resort_runtime_host_logo` (Chrome logo) is the fallback row icon.

**Localisation (O):** all chooser/settings/notification strings ship in 81 locales; the app name does not.

---

## Appendix - decoded artefacts kept in the workspace

- `rea-instagram/work/jadx-res/resources/` - jadx resource decode (values per locale, layouts, XMLs, public.xml).
- `rea-instagram/work/arsc-summary.txt` - ARSC package/type/config summary.
- `rea-instagram/work/arsc-entries.txt` - every ARSC entry with its resolved value.
- `rea-instagram/work/parse_arsc.py` - the parser used (handles string pools, package/type chunks, value formatting).
