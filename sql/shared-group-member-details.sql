-- Apply shared-groups.sql first. Group sharing is separate from friend sharing.
begin;
create table if not exists public.group_profile_sharing (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text check (char_length(timezone) between 1 and 100),
  country text check (char_length(country) between 1 and 100),
  city text check (char_length(city) between 1 and 150)
);
alter table public.group_profile_sharing enable row level security;
revoke all on public.group_profile_sharing from public, anon, authenticated;
grant select, insert, update on public.group_profile_sharing to authenticated;
drop policy if exists own_group_sharing on public.group_profile_sharing;
create policy own_group_sharing on public.group_profile_sharing
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- The previous function returned fewer columns.
drop function if exists public.shared_group_member_details(uuid);
create or replace function public.shared_group_member_details(p_group_id uuid)
returns table (id uuid, name text, username text, timezone text, country text, city text)
language sql stable security definer set search_path = ''
as $$
  select p.id, coalesce(nullif(p.display_name, ''), p.username), p.username, prefs.timezone, prefs.country, prefs.city
  from public.groups g
  join public.profiles p on p.id = g.owner_id or exists (
    select 1 from public.group_members m where m.group_id = g.id and m.member_user_id = p.id
  )
  left join public.group_profile_sharing prefs on prefs.user_id = p.id
  where g.id = p_group_id and (
    g.owner_id = auth.uid() or exists (
      select 1 from public.group_members own_membership
      where own_membership.group_id = g.id and own_membership.member_user_id = auth.uid()
    )
  )
  order by p.display_name, p.username
$$;
revoke execute on function public.shared_group_member_details(uuid) from public, anon;
grant execute on function public.shared_group_member_details(uuid) to authenticated;
commit;
