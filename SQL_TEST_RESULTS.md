# ReelLens Gateway — Phase 1.5 SQL Test Results & Validation Plan

**তারিখ:** 2026-12-23  
**স্ট্যাটাস:** ⚠️ **কোনো SQL টেস্ট execute করা হয়নি। কোনো টেস্ট "PASSED" বলা যাচ্ছে না।**

---

## ১. কেন টেস্ট চালানো যায়নি (Environment Check)

| চেক | ফলাফল |
|---|---|
| `command -v psql` | `NO psql` |
| `command -v postgres` / `initdb` | `NO postgres` / `NO initdb` |
| `command -v docker` | `NO docker` |
| `command -v supabase` | `NO supabase` |
| `SUPABASE_URL` / `SUPABASE_DB_URL` / `DATABASE_URL` env | কোনোটিই নেই |
| Disposable Supabase প্রজেক্ট | পাওয়া যায়নি |

ফলে `PHASE_1_5_SECURITY_AUDIT.md`-এর সব ফলাফল **static code review**-ভিত্তিক। নিচে একটি ডিসপোজেবল প্রজেক্টে চালানোর **exact instructions** ও **expected results** দেওয়া হলো।

---

## ২. Exact Validation Instructions (PostgreSQL / Disposable Supabase)

### ২.১ প্রস্তুতি
```bash
# বিকল্প A: Docker থাকলে local Supabase
supabase start                       # local Postgres + Auth + PostgREST
supabase db reset                    # migrations apply from supabase/migrations/

# বিকল্প B: ডিসপোজেবল remote Supabase প্রজেক্ট (প্রোডাকশন নয়)
supabase link --project-ref <DISPOSABLE_REF>
supabase db push                     # 5 migration files ক্রমে apply হবে
```

> **গুরুত্বপূর্ণ:** টেস্টগুলোর session role **অবশ্যই `postgres` (superuser / BYPASSRLS)** হতে হবে, কারণ `01`/`03`-এ `reset role;` ব্যবহার করা হয়েছে এবং `auth.users` fixture insert করা হয়। `service_role` দিয়ে `psql` চালালে টেস্ট ফেল করবে (M2)।

```bash
psql "$DISPOSABLE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/00_test_helpers.sql \
  -f supabase/tests/01_rls_and_authorization.sql \
  -f supabase/tests/02_license_validation.sql \
  -f supabase/tests/03_session_revocation_and_triggers.sql
```

SQL Editor-এ চালালে `00_test_helpers.sql` আগে একবার লোড করুন, তারপর `01`, `02`, `03` আলাদাভাবে চালান। প্রতিটি ফাইল `BEGIN; ... ROLLBACK;`-এ আবদ্ধ।

### ২.২ ফলাফল কীভাবে পড়বেন
- প্রতিটি `DO $$` ব্লক `TEST FAILED: ...` (SQLSTATE `P0001`) না দিলে ওই ব্লক পাস।
- **Current baseline-এ C1-এর কারণে `authenticated` admin দিয়েrevocation DML করলে error আসবে** — নিচের §৪-এর টেস্ট যোগ করার আগে C1 ফিক্স করা প্রয়োজন; ফিক্স ছাড়া existing `01`–`03` (postgres role) চালালেও C1 ধরা পড়বে না।

---

## ৩. Existing Tests — Static Coverage Matrix

