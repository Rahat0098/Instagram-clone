# Project memory

## Product intent & audience

- Project is a deployable mobile-style social analytics app (feed, profile, reels insights, analytics screens) with its own branding — not Instagram's.
- Backed by Supabase; has an Admin Panel (Access Keys, API & Settings) used by the owner to manage access and configuration.
- Audience: owner/admin plus end users who log in with access keys (device-bound login model).

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Mobile-style UI with feed, profile, reels insights, and analytics screens; includes a web login page gated by access keys.
- Admin Panel sections observed: Access Keys (status, device limit, expiry, device binding, Reset Devices action), API & Settings (Scraper API Base, Scraper API Key, Scraper Device ID, api_mode).

## Decisions, constraints & rationale

- Access control: users log in with access keys validated against Supabase; keys can be single-device (device limit) and bound to a device ID; resetting devices is required to move a key to another phone/browser.
- Supabase credentials are not entered in the Admin Panel — connection is server-side; users were told to leave those fields empty.
- Scraper API settings in Admin Panel are only for an external scraper service; `api_mode` currently `mock`, so live analytics data will not appear until a real scraper API is connected.
- Key-authentication issues were diagnosed as stale/published frontend build or device binding, not database problems.
- No secrets in this file: never store access keys, device IDs, tokens, or Supabase keys here — reference only that they exist in Supabase/secure storage.

## Open questions & assumptions

- Unknown: final brand name, target users, real scraper API provider.
- Assumption: live frontend deployment may lag the current code (cache/published build mismatch caused a key-validation failure).
- Awaiting confirmation whether real Instagram scraper API integration is planned and via which service.