-- LP-18: Align generation queue status lifecycle with pending/in-progress semantics.

do $$
begin
  if exists (
    select 1
    from information_schema.tables
    where table_schema = 'public'
      and table_name = 'generation_jobs'
  ) then
    update public.generation_jobs
    set status = case
      when status = 'queued' then 'pending'
      when status = 'running' then 'in_progress'
      else status
    end
    where status in ('queued', 'running');

    alter table public.generation_jobs
      alter column status set default 'pending';

    alter table public.generation_jobs
      drop constraint if exists generation_jobs_status_check;

    alter table public.generation_jobs
      add constraint generation_jobs_status_check
      check (status in ('pending', 'in_progress', 'succeeded', 'failed'));
  end if;
end;
$$;
