# ReelLens Gateway — Cloudflare Pages / Workers Free Deployment Guide

**Status:** Configuration prepared; **NOT deployed**. No live credentials, project URL or deployment has been created on this host.
**Free plan only:** Cloudflare Pages Free (`*.pages.dev` HTTPS, 500 builds/month) + Workers Free (100,000 req/day, 10 ms CPU, Rate Limiting binding available). No credit card required for these tiers.

---

## 1. What is in `public/`

`public/` is the production static bundle prepared from the actual captured React shell (`ui-mirror/index.html`, `assets/`) plus the branded login/admin/auth-guard UI from `tools/web_assets/`. `ui-mirror/` itself is **not** used directly as a production build.

| File | Purpose |
|---|---|
| `public/index.html` | React SPA shell; loads `/config.js`, `/supabase-adapter.js`, `/auth-guard.js` BEFORE the bundle |
| `public/config.js` | Public `SUPABASE_URL` + `SUPABASE_ANON_KEY` placeholders ONLY |
| `public/supabase-adapter.js` | Rewrites `/api/*` → Supabase Edge Functions; purges plaintext key from `localStorage` |
| `public/supabase-auth.js` | Supabase Auth client for individual admins (MFA-ready); tab-scoped `sessionStorage` |
| `public/login.js`, `public/admin.js`, `public/auth-guard.js` | Adapted branded UI scripts |
| `public/_headers` | HSTS, CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, cache policy |
| `public/_redirects` | `/api/* 410`, `/login`, `/admin`, SPA fallback `/* /index.html 200` |
| `public/_worker.js` | Pages Functions advanced worker: defense-in-depth headers, optional `/api/*` compatibility proxy + CF Free Rate Limiting binding |
| `wrangler.toml` | Pages project config (`pages_build_output_dir = "public"`) |

> **Never** put `SUPABASE_SERVICE_ROLE_KEY`, `SCRAP_API_KEY`, `ADMIN_PASSWORD`, or any private credential in `public/` or `wrangler.toml`.

---

## 2. Before deploying: Supabase side (Phase 1–3)

1. Create a **dedicated** Supabase Free project (do not reuse an existing project with `anon`/`authenticated` table grants).
2. Apply migrations in order:
   ```bash
   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f supabase/migrations/20261223000100_extensions_and_helpers.sql
   # ... 0002, 0003, 0004, 0005, then 20261223010000_phase_1_6_security_fixes.sql,
   # then 20261223020000_phase2_admin_auth.sql
   ```
3. Run the disposable-project SQL validation suite from `PHASE_1_7_VALIDATION_PLAN.md` (never the helper file in production).
4. Deploy the two Edge Functions (only 2 of 25 Free slots):
   ```bash
   supabase functions deploy app-api
   supabase functions deploy admin-api
   ```
   Both are deployed with **JWT verification ON** (default).
5. Set Edge Function Secrets (operator credentials live here only):
   ```bash
   supabase secrets set \
     SUPABASE_URL=https://<project-ref>.supabase.co \
     SUPABASE_ANON_KEY=<public-anon-key> \
     SUPABASE_SERVICE_ROLE_KEY=<service-role-key> \
     SCRAP_API_BASE=https://<your-upstream-scraper> \
     SCRAP_API_KEY=<your-personal-upstream-key> \
     SCRAP_DEVICE_FP=DX-XXXXXXXX \
     ALLOWED_ORIGIN=https://<your-project>.pages.dev
   ```
   `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` are automatically available to Supabase Edge Functions; set them explicitly only if your CLI setup requires it. **Never** put `SUPABASE_SERVICE_ROLE_KEY` in `public/config.js` or Cloudflare Pages environment variables.
6. Create the first individual admin via Supabase Auth Email+Password (confirm email), then run `bootstrap_first_admin('<admin-email>')` via `service_role` (see `SUPABASE_SETUP.md`). No shared admin password exists.

