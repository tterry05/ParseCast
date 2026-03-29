-- Prevent anonymous sessions from persisting profile rows.
-- Profiles are reserved for non-anonymous account users only.

delete from public.profiles p
using auth.users u
where u.id = p.id
  and (
    lower(coalesce(u.raw_app_meta_data ->> 'provider', '')) = 'anonymous'
    or (
      jsonb_typeof(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb)) = 'array'
      and exists (
        select 1
        from jsonb_array_elements_text(coalesce(u.raw_app_meta_data -> 'providers', '[]'::jsonb)) as provider(
          provider_name
        )
        where lower(provider.provider_name) = 'anonymous'
      )
    )
  );

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and auth.uid() = id
  );

create or replace function public.prevent_anonymous_profile_rows()
returns trigger
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_raw_app_meta_data jsonb := '{}'::jsonb;
  v_provider text := '';
  v_has_anonymous_provider boolean := false;
begin
  select coalesce(u.raw_app_meta_data, '{}'::jsonb)
    into v_raw_app_meta_data
    from auth.users u
   where u.id = NEW.id;

  v_provider := lower(coalesce(v_raw_app_meta_data ->> 'provider', ''));

  if jsonb_typeof(coalesce(v_raw_app_meta_data -> 'providers', '[]'::jsonb)) = 'array' then
    select exists (
      select 1
      from jsonb_array_elements_text(coalesce(v_raw_app_meta_data -> 'providers', '[]'::jsonb)) as provider(
        provider_name
      )
      where lower(provider.provider_name) = 'anonymous'
    )
      into v_has_anonymous_provider;
  end if;

  if v_provider = 'anonymous' or v_has_anonymous_provider then
    raise exception using
      errcode = '42501',
      message = 'profiles rows are not allowed for anonymous users';
  end if;

  return NEW;
end;
$$;

drop trigger if exists trg_profiles_prevent_anonymous_insert on public.profiles;
create trigger trg_profiles_prevent_anonymous_insert
before insert on public.profiles
for each row execute function public.prevent_anonymous_profile_rows();
