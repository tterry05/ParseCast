-- Harden anonymous generation rewards:
-- - Fresh anonymous install reward is 1 generation.
-- - Signup reward is +2 generations and can only be claimed once per device.

alter table public.user_quotas
  alter column trial_generations_remaining set default 0;

alter table public.device_trials
  add column if not exists signup_bonus_awarded_user_id uuid references public.profiles(id) on delete set null,
  add column if not exists signup_bonus_awarded_at timestamptz;

create index if not exists idx_device_trials_signup_bonus_awarded_user_id
  on public.device_trials(signup_bonus_awarded_user_id);
