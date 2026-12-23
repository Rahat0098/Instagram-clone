# ReelLens Gateway — Phase 1.5 Deep Security Audit

**তারিখ:** 2026-12-23  
**স্কোপ:** ৫ টি migration SQL, ৪ টি SQL test, `SUPABASE_SETUP.md`, `DATABASE_MIGRATION_REPORT.md`  
**ধরন:** Read-only audit — **কোনো ফাইল পরিবর্তন করা হয়নি, কোনো silent fix করা হয়নি, কোনো প্রোডাকশন deploy করা হয়নি**।  
**Live DB validation:** ❌ সম্ভব হয়নি (এই হোস্টে `psql`, `postgres`, `initdb`, `docker`, `supabase` কোনোটিই ইনস্টল নেই; কোনো `SUPABASE_*`/`DATABASE_URL` env var নেই)। নিচের সব ফলাফল **static analysis**-ভিত্তিক; কোনো টেস্ট "passed" বলা হয়নি।

---

## ১. সারাংশ ও Production Readiness

| বিভাগ | ফলাফল |
|---|---|
| **Critical vulnerabilities** | **৩** (C1, C2, C3) |
| **High findings** | **৬** (H1–H6) |
| **Medium findings** | **৬** (M1–M6) |
| **Low / hardening** | **৩** (L1–L3) |
| **Live SQL/tests executed** | **০** (পরিবেশে PostgreSQL নেই) |
| **Production readiness** | ❌ **NOT READY** — Critical/HIGH ফিক্স + disposable Supabase-এ পূর্ণ টেস্ট রান ছাড়া প্রোডাকশনে যাওয়া যাবে না |

---

## ২. Critical Vulnerabilities

### C1 — Admin revocation triggers Linux/Postgres permission error under `authenticated` (Functional + Security showstopper)
**ফাইল:** `supabase/migrations/20261223000100_extensions_and_helpers.sql:150-245`, `20261223000200_tables.sql:171-181`, `20261223000300_rls.sql:117-122`

`enforce_key_session_revocation()`, `enforce_user_session_revocation()`, `enforce_device_session_revocation()` **SECURITY INVOKER** trigger functions। এগুলো:
1. `public._revoke_sessions_for_key()` কল করে — যার EXECUTE `revoke ... from public` করা হয়েছে (`0001:271`) এবং `authenticated`-এ grant নেই (`0001:279-284`);
2. `enforce_key_session_revocation()` সরাসরি `delete from public.app_sessions` করে (`0001:202`) — `app_sessions`-এ `authenticated`-এর কোনো privilege নেই (`0003:111`)।

**প্রভাব:** Supabase PostgREST দিয়ে একজন admin যখন `access_keys.status='revoked'`, `expires_at`, `max_devices`, `profiles.status='disabled'` বা `devices` DELETE করবেন, trigger-fire-এ `permission denied for function _revoke_sessions_for_key` / `permission denied for table app_sessions` দিয়ে **সমস্ত admin revocation ব্যর্থ হবে**। শুধু `service_role`/`postgres` কলেই কাজ করবে — আর Phase 1-এর টেস্টগুলো `reset role` (postgres) হিসেবে চলে বলে এই বাগ ধরা পড়েনি।

**প্রস্তাবিত ফিক্স (প্রয়োগ করা হয়নি):** ওই তিনটি revocation trigger function-কে `SECURITY DEFINER SET search_path = ''` (owner `postgres`) বানান; `_revoke_sessions_for_key`-এর EXECUTE `authenticated`-এ **দেবেন না** (দিলে admin সরাসরি যেকোনো key-এর সেশন মুছতে পারবে)। অথবা trigger-এর প্রয়োজনীয় সব স্টেটমেন্ট একটিমাত্র definer helper-এ রাখুন। **এবং** `01`/`03` টেস্টে `set local role authenticated` অবস্থায় admin DML যোগ করুন।

---

### C2 — `bootstrap_first_admin()` concurrent-call race (multiple superadmins)
**ফাইল:** `supabase/migrations/20261223000500_rpc_admin_and_bootstrap.sql:17-49`

