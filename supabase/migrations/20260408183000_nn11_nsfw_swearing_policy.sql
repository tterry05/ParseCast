-- NN-11: NSFW/swearing policy columns and defaults.
-- 1) Persist transcript safety signals on episodes.
alter table public.episodes
  add column if not exists contains_swearing boolean not null default false,
  add column if not exists contains_nsfw boolean not null default false;

-- 2) Backfill existing episodes conservatively for swearing controls.
-- Story requirement: existing rows should be treated as swearing=true.
update public.episodes
set contains_swearing = true
where contains_swearing is distinct from true;

update public.episodes
set contains_nsfw = false
where contains_nsfw is null;

-- 3) Seed safety remote-config defaults for admin controls.
insert into public.remote_config (key, value, is_public, description)
values
  ('nsfw_allowed', 'false'::jsonb, false, 'Allow NSFW generation output when true.'),
  ('minimum_text_length', '0'::jsonb, false, 'Minimum transcript length required by safety policy checks.')
on conflict (key) do nothing;
