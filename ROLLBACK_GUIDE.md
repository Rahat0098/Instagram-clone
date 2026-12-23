# ReelLens Gateway — Rollback Guide

**Rule:** the original Python + SQLite Gateway remains the rollback system until the user explicitly approves the final cutover (Phase 5 import + DNS/Cloudflare cutover).

---

## 1. Current state

- Source of truth until cutover approval: `tools/serve.py` + `tools/app_api.py` + `tools/app_db.py` + `tools/app.db`.
- `tools/app.db` is never modified by the Phase 5 tool (read-only `mode=ro`).
- Supabase/Cloudflare work so far is on disposable/prepared projects only; no production project was created or linked.

## 2. Pre-cutover rollback (if a Supabase import or deploy misbehaves)

1. Stop the local server (`pkill -f "tools/serve.py"`).
2. The SQLite backend keeps working immediately (nothing was changed).
3. If a disposable Supabase project was used: delete that project (Dashboard → Project → Delete) or run the TRUNCATE rollback from the Phase 5 report.
4. Do not touch `tools/app.db`.

## 3. Phase 5 import rollback (after an approved cutover)

The import SQL is idempotent (`ON CONFLICT DO NOTHING`). To remove imported data only (Supabase side):

```sql
BEGIN;
TRUNCATE public.app_sessions, public.devices, public.usage_logs,
         public.security_events, public.access_keys, public.profiles,
         public.app_settings CASCADE;
COMMIT;
```

`tools/app.db` is the untouched source of truth; re-import can be redone.

## 4. Local rollback commands

```bash
# stop local server
pkill -f "tools/serve.py"
# start again
python3 -u tools/serve.py 8000
```

## 5. Never do

- Never delete `tools/app.db`.
- Never run the Phase 5 import without explicit user approval.
- Never remove the Python backend as "cleanup" before cutover verification is approved.