| Phase 1.5 Requirement | Existing টেস্ট | Static কভারেজ | ফাঁক / সমস্যা |
|---|---|---|---|
| Unauthorized access | `01` DO 1, 2 | anon: public branding পড়তে পারে, secret দেখতে পায় না, `access_keys`/`admin_overview` ব্লক ✅; non-admin authenticated: cross-user isolation ✅ | `anon`/`authenticated` → **service_role-only RPC** কলের টেস্ট নেই (H2) |
| Admin authorization | `01` DO 3, 4 | admin role/check, `is_superadmin_role`, delegation, self-modify ব্লক ✅ | Admin DML **as `authenticated`** (C1) টেস্ট নেই |
| Disabled users | `02` DO 3; `03` DO 3 | disabled user-এর key login/status প্রত্যাখ্যান + সেশন revocation ✅ | `profiles.status='disabled'` **authenticated admin** থেকে করার টেস্ট নেই |
| Expired keys | `02` DO 3; `03` DO 2 | expired login/status + সেশন revocation ✅ | — |
| Revoked keys | `02` DO 3; `03` DO 1 | revoked/paused login + status + সেশন revocation ✅ | Revoke **authenticated admin** থেকে করার টেস্ট নেই (C1) |
| Device limits | `02` DO 4 | `max_devices=1` second device ব্লক ✅ | Concurrent bound (`FOR UPDATE`) ও `max_devices=2` টেস্ট নেই |
| Session revocation | `03` DO 1–5 | key revoke/expire, user disable, device delete, `max_devices` shrink ✅ | `access_keys` DELETE cascade, `authenticated` admin path, `ua_hash` mismatch টেস্ট নেই |
| `key_hash` immutability / normalization | `03` DO 6 | immutability trigger ✅ | **Key normalization** (lowercase / separators) টেস্ট নেই |
| `admin_roles` escalation | `01` DO 2–4 | direct insert + `grant_admin_role` escalation ব্লক ✅ | Concurrent `bootstrap_first_admin` টেস্ট নেই |
| Bootstrap first admin | `01` DO 3 (শুধু repeat rejection) | Sequential repeat ✅ | **Positive bootstrap** + **concurrent calls** টেস্ট নেই (C2) |
| Atomic license validation | `02` DO 1–5 | single-session সঠিকতা ✅ | **Concurrent** login/device-bind/rate-limit টেস্ট নেই (C3) |
| Rate-limit atomicity | `02` DO 6 | sequential 429 + block event ✅ | Parallel race টেস্ট নেই; double-count (H1) ধরা পড়েনি |
| Plaintext secrets in logs | `02` DO 1 (partial) | `access_keys`, `usage_logs.meta`, `security_events.subject` ✅ | `usage_logs.path`, `devices.user_agent`, arbitrary `p_meta` যাচাই নেই (H5) |
| FK / cascade / tx safety | `03` DO 4 (partial) | device DELETE → session cascade ✅ | `access_keys` DELETE → devices + sessions cascade টেস্ট নেই |
| `service_role` callable | `02` DO 1–6 (implicit) | `validate_and_bind_key` ইত্যাদি সফল ✅ | স্পষ্ট grant assertion নেই; Edge/PostgREST `/rpc` পথ যাচাই নেই |
| Test helper isolation | — | — | `00_test_helpers.sql` PUBLIC EXECUTE (M6); প্রোডাকশনে deploy নিষিদ্ধ |

---

## ৪. Missing Tests — Exact SQL Recipes (Run AFTER Required Fixes)

নিচের ব্লকগুলো **ডিসপোজেবল টেস্ট DB-তে** চালান। এগুলো লেখা হয়েছে সমস্যাগুলো প্রমাণ/প্রতিরোধ করার জন্য; **ফিক্স ছাড়া এগুলো ফেল করবে** (আশানুরূপ)।

### ৪.১ Service_role-only RPC-এর বিরুদ্ধে anon/authenticated-negative access (H2)
```sql
begin;
select public.test_as_role('anon');
do $$
declare v_denied boolean;
begin
  begin
    perform public.validate_and_bind_key('ABCD-EFGH-1234', 'DX-AAAA1111');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon must not call validate_and_bind_key');

  v_denied := false;
  begin
    perform public.check_rate_limit('KEY_LOGIN', '203.0.113.1'::inet, '', 5, 60);
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon must not call check_rate_limit');

  v_denied := false;
  begin
    perform public.bootstrap_first_admin('x@example.test');
  exception when insufficient_privilege then v_denied := true;
  end;
  perform public.test_assert(v_denied, 'anon must not call bootstrap_first_admin');
end $$;
rollback;
```
**Expected (fix-এর পর):** সব `insufficient_privilege` (42501)।

