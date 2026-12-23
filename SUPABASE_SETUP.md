# ReelLens Gateway — Supabase Phase 1 Setup

এই গাইড শুধু **Phase 1 (SQL schema, RLS, RPC, tests)**-এর জন্য। এখনো কোনো বিদ্যমান Python backend, frontend বা `tools/app.db` বদলানো হয়নি, কোনো মাইগ্রেশন execute করা হয়নি এবং কোনো deploy করা হয়নি।

---

## ১. প্রয়োজনীয়তা

- একটি **নতুন / খালি Supabase প্রজেক্ট** (PostgreSQL 15+, `pgcrypto`, Supabase Auth, Edge Functions)।
- `supabase` CLI বা Supabase SQL Editor (migration SQL চালানোর জন্য)।
- **`SUPABASE_SERVICE_ROLE_KEY` শুধু Edge Function / সার্ভার-সাইড runtime-এ** রাখবে। ফ্রন্টএন্ড, `VITE_*` / `NEXT_PUBLIC_*` env variable, Git, বা Cloudflare Pages build setting-এ কখনোই নয়।
- ফ্রন্টএন্ডে শুধু `SUPABASE_URL` এবং `SUPABASE_ANON_KEY` (public) থাকবে।

---

## ২. Migration আপ্লাই করার ক্রম

একটি **ডিসপোজেবল টেস্ট প্রজেক্টে** আগে চালিয়ে সব টেস্ট পাস করান, তারপর নতুন প্রোডাকশন প্রজেক্টে চালান:

```bash
# supabase CLI ব্যবহার করলে (prerequisite: supabase login && supabase link)
supabase db push
# অথবা SQL Editor-এ নিচের ফাইলগুলো ক্রম অনুযায়ী চালান:
```

| ক্রম | ফাইল | উদ্দেশ্য |
|---|---|---|
| 1 | `supabase/migrations/20261223000100_extensions_and_helpers.sql` | `pgcrypto`, license-key normalize/hash helpers, admin role helpers, guard + revocation trigger functions |
| 2 | `supabase/migrations/20261223000200_tables.sql` | ৮ টি টেবিল, FK/constraints, indexes, updated_at/session-revocation triggers |
| 3 | `supabase/migrations/20261223000300_rls.sql` | সব টেবিলে RLS + FORCE RLS, least-privilege grants |
| 4 | `supabase/migrations/20261223000400_rpc_license.sql` | Atomic `validate_and_bind_key`, `check_key_status`, `logout_device`, `resolve_app_session`, distributed rate limiter (service_role only) |
| 5 | `supabase/migrations/20261223000500_rpc_admin_and_bootstrap.sql` | One-time first-admin bootstrap, superadmin delegation, hashed key creation, device reset, admin overview |

> **সতর্কতা:** এই মাইগ্রেশনে কোনো ডিফল্ট সিক্রেট নেই। প্রথম রানে কোনো default key, default admin password বা admin path তৈরি হয় না।

---

## ৩. প্রথম Admin অ্যাকাউন্ট সেটআপ (কোনো হার্ডকোডেড ক্রেডেনশিয়াল নেই)

1. Supabase Dashboard → **Authentication → Users → Add user** দিয়ে admin-এর Email + Password তৈরি করুন (পাশাপাশি **MFA** চালু করুন)। পাসওয়ার্ড কোথাও লিখে রাখবেন না / Git-এ দেবেন না।
2. SQL Editor-এ (role `postgres` বা `service_role`) **একবারই** চালান:

```sql
select public.bootstrap_first_admin('admin@your-domain.example');
```

- এটি `auth.users`-এ ওই ইমেইল খুঁজে `admin_roles`-এ `superadmin` হিসেবে যোগ করে।
- ইতিমধ্যে কোনো admin থাকলে ফাংশন ত্রুটি দিয়ে প্রত্যাখ্যান করে (`admin_roles is already initialized`); আরও admin বানাতে নিচের ধাপ ৩-এর শেষ অংশ ব্যবহার করুন।
- এই ফাংশন `anon`/`authenticated`-এ grant করা নেই; ব্রাউজার থেকে কল করা যাবে না।

3. পরবর্তী admins (শুধু existing `superadmin` হতে পারে):

```sql
select public.grant_admin_role('<target-auth-user-uuid>', 'admin');
select public.revoke_admin_role('<target-auth-user-uuid>');
```

- সাধারণ `admin` নিজেকে বা অন্যকে `superadmin` বানাতে পারে না; `admin_roles` টেবিলে সরাসরি INSERT/UPDATE/DELETE `guard_admin_roles_write()` trigger + RLS + grant দ্বারা ব্লক করা।
- নিজের রোল নিজে পরিবর্তন করা ব্লক করা (লক-আউট এড়াতে)।

