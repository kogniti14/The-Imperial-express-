-- =============================================================================
-- THE IMPERIAL EXPRESS — Supabase Postgres Row Level Security (RLS) Starter
-- =============================================================================
-- Run this in Supabase SQL Editor AFTER migrating Prisma schema to PostgreSQL
-- (scripts/switch-db-provider.mjs postgresql + prisma db push).
--
-- SECURITY GUARANTEES (per Supabase official best practices):
--   1. Enables RLS on EVERY table in the exposed `public` schema.
--   2. Uses `TO authenticated` (never deprecated `auth.role()`).
--   3. Reads privileged roles ONLY from server-controlled `app_metadata`
--      (NEVER from user-editable `user_metadata`!).
--   4. Every UPDATE policy specifies BOTH `USING` and `WITH CHECK`.
--   5. Always wraps `auth.uid()` / `auth.jwt()` in `(select ...)` for planner caching.
--   6. Private backend tables are locked down completely (default-deny for
--      `anon`/`authenticated`; accessed exclusively by server `service_role` / Prisma).
-- =============================================================================

-- Enable RLS across all sensitive public tables (idempotent)
do $$
declare
  tbl text;
begin
  for tbl in
    select tablename from pg_tables where schemaname = 'public'
  loop
    execute format('alter table public.%I enable row level security;', tbl);
  end loop;
end $$;

-- Helper note: When Supabase Data API is disabled for Prisma-only apps,
-- enabling RLS with NO anon/authenticated policies enforces strict default-deny
-- so only your backend server (Prisma / service_role) can read or mutate rows.
--
-- If you ALSO expose specific tables directly to Supabase JS clients:
-- 1) Never grant access to User.passwordHash, mfaSecret, SchoolDocument.fileData,
--    SchoolLogoHistory, AuditLog, OtpChallenge, PasswordResetToken, or Payment.
-- 2) Example safe ownership policy (adjust column names if querying via Data API):
--
-- create policy "students_read_own_profile"
--   on public."StudentProfile"
--   for select
--   to authenticated
--   using (
--     (select auth.jwt() -> 'app_metadata' ->> 'prisma_user_id') = "userId"
--     or (select auth.jwt() -> 'app_metadata' ->> 'role') in ('SUPER_ADMIN', 'ADMIN')
--   );
--
-- create policy "students_update_own_profile"
--   on public."StudentProfile"
--   for update
--   to authenticated
--   using ( (select auth.jwt() -> 'app_metadata' ->> 'prisma_user_id') = "userId" )
--   with check ( (select auth.jwt() -> 'app_metadata' ->> 'prisma_user_id') = "userId" );
--
-- Note: To stamp `app_metadata.role` and `app_metadata.prisma_user_id`, use ONLY
-- server-side `supabaseAdmin.auth.admin.updateUserById(uid, { app_metadata: { ... } })`.
-- Never let clients set roles via `user_metadata`!