```sql
if exists (select 1 from public.admin_roles) then raise ...; end if;
...
insert into public.admin_roles(user_id, role, granted_by) values (v_uid, 'superadmin', null);
```
Check-এর আগে কোনো lock নেই। দুইটি concurrent `service_role` কল (দুই আলাদা email) উভয়েই `exists = false` দেখে **দুজন superadmin** তৈরি করতে পারে (PK শুধু একই `user_id` আটকায়)। Sequential পুনরায় চালানো আটকানো আছে ✅, কিন্তু concurrency-তে one-time guarantee ভাঙে।

**প্রস্তাবিত ফিক্স:** `if exists` চেক-এর আগে `perform pg_advisory_xact_lock(hashtext('reellens_admin_bootstrap'));` (অথবা dedicated singleton lock row `SELECT ... FOR UPDATE`) + `isolation level serializable`। একই সাথে H6/M1-এর email-verification চেক যোগ করুন।

---

### C3 — Rate limiter is NOT atomic under concurrency (READ COMMITTED insert+count)
**ফাইল:** `supabase/migrations/20261223000400_rpc_license.sql:20-58`, `162-168`

`check_rate_limit()` প্রথমে `insert into security_events`, তারপর `select count(*)`। PostgreSQL READ COMMITTED-এ একই ট্রানজ্যাকশন-এ parallel insert-গুলো একে অপরের রো দেখতে পায় না → Nটি concurrent request সবাই `count <= p_max` দেখে pass করতে পারে। `validate_and_bind_key`-এর `SELECT ... FOR UPDATE` শুধু **একই key**-এর উপর serialize করে; **ভিন্ন key দিয়ে একই IP থেকে brute-force** (25/10min/IP) বা **একই key-এ ভিন্ন IP থেকে** (12/10min/key) bypass করা যায়।

**প্রস্তাবিত ফিক্স:** `check_rate_limit()`-এ count করার আগে per-bucket lock:
```sql
perform pg_advisory_xact_lock(
  hashtext(p_kind || ':' || coalesce(p_ip::text, '-') || ':' || coalesce(p_subject, ''))
);
```
অথবা `(kind, ip, subject, window_start)`-এর_upon counter row `INSERT ... ON CONFLICT DO UPDATE ... RETURNING count` + `FOR UPDATE`। এছাড়া Cloudflare/Edge-এ IP rate limiting রাখা বাঞ্ছনীয়।

---

## ৩. High Findings

### H1 — Failed logins are double-counted (rate limit effectively halved + audit inflation)
**ফাইল:** `20261223000400_rpc_license.sql:162` (প্রথম `KEY_LOGIN` insert via `check_rate_limit`) + `:199-200`, `:224-225` (দ্বিতীয় `KEY_LOGIN` insert)।

প্রতিটি ব্যর্থ লগইনে ২ টি `KEY_LOGIN` event তৈরি হয়। `check_rate_limit('KEY_LOGIN', p_ip, '', 25, 600)` সব `KEY_LOGIN` row গণনা করে (subject filter খালি) → বাস্তবে ~১২–১৩ ব্যর্থ চেষ্টায় 429 পড়ে, ২৫ নয়; `security_events` দ্বিগুণ ফুলে।

**ফিক্স:** failure path-এ `KEY_LOGIN` insert সরান (already recorded by `check_rate_limit`), অথবা audit-এর জন্য আলাদা `kind` (যেমন `KEY_LOGIN_FAILED`) ব্যবহার করুন যাতে counter প্রভাবিত না হয়।

### H2 — Privileged RPC access-control matrix is NOT covered by tests (Requirements 9 & 10)
`01`/`02`/`03` কোথাও `anon`/`authenticated` থেকে `validate_and_bind_key`, `check_key_status`, `logout_device`, `resolve_app_session`, `delete_app_session`, `check_rate_limit`, `prune_security_events`, `log_app_usage`, `bootstrap_first_admin` কল করার চেষ্টা করা হয়নি; `admin_create_access_key`, `admin_reset_key_devices`, `revoke_key_sessions` নন-Admin থেকে কল করার টেস্টও নেই। SQL-এ grant সঠিক দেখালেও **PostgREST `/rpc/*` আচরণ টেস্ট করা হয়নি**। `02`-এ `service_role` থেকে `validate_and_bind_key` কল আছে (positive coverage ✅), কিন্তু RLS+grant-এর পর স্পষ্ট assert নেই।

### H3 — `guard_admin_roles_write()` guard is inert inside SECURITY DEFINER writers
**ফাইল:** `0001:129-146`, `0005:42-45`, `81-87`, `111-115`

