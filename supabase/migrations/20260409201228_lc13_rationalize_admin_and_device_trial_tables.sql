begin;

-- LC-13 decisions:
-- - public.app_control_config remains the authoritative admin configuration table.
-- - Retain public.admin_allowlist for admin identity/ownership authorization.
-- - Retain public.admin_audit_log for immutable admin action auditing.
-- - Retain public.admin_lockdown as an operational exception and keep it synchronized
--   with app_control_config.read_only_mode_enabled.
-- - public.device_trials is canonical; legacy aliases device_trial/device_trail are deprecated.
comment on table public.app_control_config is
  'Authoritative admin configuration state for ParseCast runtime controls.';
comment on table public.admin_allowlist is
  'Required admin authorization surface (identity/role grant records).';
comment on table public.admin_audit_log is
  'Required immutable admin action audit trail.';
comment on table public.admin_lockdown is
  'Operational kill-switch state mirrored with app_control_config.read_only_mode_enabled.';
comment on table public.device_trials is
  'Canonical device trial table; legacy aliases device_trial/device_trail are deprecated.';

do $$
declare
  alias_name text;
  rel_kind "char";
  has_device_id boolean;
  has_user_id boolean;
  has_created_at boolean;
begin
  foreach alias_name in array array['device_trial', 'device_trail']
  loop
    select c.relkind
      into rel_kind
      from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n
        on n.oid = c.relnamespace
     where n.nspname = 'public'
       and c.relname = alias_name
       and c.relkind in ('r', 'p', 'v', 'm', 'f')
     limit 1;

    if rel_kind is null then
      continue;
    end if;

    select exists (
      select 1
      from information_schema.columns
      where table_schema = 'public'
        and table_name = alias_name
        and column_name = 'device_id'
    )
    into has_device_id;

    if has_device_id then
      select exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = alias_name
          and column_name = 'user_id'
      )
      into has_user_id;

      select exists (
        select 1
        from information_schema.columns
        where table_schema = 'public'
          and table_name = alias_name
          and column_name = 'created_at'
      )
      into has_created_at;

      execute format(
        $sql$
        insert into public.device_trials (device_id, user_id, created_at)
        select
          source.device_id::text,
          %s,
          %s
        from public.%I as source
        where source.device_id is not null
        on conflict (device_id) do update
          set user_id = coalesce(public.device_trials.user_id, excluded.user_id),
              created_at = least(public.device_trials.created_at, excluded.created_at);
        $sql$,
        case
          when has_user_id then
            'case when source.user_id is null then null when source.user_id::text ~* ''^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$'' then source.user_id::text::uuid else null end'
          else
            'null::uuid'
        end,
        case
          when has_created_at then
            'coalesce(source.created_at::timestamptz, now())'
          else
            'now()'
        end,
        alias_name
      );
    end if;

    if rel_kind in ('r', 'p') then
      execute format('drop table public.%I;', alias_name);
    elsif rel_kind = 'v' then
      execute format('drop view public.%I;', alias_name);
    elsif rel_kind = 'm' then
      execute format('drop materialized view public.%I;', alias_name);
    elsif rel_kind = 'f' then
      execute format('drop foreign table public.%I;', alias_name);
    end if;
  end loop;
end
$$;

insert into public.app_control_config (id)
values (1)
on conflict (id) do nothing;

insert into public.admin_lockdown (id, is_enabled, reason)
values (1, false, null)
on conflict (id) do nothing;

with merged_state as (
  select
    (coalesce(config_state.read_only_mode_enabled, false) or coalesce(lockdown_state.is_enabled, false)) as resolved_read_only_mode_enabled,
    coalesce(lockdown_state.updated_by, config_state.updated_by) as resolved_updated_by
  from (
    select read_only_mode_enabled, updated_by
    from public.app_control_config
    where id = 1
  ) as config_state
  full join (
    select is_enabled, updated_by
    from public.admin_lockdown
    where id = 1
  ) as lockdown_state
    on true
)
update public.app_control_config as config
set
  read_only_mode_enabled = merged_state.resolved_read_only_mode_enabled,
  updated_by = coalesce(merged_state.resolved_updated_by, config.updated_by),
  version = case
    when config.read_only_mode_enabled is distinct from merged_state.resolved_read_only_mode_enabled
      then config.version + 1
    else config.version
  end,
  updated_at = case
    when config.read_only_mode_enabled is distinct from merged_state.resolved_read_only_mode_enabled
      then now()
    else config.updated_at
  end
from merged_state
where config.id = 1;

update public.admin_lockdown as lockdown
set
  is_enabled = config.read_only_mode_enabled,
  reason = case
    when config.read_only_mode_enabled then lockdown.reason
    else null
  end,
  updated_by = coalesce(config.updated_by, lockdown.updated_by),
  updated_at = case
    when lockdown.is_enabled is distinct from config.read_only_mode_enabled
      then now()
    else lockdown.updated_at
  end
from public.app_control_config as config
where config.id = 1
  and lockdown.id = 1;

create or replace function public.sync_app_control_config_from_admin_lockdown()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  insert into public.app_control_config (id, read_only_mode_enabled, updated_by)
  values (1, new.is_enabled, new.updated_by)
  on conflict (id) do update
    set
      read_only_mode_enabled = excluded.read_only_mode_enabled,
      updated_by = coalesce(excluded.updated_by, public.app_control_config.updated_by),
      version = case
        when public.app_control_config.read_only_mode_enabled is distinct from excluded.read_only_mode_enabled
          then public.app_control_config.version + 1
        else public.app_control_config.version
      end,
      updated_at = case
        when public.app_control_config.read_only_mode_enabled is distinct from excluded.read_only_mode_enabled
          then now()
        else public.app_control_config.updated_at
      end;

  return new;
end;
$$;

comment on function public.sync_app_control_config_from_admin_lockdown() is
  'Synchronizes admin_lockdown.is_enabled into authoritative app_control_config.read_only_mode_enabled.';

create or replace function public.sync_admin_lockdown_from_app_control_config()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if pg_trigger_depth() > 1 then
    return new;
  end if;

  insert into public.admin_lockdown (id, is_enabled, reason, updated_by, updated_at)
  values (
    1,
    coalesce(new.read_only_mode_enabled, false),
    null,
    new.updated_by,
    coalesce(new.updated_at, now())
  )
  on conflict (id) do update
    set
      is_enabled = excluded.is_enabled,
      reason = case
        when excluded.is_enabled then public.admin_lockdown.reason
        else null
      end,
      updated_by = coalesce(excluded.updated_by, public.admin_lockdown.updated_by),
      updated_at = case
        when public.admin_lockdown.is_enabled is distinct from excluded.is_enabled
          then excluded.updated_at
        else public.admin_lockdown.updated_at
      end;

  return new;
end;
$$;

comment on function public.sync_admin_lockdown_from_app_control_config() is
  'Keeps admin_lockdown row in sync when app_control_config.read_only_mode_enabled changes.';

drop trigger if exists trg_admin_lockdown_sync_app_control_config on public.admin_lockdown;
create trigger trg_admin_lockdown_sync_app_control_config
after insert or update of is_enabled, updated_by on public.admin_lockdown
for each row execute function public.sync_app_control_config_from_admin_lockdown();

drop trigger if exists trg_app_control_config_sync_admin_lockdown on public.app_control_config;
create trigger trg_app_control_config_sync_admin_lockdown
after insert or update of read_only_mode_enabled, updated_by, updated_at on public.app_control_config
for each row execute function public.sync_admin_lockdown_from_app_control_config();

commit;
