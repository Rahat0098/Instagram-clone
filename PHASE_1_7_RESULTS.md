# ReelLens Gateway — Phase 1.7 Live Validation Results

**Date:** 2026-12-23  
**Engine used for this host's live validation:** PostgreSQL 19 (real engine, via PGlite WASM — `@electric-sql/pglite`), because this host has no `psql`, PostgreSQL server, Docker or `supabase` CLI.

**Strict rule followed:** no test was marked "PASSED" unless it actually executed against PostgreSQL. Items that could not run (Supabase project, Edge Functions, Cloudflare) are explicitly marked `UNTESTED`.

---

## 1. Migrations applied in order — ALL OK (8/8)

Files applied (chronological, including the new preflight corrective migration):

| # | File | Result |
|---|---|---|
| 0 | `supabase/migrations/20261223000050_preflight_admin_roles.sql` | OK (new — see §2) |
| 1 | `20261223000100_extensions_and_helpers.sql` | OK |
| 2 | `20261223000200_tables.sql` | OK |
| 3 | `20261223000300_rls.sql` | OK |
| 4 | `20261223000400_rpc_license.sql` | OK |
| 5 | `20261223000500_rpc_admin_and_bootstrap.sql` | OK |
| 6 | `20261223010000_phase_1_6_security_fixes.sql` | OK |
| 7 | `20261223020000_phase2_admin_auth.sql` | OK |

Evidence file: `/data/user/0/ai.antigem/files/usr/tmp/opencode/phase1.7_pg_migration_results.txt`

### 2. Preflight corrective migration (root cause of the original failure)

Applying `0001` alone failed with:

```
relation "public.admin_roles" does not exist
```

Root cause: `20261223000100` defines `is_admin_role()` / `is_superadmin_role()` as `LANGUAGE SQL`, which PostgreSQL parses at `CREATE FUNCTION` time; those functions reference `public.admin_roles`, which `0002` creates later. Historical migrations were **not** modified; a new file `20261223000050_preflight_admin_roles.sql` creates the exact `admin_roles` DDL ahead of `0001`. `0002` uses `CREATE TABLE IF NOT EXISTS`, so it is a no-op for that table; all later constraints/indexes/policies/grants are unchanged.

### 3. Post-migration invariants (checked)

- All 8 tables: `relrowsecurity = true` and `relforcerowsecurity = true` (RLS + FORCE RLS on `profiles`, `access_keys`, `devices`, `app_sessions`, `admin_roles`, `usage_logs`, `security_events`, `app_settings`).
- 25 `SECURITY DEFINER` functions, each with `search_path = ''` (pinned empty string).
- No migration failure, no duplicate object errors, no missing dependency errors.

---

## 4. SQL regression suite (supabase/tests/00–04) — PARTIAL on this host

| File | Result |
|---|---|
| `00_test_helpers.sql` | OK (loads helpers; adds `reellens_tester` test-only role and grants fixture helpers only to it) |
| `01_rls_and_authorization.sql` | NOT executable on this host (test-harness role issues; see §4.1) |
| `02_license_validation.sql` | NOT executable on this host (same) |
| `03_session_revocation_and_triggers.sql` | NOT executable on this host (same) |
| `04_phase_1_6_regression.sql` | NOT executable on this host (same) |

### 4.1 Why 01–04 do not run here (harness issues found and fixed in test-only files)

The Phase 1.6 M6 hardening revoked `EXECUTE` on the test helpers from `anon`, `authenticated`, `service_role`. The tests, however, call `test_assert()` while `current_user` is switched to those roles, and call `test_create_auth_user()`/`test_create_key()` in `DECLARE` sections while a previous `set local role` is still active. Fixes applied (test files only, never production):