Bootstrap/grant/revoke ফাংশনগুলো `postgres`-এর মালিকানায় SECURITY DEFINER → trigger-এ `current_user = 'postgres'` → guard-এর `current_user in ('service_role','postgres','supabase_admin')` সবসময় সত্য; `app.admin_bootstrap` GUC-টি কার্যত নিরর্থক। কোনো ভবিষ্যৎ definer-function দুর্বলতা বা ভুল grant-এ guard কোনো সুরক্ষা দেবে না। এছাড়া `set_config('app.admin_bootstrap', ...)`-এর ওপর নির্ভরতা ভঙ্গুর (যদি কোনো দিন কোনো exposed RPC ক্লায়েন্টের পক্ষে GUC set করতে পারে)।

**ফিক্স:** guard-এ `session_user`/`current_setting('request.jwt.claim.role', true)` যাচাই করুন, বা GUC সরিয়ে শুধু নির্দিষ্ট definer ফাংশন থেকেই লেখা নিশ্চিত করুন (`pg_get_triggerfunc` / allowlist)।

### H4 — Admin can UPDATE/DELETE audit logs (`usage_logs`, `security_events`)
**ফাইল:** `0003:75`, `99-104`

`usage_logs`-এ admin-কে `INSERT, UPDATE, DELETE` দেওয়া হয়েছে; `security_events`-এ `SELECT` আছে কিন্তু কোনো impl-নির্ভর inline policy নেই — একজন admin নিজের `LOGIN`/`AUTH_FAILED`/`ADMIN_RESET_DEVICES` ট্রেস মুছে ফেলতে পারে। **ফিক্স:** এই দুই টেবিলে `authenticated`-এ শুধু `SELECT` grant রাখুন; সব লেখা `service_role`/definer RPC দিয়ে করান (append-only)।

### H5 — Free-text log fields can persist plaintext license keys from Edge Functions
**ফাইল:** `0002:89-111`, `0004:81-113`, `0004:246-247`

Schema-এ plaintext key কলাম নেই ✅, কিন্তু `usage_logs.path`, `usage_logs.meta`, `security_events.subject/meta` সম্পূর্ণ free-text। Phase 2-এ Edge Function যদি raw URL (`?key=ABCD-...`) বা request body `p_path`/`p_meta`-এ পাঠায়, তবে plaintext key লগে চলে যাবে। DB-তে কোনো normalize/reject check নেই।

**ফিক্স:** `log_app_usage()`/`check_rate_limit()`-এ `public.normalize_license_key()`-এর ১২-অক্ষর pattern বা `XXXX-XXXX-XXXX` regex থাকলে reject/sanitize করুন; Edge Function-এ কখনো raw URL/body লগ করবেন না।

### H6 — `resolve_app_session()` skips UA binding if caller omits `p_ua_hash`
**ফাইল:** `0004:381-411`

`if coalesce(p_ua_hash,'') <> '' and v_session.ua_hash <> '' and ...` → Edge Function যদি ভুল করে খালি `p_ua_hash` পাঠায়, `ua_hash` চেক এড়িয়ে যায়। **ফিক্স:** `p_ua_hash` বাধ্যতামূল্য করুন (non-null/64-hex check) অথবা cookie + `app_sessions.ua_hash` একইভাবে definer-এ compute করুন।

---

## ৪. Medium Findings

