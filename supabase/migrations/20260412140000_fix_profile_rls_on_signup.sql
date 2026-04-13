-- Fix profile RLS on account creation
-- Issue: Authenticated users signing up could not INSERT profiles due to JWT claim handling.
-- Solution: Use coalesce() to safely handle missing is_anonymous claim in JWT, matching pattern from user_quotas.

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own"
  on public.profiles
  for insert
  to authenticated
  with check (
    coalesce((select (auth.jwt() ->> 'is_anonymous')::boolean), false) is false
    and auth.uid() = id
  );
