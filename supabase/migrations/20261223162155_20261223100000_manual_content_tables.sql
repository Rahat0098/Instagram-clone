/*
# Manual content tables (scraper-free content source)

1. Purpose
- The app previously pulled all Instagram account/post/reel data from an upstream "scraper API"
  configured via SCRAP_* secrets. That dependency is being removed. The app will now read
  content from these tables, which the admin edits via the admin-api edge function.

2. New Tables
- `ig_accounts`: one row per Instagram account shown in the app.
  - `id` (uuid, pk), `username` (text, unique, not null), `full_name`, `bio`, `avatar_url`,
    `category`, `website`, `external_url` (display fields)
  - `posts_count`, `followers`, `following` (bigint stats)
  - `is_verified`, `is_discover` (booleans — verified badge; show in Discover feed)
  - `sort_order` (int), `created_at`, `updated_at` (timestamptz)
- `ig_media`: posts and reels that belong to an account.
  - `id` (uuid, pk), `account_id` (uuid, FK -> ig_accounts, ON DELETE CASCADE)
  - `kind` (text: 'post' | 'reel'), `code` (text shortcode), `caption`, `thumbnail_url`,
    `video_url` (text)
  - `likes`, `comments`, `shares`, `reposts`, `views` (bigint, default 0)
  - `taken_at` (timestamptz), `sort_order` (int), `created_at`, `updated_at` (timestamptz)

3. Security
- RLS enabled on both tables.
- SELECT: open to anon + authenticated — the customer app reads content through app-api
  (access-key session) and the data itself is intentionally shared content.
- Writes: NO direct anon/authenticated write policies — all admin writes go through the
  admin-api edge function using the service role (which bypasses RLS but still needs the
  table grants below). This matches the live deployment, where admin authorization happens
  inside the edge function (Supabase Auth JWT + admin_roles-style check in code).
- Grants: SELECT to anon + authenticated; INSERT/UPDATE/DELETE to service_role only.

4. Notes
- Self-contained: defines its own `ig_touch_updated_at()` trigger function because the live
  database does not have the `set_updated_at()` helper from the local migration files.
- No top-level transaction control; safe to re-run (IF NOT EXISTS / drop-then-create policies).
*/

create or replace function public.ig_touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create table if not exists public.ig_accounts (
  id uuid primary key default extensions.gen_random_uuid(),
  username text not null unique,
  full_name text not null default '',
  bio text not null default '',
  avatar_url text not null default '',
  category text not null default '',
  website text not null default '',
  external_url text not null default '',
  posts_count bigint not null default 0,
  followers bigint not null default 0,
  following bigint not null default 0,
  is_verified boolean not null default false,
  is_discover boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ig_media (
  id uuid primary key default extensions.gen_random_uuid(),
  account_id uuid not null references public.ig_accounts(id) on delete cascade,
  kind text not null default 'post' check (kind in ('post', 'reel')),
  code text not null default '',
  caption text not null default '',
  thumbnail_url text not null default '',
  video_url text not null default '',
  likes bigint not null default 0,
  comments bigint not null default 0,
  shares bigint not null default 0,
  reposts bigint not null default 0,
  views bigint not null default 0,
  taken_at timestamptz not null default now(),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

do $$
begin
  if not exists (
    select 1 from pg_trigger
    where tgname = 'ig_accounts_touch_updated_at'
      and tgrelid = 'public.ig_accounts'::regclass
  ) then
    create trigger ig_accounts_touch_updated_at
      before update on public.ig_accounts
      for each row execute function public.ig_touch_updated_at();
  end if;
  if not exists (
    select 1 from pg_trigger
    where tgname = 'ig_media_touch_updated_at'
      and tgrelid = 'public.ig_media'::regclass
  ) then
    create trigger ig_media_touch_updated_at
      before update on public.ig_media
      for each row execute function public.ig_touch_updated_at();
  end if;
end $$;

create index if not exists ig_accounts_discover_idx on public.ig_accounts (is_discover, sort_order);
create index if not exists ig_media_account_idx on public.ig_media (account_id, kind, sort_order);

alter table public.ig_accounts enable row level security;
alter table public.ig_media enable row level security;

grant select on public.ig_accounts, public.ig_media to anon, authenticated;
grant insert, update, delete on public.ig_accounts, public.ig_media to service_role;

drop policy if exists "ig_accounts_public_read" on public.ig_accounts;
create policy "ig_accounts_public_read" on public.ig_accounts
  for select to anon, authenticated using (true);

drop policy if exists "ig_media_public_read" on public.ig_media;
create policy "ig_media_public_read" on public.ig_media
  for select to anon, authenticated using (true);
