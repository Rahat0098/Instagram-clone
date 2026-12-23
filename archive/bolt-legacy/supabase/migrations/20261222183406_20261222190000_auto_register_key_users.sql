/*
# Automatically register users from first key login

1. Purpose
- A person becomes a Supabase-backed user automatically after their first successful access-key login.
- The first key that created the account remains linked to that user, while the existing key-to-user relationship continues to support admin assignment.
- The user's latest IP address is stored on the user record, and every device ID/IP remains in `key_devices` and `usage_logs`.

2. Modified table: `reel_users`
- `account_key_id` (uuid, nullable, unique when present): the access key that first created this user account.
- `last_ip` (text, not null): the most recent IP address recorded for the user's successful key activity.
- Existing contact fields, status, timestamps, and user IDs are preserved.

3. Relationships and integrity
- `account_key_id` references `access_keys.id` and becomes null if that key is deleted.
- A partial unique index prevents the same access key from creating more than one automatic user account.
- Existing manually created users and existing key assignments remain unchanged.

4. Security and access
- Existing RLS remains enabled on `reel_users`.
- Existing service-role-only policies and grants continue to protect this private data.
- No browser role receives direct table access; the Edge Function remains the only data path.

5. Important notes
- This migration is additive and does not delete or rename existing data.
- Device fingerprints and all historical IPs remain in `key_devices` and `usage_logs`; `last_ip` is the convenient current value shown on the user record.
*/

ALTER TABLE public.reel_users
  ADD COLUMN IF NOT EXISTS account_key_id uuid REFERENCES public.access_keys(id) ON DELETE SET NULL;

ALTER TABLE public.reel_users
  ADD COLUMN IF NOT EXISTS last_ip text NOT NULL DEFAULT '';

CREATE UNIQUE INDEX IF NOT EXISTS reel_users_account_key_idx
  ON public.reel_users (account_key_id)
  WHERE account_key_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.reel_users TO service_role;
