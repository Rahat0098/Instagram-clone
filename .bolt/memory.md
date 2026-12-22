# Project memory

## Product intent & audience

- Deployable mobile-style social analytics app (feed, profile, reels insights, analytics screens) with its own branding — not Instagram's.
- Supabase is the sole backend: users, access keys, device bindings, login logs, admin sessions, and settings all persist there (user confirmed full migration to Supabase).
- Admin Panel (accessible at `/inside-rahat-admin`) used by owner to manage Users, Access Keys, and API & Settings.
- Audience: owner/admin plus end users who log in with access keys (device-bound login model).

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Mobile-style UI with feed, profile, reels insights, and analytics screens; web login page gated by access keys.
- Admin Panel sections: Users (Add User flow), Access Keys (status, device limit, expiry, device binding, Reset Devices, User assignment dropdown on create/edit), API & Settings (Scraper API Base/Key/Device ID, api_mode).

## Decisions, constraints & rationale

- Access control: users log in with access keys validated server-side against Supabase; keys can be device-limited and bound to a device ID; Reset Devices required to move a key to another device.
- Fixed bug: keys were created "Unassigned" because the Admin Panel sent the Supabase user ID (UUID) as a number. Fix: pass UUID correctly and verify user server-side. Pre-existing keys must be manually edited to assign a User; new keys should have User selected before Create.
- Full Supabase persistence: users, keys, device bindings, login logs, admin sessions, and settings all stored in Supabase — no local-only data.
- Supabase connection is server-side; credentials are never entered in the Admin Panel.
- Scraper API settings are for an external scraper service only; `api_mode` is `mock`, so live analytics data won't appear until a real scraper API is connected.
- Past key-validation failures stemmed from stale published builds or device binding, not the database — after fixes, Publish → Republish is required.
- No secrets in this file: never store access keys, device IDs, tokens, or Supabase keys — reference only that they exist in Supabase/secure storage.

## Open questions & assumptions

- Unknown: final brand name, target users, real scraper API provider.
- Assumption: published frontend may lag current code (republish needed after backend changes).
- Awaiting confirmation whether real Instagram scraper API integration is planned and via which service.