-- Cap Pro monthly generations at 75 and track usage per billing cycle.

alter table public.user_quotas
  add column if not exists pro_generations_used integer not null default 0 check (pro_generations_used >= 0);

update public.user_quotas
set
  subscription_credits = least(greatest(subscription_credits, 0), 75),
  pro_generations_used = greatest(
    least(
      75,
      greatest(
        coalesce(pro_generations_used, 0),
        75 - least(greatest(subscription_credits, 0), 75)
      )
    ),
    0
  )
where
  subscription_credits > 75
  or subscription_credits < 0
  or pro_generations_used is null
  or pro_generations_used < 0
  or pro_generations_used > 75;

alter table public.user_quotas
  drop constraint if exists user_quotas_subscription_credits_max_75;

alter table public.user_quotas
  add constraint user_quotas_subscription_credits_max_75
  check (subscription_credits <= 75);

alter table public.user_quotas
  drop constraint if exists user_quotas_pro_generations_used_max_75;

alter table public.user_quotas
  add constraint user_quotas_pro_generations_used_max_75
  check (pro_generations_used <= 75);