---

## 3. Configure `public/config.js`

Replace ONLY the two public placeholders before upload:

```bash
sed -i \
  -e "s|__SUPABASE_URL__|https://<project-ref>.supabase.co|g" \
  -e "s|__SUPABASE_ANON_KEY__|<public-anon-key>|g" \
  public/config.js
```

Verify:
```bash
grep -Ei 'service_role|SCRAP_API_KEY|ADMIN_PASSWORD' public/config.js || echo "CLEAN"
```

---

## 4. Deploy to Cloudflare Pages (Free)

**Dashboard:** Workers & Pages → Create → Pages → Upload assets (or Connect Git) → build output directory `public` → deploy.

**Wrangler CLI:**
```bash
npx wrangler pages deploy public --project-name reellens-gateway
```

**Pages environment variables (plain, non-secret only):**
- `SUPABASE_URL` = `https://<project-ref>.supabase.co`
- `SUPABASE_ANON_KEY` = `<public-anon-key>`
- `ALLOWED_ORIGIN` = `https://<your-project>.pages.dev` (exact origin; comma-list if multiple)

Optional Cloudflare Free Rate Limiting binding: uncomment `[[ratelimits]]` in `wrangler.toml` (or add in dashboard), then `_worker.js` throttles `/api/*` per IP before proxying to Supabase.

---

## 5. Post-deploy verification (run these; do not assume success)

```bash
BASE=https://<your-project>.pages.dev

# SPA + headers
curl -sI "$BASE/" | grep -Ei 'HTTP/|content-security-policy|x-frame-options|referrer-policy|strict-transport-security'
curl -sI "$BASE/login" | grep -i 'HTTP/'
curl -sI "$BASE/admin" | grep -i 'HTTP/'

# Legacy API never serves HTML
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/admin-logs"     # expect 410
curl -s -o /dev/null -w '%{http_code}\n' "$BASE/api/telegram"       # expect 204

# Edge Function CORS / origin enforcement (expect 403 for evil origin)
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: https://evil.example' \
  "$BASE/api/app-config"
```

Browser checks:
- Open `/login`, enter a customer license key → should redirect to React app with a lock-free session.
- Open DevTools → Application → Local Storage: `darksidex_auth_session`, `darksidex_logged_out_keys`, `darksidex_manual_logout` must be absent; opaque `reellens_app_session` lives in `sessionStorage` only.
- Open `/admin.html`: individual Email+Password login (not shared password), Dashboard/Keys/Logs load, MFA enrollment and invite (superadmin) work.

---

## 6. Legacy endpoint disposition

| Legacy path | Production behavior |
|---|---|
| `/api/app-config`, `/api/check-key-status`, `/api/key-status`, `/api/logout-device`, `/api/app-logout`, `/api/instagram-scraper`, `/api/ig-image-proxy` | Handled by `app-api` Edge Function with Origin validation, opaque session auth, atomic DB rate limits, SSRF-safe fetch, redaction |
| `/api/admin/*` | Handled by `admin-api` Edge Function with Supabase Auth JWT + `admin_roles` |
| `/api/admin/login`, `/api/admin/signup` | `410` — shared admin login removed; use Supabase Auth on `/admin.html` |
| `/api/telegram` | `204` no-op (never contacts original operator endpoint) |
| `/api/tg-get-key` | `403` auto key delivery disabled |
| `/api/register-payment-contact` | `501` disabled |
| `/api/admin-logs` (unauthenticated React bundle path) | `410` — logs only via authenticated `admin-api/logs` |
| `/api/upload-media` | `501` disabled |

---

## 7. Cutover rule

Keep the existing Python backend (`tools/serve.py` + `tools/app.db`) running until all live Supabase + Cloudflare checks succeed and the user explicitly approves the final migration of `tools/app.db` data (Phase 5) and DNS/cutover. Rollback instructions are included in the Phase 5 report.
