# ReelLens Gateway — Migration Master Report

**শুরু:** 2026-12-23  
**লক্ষ্য:** বর্তমান Python + SQLite (`tools/serve.py`, `tools/app_api.py`, `tools/app_db.py`, `tools/app.db`) থেকে **Supabase Free + Cloudflare Pages/Workers Free** প্রোডাকশন আর্কিটেকচারে সম্পূর্ণ স্থানান্তর — কোনো ক্রেডিট কার্ড বা পেইড হোস্টিং বাধ্যতামূলক নয়।

---

## ০. অপরিবর্তনীয় নীতিমালা (Standing Rules)

- `tools/app.db` কখনো মুছবেন না / ওভাররাইট করবেন না; ফাইনাল কাটওভার অনুমোদন ছাড়া বর্তমান Python backend চালু থাকবে।
- Historical migrations (`supabase/migrations/20261223000[1-5]*`) কখনো rewrite করবেন না — সংশোধন নতুন timestamped migration হিসেবে যোগ করা হবে।
- কোনো সিক্রেট, plaintext license key, admin password, `service_role` key বা upstream API key কোড/Git-এ লেখা হবে না।
- কোনো টেস্ট আসলে execute না করে "PASSED" দাবি করা হবে না।
- কাস্টমার অথেনটিকেশন **License Key + Device Binding**-ই থাকবে; Supabase Auth শুধু admin-এর জন্য।
- কোনো dangerous mock/fake backend response প্রোডাকশনে থাকবে না।

---

## ১. ফেজ চেকলিস্ট

| ফেজ | কাজ | স্ট্যাটাস | মন্তব্য |
|---|---|---|---|
| **Phase 1** | SQL schema, RLS, RPC, tests, docs | ✅ সম্পন্ন (static) | Live execute হয়নি |
| **Phase 1.5** | Deep security audit + SQL test plan | ✅ সম্পন্ন | `PHASE_1_5_SECURITY_AUDIT.md`, `SQL_TEST_RESULTS.md`; ৩ Critical, ৬ High |
| **Phase 1.6** | C1–C3, H1–H6 সংশোধনমূলক নতুন migration + regression tests | ✅ লেখা (static) | Live SQL execute হয়নি |
| **Phase 1.7** | Disposable Supabase Free-এ live validation | 🟡 **Partial on this host**: migrations 8/8 OK on real PostgreSQL (PGlite WASM); regression suite 00 OK, 01–04 not executable here | `PHASE_1_7_RESULTS.md` |
| **Phase 2** | Admin Auth (Supabase Auth + MFA + role delegation) | ✅ লেখা (static) | `20261223020000_phase2_admin_auth.sql` + `admin.js`/`supabase-auth.js`; live UNTESTED |
| **Phase 3** | Complete Backend Edge Functions + legacy endpoint policy | ✅ লেখা (static) | `app-api`, `admin-api`, `_shared`; Deno runtime UNTESTED |
| **Phase 4** | Frontend migration (SPA + login + admin UI) | ✅ লেখা (static) | `public/` আউটপুট; পুরনো `tools/` অক্ষত; browser UNTESTED |
| **Phase 5** | One-time SQLite → Postgres migration tool | ✅ লেখা + **dry-run সম্পন্ন** | Read-only; production import অনুমোদন সাপেক্ষে |
| **Phase 6** | Cloudflare Pages + Worker config + guide | ✅ লেখা (static) | `wrangler.toml`, `_headers`, `_redirects`, `_worker.js`, guide; deploy UNTESTED |
| **Phase 7** | Production security testing report | ✅ লেখা (static 8 checks PASSED) | Runtime checks স্পষ্টভাবে **UNTESTED**; `PRODUCTION_SECURITY_TEST_PLAN.md` |

---

## ২. ব্যাকআপ

- Phase 1.6 এর আগে snapshot: `/data/user/0/ai.antigem/files/usr/tmp/opencode/reellens-backups/20261223-phase16/` (`supabase/`, `tools/web_assets/`, `tools/app.db`, `app.db.sha256`)।
- `tools/app.db` কেবল read-only মোডে পড়া হবে (Phase 5)।

---

## ৩. External Boundaries (ব্যবহারকারীর অ্যাকাউন্ট/অনুমোদন প্রয়োজন)

