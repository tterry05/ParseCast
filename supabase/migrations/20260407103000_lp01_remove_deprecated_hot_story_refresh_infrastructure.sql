-- LP-01: Remove deprecated hot story refresh infrastructure.

drop function if exists public.hot_stories_scheduler_tick();
drop function if exists public.hot_stories_refresh_run(text, boolean, uuid, boolean);

do $$
begin
  if to_regclass('public.hot_story_refresh_state') is not null then
    drop trigger if exists trg_hot_story_refresh_state_updated_at on public.hot_story_refresh_state;
    drop policy if exists "hot_story_refresh_state_public_read" on public.hot_story_refresh_state;
  end if;

  if to_regclass('public.hot_story_refresh_transitions') is not null then
    drop policy if exists "hot_story_refresh_transitions_admin_read" on public.hot_story_refresh_transitions;
  end if;

  if to_regclass('public.hot_story_refresh_events') is not null then
    drop policy if exists "hot_story_refresh_events_admin_read" on public.hot_story_refresh_events;
  end if;
end
$$;

drop table if exists public.hot_story_refresh_events;
drop table if exists public.hot_story_refresh_transitions;
drop table if exists public.hot_story_refresh_state;
