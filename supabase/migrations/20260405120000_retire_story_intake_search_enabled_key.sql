-- Retire legacy search-intake toggle from active config usage.
delete from public.remote_config
where key = 'story_intake_search_enabled';

do $$
begin
  if to_regclass('public.feature_flags') is not null then
    delete from public.feature_flags
    where key = 'story_intake_search_enabled';
  end if;
end
$$;
