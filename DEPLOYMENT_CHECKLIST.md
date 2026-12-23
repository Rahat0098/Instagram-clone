# ReelLens Gateway — Cloudflare Deployment Checklist

**Status:** configuration prepared; **deployment not performed** (no Cloudflare account on this host).

## 1. Pre-deploy (Supabase side)

- [ ] Disposable Supabase Free project created; all 8 migrations applied in order (see `PHASE_1_7_RESULTS.md`).
- [ ] SQL test suite executed (SQL Editor / psql) — see `PHASE_1_7_VALIDATION_PLAN.md`.
- [ ] First admin created via Supabase Auth Email+Password (confirmed email) and `bootstrap_first_admin('<email>')` run once.
- [ ] Edge Functions deployed: `app-api`, `admin-api` (only 2 of 25 Free slots).
- [ ] Edge secrets set (dashboard/Vault only, never in chat/Git):
  `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ALLOWED_ORIGIN`, `SCRAP_API_BASE`, `SCRAP_API_KEY`, `SCRAP_DEVICE_FP`.
- [ ] `public/config.js` placeholders replaced: `__SUPABASE_URL__` → project URL, `__SUPABASE_ANON_KEY__` → public anon key.

## 2. Cloudflare Pages (Free)

- [ ] Build command/output dir: output directory `public` (see `wrangler.toml`).
- [ ] Project created (Workers & Pages → Create → Pages), framework preset "Other".
- [ ] Environment variables (non-secret only): `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `ALLOWED_ORIGIN=<exact pages.dev origin>`.
- [ ] `_headers` and `_redirects` deployed with the static assets (they live in `public/`).
- [ ] `_worker.js` (optional `/api/*` proxy + rate-limit binding) — verify Rate Limiting binding availability on Free plan.
- [ ] Post-deploy curl checks per `CLOUDFLARE_DEPLOYMENT_GUIDE.md` §5.

## 3. Post-deploy verification (must all pass before cutover)

- SPA `/`, `/login`, `/admin` and deep links (200).
- Security headers: CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS, `X-Content-Type-Options: nosniff`.
- `/api/admin-logs` → 410; `/api/telegram` → 204; disallowed Origin → 403.
- DevTools: no `darksidex_auth_session`, no `admin_token` in localStorage; only `reellens_app_session` (opaque) in sessionStorage.

## 4. Cutover gate

- [ ] All live Supabase + Cloudflare checks passed (see `PRODUCTION_SECURITY_TEST_PLAN.md`).
- [ ] Fresh backup of `tools/app.db` + SHA-256 recorded.
- [ ] Explicit user approval for the Phase 5 data import and DNS/cutover.
