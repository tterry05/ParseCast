-- FP-21: Restore Premium playlist infrastructure removed by retired MVP cleanup.

create table if not exists public.playlists (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(trim(name)) > 0 and length(name) <= 100),
  description text check (description is null or length(description) <= 500),
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_playlists_user_id
  on public.playlists(user_id);

create index if not exists idx_playlists_user_created
  on public.playlists(user_id, created_at desc);

comment on table public.playlists is 'User-created playlists for organizing episodes';
comment on column public.playlists.is_system is 'True for auto-generated playlists like Favorites';

create table if not exists public.playlist_items (
  playlist_id uuid not null references public.playlists(id) on delete cascade,
  episode_id uuid not null references public.episodes(id) on delete cascade,
  position integer not null check (position >= 0),
  added_at timestamptz not null default now(),
  primary key (playlist_id, episode_id)
);

create index if not exists idx_playlist_items_playlist_position
  on public.playlist_items(playlist_id, position);

create index if not exists idx_playlist_items_episode_id
  on public.playlist_items(episode_id);

comment on table public.playlist_items is 'Episodes within playlists with ordering';

create or replace function public.update_playlist_timestamp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  target_playlist_id uuid;
begin
  target_playlist_id := coalesce(new.playlist_id, old.playlist_id);

  if target_playlist_id is not null then
    update public.playlists
       set updated_at = now()
     where id = target_playlist_id;
  end if;

  if tg_op = 'DELETE' then
    return old;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_playlist_items_update_timestamp on public.playlist_items;
create trigger trg_playlist_items_update_timestamp
  after insert or update or delete on public.playlist_items
  for each row execute function public.update_playlist_timestamp();

alter table public.playlists enable row level security;
alter table public.playlist_items enable row level security;

drop policy if exists "playlists_select_own" on public.playlists;
create policy "playlists_select_own"
  on public.playlists
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "playlists_insert_own" on public.playlists;
create policy "playlists_insert_own"
  on public.playlists
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
    and is_system = false
  );

drop policy if exists "playlists_update_own" on public.playlists;
create policy "playlists_update_own"
  on public.playlists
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

drop policy if exists "playlists_delete_own" on public.playlists;
create policy "playlists_delete_own"
  on public.playlists
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "playlist_items_select_own" on public.playlist_items;
create policy "playlist_items_select_own"
  on public.playlist_items
  for select
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id
        and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_insert_own" on public.playlist_items;
create policy "playlist_items_insert_own"
  on public.playlist_items
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id
        and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_update_own" on public.playlist_items;
create policy "playlist_items_update_own"
  on public.playlist_items
  for update
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id
        and p.user_id = (select auth.uid())
    )
  )
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id
        and p.user_id = (select auth.uid())
    )
  );

drop policy if exists "playlist_items_delete_own" on public.playlist_items;
create policy "playlist_items_delete_own"
  on public.playlist_items
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and exists (
      select 1
      from public.playlists p
      where p.id = playlist_id
        and p.user_id = (select auth.uid())
    )
  );