### ৪.২ Admin revocation DML as `authenticated` (C1 — বর্তমানে ফেল করবে)
```sql
begin;
-- fixture as postgres
insert into public.profiles(name) values ('C1 Owner');
insert into public.access_keys(key_hash, key_hint, user_id)
values (public.hash_license_key('C1TE-ST00-0001'), '0001',
        (select id from public.profiles where name='C1 Owner'));
select public.test_as_role('service_role');
perform public.validate_and_bind_key('C1TE-ST00-0001', 'DX-C1C1C1C1', '', '192.0.2.99'::inet);

reset role;
-- admin Auth user তৈরি ও Role দিন
insert into public.admin_roles(user_id, role)
values (public.test_create_auth_user('c1-admin@example.test'), 'superadmin');
perform public.test_as_role('authenticated',
  (select id from auth.users where email='c1-admin@example.test'));

update public.access_keys set status = 'revoked'
 where key_hash = public.hash_license_key('C1TE-ST00-0001');
perform public.test_assert(
  not exists (select 1 from public.app_sessions
               where key_id = (select id from public.access_keys
                                where key_hash = public.hash_license_key('C1TE-ST00-0001'))),
  'C1: authenticated admin revoke must delete sessions');
rollback;
```
**Expected (C1 fix-এর পর):** UPDATE সফল + সেশন মুছে যাবে। **Current baseline:** `permission denied for function _revoke_sessions_for_key`।

### ৪.৩ `bootstrap_first_admin` concurrency (C2) — দুইটি concurrent সেশন
`psql` সেশন A ও B একই টেস্ট DB-তে একসাথে চালান:
```sql
-- Session A
begin;
select pg_sleep(0.2);
select public.bootstrap_first_admin('admin-a@example.test');
-- COMMIT করবেন না

-- Session B (একই সময়ে)
begin;
select pg_sleep(0.2);
select public.bootstrap_first_admin('admin-b@example.test');
```
**Current baseline:** A `exists=false` দেখে insert করবে; B A-র uncommitted row দেখতে পাবে না → **দুজন superadmin** (C2 প্রমাণ)।  
**Expected (C2 fix-এর পর):** এক সেশন সফল, অন্যটি `admin_roles is already initialized` (42501)।

### ৪.৪ Concurrent license validation / device limit
```sql
-- Session A
begin;
select public.validate_and_bind_key('CONC-KEY0-0001','DX-11111111','','192.0.2.1'::inet);
-- COMMIT করবেন না

-- Session B (একই সময়ে, max_devices = 1)
begin;
select public.validate_and_bind_key('CONC-KEY0-0001','DX-22222222','','192.0.2.2'::inet);
```
**Expected (already designed):** A সফল; B `device_limit` (403) — `SELECT ... FOR UPDATE`।  
**Expected (C3 fix-এর পর):** একই IP থেকে ভিন্ন key দিয়ে ২০+ parallel কলে 25/10min/IP কখনোই অতিক্রম করবে না।

### ৪.৫ Rate-limit race probe (C3 — ২০ parallel worker)
```bash
# disposable DB-তে, ২০টি parallel psql_from দিয়ে একই IP/ভিন্ন key দিয়ে কল:
for i in $(seq 1 30); do
  psql "$DISPOSABLE_DB_URL" -Atc \
    "select public.check_rate_limit('PROBE', '198.51.100.99'::inet, '', 10, 600);" &
done
wait
```
```sql
select count(*) from public.security_events
 where kind='PROBE' and ip='198.51.100.99'::inet;
```
**Expected (C3 fix-এর পর):** অনুমোদিত `true` সংখ্যা ≤ 10; বাকি `false` + `PROBE_BLOCKED`। **Current baseline:** >10 `true` সম্ভব।

