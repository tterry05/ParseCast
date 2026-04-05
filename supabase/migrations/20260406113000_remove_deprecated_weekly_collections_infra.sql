-- LP-03: Remove deprecated weekly collection infrastructure.

drop function if exists public.hot_stories_scheduler_tick();
drop function if exists public.hot_stories_refresh_run(text, boolean, uuid, boolean);

alter table if exists public.hot_story_refresh_state
  drop column if exists fallback_collection_id;

drop view if exists public.weekly_hot_stories_current;
drop table if exists public.weekly_collection_picks cascade;
drop table if exists public.weekly_collections cascade;
