# ReelLens Gateway — Database Migration Report (Phase 1)

**তারিখ:** 2026-12-23  
**স্ট্যাটাস:** Phase 1 ডেলিভারেবল তৈরি ✅ — **কোনো প্রোডাকশন মাইগ্রেশন execute করা হয়নি**, কোনো বিদ্যমান কোড বা `tools/app.db` পরিবর্তন করা হয়নি, কোনো deploy করা হয়নি, কোনো সিক্রেট বা `service_role` credential কোডে লেখা হয়নি।

---

## ১. যা যা ইনস্পেক্ট করা হয়েছে

| উৎস | যাচাইকৃত বিষয় |
|---|---|
| `tools/app.db` (live SQLite, read-only) | ৮ টি টেবিল (`users`, `keys`, `devices`, `usage_logs`, `settings`, `admin_sessions`, `app_sessions`, `security_events`) + ৬ টি index; কোনো FK-এ `ON DELETE` cascade SQLite-এ ডিফল্টভাবে চালু ছিল না (`PRAGMA foreign_keys=ON` connection-এ চালু, কিন্তু `app_sessions` FK-এর কোনো cascade নেই) |
| `tools/app_db.py` | `normalize_key`, `KEY_RE`, `FP_RE`, `validate_and_bind()`, `key_is_expired()`, `log_usage()`, `_token_hash()`, `create_app_session()`, `get_app_session()`, `revoke_app_sessions()`, `record_security_event()`, `count_security_events()` |
| `tools/app_api.py` | `CHECK_KEY_PER_10MIN_PER_IP=25`, `CHECK_KEY_PER_10MIN_PER_KEY=12`, `API_PER_MINUTE=240`, `KEY_STATUS_PER_MINUTE=90`, `ADMIN_LOGIN_PER_15MIN=8`; `MemoryLimiter`; `_rate_limit_db`; `/api/check-key-status` (bind + LOGIN + cookie), `/api/key-status` (read-only polling), `/api/logout-device`, `/api/admin/keys/<id>/reset-devices`, `admin_put_settings`, `admin_change_password` |

---

## ২. SQLite → PostgreSQL ম্যাপিং

| SQLite (`tools/app.db`) | PostgreSQL (`supabase/migrations/`) | মূল পরিবর্তন |
|---|---|---|
| `users` (INTEGER PK) | `public.profiles` (uuid PK, optional `auth_user_id`) | কাস্টমার লগইন এখনও Key+FP; `auth_user_id` শুধু ঐচ্ছিক self-read link |
| `keys.key_value` (plaintext) | `public.access_keys.key_hash` + `key_hint` | **শুধু SHA-256 hash + শেষ ৪ অক্ষর**; plaintext কখনো DB-তে নয়; `key_hash` immutable trigger |
| `devices` | `public.devices` | `UNIQUE(key_id, fingerprint)`, `last_ip inet` |
| `app_sessions.token` (SHA-256 hash) | `public.app_sessions.token_hash` | **composite FK `(key_id, fingerprint) → devices` ON DELETE CASCADE**; token hash-এর সাথে device binding বাধ্যতামূলক |
| — | `public.admin_roles` | shared admin password-এর বদলে Supabase Auth user → `admin`/`superadmin` role |
| `usage_logs.key_value` (plaintext) | `public.usage_logs.key_hint` | plaintext key বাদ; specifically `key_id` + ৪-অক্ষর hint |
| `security_events.subject` (plaintext key) | `public.security_events.subject` | key-scoped rate-limit-এ **key hash** ব্যবহার, plaintext নয়; `ip inet` |
| `settings` | `public.app_settings` | `is_secret` flag; `is_secret=true` সব client role থেকে RLS-এ লুকানো; upstream credentials Vault/Edge secrets-এ |
| `admin_sessions` | **মাইগ্রেট করা হয়নি** | Supabase Auth JWT/session + `admin_roles` দ্বারা প্রতিস্থাপিত (নিচের «অসঙ্গত আচরণ» অংশ দেখুন) |

**Atomic license validation:** `public.validate_and_bind_key()` একটিমাত্র `SELECT ... FOR UPDATE` করার মাধ্যমে key status, expiry, owner disabled, `max_devices` ও device bind এবং opaque session issuance atomic-এ করে। এতে concurrent লগইন দিয়ে device limit bypass করা যায় না (SQLite version-এto আলাদা reads/writes ছিল)।

**Session revocation triggers:**
- `access_keys.status <> 'active'` বা `expires_at <= now()` → সব `app_sessions` DELETE
- `profiles.status = 'disabled'` → ওই user-এর সব key-এর সেশন DELETE
- `devices` DELETE → composite FK CASCADE + explicit trigger
- `max_devices` কমালে → পুরনো সীমার বাইরের সেশন DELETE
- key reassign হলে নতুন owner disabled থাকলে সেশন DELETE

---

## ৩. নিরাপত্তা আর্কিটেকচার