| ID | ফাইল / লাইন | বিবরণ | প্রস্তাবিত ফিক্স |
|---|---|---|---|
| **M1** | `0005:34-40` | `bootstrap_first_admin()` `auth.users.email_confirmed_at` বা `banned_until` যাচাই করে না → unconfirmed/banned অ্যাকাউন্ট superadmin হতে পারে | `email_confirmed_at is not null and (banned_until is null or banned_until <= now())` চেক |
| **M2** | `01:...` `reset role;`, `SUPABASE_SETUP.md:84-91` | টেস্টগুলো session role `postgres` মানে চলে (`reset role` + BYPASSRLS)। ডকুমেন্টে এটি উল্লেখ নেই; `service_role` দিয়ে `psql` চালালে টেস্ট ফেল করবে | `SUPABASE_SETUP.md`-এ স্পষ্ট করুন: টেস্ট session অবশ্যই `postgres` superuser হতে হবে |
| **M3** | `0003:117-122` | Trigger function-এর EXECUTE `PUBLIC` থেকে revoke করা; Postgres-এ EXECUTE সাধারণত CREATE TRIGGER-এ চেক হয়, runtime-এ নয় — তবে এটি নির্ভরশীল আচরণ | Trigger function-এর EXECUTE `authenticated`-এ grant করুন (নিরাপদ, কারণ runtime-এ টেবিল privilege/chaining এখনো চেক হয়) বা C1 ফিক্সের সাথে একসাথে স্পষ্ট করুন |
| **M4** | `0005:120-190` | `admin_create_access_key()` unique collision (23505) handle করে না → বিরল collision-এ RPC error | `exception when unique_violation then` retry loop |
| **M5** | `0004:332-334` | `check_key_status()` `key_hint`, `label`, `max_devices` ফেরত দেয় (svc_role caller) — minor info disclosure | Edge Function-এ শুধু UI-প্রয়োজনীয় ফিল্ড ফরোয়ার্ড করুন |
| **M6** | `00_test_helpers.sql` | `test_create_auth_user`, `test_as_role`, `test_create_key` default `PUBLIC EXECUTE` সহ তৈরি হয়; ভুল করে প্রোডাকশনে deploy হলে বিপজ্জনক | ফাইলের শীর্ষে guard (`do $$ begin if current_database() not like '%test%' ... end $$;`) বা আলাদা test schema |

## ৫. Low / Hardening

| ID | বিবরণ |
|---|---|
| **L1** | `0004:51-53` ও `:164-165` — IP rate-limit hit-এ দুইবার `KEY_LOGIN_BLOCKED` event তৈরি হয় (log noise) |
| **L2** | `check_rate_limit()`-এ `p_max`/`p_window_seconds`-এর upper bound নেই (শুধু `service_role` কল করে, তাই বর্তমানে নিরাপদ) |
| **L3** | `validate_and_bind_key()` plaintext `session_token` jsonb-এ ফেরত দেয়; Edge Function-এর লগে এটি যেন না পড়ে সেদিকে নজর রাখতে হবে (HttpOnly cookie-তে সরানোর আগে) |

---

## ৬. বিশদ যাচাই (Requirement-by-Requirement)

### 6.1 SQL functions, signatures, grants, ownership, SECURITY DEFINER
- **২৯ টি ফাংশন** যাচাই করা হয়েছে; সব `create or replace function public.*`, migration role (`postgres`) মালিকানায় তৈরি হবে। সব `SECURITY DEFINER` ফাংশনই `set search_path = ''` রাখছে ✅।
- **Grant matrix (static):**

| Role | Grant |
|---|---|
| `anon` | `normalize_license_key`, `hash_license_key`, `license_key_hint`, `is_admin_role`, `is_superadmin_role`, `assert_admin`; `app_settings` SELECT |
| `authenticated` | উপরের সব + `grant/revoke_admin_role`, `admin_create_access_key`, `admin_reset_key_devices`, `admin_set_setting`, `admin_overview`, `revoke_key_sessions`; CRUD on `profiles`, `access_keys`, `devices`, `usage_logs`, `app_settings`; SELECT on `security_events` |
| `service_role` | **সব privileged customer RPC**: `validate_and_bind_key`, `check_key_status`, `logout_device`, `resolve_app_session`, `delete_app_session`, `check_rate_limit`, `prune_security_events`, `log_app_usage`, `bootstrap_first_admin`; BYPASSRLS |
| `public` | সব definer/trigger function-এ EXECUTE revoke ✅ |

- **Service_role-only functions Edge Function থেকে callable?** হ্যাঁ — Supabase Edge Function-এ `SUPABASE_SERVICE_ROLE_KEY` দিয়ে PostgREST `/rpc/<fn>` কল করলে `current_user = service_role` হয় এবং grant+BYPASSRLS থাকায় কল সফল হবে (তবে **live verify করা হয়নি**; C1-এর মতো trigger-সম্পর্কিত রানটাইম ত্রুটি থাকতে পারে)।

### 6.2 FORCE RLS ও recursive policy
- সব ৮ টি টেবিলে `ENABLE` + `FORCE RLS` ✅ (`0003:10-26`)।
- `admin_roles`-এ **কোনো RLS policy নেই**; `is_admin_role()` / `is_superadmin_role()` SECURITY DEFINER হিসেবে `postgres` (BYPASSRLS) অধীনে `admin_roles` পড়ে → **কোনো recursion নেই** ✅। তবে এটি Supabase-এ `postgres`-এর BYPASSRLS-এর ওপর নির্ভরশীল (অ্যাসাম্পশন)।

