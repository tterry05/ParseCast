-- FP-22: Restore offline download infrastructure removed by retired MVP cleanup.

alter table public.profiles
  add column if not exists total_downloads_bytes bigint not null default 0 check (total_downloads_bytes >= 0),
  add column if not exists download_quota_bytes bigint not null default 0 check (download_quota_bytes >= 0);

comment on column public.profiles.total_downloads_bytes is 'Total size of downloaded files for this user';
comment on column public.profiles.download_quota_bytes is 'Download storage quota in bytes (0 means unlimited for Pro users)';

create table if not exists public.downloaded_episodes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  local_file_uri text not null,
  file_size_bytes bigint not null check (file_size_bytes > 0),
  downloaded_at timestamptz not null default now(),
  last_accessed_at timestamptz not null default now(),
  unique (user_id, episode_id)
);

create index if not exists idx_downloaded_episodes_user_id
  on public.downloaded_episodes(user_id);

create index if not exists idx_downloaded_episodes_last_accessed
  on public.downloaded_episodes(last_accessed_at);

create index if not exists idx_downloaded_episodes_episode_id
  on public.downloaded_episodes(episode_id);

comment on table public.downloaded_episodes is 'Premium user offline download tracking';
comment on column public.downloaded_episodes.local_file_uri is 'Local device file path or URI';
comment on column public.downloaded_episodes.last_accessed_at is 'Used for recency tracking and cleanup policies';

create or replace function public.update_download_size()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    update public.profiles
       set total_downloads_bytes = total_downloads_bytes + new.file_size_bytes
     where id = new.user_id;
    return new;
  elsif tg_op = 'DELETE' then
    update public.profiles
       set total_downloads_bytes = greatest(total_downloads_bytes - old.file_size_bytes, 0)
     where id = old.user_id;
    return old;
  elsif tg_op = 'UPDATE' then
    if new.user_id = old.user_id then
      update public.profiles
         set total_downloads_bytes = greatest(total_downloads_bytes - old.file_size_bytes + new.file_size_bytes, 0)
       where id = new.user_id;
    else
      update public.profiles
         set total_downloads_bytes = greatest(total_downloads_bytes - old.file_size_bytes, 0)
       where id = old.user_id;

      update public.profiles
         set total_downloads_bytes = total_downloads_bytes + new.file_size_bytes
       where id = new.user_id;
    end if;

    return new;
  end if;

  return null;
end;
$$;

drop trigger if exists trg_downloaded_episodes_size_insert on public.downloaded_episodes;
create trigger trg_downloaded_episodes_size_insert
  after insert on public.downloaded_episodes
  for each row execute function public.update_download_size();

drop trigger if exists trg_downloaded_episodes_size_delete on public.downloaded_episodes;
create trigger trg_downloaded_episodes_size_delete
  after delete on public.downloaded_episodes
  for each row execute function public.update_download_size();

drop trigger if exists trg_downloaded_episodes_size_update on public.downloaded_episodes;
create trigger trg_downloaded_episodes_size_update
  after update of user_id, file_size_bytes on public.downloaded_episodes
  for each row execute function public.update_download_size();

alter table public.downloaded_episodes enable row level security;

drop policy if exists "downloaded_episodes_select_own" on public.downloaded_episodes;
create policy "downloaded_episodes_select_own"
  on public.downloaded_episodes
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "downloaded_episodes_insert_own" on public.downloaded_episodes;
create policy "downloaded_episodes_insert_own"
  on public.downloaded_episodes
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "downloaded_episodes_update_own" on public.downloaded_episodes;
create policy "downloaded_episodes_update_own"
  on public.downloaded_episodes
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "downloaded_episodes_delete_own" on public.downloaded_episodes;
create policy "downloaded_episodes_delete_own"
  on public.downloaded_episodes
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

create or replace function public.can_download_episode(p_user_id uuid, p_file_size_bytes bigint)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_plan_tier text;
  v_current_bytes bigint;
  v_quota_bytes bigint;
  v_requested_bytes bigint;
begin
  v_requested_bytes := greatest(coalesce(p_file_size_bytes, 0), 0);

  select plan_tier,
         coalesce(total_downloads_bytes, 0),
         coalesce(download_quota_bytes, 0)
    into v_plan_tier, v_current_bytes, v_quota_bytes
    from public.profiles
   where id = p_user_id;

  if not found then
    return false;
  end if;

  if v_plan_tier <> 'pro' then
    return false;
  end if;

  if v_quota_bytes = 0 then
    return true;
  end if;

  return (v_current_bytes + v_requested_bytes) <= v_quota_bytes;
end;
$$;

comment on function public.can_download_episode is 'Check whether a Pro user can download an episode within quota';
