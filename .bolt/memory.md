# Project memory

## Product intent & audience

- Deployable mobile-style social analytics app (feed, profile, reels insights, analytics screens) with its own branding — not Instagram's.
- Supabase is the sole backend: users, access keys, device bindings, login logs, admin sessions, and settings all persist there.
- Admin Panel (accessible at `/inside-rahat-admin`) used by owner to manage Users, Access Keys, and API & Settings.
- Audience: owner/admin plus end users who log in with access keys.

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Mobile-style UI with feed, profile, reels insights, and analytics screens; web login page gated by access keys.
- Admin Panel Users table now shows columns for Access Key, Device ID, and IP Address per user; key copy button in user details.
- Access Keys section: status, device limit, expiry, device binding, Reset Devices; User assignment now largely automatic (see decisions).

## Decisions, constraints & rationale

- New key-first user flow (replaced manual user creation): admin only creates a key; first successful login with that key auto-registers a User in Supabase. User record keeps the used key, device ID(s), and IP address.
- Multiple devices/IPs per user are supported and all displayed; device IDs stored as separate device records so device limits still work.
- User display name defaults to key label, else last 4 characters of the key; editable later via Edit.
- Access control: keys validated server-side against Supabase; keys can be device-limited and bound to device ID; Reset Devices required to move a key to another device.
- Fixed past bug: keys created "Unassigned" because Admin Panel sent the Supabase user UUID as a number — pass UUID correctly and verify server-side. Mostly superseded by auto-registration flow.
- Full Supabase persistence; no local-only data. Connection is server-side; credentials never entered in Admin Panel.
- Scraper API settings are for an external scraper service; `api_mode` is `mock`, so live analytics won't appear until a real scraper API is connected.
- Key-validation failures historically stemmed from stale published builds or device binding — after backend fixes, Publish → Republish is required (backend changes need Edge Function deploy + republish).
- No secrets in this file: never store access keys, device IDs, tokens, IPs of real users, or Supabase keys.

## Open questions & assumptions

- Unknown: final brand name, target users, real scraper API provider.
- Assumption: published frontend may lag current code (republish needed after backend changes).
- Awaiting confirmation whether real Instagram scraper API integration is planned and via which service.
- Auto-registration flow assumes owners no longer need to pre-assign users to keys; confirm if manual pre-assignment should remain available.