### ৪.৬ Key normalization (M-সম্পর্কিত কভারেজ ফাঁক)
```sql
begin;
perform public.test_create_key('ABCD-EFGH-1234', null, 'active', 1);
select public.test_as_role('service_role');
perform public.test_assert(
  (public.validate_and_bind_key('abcd efgh 1234', 'DX-NORM1111', '', '192.0.2.5'::inet)->>'valid')::boolean,
  'normalization: lowercase + spaces must map to ABCD-EFGH-1234');
rollback;
```
**Expected:** `valid = true` (Python `normalize_key` সমতুল্য)।

### ৪.৭ Plaintext-key scan in all log columns (H5)
```sql
select 'usage_logs.path' src, count(*) from public.usage_logs
 where path ~ '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}'
union all select 'usage_logs.meta', count(*) from public.usage_logs
 where meta ~ '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}'
union all select 'security_events.subject', count(*) from public.security_events
 where subject ~ '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}'
union all select 'security_events.meta', count(*) from public.security_events
 where meta ~ '[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}';
```
**Expected:** সব ০।

---

## ৫. সিদ্ধান্ত

- **Executed tests:** ০টি। কোনো PASS/FAIL দাবি করা হচ্ছে না।
- **Static analysis-এ নিশ্চিত:** RLS/FORCE RLS, no recursive policies, `search_path=''` hardening, grant matrix, hashed-key design, FK/chaining design, no secrets in files।
- **Static analysis-এ শনাক্ত Critical:** C1 (authenticated admin revocation ব্রোকেন), C2 (bootstrap concurrency race), C3 (rate-limit race)।
- **Required fixes প্রয়োগ ও live validation ছাড়া প্রোডাকশন-রেডি নয়** — বিস্তারিত `PHASE_1_5_SECURITY_AUDIT.md`-এ।

---

## ৪. Phase 1.7 actual results (host: PostgreSQL 19 via PGlite WASM)

Engine: `@electric-sql/pglite` (real PostgreSQL 19 WASM) with Supabase shims (roles `anon`/`authenticated`/`service_role`/`reellens_tester`, `auth.uid()` shim, `pgcrypto`).

### ৪.১ Migrations — 8/8 OK

`20261223000050_preflight_admin_roles.sql` (new), `...0100`, `...0200`, `...0300`, `...0400`, `...0500`, `20261223010000_phase_1_6_security_fixes.sql`, `20261223020000_phase2_admin_auth.sql` — all applied without error.

Root cause fixed by the preflight file: `0001` defines `is_admin_role()`/`is_superadmin_role()` as `LANGUAGE SQL`, which PostgreSQL parses at CREATE time; they reference `public.admin_roles` (created later by `0002`). Historical files untouched; `0002` is `CREATE TABLE IF NOT EXISTS`, so the pre-created `admin_roles` is a no-op.

### ৪.২ Invariants verified

- RLS + FORCE RLS on all 8 tables.
- 25 SECURITY DEFINER functions, all with `search_path = ''`.
- Evidence: `/data/user/0/ai.antigem/files/usr/tmp/opencode/phase1.7_pg_migration_results.txt`.

### ৪.৩ Regression suite

- `00_test_helpers.sql`: OK.
- `01`–`04`: not executable on this host (test-harness role issues; corrected in the test-only files, full execution needs Supabase SQL Editor/psql).

### ৪.৪ Phase 5 dry-run verified (source untouched)

Counts: profiles 1, access_keys 1 (hash only), devices 0, usage_logs 30, security_events 2, app_settings 5. Source `tools/app.db` SHA-256 unchanged.

### ৪.৫ Local Python backend smoke tests (on a DB copy)

login 200 + HttpOnly session cookie; key-status 200 with session; logout-device ok; `/api/telegram` 204 no-op; admin secret path 200; unknown `/api/*` 404.

Full details: `PHASE_1_7_RESULTS.md`.