| নীতি | বাস্তবায়ন |
|---|---|
| RLS | সব ৮ টি টেবিলে `ENABLE` + `FORCE ROW LEVEL SECURITY`; `anon`/`authenticated`-এ `app_sessions`, `admin_roles`, `security_events` (write) কোনো grant নেই |
| Admin authorization | `is_admin_role()` / `is_superadmin_role()` SECURITY DEFINER + `search_path = ''`, `auth.uid()` থেকে `admin_roles` চেক; কোনো client-controlled role claim বিশ্বাস করা হয় না |
| Privilege escalation prevention | `guard_admin_roles_write()` trigger + টেবিলে zero grants; `bootstrap_first_admin()` একবার-only `service_role`; `grant_admin_role()`/`revoke_admin_role()` superadmin-only; self-grant/self-revoke blocked |
| SECURITY DEFINER সীমাবদ্ধতা | শুধু প্রয়োজনীয় helper/RPC-এ; সবকটিতে `set search_path = ''`, fully-qualified নাম; `public`-এ EXECUTE revoke করে ন্যূনতম role-এ grant |
| Service_role Isolation | কাস্টমার-facing RPC (`validate_and_bind_key`, `check_key_status`, `logout_device`, `resolve_app_session`, rate limiter) **শুধু `service_role`-এ grant** → Edge Function ছাড়া ব্রাউজার থেকে সরাসরি কল অসম্ভব; `service_role` frontend/bundle/build-এ কখনোই নয় |
| Key hashing | `normalize_license_key()` + `extensions.digest(..., 'sha256')`; `key_hash` immutability; `usage_logs`/`security_events`-এ plaintext key নেই |
| Session security | opaque 256-bit random token, DB-তে শুধু SHA-256 hash, ৩০ দিন expiry, `ua_hash` binding, প্রতি রিকোয়েস্টে key/owner/device validity re-check (`resolve_app_session`) |
| Rate limiting | DB-backed atomic sliding window (`check_rate_limit`), per-IP/per-key-hash, `*_BLOCKED` event; in-memory limiter সরানো |

---

## ৪. মাইগ্রেশন অ্যাসাম্পশন ও SQLite-এর সাথে অসঙ্গত আচরণ

1. **Dedicated Supabase প্রজেক্ট:** `0003_rls.sql`-এ `revoke all on all tables in schema public from anon, authenticated;` চলে। অন্য অ্যাপের টেবিল একই `public` schema-তে থাকলে সেগুলোর grant-ও সরবে — তাই আলাদা প্রজেক্ট ব্যবহার করুন।
2. **`service_role` / `postgres` BYPASSRLS:** Supabase-এ `service_role`-এ `bypassrls` থাকে; FORCE RLS সত্ত্বেও Edge Function-এর RPC কল কাজ করে। যদি কোনো কাস্টম role-এ BYPASSRLS না থাকে, RPC-গুলো SECURITY DEFINER হওয়ায় কাজ করবে।
3. **`auth.users` dependency:** `profiles.auth_user_id`, `admin_roles.user_id` Supabase Auth-এর ওপর নির্ভরশীল। প্রথম admin বানানোর আগে Supabase Auth-এ user তৈরি থাকতে হবে (`SUPABASE_SETUP.md`)।
4. **`admin_sessions` মাইগ্রেট করা হয়নি:** SQLite-এর shared-password + `admin_sessions` মডেল Supabase Auth দিয়ে প্রতিস্থাপিত। ফলে admin logout/password-change API-এর আচরণ Phase 2-এ frontend/Edge-এ নতুন করে ম্যাপ করতে হবে।
5. **SQLite `AUTOINCREMENT` → `bigint generated always as identity`:** ID একই রাখা যাবে না; data migration-এ `users.id → profiles.id` (uuid) mapping table প্রয়োজন, FK রিম্যাপসহ।
6. **SQLite TEXT timestamp → `timestamptz`:** সব ISO-8601 `...Z` timestamp UTC হিসেবে import করতে হবে; `date_trunc('day', now() at time zone 'utc')` দিয়ে `requests_today` হিসাব করা হয়।
7. **SQLite TEXT IP → `inet`:** খালি string `''` → `NULL`, অবৈধ IP reject/clean করতে হবে।
8. **SQLite `ON DELETE SET NULL` / cascade:** SQLite-এ FK enforcement connection-নির্ভর ছিল; Postgres-এ সব FK বাধ্যতামূলক। `usage_logs.key_id` ও `user_id` `SET NULL`, `devices.key_id` `CASCADE`, `app_sessions` composite FK `CASCADE`।
9. **Plaintext key দুই জায়গায় ছিল:** `keys.key_value` ও `usage_logs.key_value`, এবং `security_events.subject`-এর key-scoped rate-limit-এ। Postgres schema-এ এগুলো বাদ দেওয়া হয়েছে;data migration-এ hash/hint দিয়ে REPLACE করতে হবে।
10. **Demo-key rotation:** `app_db.init_db()` স্টার্টআপে `DEV0/DEMO/TEST/...` key rotate করে; Postgres-এ এমন auto-rotation নেই — মাইগ্রেশনের সময় Demo-লুক key বাদ বা rotate করতে হবে।
11. **`api_mode` ও branding settings:** `app_settings`-এ শুধু public key অনুমোদিত; `scrap_api_base`, `scrap_api_key`, `scrap_device_fp` Vault/Edge secrets-এ সরাতে হবে (`admin_set_setting` এগুলো প্রত্যাখ্যান করে)।
12. **Client-generated device fingerprint (`DX-XXXXXXXX`):** একই UI/fingerprint মডেল রাখা হয়েছে; এটি deterrent, hardware attestation নয় (নিচে ঝুঁকি)।
13. **Postgres `gen_random_uuid()`:** `extensions.gen_random_uuid()` (pgcrypto) ব্যবহার করা হয়েছে; Supabase-এ extension `extensions` schema-তে ইনস্টল থাকতে হবে (`0001`)।

