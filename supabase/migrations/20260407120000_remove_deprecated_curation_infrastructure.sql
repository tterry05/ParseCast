-- LP-02: Remove deprecated curation infrastructure.

-- Remove curation-dependent RPCs.
drop function if exists public.hot_stories_refresh_run(text, boolean, uuid, boolean);
drop function if exists public.hot_stories_scheduler_tick();

-- Remove cross-table links into curation tables.
alter table if exists public.hot_story_refresh_state
  drop constraint if exists hot_story_refresh_state_active_run_id_fkey;

alter table if exists public.hot_story_refresh_transitions
  drop constraint if exists hot_story_refresh_transitions_run_id_fkey;

alter table if exists public.hot_story_refresh_events
  drop constraint if exists hot_story_refresh_events_run_id_fkey;

alter table if exists public.weekly_collections
  drop constraint if exists weekly_collections_source_run_id_fkey;

alter table if exists public.weekly_collection_picks
  drop constraint if exists weekly_collection_picks_candidate_id_fkey;

-- Drop deprecated curation tables (along with their RLS policies, indexes, and triggers).
drop table if exists public.curation_candidates;
drop table if exists public.curation_sources;
drop table if exists public.curation_runs;