### 6.3 `admin_roles` unauthorized modification
- `anon`/`authenticated`: টেবিলে zero grant (`0003:29,112`), zero policy + `guard_admin_roles_write()` trigger → তিন স্তরে ব্লক ✅ (স্ট্যাটিক)।
- সাধারণ `admin` → `grant_admin_role`/`revoke_admin_role`-এ `is_superadmin_role()` চেক + self-modify ব্লক ✅।
- **`service_role` সরাসরি `admin_roles` লিখতে পারে** (one-time bootstrap bypass) — Supabase-এর service_role ক্ষমতার অন্তর্নিহিত সীমা; এজন্য service_role শুধু Edge runtime-এ রাখা বাধ্যতামূলক।

### 6.4 `bootstrap_first_admin` concurrency / repeated execution
- Sequential repeat: `exists` চেক → প্রত্যাখ্যান ✅ (টেস্ট `01`-এ আছে)।
- Concurrent different-email calls: **C2 অনুযায়ী race** ❌; লাইভ টেস্ট করা হয়নি।

### 6.5 Atomic license validation under concurrency
- `SELECT ... FOR UPDATE` on `access_keys` (`0004:171-173`) → **একই key-এ concurrent login/device-bind serializes**, `max_devices` atomic ✅ (স্ট্যাটিক)।
- Rate-limit অংশ **C3 অনুযায়ী non-atomic** ❌; দুইটি concurrent সেশন দিয়ে যাচাই করারSQL রেসিপি `SQL_TEST_RESULTS.md`-এ দেওয়া আছে।

### 6.6 Device limits ও session revocation triggers
- `devices UNIQUE(key_id,fingerprint)`, `validate_and_bind_key`-এ count+insert key-lock-এর ভেতরে ✅; `max_devices` 1..100 CHECK ✅।
- `app_sessions` composite FK `(key_id,fingerprint) → devices ON DELETE CASCADE` ✅; status/expiry/user-disable/device-delete/`max_devices`-shrink triggers লজিকally সঠিক **কিন্তু C1-এর কারণে `authenticated` admin-এর পক্ষে চালাতে ব্যর্থ** ❌।

### 6.7 `key_hash` immutability ও key normalization
- `enforce_key_hash_immutable()` BEFORE UPDATE + `key_hash ~ '^[0-9a-f]{64}$'` ✅; rotate = নতুন key তৈরি (`admin_create_access_key`) ✅।
- `normalize_license_key()` Python `app_db.normalize_key()`-এর সমতুল্য (non-alnum সরায়, uppercase করে, ১২ অক্ষর হলে `XXXX-XXXX-XXXX`) ✅; `IMMUTABLE STRICT`, `search_path=''` ✅। **টেস্টে normalization case coverage নেই** (নিচে দেখুন)।

### 6.8 `search_path` manipulation
- সব definer function-এ `set search_path = ''`; `public.*`, `extensions.digest`, `auth.uid()` fully-qualified; `pg_catalog` implicit ও প্রথমে থাকে → **`search_path` hijack-এর কোনো পথ পাওয়া যায়নি** ✅ (স্ট্যাটিক)।
- `current_setting('app.admin_bootstrap', true)` custom GUC, search_path দ্বারা প্রভাবিত নয়; তবে H3-এর মতো দুর্বলতা আছে।

### 6.9 Privileged RPC inaccessible to anon/authenticated
- Grant matrix সঠিক ✅; কিন্তু **PostgREST `/rpc/*`-এর বিরুদ্ধে কোনো SQL টেস্ট নেই** (H2)।

### 6.10 FK, cascading deletes, transaction safety
- FK chain: `auth.users → profiles / admin_roles`; `profiles → access_keys (SET NULL) / usage_logs (SET NULL)`; `access_keys → devices (CASCADE) / usage_logs (SET NULL)`; `devices(key_id,fingerprint) → app_sessions (CASCADE)` ✅।
- `validate_and_bind_key`, `logout_device`, `bootstrap_first_admin` একটিমাত্র tx-এ কাজ করে; GUC `is_local=true` → rollback-safe ✅।
- **C1** ছাড়া runtime FK/trigger নিরাপত্তা অসম্পূর্ণ।

