# ReelLens Gateway — Phase 1.7 Live Validation Plan

**তারিখ:** 2026-12-23  
**স্ট্যাটাস:** ⏸ **External boundary — এই হোস্টে কোনো live PostgreSQL/Supabase প্রজেক্ট নেই; কোনো টেস্ট execute হয়নি।**  
এই ডকুমেন্টে ডিসপোজেবল Supabase Free প্রজেক্টে চালানোর **exact commands** ও **expected results** দেওয়া আছে। ফলাফল সংগ্রহ করে `SQL_TEST_RESULTS.md`-এ যোগ করার আগে কোনো অংশকে "verified" বলা যাবে না।

---

## ১. প্রস্তুতি (ব্যবহারকারীর অ্যাকাউন্ট প্রয়োজন)

```bash
# ১. Supabase Free-এ একটি DISPOSABLE প্রজেক্ট তৈরি করুন (প্রোডাকশন নয়)।
# ২. CLI ইনস্টল ও লগইন:
npm i -g supabase
supabase login

# ৩. ডিসপোজেবল প্রজেক্টের সাথে লিংক:
supabase link --project-ref <DISPOSABLE_REF>

# ৪. সমস্ত migration ক্রমে apply (historical 0001..0005 + corrective 010000):
supabase db push
# অথবা DB connection string দিয়ে সরাসরি:
psql "$DISPOSABLE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/migrations/20261223000050_preflight_admin_roles.sql \
  -f supabase/migrations/20261223000100_extensions_and_helpers.sql \
  -f supabase/migrations/20261223000200_tables.sql \
  -f supabase/migrations/20261223000300_rls.sql \
  -f supabase/migrations/20261223000400_rpc_license.sql \
  -f supabase/migrations/20261223000500_rpc_admin_and_bootstrap.sql \
  -f supabase/migrations/20261223010000_phase_1_6_security_fixes.sql
```

> `supabase/tests/00_test_helpers.sql` **শুধু টেস্ট DB-তে** লোড করুন; প্রোডাকশনে কখনো deploy করবেন না।

---

## ২. Deterministic regression suite (একক সেশন, `postgres` role)

```bash
psql "$DISPOSABLE_DB_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/00_test_helpers.sql \
  -f supabase/tests/01_rls_and_authorization.sql \
  -f supabase/tests/02_license_validation.sql \
  -f supabase/tests/03_session_revocation_and_triggers.sql \
  -f supabase/tests/04_phase_1_6_regression.sql
```

**Expected:** কোনো `TEST FAILED` / SQLSTATE `P0001` নয়; প্রতিটি ফাইল `ROLLBACK` করে ফেলে।  
`04` যাচাই করে: C1, C2 (sequential), H1, H2, H3, H4, H5, H6, M1, L1, L2।

---

## ৩. Multi-connection concurrency recipes (C2 / C3)

একই টেস্ট DB-তে **দুইটি আলাদা `psql` টার্মিনাল** খুলুন।

### ৩.১ C2 — concurrent `bootstrap_first_admin()`
`admin_roles` খালি থাকতে হবে (টেস্ট DB-তে আগে truncate করে নিন):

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

**Expected (fix-এর পর):** এক সেশন সফল (`superadmin`), অন্যটি `admin_roles is already initialized` (`42501`)।  
`select count(*) from public.admin_roles;` → **1**।

### ৩.২ C3 — concurrent rate limiter (30 parallel workers)
```bash
for i in $(seq 1 30); do
  psql "$DISPOSABLE_DB_URL" -Atc \
    "select public.check_rate_limit('PROBE', '198.51.100.99'::inet, '', 10, 600);" &
done
wait
```
```sql
select
  count(*) filter (where kind = 'PROBE') as total_attempts,
  count(*) filter (where kind = 'PROBE_BLOCKED') as blocked_events
from public.security_events
where ip = '198.51.100.99'::inet;
```
**Expected:** `total_attempts = 30`, `blocked_events = 20`, অনুমোদিত (`true`) সংখ্যা **exact 10**।

### ৩.৩ Concurrent device binding (`max_devices = 1`)
```sql
-- fixture as postgres
insert into public.profiles(name) values ('Conc Owner');
insert into public.access_keys(key_hash, key_hint, user_id, status, max_devices)
values (public.hash_license_key('CONC-KEY0-0001'), '0001',
        (select id from public.profiles where name='Conc Owner'), 'active', 1);

-- Session A
begin;
select public.validate_and_bind_key('CONC-KEY0-0001','DX-11111111','','192.0.2.1'::inet);
-- COMMIT করবেন না

-- Session B
begin;
select public.validate_and_bind_key('CONC-KEY0-0001','DX-22222222','','192.0.2.2'::inet);
```
**Expected:** A `valid=true`; B `device_limit` (403)।

---

## ৪. PostgREST / Edge-role verification (anon key vs service_role)

```bash
curl -s -o /dev/null -w "%{http_code}\n" \
  "$DISPOSABLE_URL/rest/v1/rpc/validate_and_bind_key" \
  -H "apikey: $DISPOSABLE_ANON_KEY" \
  -H "Content-Type: application/json" \
  -d '{"p_raw_key":"ABCD-EFGH-1234","p_fingerprint":"DX-AAAA1111"}'
```
**Expected:** `401` / `404` / `403` (কখনো `200` নয়)।

```sql
-- SQL Editor-এ (role = postgres):
select proname, prosecdef, proconfig
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public' and p.prosecdef
 order by proname;
```
**Expected:** প্রতিটি `SECURITY DEFINER` ফাংশনের `proconfig`-এ `search_path=` আছে; `00_test_helpers.sql` ফাংশনগুলো **নেই**।

---

## ৫. H5 plaintext-key scan (Edge Function চালানোর পর)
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
**Expected:** সব `0`।

---

## ৬. অবস্থা / সীমাবদ্ধতা

- এই হোস্টে `psql`, `postgres`, `initdb`, `docker`, `supabase` CLI এবং কোনো `SUPABASE_*`/`DATABASE_URL` env নেই → **উপরের কোনো কমান্ড এখানে চালানো সম্ভব হয়নি**।
- ফলে Phase 1.6-এর সব ফিক্স **static review-ভিত্তিক**; runtime/concurrency **UNVERIFIED**।
- ডিসপোজেবল প্রজেক্টে চালিয়ে ফলাফল দিলে সেটি `SQL_TEST_RESULTS.md` ও `MIGRATION_MASTER_REPORT.md`-এ লিপিবদ্ধ করা হবে; তারপরই প্রোডাকশন প্রজেক্টে আগানো যাবে।
