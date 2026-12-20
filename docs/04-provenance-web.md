# 04 - Signing, Provenance and Web Identity

Target: `/data/user/0/ai.antigem/files/home/.antigem/uploads/9e3f119c7bac435b/Instagram_1.apk`
Extracted copy: `/data/user/0/ai.antigem/files/home/projects/autopilot-clone/rea-instagram/extracted`
Original APK was never modified; all signature work was done on a copy in
`/data/user/0/ai.antigem/files/usr/tmp/opencode/rea-prov/scratch/`.

| Property | Value |
|---|---|
| Size | 232052 bytes |
| SHA-256 | `a8ec20a89e981dc7492b8ff1c1fe46d026f0ca1fb60bb5b46ae9db9d1766632c` |
| ZIP entries | 31 |
| Package | `org.chromium.webapk.ad6f164237dba6c60_v2` |
| Runtime host | `com.android.chrome` (Chrome), shell APK version 195 |

Legend: **[O]** observation (measured/read directly), **[I]** inference (not directly proven).

---

## 1. META-INF (v1 / JAR) signatures

Files in `extracted/META-INF/`:

| File | Size |
|---|---|
| `MANIFEST.MF` | 2880 |
| `APP.SF` | 3004 |
| `APP.RSA` | 1577 |
| `BROWSER.SF` | 3004 |
| `BROWSER.RSA` | 1714 |

- **[O]** `MANIFEST.MF` is `Manifest-Version: 1.0` with `SHA-256-Digest` entries for all 26 non-META-INF
  entries. `sha256(MANIFEST.MF)` base64 = `Kv5qBLz8Qi/Pl6YfGhk24+Wg2fFG7tkTBsnQw1Q1mWs=`, which is
  exactly the `SHA-256-Digest-Manifest` value in both `.SF` files.
- **[O]** `APP.SF` and `BROWSER.SF` are byte-identical (both 3004 bytes,
  SHA-256 `73569da2c3054f31146e2e1741cd629336cc7a3bb08fea67fb3cbe9d0dda4ca5`). Both contain
  `Signature-Version: 1.0`, `Created-By: 1.0 (Android)`, the same per-entry SHA-256 digests, and
  `X-Android-APK-Signed: 2` (declares that APK Signature Scheme v2 is also present). The two signers
  therefore sign the same `.SF` digest set; only the PKCS#7 blocks (`APP.RSA`, `BROWSER.RSA`) differ.
- **[O]** `jarsigner -verify` (Java 21) reports **`jar verified.`** (exit 0) with these warnings:
  - both signer certificates are self-signed and chains are invalid (PKIX path building failed);
  - the BROWSER signer's ExtendedKeyUsage does not allow code signing;
  - no signature timestamp (certificates expire as early as 2044-01-10);
  - POSIX file attributes present (e.g. `classes.dex` external attr `0x81a40000` = unix mode `0100644`);
  - "internal inconsistencies": the manifest is missing when read through `JarInputStream`
    (the `JarFile`-based verification itself succeeds).
- **[O]** Each entry has **two** v1 signers (APP and BROWSER).

## 2. Certificates

