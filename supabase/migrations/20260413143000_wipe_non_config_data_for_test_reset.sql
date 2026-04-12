begin;

create or replace function public.inspect_non_config_application_table_counts()
returns table(table_name text, row_count bigint)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  candidate record;
begin
  for candidate in
    select relation.relname as table_name
    from pg_class relation
    join pg_namespace namespace
      on namespace.oid = relation.relnamespace
    left join pg_depend extension_dependency
      on extension_dependency.classid = 'pg_class'::regclass
     and extension_dependency.objid = relation.oid
     and extension_dependency.deptype = 'e'
    where namespace.nspname = 'public'
      -- If partitioned tables are introduced later, exclude pg_inherits child tables
      -- here to avoid duplicate parent/child counting.
      and relation.relkind in ('r', 'p')
      and extension_dependency.objid is null
      and relation.relname <> 'app_control_config'
    order by relation.relname
  loop
    execute format('select count(*)::bigint from %I.%I', 'public', candidate.table_name)
      into row_count;

    table_name := candidate.table_name;
    return next;
  end loop;
end;
$$;

create or replace function public.wipe_non_config_application_data()
returns table(table_name text, row_count bigint)
language plpgsql
security definer
set search_path = public, pg_catalog
as $$
declare
  target_tables text[];
begin
  if to_regclass('public.app_control_config') is null then
    raise exception 'Missing required remote config table public.app_control_config';
  end if;

  update public.app_control_config
  set updated_by = null
  where updated_by is not null;

  -- public.profiles is excluded from the TRUNCATE list because app_control_config has a
  -- foreign key referencing profiles(id). PostgreSQL forbids TRUNCATE on a table that is
  -- referenced by a FK from a non-truncated table, even when the referencing column is
  -- already NULL. profiles rows are removed with DELETE after updated_by is nulled above.
  select coalesce(
    array_agg(format('%I.%I', namespace.nspname, relation.relname) order by relation.relname),
    array[]::text[]
  )
  into target_tables
  from pg_class relation
  join pg_namespace namespace
    on namespace.oid = relation.relnamespace
  left join pg_depend extension_dependency
    on extension_dependency.classid = 'pg_class'::regclass
   and extension_dependency.objid = relation.oid
   and extension_dependency.deptype = 'e'
  where namespace.nspname = 'public'
    -- If partitioned tables are introduced later, exclude pg_inherits child tables
    -- to avoid redundant parent/child entries in the truncate list.
    and relation.relkind in ('r', 'p')
    and extension_dependency.objid is null
    and relation.relname not in ('app_control_config', 'profiles');

  if coalesce(array_length(target_tables, 1), 0) > 0 then
    execute 'truncate table ' || array_to_string(target_tables, ', ') || ' restart identity';
  end if;

  -- Delete profiles rows after all FK references from other tables are gone.
  -- Cannot TRUNCATE profiles because app_control_config has a FK to profiles(id).
  delete from public.profiles;

  return query
  select counts.table_name, counts.row_count
  from public.inspect_non_config_application_table_counts() as counts;
end;
$$;

revoke all on function public.inspect_non_config_application_table_counts() from public, anon, authenticated;
grant execute on function public.inspect_non_config_application_table_counts() to service_role;

revoke all on function public.wipe_non_config_application_data() from public, anon, authenticated;
grant execute on function public.wipe_non_config_application_data() to service_role;

commit;