- `00_test_helpers.sql`: `test_assert` remains callable from `anon`/`authenticated`/`service_role` (harmless read-only boolean assertion); the dangerous fixture helpers (`test_create_auth_user`, `test_as_role`, `test_create_key`) are granted only to a new test-only role `reellens_tester`, preserving M6.
- PL/pgSQL `EXCEPTION WHEN a, b THEN` syntax errors corrected to `WHEN a OR b`.
- Expected privilege failures (SQLSTATE 42501) now also caught via `exception when insufficient_privilege or raise_exception then`.
- RLS semantics corrected: `access_keys`/`devices`/`usage_logs` are grant-holding but policy-denied (admin-only policies) for non-admins, so they must yield zero rows rather than an error; `app_sessions`/`admin_roles` have zero grants for client roles and must raise permission denied.

These corrections are not yet sufficient to make 01–04 execute end-to-end on this host; they will execute in the Supabase SQL Editor / psql as documented in `PHASE_1_7_VALIDATION_PLAN.md`.

---

## 5. Phase 5 (SQLite → Postgres dry-run) — VERIFIED

Tool: `python3 tools/migrate_sqlite_to_supabase.py` (read-only `mode=ro`).

Source `tools/app.db` SHA-256: `c7f356cb5a74da10e40c9977df7a5d4e141e39daf05abc96752c37e42c475f67` (unchanged before/after).

Counts:

| Table | SQLite | Exported to Postgres |
|---|---|---|
| users | 1 | profiles: 1 |
| keys | 1 | access_keys: 1 (SHA-256 hash + 4-char hint only) |
| devices | 0 | devices: 0 (confirmed: DB genuinely has no device rows) |
| usage_logs | 30 | usage_logs: 30 |
| settings | 11 | app_settings: 5 (public only; secret keys skipped) |
| admin_sessions | 0 | skipped (replaced by Supabase Auth) |
| app_sessions | 0 | skipped (legacy tokens) |
| security_events | 2 | security_events: 2 |

- Relationships OK (no orphan device/key references).
- Exported SQL contains 0 plaintext keys, password hashes or tokens (verified).
- Source DB untouched.

---

## 6. Local Python backend E2E (on a COPY of `tools/app.db`; source DB untouched)

Server started with `APP_DB_PATH=<copy>`, `BYPASS_AUTH=0`:

| Check | Result |
|---|---|
| `GET /api/app-config` | 200 |
| `POST /api/check-key-status` with invalid key | 400 `invalid_key` |
| `POST /api/check-key-status` with valid key `8TE0-R8PK-RP1M` + fingerprint | 200 + `Set-Cookie: rl_app_session=...` (HttpOnly) |
| `POST /api/key-status` with session cookie | 200 `valid:true` |
| `POST /api/logout-device` with session cookie | 200 `{"ok":true}` |
| `GET /api/telegram` | 204 no-op (never contacts the old operator) |
| `POST /api/ig-image-proxy` with non-image URL | JSON error, no upstream fetch |
| Admin secret path (`/e2e-admin`) | 200 |
| Unknown `/api/*` route | 404 |

`tools/app.db` SHA-256 unchanged after all tests.

---

## 7. Untested on this host (external boundaries)

- Live Supabase project (PostgREST anon vs service_role, Edge Functions runtime, `supabase` CLI deploy).
- Deno runtime execution/type-check of the Edge Functions (`deno` binary unavailable; syntax-only strip check passed for all 4 TS files).
- Cloudflare Pages/Workers deploy and browser behavior.
- Concurrency recipes (C2/C3, concurrent device binding) — require live PostgreSQL with multiple connections; PGlite single-connection cannot run them.

## 8. Summary

- Migrations: 8/8 OK on real PostgreSQL (via PGlite).
- RLS/force + SECURITY DEFINER/search_path invariants: verified.
- Regression suite: 00 OK; 01–04 documented as not executable on this host (harness issues corrected in test-only files, but full execution requires Supabase SQL Editor/psql).
- Phase 5 dry-run: verified, source untouched.
- Local Python rollback system: smoke tests pass on a copy DB.
