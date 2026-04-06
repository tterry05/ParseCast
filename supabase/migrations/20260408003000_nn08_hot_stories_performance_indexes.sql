-- NN-08 hot stories performance tuning.
-- Optimize ranked feed lookups and per-user likes hydration.

create index if not exists idx_episodes_hot_public_popular_rank
  on public.episodes(cache_hit_count desc, play_count desc, created_at desc)
  where is_public = true;

create index if not exists idx_episodes_hot_public_liked_rank
  on public.episodes(like_count desc, play_count desc, cache_hit_count desc, created_at desc)
  where is_public = true;

create index if not exists idx_episodes_hot_public_newest
  on public.episodes(created_at desc)
  where is_public = true;

create index if not exists idx_episode_likes_user_episode
  on public.episode_likes(user_id, episode_id);