| আইটেম | কারণ | অবস্থা |
|---|---|---|
| Supabase Free প্রজেক্ট তৈরি/লিংক | Browser/CLI login ও প্রজেক্ট credential প্রয়োজন | ⏸ অপেক্ষমাণ |
| Migrations + SQL tests live execute | PostgreSQL engine/CLI নেই | ⏸ অপেক্ষমাণ |
| First admin Auth user + `bootstrap_first_admin()` | Real account + email confirmation প্রয়োজন | ⏸ অপেক্ষমাণ |
| Edge Function Secrets (`SUPABASE_SERVICE_ROLE_KEY`, `SCRAP_API_KEY`, `SCRAP_API_BASE`, `SCRAP_DEVICE_FP`, `ALLOWED_ORIGIN`) | Real credentials; Git-এ নয় | ⏸ অপেক্ষমাণ |
| Cloudflare Pages/Workers deploy + `pages.dev` URL | Cloudflare.account login প্রয়োজন | ⏸ অপেক্ষমাণ |
| `tools/app.db` → Postgres ফাইনাল ডেটা মাইগ্রেশন | Destructive cutover; explicit approval প্রয়োজন | ⏸ অপেক্ষমাণ |
| পুরনো `tools/serve.py` বন্ধ করা | Final cutover verification পর্যন্ত চালু রাখতে হবে | ⏸ অপেক্ষমাণ |

---

## ৪. ফ্রি-প্ল্যান যাচাই (2026-12-23, official docs + current sources)

| সেবা | ফ্রি সীমা | ক্রেডিট কার্ড |
|---|---|---|
| Supabase Free | 500 MB DB, 2 active projects, 25 Edge Functions, Auth/Storage/RPC included; ৭ দিন নিষ্ক্রিয়তায় pause | সাধারণত প্রয়োজন নয় (fraud-check ভেদে পরিবর্তন হতে পারে) |
| Cloudflare Pages Free | 500 builds/month, `*.pages.dev` HTTPS, `_headers`/`_redirects` | প্রয়োজন নয় |
| Cloudflare Workers Free | 100,000 requests/day, 10 ms CPU, Rate Limiting binding Free-এ পাওয়া যায় | প্রয়োজন নয় |

> Chromium/Playwright Cloudflare Workers-এ চালানো যাবে না; কোনো পেইড browser service বাধ্যতামূলক করা হবে না।

---

## ৫. পরিবর্তিত / তৈরি ফাইলের লগ

(প্রতি ফেজ শেষে এখানে যোগ করা হবে।)

### Phase 1.6
- `supabase/migrations/20261223010000_phase_1_6_security_fixes.sql` (নতুন; historical files অক্ষত)
- `supabase/tests/04_phase_1_6_regression.sql` (নতুন)
- `supabase/tests/03_session_revocation_and_triggers.sql` (H6 টেস্ট অ্যাডাপ্টেশন — শুধু tests, migration নয়)

### Phase 2–4
- `supabase/migrations/20261223020000_phase2_admin_auth.sql`
- `supabase/functions/_shared/{mod.ts,supabase.ts}`, `app-api/index.ts`, `admin-api/index.ts`
- `public/` (React SPA + ব্র্যান্ডেড login/admin/auth-guard + `config.js`, `supabase-adapter.js`, `supabase-auth.js`, `_headers`, `_redirects`, `_worker.js`)

### Phase 5
- `tools/migrate_sqlite_to_supabase.py` (read-only `mode=ro`, hashed keys, idempotent SQL, redacted report, rollback instructions)
- Dry-run report/SQL (host tmp): `phase5-report-final.json`, `phase5-import-final.sql` — 1 user, 1 key hash, 30 logs, 2 events, 5 public settings; 0 plaintext secrets in exported SQL.

### Phase 1.7 (actual results)
- New corrective preflight: `supabase/migrations/20261223000050_preflight_admin_roles.sql` (root cause: `0001` SQL-language functions parse `public.admin_roles` before `0002` creates it).
- All 8 migrations applied OK on PostgreSQL 19 (PGlite WASM) with Supabase role/auth shims; RLS+FORCE on all 8 tables; 25 SECURITY DEFINER functions with pinned `search_path`.
- `supabase/tests/00_test_helpers.sql` updated (test-only `reellens_tester` role; `test_assert` still callable from app roles).
- Local Python backend smoke tests (on a DB copy) passed; `tools/app.db` SHA-256 unchanged.

### Phase 6–7
- `wrangler.toml`, `CLOUDFLARE_DEPLOYMENT_GUIDE.md`, `PRODUCTION_SECURITY_TEST_PLAN.md`
- Local static checks: JS 10/10, TS syntax 4/4, SQL balance 7/7, RPC refs 11/11, secret scan 60 files (একমাত্র placeholder guide text), `tools/app.db` SHA-256 অপরিবর্তিত।

---

## ৬. অমীমাংসিত ঝুঁকি / সীমাবদ্ধতা

- Client-generated `DX-XXXXXXXX` fingerprint স্পুফেবল (deterrent, hardware attestation নয়) — একই UI মডেল সংরক্ষিত।
- Rate limiting ডাটাবেস-ভিত্তিক atomic; Edge/Cloudflare স্তরে অতিরিক্ত WAF সুপারিশ করা হবে।
- Live PostgreSQL/Edge/Cloudflare যাচাই সম্পন্ন না হওয়া পর্যন্ত কোনো অংশ **production-verified** বলা যাবে না।
