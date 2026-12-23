# ReelLens Gateway — Phase 7 Production Security Test Plan & Status

**Date:** 2026-12-23  
**Important:** This host has no `psql`, PostgreSQL engine, `supabase` CLI, `deno`, Cloudflare account, or live project. **No live Supabase / Edge Function / Cloudflare test has been executed.** Every runtime item below is explicitly marked `UNTESTED`. Only the local static checks listed in §2 were actually run.

---

## 1. Severity register (design / audit findings)

| ID | Severity | Finding | Mitigation implemented | Live status |
|---|---|---|---|---|
| C1 | **Critical** | Revocation triggers `SECURITY INVOKER` → admin revocation DML failed | `20261223010000_phase_1_6_security_fixes.sql`: triggers `SECURITY DEFINER` + pinned `search_path` | UNTESTED (needs live SQL suite `04`) |
| C2 | **Critical** | `bootstrap_first_admin()` race allowed second superadmin | Serialized via `pg_advisory_xact_lock` + transaction-local `app.admin_bootstrap` | UNTESTED (`01`/`04`) |
| C3 | **Critical** | `check_rate_limit()` READ COMMITTED insert+count parallel bypass | `pg_advisory_xact_lock` per bucket | UNTESTED (`04` concurrency recipe) |
| H1 | **High** | Failed `KEY_LOGIN` counted twice by Edge wrapper + DB RPC | `app-api` no longer double-calls limiter; atomic RPC only | UNTESTED |
| H2 | **High** | Plaintext license keys in `localStorage` / `/app-session-seed.js` | `supabase-adapter.js` purges + shims `Storage`; opaque token in `sessionStorage`, plaintext key never leaves login POST | UNTESTED (browser) |
| H3 | **High** | Shared admin password / client-side role assignment | Supabase Auth individual Email+Password + `admin_roles` + MFA-ready; shared `/api/admin/login` returns `410` | UNTESTED |
| H4 | **High** | SSRF in scraper proxy / image proxy | `safeImageUrl()` Instagram/Facebook CDN host allowlist; `safeUpstreamBase()` HTTPS + private/loopback/metadata IP block; `redirect: "manual"`; response byte caps | UNTESTED |
| H5 | **High** | Plaintext keys leaked in free-text log fields | `redact_license_key()` SQL trigger + `redact()` in Edge + redacted Phase 5 exporter | PASSED locally for Phase 5 SQL export; UNTESTED for live DB/Edge |
| H6 | **High** | UA hash not enforced 64-hex in `resolve_app_session` | Strict 64-hex validation in Phase 1.6 | UNTESTED |
| M1–M6 | **Medium** | RLS force/enable, secret `app_settings` exposure, append-only logs, CORS fail-closed, token hashing, missing grants | Phase 1.6 migration + Edge `verifyOrigin` exact allowlist + `service_role`-only privileged RPCs | UNTESTED (live) |
| L1–L3 | **Low** | Client-generated `DX-XXXXXXXX` fingerprint spoofable, log retention, CF edge rate-limit optional | Documented as inherent UI model; `prune_security_events`; optional Free Rate Limiting binding | UNTESTED |

---

## 2. Checks actually executed on this host

| Check | Command | Result |
|---|---|---|
| JS syntax (10 files: `public/*.js`, `_worker.js`) | `node --check` per file | **PASSED** (0 failures) |
| TypeScript syntax (4 Edge files) | Node `module.stripTypeScriptTypes` + `vm.Script` | **PASSED** (0 failures) — *syntax only, not Deno type-check or runtime* |
| SQL static sanity (8 migration files) | Balanced `$$` and `()` | **PASSED** (0 issues) — *not PostgreSQL parse/execute* |
| Edge RPC ↔ SQL function signatures | Cross-reference script | **PASSED** (all 11 Edge-referenced functions defined in migrations) |
| Admin UI element IDs ↔ JS `$()`/`getElementById` | Cross-reference script | **PASSED** (2 dynamic template IDs confirmed in `admin.js`) |
| Secret scan (60 deliverable files) | Regex for `service_role` literal, `SCRAP_API_KEY=<value>`, JWT, `ADMIN_PASSWORD=` | **PASSED** (1 false positive: placeholder text `SCRAP_API_KEY=YOUR_PERSONAL_KEY` in `public/admin.js` guide) |
| Phase 5 read-only exporter | `python3 tools/migrate_sqlite_to_supabase.py --emit-sql ... --report-json ...` | **PASSED**: 1 profile, 1 key hash, 0 devices, 30 logs, 2 events, 5 public settings; relationships OK; 0 plaintext keys/hashes/tokens in SQL |
| `tools/app.db` integrity vs pre-Phase-1.6 backup | `sha256sum` | **PASSED**: `c7f356cb5a74da10e40c9977df7a5d4e141e39daf05abc96752c37e42c475f67` unchanged |
| All 8 Supabase migrations on real PostgreSQL (PGlite WASM) | PGlite harness (`pg_harness.cjs`) | **PASSED** (8/8) — RLS+FORCE on all 8 tables; 25 SECURITY DEFINER functions with pinned `search_path=''` |
| Local Python backend smoke tests (login/cookie/key-status/logout/telegram/admin path/unknown API, on a DB copy) | curl | **PASSED** |
**Passed:** 8 static checks + 2 live PostgreSQL execution checks (all 8 migrations apply; RLS/force invariants). **Failed:** 0. **Untested:** all runtime/live items in §3–§4.