---

## ৫. তৈরি করা ফাইলসমূহ

```
supabase/migrations/20261223000100_extensions_and_helpers.sql
supabase/migrations/20261223000200_tables.sql
supabase/migrations/20261223000300_rls.sql
supabase/migrations/20261223000400_rpc_license.sql
supabase/migrations/20261223000500_rpc_admin_and_bootstrap.sql
supabase/tests/00_test_helpers.sql
supabase/tests/01_rls_and_authorization.sql
supabase/tests/02_license_validation.sql
supabase/tests/03_session_revocation_and_triggers.sql
SUPABASE_SETUP.md
DATABASE_MIGRATION_REPORT.md
```

---

## ৬. ভেরিফিকেশনের সীমাবদ্ধতা

এই হোস্টে `psql`, `postgres` বা `supabase` CLI ইনস্টল নেই (`command -v` যাচাই করা হয়েছে)। তাই SQL файলগুলো **live PostgreSQL-এ execute বা টেস্ট চালানো যায়নি**; এগুলো স্ট্যাটিকভাবে লেখা ও পর্যালোচিত। প্রথমে একটি ডিসপোজেবল Supabase প্রজেক্টে `supabase db push` + `supabase/tests/*.sql` চালিয়ে নিশ্চিত হতে হবে।

---

## ৭. অমীমাংসিত / পরবর্তীতে সমাধানযোগ্য নিরাপত্তা বিষয়

| বিষয় | বর্তমান অবস্থা | করণীয় |
|---|---|---|
| **Frontend plaintext key** | Phase 1 frontend স্পর্শ করা হয়নি; `serve.py`-এর `/app-session-seed.js` ও `localStorage.darksidex_auth_session`-এ plaintext key থাকে | Phase 3-এ সরিয়ে HttpOnly cookie + opaque session/JWT দেওয়া |
| **Client-generated device FP** | `DX-XXXXXXXX` UI/JS থেকে তৈরি, স্পুফেবল | ভবিষ্যতে signed device token / platform attestation; এখন deterrent হিসেবে রাখা |
| **`admin_sessions` → Auth** | Postgres-এ নেই; Supabase Auth-এ সরবে | Edge Function-এ `getUser()` + `admin_roles` + MFA বাধ্যতামূলক |
| **Upstream scraper credential** | `tools/app.db`-এ `scrap_api_key` plaintext; Postgres-এ Vault/Edge secrets-এ যাবে | Phase 2-এ Vault secret হিসেবে সেটআপ, কখনো `app_settings`-এ নয় |
| **Edge-layer rate limiting / WAF** | DB-backed login limiter আছে; `/api/*` overall 240/min/IP ও key-status 90/min/IP এখন Edge/Cloudflare-এ বসবে | Cloudflare Rate Limiting + Edge Function origin/CSRF check |
| **SQL test helpers** | `00_test_helpers.sql` শুধু টেস্ট DB-র জন্য | প্রোডাকশনে deploy করবেন না |
| **Data migration script** | এখনো তৈরি করা হয়নি (Phase 1-এ নিষিদ্ধ) | আলাদা, reviewed, one-time dry-run + verify script |
| **Captured bundle legacy calls** | `/api/telegram`, `/api/tg-get-key`, `/api/admin-logs` এখন locally blocked/mock | Supabase-এ স্পষ্ট reject/remove; কখনো operator-এ alert পাঠানো নয় |
| **RLS recursive policy risk** | `is_admin_role()` SECURITY DEFINER + `search_path=''` দিয়ে এড়ানো হয়েছে | ভবিষ্যতে policy বদলালে recursion/composition test again |

---

**সারাংশ:** Phase 1-এ লাইভ SQLite schema ও সমস্ত DB অপারেশন বিশ্লেষণ করে hashed-key, RLS-সুরক্ষিত, atomic device-binding ও session-revocation-সম্পন্ন PostgreSQL blueprint তৈরি করা হয়েছে। কাস্টমারের License Key + Device Binding মডেল অক্ষুণ্ণ রাখা হয়েছে; admin-এর জন্য আলাদা Supabase Auth + `admin_roles` ও one-time bootstrap রাখা হয়েছে; `service_role` ক্লায়েন্টে কখনোই পৌঁছাবে না।
