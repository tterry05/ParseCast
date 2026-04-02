-- Align rewarded generation ad character grant to +5,000 characters.

insert into public.remote_config (key, value, is_public, description)
values (
  'ad_reward_char_increment',
  '5000'::jsonb,
  true,
  'Characters added per rewarded ad completion'
)
on conflict (key) do update
set
  value = excluded.value,
  is_public = excluded.is_public,
  description = excluded.description;