Commands: `keytool -printcert -file META-INF/APP.RSA` and same for `BROWSER.RSA` (both `.RSA` files are
PKCS#7 SignedData containing the certificate and signature).

### APP.RSA - the per-app "WebAPK" key

| Field | Value |
|---|---|
| Subject | `OU=WebAPK, O=Google` |
| Issuer | `OU=WebAPK, O=Google` (self-signed) |
| Serial | `52977a9ec33c22a0` |
| Validity | 2026-12-03 01:34:43 GMT - 2054-04-21 01:34:43 GMT |
| Signature alg | SHA256withRSA |
| Public key | RSA 3072-bit |
| SHA-1 | `84:27:56:A6:75:29:C5:F1:60:E5:EA:BE:A5:34:97:C9:39:07:4B:B5` |
| SHA-256 | `5A:1E:21:67:D7:60:0F:D8:27:46:0E:77:5A:16:F6:02:80:88:6C:DE:6C:3E:79:E7:AA:92:80:51:5F:6B:98:55` |
| Extensions | BasicConstraints CA:false (critical); ExtendedKeyUsage codeSigning; SKI `9AB23E3D5A4BA6393ADE8FE890B77EA480C24772` |

**[I]** This is a per-app WebAPK signing key. Its subject style (`OU=WebAPK, O=Google`, no CN) and a
notBefore date 17 days before the analysis date suggest it was generated around WebAPK
mint/install time; the private key holder cannot be determined from the APK.

### BROWSER.RSA - the browser / WebAPK-server key

| Field | Value |
|---|---|
| Subject | `CN=CA, OU=Chrome WebAPK, O=Google, C=US` |
| Issuer | same (self-signed) |
| Serial | `7821eadc8d0774427471868284202c48d57ff3f5` |
| Validity | 2016-08-23 20:08:11 GMT - 2044-01-10 20:08:11 GMT |
| Signature alg | SHA256withRSA |
| Public key | RSA 3072-bit |
| SHA-1 | `98:E4:67:B6:E4:05:63:2A:FE:10:12:5C:3A:5F:25:D6:E6:55:F7:97` |
| SHA-256 | `F9:A8:F7:5A:7F:0B:5D:2C:CA:E8:C2:B5:70:85:56:40:E7:09:99:55:58:CD:97:06:AF:74:B8:4E:68:96:2F:AA` |
| Extensions | BasicConstraints CA:false (critical); ExtendedKeyUsage serverAuth; KeyUsage digitalSignature/keyEncipherment/keyCertSign (critical); SKI `3EA78FFFC2BFED0438CD29CB3329E4D6DC1FA7ED` |

**[O]** The BROWSER certificate DER (1132 bytes) is **byte-identical** to Chrome's hard-coded
`ChromeWebApkHostSignature.EXPECTED_SIGNATURE` array in
`components/webapk/android/libs/client/src/org/chromium/components/webapk/lib/client/ChromeWebApkHostSignature.java`
(compared full hex). It is Chrome's built-in WebAPK host/server certificate.

**[O]** Neither certificate chains to a public CA; both are self-signed. This establishes identity
keys only, not trustworthiness.

## 3. APK Signing Block (APK Signature Scheme v2)

ZIP layout of the APK (offsets from start of file):

| Region | Offset range | Size |
|---|---|---|
| Local entries (31 entries, all DOS timestamp 1980-01-01) | 0 - 225280 | 225280 |
| APK Signing Block | 225280 - 229376 | 4096 |
| Central Directory (31 records) | 229376 - 231875 | 2499 |
| EOCD | 231875 - 232052 | 177 (22 + 155-byte comment) |

- **[O]** Signing block starts at 225280 = 55 x 4096 (page-aligned) and is exactly 4096 bytes.
- **[O]** `size1 = size2 = 4088`, magic `APK Sig Block 42` at 229360..229376.
- **[O]** Two ID-value pairs:
  - offset 225288: length 3976, ID `0x7109871a` (v2 signature), value 3972 bytes.
  - offset 229272: length 72, ID `0x42726577`, value 68 zero bytes. This is the verity-padding
    block (all zeros) that pads the signing block to 4096 bytes.
  - No v3 (`0xf05368c0`) block is present.

### v2 signers

Signers sequence: 3968 bytes, **two signers**.

| | Signer 1 | Signer 2 |
|---|---|---|
| Signer length | 1934 | 2026 |
| Signed data | 1104 bytes, SHA-256 `371a1a5f83e5eacb4a73c84e180aabf6ea84f5a5434d04cefb5e18977318bf45` | 1196 bytes, SHA-256 `093d87c9debf02a0fac1af80f3d891b1fe1eacc29e45a4de76cb98224705d644` |
| Digest entry | algo `0x0103`, 32-byte digest `fa5f0003c3b47c92914b7f5f39908c37fd3fbba656257239cf674a3e7be4178f` | same algo and same digest |
| Certificate | 1040 bytes, SHA-256 `5a1e2167…b9855` (APP cert) | 1132 bytes, SHA-256 `f9a8f75a…2faa` (BROWSER cert) |
| Public key | 422 bytes, RSA 3072, SHA-256 `ddd13f24ff82a7d041c886e87706548e2819b4fcb550497200a0b2e84a1612ae` | 422 bytes, RSA 3072, SHA-256 `8191d119d0e77f7f5aec181c234aa5a5ecf7180b8e178eec059d47d5eed5693a` |
| Signature | 384 bytes, algo `0x0103` | 384 bytes, algo `0x0103` |

- **[O]** The v2 signer public keys are exactly the public keys of the META-INF certificates
  (signer 1 = APP, signer 2 = BROWSER; SPKI SHA-256 values match `keytool` output).
- **[O]** Each signed-data ends with 4 zero bytes after the zero-length additional-attributes field
  (e.g. signer 1: `4+44` digests + `4+1044` certs + `4+0` attrs + 4 = 1104). This trailing field is
  not part of the classic v2 layout documented in my parser's expectations; recorded as observed.
- **[O]** Java 21 `SHA256withRSA` (PKCS#1 v1.5) verification of each 384-byte signature over its
  signed-data succeeds with the embedded public key. The algorithm ID carried is `0x0103` even
  though the keys/signatures are RSA-3072; the ID-to-verifier mapping was taken empirically.
- **[O]** Content digest recomputation (v2 chunking: 1 MiB chunks, `0xa5 || uint32le(size) || chunk`,
  final `0x5a || uint32le(chunk_count) || chunk digests`) over
  `[0,225280) + [229376,231875) + EOCD[231875,232052]` with the EOCD central-directory-offset field
  rewritten to 225280 gives exactly `fa5f0003c3b47c92914b7f5f39908c37fd3fbba656257239cf674a3e7be4178f`
  - matching the digest in both signed-data blocks. The match requires the EOCD section to include
  the 155-byte ZIP comment, i.e. **the v2 RSA signatures cover the WebAPK comment signature too**
  (3 chunks total).

## 4. The WebAPK signature (ZIP comment)

The `webapk:` string at the top of `unzip -l` output is **not a ZIP entry** - it is the archive
comment in the EOCD.

- **[O]** EOCD at 231875 has comment length 155 and comment bytes (231897..232052):
  `webapk:00000:3045022100acd8371e7cf42bfaa7590f5e878560c0ed0e01f24797d615daf5835565bf16b002206b011b065afac2a77e16367a36d439aa3cb2eb93125de852cb84b0f09323dabf`
- **[O]** Structure: literal `webapk:`, key/version id `00000`, `:`, then 142 hex chars = 71 DER bytes:
  `30 45` (SEQUENCE, 69) `02 21 00 ac d8 … 16 b0` (r, 32 bytes padded with 00) `02 20 6b 01 … da bf`
  (s, 32 bytes). This is an ECDSA P-256 signature (SHA-256withECDSA).
- **[O]** Signed message, per `WebApkVerifySignature.calculateHash()` in Chromium
  (`components/webapk/android/libs/client/.../WebApkVerifySignature.java`): for every ZIP entry
  except `META-INF/*`, sorted lexicographically by filename:
  `uint32le(filename length) || filename || uint32le(compressed size) || compressed bytes`
  (raw local-header data, no local header/extra fields).
  - 26 entries hashed (31 minus `MANIFEST.MF`, `APP.SF`, `APP.RSA`, `BROWSER.SF`, `BROWSER.RSA`).
  - Message length 217191 bytes; **SHA-256 = `25ee1d3ff27aefc1ab78e6058c769b960d27f19139497ed94a145d7ffb698c7f`**.
  - **Signature verified: true** (Java 21 `SHA256withECDSA`) against Chrome's built-in
    `ChromeWebApkHostSignature.PUBLIC_KEY` - EC P-256 SPKI, 91 bytes, SHA-256
    `01378d0daf6655597bba71f5f6112a337e366b55d08ff049b2fd45b419bbf9da`.
- **[O]** `META-INF/*` is excluded from this signature, but the v2 RSA signatures over the whole
  file (section 3) cover both the comment and META-INF.

## 5. Provenance summary

- **[O]** Three distinct signing identities are present:
  1. **APP** - per-app RSA-3072 key, self-signed cert `OU=WebAPK, O=Google` (v1 signer + v2 signer 1).
  2. **BROWSER** - RSA-3072 key whose certificate is byte-identical to Chrome's hard-coded
     `EXPECTED_SIGNATURE` (v1 signer + v2 signer 2).
  3. **WebAPK minting-server ECDSA key** - the ZIP-comment signature verifies with Chrome's
     hard-coded EC P-256 `PUBLIC_KEY` (per Chromium: "public key to verify whether a WebAPK is
     signed by WebAPK Server").
- **[O]** This is a Chrome-generated WebAPK runtime host: `runtimeHost=com.android.chrome`,
  `distributor=browser`, shell APK version 195, AndroidManifest targeting `minSdk 24 / targetSdk 33`.
- **[O]** Timestamps: all ZIP entries carry the DOS epoch (1980-01-01); no RFC-3161 timestamp on
  either v1 or v2 signature; APP cert notBefore 2026-12-03 01:34:43 UTC; BROWSER cert 2016-08-23.
- **[I]** The APK was minted after 2026-12-03 (bounded by the APP key generation) and installed via
  Chrome on a device.
- These facts establish identity/integrity only. They say nothing about the trustworthiness of the
  wrapped web app; signing keys merely identify who signed.

## 6. Web identity - which web app this wraps

APK metadata (from the decoded `AndroidManifest.xml`):

| Key | Value |
|---|---|
| `name` / `short_name` (strings) | `Instagram` / `Instagram` |
| `startUrl` | `https://instagram.ebhedhhe.online/` |
| `scope` | `https://instagram.ebhedhhe.online/` |
| `webManifestUrl` | `https://instagram.ebhedhhe.online/manifest.webmanifest` |
| `webManifestId` | `https://instagram.ebhedhhe.online/` |
| `appKey` | `https://instagram.ebhedhhe.online/` |
| `displayMode` | `fullscreen` |
| `orientation` | `portrait` |
| `themeColor` | `-1L` = `0xFFFFFFFF` (white) |
| `backgroundColor` | `-16777216L` = `0xFF000000` (black) |
| `iconUrlsAndIconMurmur2Hashes` | `https://instagram.ebhedhhe.online/icon-maskable-512.png 1111588995364324367` |
| `hasCustomName` | `false` |
| Host intent filter | `https` host `instagram.ebhedhhe.online`, pathPrefix `""`, autoVerify, plus NFC NDEF |

The bound origin is **`instagram.ebhedhhe.online`, not `instagram.com`**. The package hash
`ad6f164237dba6c60` does not equal a naive SHA-256 prefix of the manifest ID; per Chromium's
`identifiers.md` it is derived from the manifest ID, but the exact derivation was not verified here.
The `_v2` suffix is most likely the comment-signed scheme generation **[I]**.

### The actual site (local capture `rea-instagram/web-target/`)

- `manifest.webmanifest` (663 bytes): `name`/`short_name` "Instagram", description
  "Instagram analytics & insights dashboard", `id`/`start_url`/`scope` `/`, `display` "standalone"
  (`display_override` ["standalone"]), `orientation` "portrait", `background_color` "#ffffff",
  `theme_color` "#ffffff", icons `/icon-192.png`, `/icon-512.png`, `/icon-maskable-512.png`.
- `index.html`: title "Instagram", `<link rel="manifest" href="/manifest.webmanifest">`,
  theme-color #ffffff, `apple-mobile-web-app-title` "Instagram", meta description
  "An Instagram clone application that displays user profiles, reels, and posts.", author
  "Instagram"; includes the **Telegram Mini App SDK** (`telegram.org/js/telegram-web-app.js?57`),
  Vite-built assets (`/assets/index-ImgSize07.js` etc.), and an og:image hosted on
  `pub-bb2e103a32db4e198524a2e9ed8f35b4.r2.dev` pointing at a `…lovable.app` preview.
  The page brands itself as Instagram while being a third-party clone.

### APK metadata vs current site vs the impersonated brand

| Property | APK (minted) | `instagram.ebhedhhe.online` (now) | `instagram.com` (brand) |
|---|---|---|---|
| name | Instagram | Instagram | Instagram |
| start_url | `https://instagram.ebhedhhe.online/` | `/` on same origin | `/?utm_source=pwa_homescreen&__pwa=1` |
| scope | `https://instagram.ebhedhhe.online/` | `/` on same origin | not declared |
| display | `fullscreen` | `standalone` | `standalone` |
| orientation | portrait | portrait | portrait |
| theme | white (`-1L`) | `#ffffff` | `#ffffff` |
| background | black (`-16777216L`) | `#ffffff` | `#ffffff` |
| icons | `/icon-maskable-512.png` (declared) | 192, 512 and maskable-512 PNG | webp on `static.cdninstagram.com` |

- **[O]** Origin, start URL, scope, manifest URL, name and icon URL all match the captured site:
  the APK is bound to this origin.
- **[O]** Mismatches: `display` fullscreen vs standalone; background black vs white. These could
  reflect a manifest change since minting **[I]**.
- **[O]** The embedded maskable icon (`res/mipmap-nodpi-v4/maskable_app_icon_xxxhdpi.png`,
  672x672 RGBA, SHA-256 `6c1dc6ce…26b75`) is not byte-identical to the captured site icon
  (`icon-maskable-512.png`, 512x512 RGB, SHA-256 `1154448a…7f031`); WebAPK resizes/re-encodes
  icons, so the murmur2 hash (`1111588995364324367`) could not be independently re-checked without
  the exact at-mint icon.
- The descriptor "analytics & insights dashboard" (manifest) and "Instagram clone application"
  (HTML) both indicate a third-party Instagram-styled app, not Instagram itself.

## 7. Method / reproducibility notes

- Original APK untouched; `jarsigner`, `keytool` and `unzip` run on a copy.
- Custom Python 3 parsers (zipfile + struct) for EOCD/central directory/APK Signing Block/v2 signers;
  Java 21 for RSA and ECDSA signature verification; `jadx --no-src` only to decode
  `AndroidManifest.xml` and `resources.arsc` for the web-app metadata.
- Chrome-side reference material fetched from `raw.githubusercontent.com/chromium/chromium/main`:
  `WebApkValidator.java`, `WebApkVerifySignature.java`, `ChromeWebApkHostSignature.java`.
- Scratch artifacts (message bytes, signatures, public keys, scripts) in
  `/data/user/0/ai.antigem/files/usr/tmp/opencode/rea-prov/scratch/`.