---

## 3. Live Supabase checks to run on a DISPOSABLE Free project (UNTESTED)

Follow `PHASE_1_7_VALIDATION_PLAN.md` for the exact deterministic order. Additional Phase 2–4 checks:

```bash
# Apply migrations in order, then deploy functions & set secrets (see CLOUDFLARE_DEPLOYMENT_GUIDE.md §2)
supabase functions deploy app-api
supabase functions deploy admin-api

# H1: failed login must increment KEY_LOGIN exactly once
#   trigger 1 bad login, then query public.rate_limits WHERE kind='KEY_LOGIN'

# CORS preflight (must return exact allowlist ACAO + allow headers)
curl -si -X OPTIONS "$SUPABASE_URL/functions/v1/app-api/app-config" \
  -H "Origin: $ALLOWED_ORIGIN" -H "Access-Control-Request-Method: GET" | grep -i 'access-control'
curl -s -o /dev/null -w '%{http_code}\n' -H 'Origin: https://evil.example' \
  "$SUPABASE_URL/functions/v1/app-api/app-config"          # expect 403

# PostgREST anon must not read privileged tables
curl -s -o /dev/null -w '%{http_code}\n' "$SUPABASE_URL/rest/v1/access_keys?select=*" \
  -H "apikey: $SUPABASE_ANON_KEY"                          # expect 401/403/empty

# Customer flow: login -> opaque token -> /key-status -> /instagram-scraper -> /ig-image-proxy -> /logout-device
# Verify usage_logs.meta / security_events.subject contain NO plaintext key (H5)

# Admin flow: individual Supabase Auth login, MFA enroll, /admin/me, /admin/overview,
# /admin/keys POST (generated_key shown once), /admin/roles, /admin/invite (superadmin),
# /admin/logout, /admin/logout-all (JWT revoked → subsequent call 401)

# Legacy endpoints: /admin/login 410, /tg-get-key 403, /admin-logs 410,
# /register-payment-contact 501, /upload-media 501, /telegram 204
```

---

## 4. Live Cloudflare Pages checks to run (UNTESTED)

See `CLOUDFLARE_DEPLOYMENT_GUIDE.md §5`. Required assertions:

- `https://<project>.pages.dev/` → 200 with CSP, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS.
- `/login`, `/admin` → 200 branded pages; SPA deep links fall back to `index.html`.
- `/api/admin-logs` → 410 (never HTML); disallowed Origin → 403; allowed Origin preflight → 204 with CORS headers.
- Browser DevTools: `localStorage` contains **no** `darksidex_auth_session` / `darksidex_logged_out_keys` / `darksidex_manual_logout`; `sessionStorage` holds only opaque `reellens_app_session`.
- Network tab: no `SUPABASE_SERVICE_ROLE_KEY`, `SCRAP_API_KEY`, or customer plaintext key after login.

---

## 5. Release gate

**DO NOT** migrate production data (`Phase 5 --emit-sql` import), change DNS, advertise the `pages.dev` URL to customers, or stop `tools/serve.py` until:
1. All §3–§4 live checks pass on a disposable Supabase project and Cloudflare Pages preview.
2. User explicitly approves the final cutover and data import.
3. A fresh backup of `tools/app.db` and its SHA-256 are recorded at cutover time.
