# Archived Bolt Legacy Supabase Implementation

These files came from the `origin/main` Bolt agent commits (`ac5a6da..4cd0934`) and are **preserved here for reference only — not active**.

## Why they are archived
The active Cloudflare Pages frontend in `public/` (`public/supabase-adapter.js`, `public/_worker.js`, `public/admin.js`, `public/login.js`) requires the **hardened local ReelLens Supabase architecture** under `supabase/`:

- Separate `app-api` (opaque session cookie / `X-App-Session`) and `admin-api` (Supabase Auth JWT + `admin_roles` RBAC) Edge Functions under `supabase/functions/`.
- Hashed license keys (`key_hash` / `key_hint`), `profiles`, `devices`, `app_sessions`, `admin_roles`, `RLS` + `FORCE RLS`, and 25+ `SECURITY DEFINER` RPCs in `supabase/migrations/20261223*.sql`.

The Bolt legacy schema (`20261222*.sql`) and single-file `app-api/index.ts` use incompatible table schemas (`reel_users`, `id uuid`, plaintext `key_value`, `setting_key`/`setting_value`, custom `X-Admin-Token`, wildcard CORS `*`). Keeping both migration sets inside `supabase/migrations/` would break fresh `supabase db push`.

## Archived files
- `supabase/config.toml`
- `supabase/functions-deploy-state.json`
- `supabase/functions/app-api/index.ts`
- `supabase/migrations/20261222170308_create_reellens_access_control.sql`
- `supabase/migrations/20261222170325_tighten_reellens_access_policies.sql`
- `supabase/migrations/20261222183406_20261222190000_auto_register_key_users.sql`

> **Note:** The Bolt Vite frontend files (`tools/web_assets/`, `package.json`, `package-lock.json`, `vite.config.js`, `.bolt/memory.md`) remain in place on `main`.