### 6.11 Rate-limit atomicity / race
- C3 (race) + H1 (double count) + L1 (duplicate blocked event) ✅ শনাক্ত।

### 6.12 Plaintext keys / admin passwords / upstream secrets in logs
- Migration/docs-এ plaintext key, admin password বা upstream secret **নেই** ✅; secret scan clean ✅।
- `access_keys.key_hash`, `usage_logs.key_hint`, `security_events.subject=key_hash` ✅; `admin_password_hash`/`session_secret` Postgres-এ আনা হয়নি ✅; `app_settings.is_secret` RLS-এ লুকানো + `admin_set_setting` whitelist ✅।
- **Residual:** H5 (free-text log fields), L3 (session_token in RPC response), এবং পুরনো `tools/app.db`-এ এখনো plaintext key আছে (এই Phase-এ স্পর্শ করা হয়নি; data migration-এ hash করে নিতে হবে)।

### 6.13 SQL tests — actual coverage vs missing edge cases
বিস্তারিত ম্যাট্রিক্স `SQL_TEST_RESULTS.md`-এ। সংক্ষেপে **অনুপস্থিত**: bootstrap success + concurrency, anon/authenticated → service_role-only RPC প্রত্যাখ্যান, admin DML as `authenticated` (C1 ধরার কথা ছিল), key normalization, concurrent device-limit/rate-limit, `access_keys` DELETE cascade, `ua_hash` mismatch, `admin_create_access_key` collision, audit-log tampering।

---

## ৭. Required Fixes (Order of Priority — এখনো প্রয়োগ করা হয়নি)

1. **C1** — ৩ টি revocation trigger function কে `SECURITY DEFINER SET search_path = ''` করুন; `_revoke_sessions_for_key` client-এ grant করবেন না; `authenticated` admin DML টেস্ট যোগ করুন।
2. **C2 + M1** — `bootstrap_first_admin`-এ `pg_advisory_xact_lock` + `email_confirmed_at`/`banned_until` চেক।
3. **C3** — `check_rate_limit`-এ per-bucket `pg_advisory_xact_lock` (বা counter-row `FOR UPDATE`)।
4. **H1 + L1** — ডুপ্লিকেট `KEY_LOGIN` / `KEY_LOGIN_BLOCKED` insert সরান।
5. **H2** — Grant/negative-access টেস্ট (anon/authenticated → সব privileged RPC; non-admin → admin RPC) + `service_role` positive assertions।
6. **H3** — `guard_admin_roles_write` কে definer-নিরাপদ করুন / GUC-নির্ভরতা সরান।
7. **H4** — `usage_logs`, `security_events`-এ `authenticated`-এর UPDATE/DELETE grant সরান।
8. **H5 + H6 + M2–M6 + L2–L3** — log sanitization, mandatory `p_ua_hash`, ডকুমেন্টে `postgres` session-role নোট, collision retry, test-helper guard।

**এরপরই** disposable Supabase প্রজেক্টে `supabase db push` + `SQL_TEST_RESULTS.md`-এর সব টেস্ট (including concurrency) চালিয়ে সব PASS নিশ্চিত করুন; তারপরেই প্রোডাকশন বিবেচনা।

---

## ৮. Production Readiness Assessment

| মানদণ্ড | স্ট্যাটাস |
|---|---|
| Schema / FK / indexes / constraints | ✅ সঠিক (static) |
| RLS + FORCE RLS + no recursion | ✅ সঠিক (static, `postgres` BYPASSRLS অ্যাসাম্পশন সহ) |
| Hashed keys, no secrets in files | ✅ সঠিক |
| `search_path` hardening | ✅ সঠিক |
| Admin DML revocation at runtime | ❌ **C1 — ব্রোকেন** |
| One-time bootstrap under concurrency | ❌ **C2 — race** |
| Distributed rate-limit atomicity | ❌ **C3 — race** + **H1 — double count** |
| Negative access-control tests | ❌ **H2 — অনুপস্থিত** |
| Live PostgreSQL validation | ❌ **কখনো চালানো হয়নি** |
| **Overall** | **❌ NOT PRODUCTION READY** |

> কোনো ফাইল পরিবর্তন করা হয়নি। অনুমোদনের পরেই উপরের ফিক্স ও লাইভ ভ্যালিডেশন পরের ধাপে করা যাবে।
