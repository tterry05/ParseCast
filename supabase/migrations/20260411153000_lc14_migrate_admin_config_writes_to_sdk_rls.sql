begin;

-- LC-14: migrate eligible admin config writes from edge functions to direct SDK + RLS.
-- Allow authenticated admins to read/update the singleton config row and write audit events.
grant select, update on table public.app_control_config to authenticated;
grant select, insert on table public.admin_audit_log to authenticated;

drop policy if exists "app_control_config_service_role_only" on public.app_control_config;
drop policy if exists "app_control_config_service_role_manage" on public.app_control_config;
create policy "app_control_config_service_role_manage"
  on public.app_control_config
  for all
  to service_role
  using (true)
  with check (true);

drop policy if exists "app_control_config_admin_read" on public.app_control_config;
create policy "app_control_config_admin_read"
  on public.app_control_config
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
  );

drop policy if exists "app_control_config_admin_update" on public.app_control_config;
create policy "app_control_config_admin_update"
  on public.app_control_config
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
    and id = 1
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
    and id = 1
    and updated_by = auth.uid()
  );

drop policy if exists "admin_audit_log_admin_insert" on public.admin_audit_log;
create policy "admin_audit_log_admin_insert"
  on public.admin_audit_log
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and public.is_admin_user()
    and actor_user_id = auth.uid()
  );

comment on table public.app_control_config is
  'Authoritative admin configuration state. LC-14 enables direct authenticated admin SDK updates via RLS.';

comment on table public.admin_audit_log is
  'Immutable admin action audit trail. LC-14 enforces actor_user_id = auth.uid() for SDK writes.';

commit;
