# Project memory

## Product intent & audience

- Web app served as a static site from `public/` (no build step required).
- Access is gated by a key-based login: users enter a key to enter the app; sessions and a server worker handle auth/session logic.
- Earlier issue (fixed): entering a valid key did not grant app access; a fix was applied and pending live verification via deployment.

## Brand personality & voice

- Not yet inferred.

## Visual design & UX direction

- Not yet inferred.

## Decisions, constraints & rationale

- Deployment runs `npm install`/build from project root, so `package.json` must exist at `/home/project/package.json`.
- `package.json` was accidentally deleted; it was reconstructed (build kept simple since no build step is needed — site serves directly from `public/`).
- Auth-related files (login, session, server worker) exist and were verified after the fix.
- Keep authentication requirements referenced only; never store actual keys, tokens, or credentials — including demo/temporary values.

## Open questions & assumptions

- Assumption: deployment succeeds after `package.json` restoration; user asked to retry deployment.
- Unverified: whether the earlier key-login fix works in the live deployment (user should test with a key post-deploy).
- Unknown: project's product domain, branding, stack details beyond static serving from `public/`.