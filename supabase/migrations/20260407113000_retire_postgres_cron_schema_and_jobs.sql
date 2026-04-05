-- LP-04: retire PostgreSQL cron schema and scheduled jobs.

drop function if exists public.hot_stories_scheduler_tick();

drop extension if exists pg_cron cascade;
drop schema if exists cron cascade;
