-- ============================================================================
-- ReelLens Gateway — Preflight corrective migration (Phase 1.7)
-- Historical 0001..0005 are NEVER rewritten.
--
-- Root cause discovered by real PostgreSQL execution:
--   20261223000100 defines is_admin_role()/is_superadmin_role() as
--   LANGUAGE SQL, which PostgreSQL parses at CREATE FUNCTION time. Those
--   functions reference public.admin_roles, which 0002 creates afterwards,
--   so applying 0001 first fails with: relation "public.admin_roles" does
--   not exist.
--
-- Fix: create the exact admin_roles table DDL from 0002 ahead of 0001.
-- 0002 uses CREATE TABLE IF NOT EXISTS, so it becomes a no-op for this table
-- and all later constraints, indexes, RLS policies and grants are unchanged.
-- ============================================================================

create table if not exists public.admin_roles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null default 'admin' check (role in ('admin', 'superadmin')),
  granted_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
