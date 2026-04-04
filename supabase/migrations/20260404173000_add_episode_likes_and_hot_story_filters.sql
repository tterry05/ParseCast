create table if not exists public.episode_likes (
  episode_id uuid not null references public.episodes(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (episode_id, user_id)
);

create index if not exists idx_episode_likes_episode_created
  on public.episode_likes (episode_id, created_at desc);

create index if not exists idx_episode_likes_user_created
  on public.episode_likes (user_id, created_at desc);

alter table public.episode_likes enable row level security;

drop policy if exists "episode_likes_select_public" on public.episode_likes;
create policy "episode_likes_select_public"
  on public.episode_likes
  for select
  to anon, authenticated
  using (true);

drop policy if exists "episode_likes_insert_authenticated" on public.episode_likes;
create policy "episode_likes_insert_authenticated"
  on public.episode_likes
  for insert
  to authenticated
  with check (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );

drop policy if exists "episode_likes_delete_own" on public.episode_likes;
create policy "episode_likes_delete_own"
  on public.episode_likes
  for delete
  to authenticated
  using (
    (select (auth.jwt() ->> 'is_anonymous')::boolean) is false
    and (select auth.uid()) = user_id
  );
