/*
# Tighten ReelLens table policies

1. Purpose
- Replaces broad table policies with explicit CRUD policies for the server role.

2. Security changes
- Every private ReelLens table has separate SELECT, INSERT, UPDATE, and DELETE policies.
- Anonymous and authenticated browser roles remain denied by both grants and RLS.
- The Edge Function remains the only application-facing path to private access data.
*/

DROP POLICY IF EXISTS "service_role_app_settings" ON public.app_settings;
DROP POLICY IF EXISTS "service_role_reel_users" ON public.reel_users;
DROP POLICY IF EXISTS "service_role_access_keys" ON public.access_keys;
DROP POLICY IF EXISTS "service_role_key_devices" ON public.key_devices;
DROP POLICY IF EXISTS "service_role_usage_logs" ON public.usage_logs;
DROP POLICY IF EXISTS "service_role_admin_sessions" ON public.admin_sessions;
DROP POLICY IF EXISTS "service_role_security_events" ON public.security_events;

CREATE POLICY "service_select_app_settings" ON public.app_settings FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_app_settings" ON public.app_settings FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_app_settings" ON public.app_settings FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_app_settings" ON public.app_settings FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_reel_users" ON public.reel_users FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_reel_users" ON public.reel_users FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_reel_users" ON public.reel_users FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_reel_users" ON public.reel_users FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_access_keys" ON public.access_keys FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_access_keys" ON public.access_keys FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_access_keys" ON public.access_keys FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_access_keys" ON public.access_keys FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_key_devices" ON public.key_devices FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_key_devices" ON public.key_devices FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_key_devices" ON public.key_devices FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_key_devices" ON public.key_devices FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_usage_logs" ON public.usage_logs FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_usage_logs" ON public.usage_logs FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_usage_logs" ON public.usage_logs FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_usage_logs" ON public.usage_logs FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_admin_sessions" ON public.admin_sessions FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_admin_sessions" ON public.admin_sessions FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_admin_sessions" ON public.admin_sessions FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_admin_sessions" ON public.admin_sessions FOR DELETE TO service_role USING (true);

CREATE POLICY "service_select_security_events" ON public.security_events FOR SELECT TO service_role USING (true);
CREATE POLICY "service_insert_security_events" ON public.security_events FOR INSERT TO service_role WITH CHECK (true);
CREATE POLICY "service_update_security_events" ON public.security_events FOR UPDATE TO service_role USING (true) WITH CHECK (true);
CREATE POLICY "service_delete_security_events" ON public.security_events FOR DELETE TO service_role USING (true);
