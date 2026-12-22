# Project memory

## Product intent & audience

- Workspace is an analysis/reference project, not a deployable app: written reports (`docs`), Python CLI tools, demo data files, standalone HTML/CSS assets; no package.json.
- Docs describe specs for a mobile-style social analytics UI (feed, profile, reels insights, analytics screens).
- Docs specify that a rebuild must use its own name/branding, not Instagram's.
- Audience: not yet established.

## Brand personality & voice

- Not yet established.

## Visual design & UX direction

- Not yet established beyond specs' mobile-style analytics UI (feed, profile, reels insights, analytics screens).

## Decisions, constraints & rationale

- Deployment failed (ENOENT: no package.json) because the workspace has no app; declined to add dummy files just to pass deployment — offered to build the app from specs instead.
- `.bolt/prompt` is authoritative for explicit user knowledge and global instructions; not present/empty this turn.
- No authentication requirements identified; never store credentials here if introduced later.

## Open questions & assumptions

- Assumption: workspace is research/spec-only; the intended deployable app may live in another project.
- Awaiting user direction: build the app from specs vs. point to the correct project.
- Unknown: target users, backend/database choice, design direction.