---

## ৪. Secrets (Edge Function Runtime-এ only)

| Secret | কোথায় | কাজ |
|---|---|---|
| `SUPABASE_URL`, `SUPABASE_ANON_KEY` | Frontend (public) | Supabase JS client |
| `SUPABASE_SERVICE_ROLE_KEY` | **Edge Function runtime only** | রিস্ট্রিক্টেড RPC কল (anon থেকে ব্লক) |
| `SCRAP_API_KEY`, `SCRAP_API_BASE`, `SCRAP_DEVICE_FP` | **Supabase Vault / Edge secrets** | আপনার নিজস্ব upstream scraper key; `app_settings`-এ `is_secret=false` হিসেবে রাখা যাবে না |
| `ALLOWED_ORIGIN` | Edge Function | Origin/CSRF check |
| `COOKIE_SECURE=1` | Edge Function | HTTPS-এ HttpOnly; SameSite=Strict; Secure cookie |

> `validate_and_bind_key`-এ `p_ip` অবশ্যই trusted proxy (Cloudflare/SafeLine) থেকে আসা client IP দিয়ে পাঠাতে হবে; `NULL` পাঠালে IP-ভিত্তিক rate limit গ্লোবাল কাউন্টারে পরিণত হবে। `p_ip` ক্লায়েন্টের নিজস্ব হেডার থেকে সরাসরি বিশ্বাস করবেন না।

`app_settings`-এ শুধু `brand_name`, `brand_tagline`, `telegram_support`, `logo_url`, `api_mode` রাখা হয় (`is_secret = false`)। `admin_set_setting()` অন্য যেকোনো key প্রত্যাখ্যান করে।

---

## ৫. SQL টেস্ট চালানো

**শুধু টেস্ট ডাটাবেসে** (প্রোডাকশনে নয়):

```bash
psql "$TEST_DATABASE_URL" -v ON_ERROR_STOP=1 \
  -f supabase/tests/00_test_helpers.sql \
  -f supabase/tests/01_rls_and_authorization.sql \
  -f supabase/tests/02_license_validation.sql \
  -f supabase/tests/03_session_revocation_and_triggers.sql
```

Supabase SQL Editor-এ একা একা চালালেও কাজ করে (`00` আগে একবার load করে নিন)। প্রতিটি টেস্ট ফাইল `BEGIN; ... ROLLBACK;`-এ আবদ্ধ, তাই কোনো fixture survivor থাকে না।

**কভারেজ:** unauthorized anon/non-admin access, admin authorization, privilege escalation, cross-user data access, secret setting isolation, valid/invalid/expired/revoked/paused key, disabled user, device limits, login rate limit, device unbind, key/user status change-এ session revocation, `max_devices` হ্রাস, `key_hash` immutability, `updated_at` triggers, hashed key creation, admin overview।

> `00_test_helpers.sql` **প্রোডাকশনে deploy করবেন না** — এতে `auth.users` fixture insert করার helper আছে।

---

## ৬. Phase 1-এর পরের ধাপ (এখনই করবেন না)

1. `tools/app.db` থেকে **একবারের** data migration: `users → profiles`, `keys → access_keys` (plaintext key hash করে, `admin_password_hash`/`session_secret` বাদ দিয়ে), `devices`, `usage_logs` (`key_value` বাদ), `settings` (শুধু public key), `security_events` (`subject`-এর plaintext key hash করে)।
2. Edge Functions (Deno): `/api/app-config`, `/api/check-key-status` → `validate_and_bind_key` → HttpOnly cookie, `/api/key-status`, `/api/logout-device`, `/api/app-logout`, `/api/instagram-scraper`, `/api/admin/*` — সব Origin-check + rate-limit + `assert_admin` সহ।
3. Frontend adapter: `login.js`, `auth-guard.js`, `admin.js`-এর fetch path বদলানো; `/app-session-seed.js` ও `localStorage`-এ plaintext key বাদ দেওয়া।
4. Cloudflare Pages `_headers`/`_redirects` + Worker WAF; পুরনো `tools/serve.py` বন্ধ করে key/password rotation।

---

## ৭. মনে রাখার বিষয়

- **এই Phase-এ কোনো migration execute করা হয়নি**; ফাইলগুলো শুধু তৈরি করা হয়েছে।
- কোনো real API key, admin password, JWT বা `service_role` key এই রিপোজিটরিতে লেখা নেই।
- গ্রাহক লগইন এখনও **License Key + Device Binding**; Supabase Auth শুধু admin-এর জন্য।
