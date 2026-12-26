-- Apply connected-friend-details.sql before this migration.
begin;

create table public.profile_shared_countries (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  country text not null check (char_length(country) between 1 and 100)
);

alter table public.profile_shared_countries enable row level security;
revoke all on public.profile_shared_countries from public, anon, authenticated;
grant select on public.profile_shared_countries to authenticated;

create policy "Users can read their own shared country"
on public.profile_shared_countries for select to authenticated
using (user_id = (select auth.uid()));

create function public.set_my_shared_country(p_country text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in first.'; end if;

  if p_country is null then
    delete from public.profile_shared_countries where user_id = caller;
  else
    insert into public.profile_shared_countries (user_id, country)
    values (caller, btrim(p_country))
    on conflict (user_id) do update set country = excluded.country;
  end if;
end;
$$;

create or replace view public.connected_friend_details
with (security_invoker = true)
as
select
  f.id as friend_row_id,
  f.owner_id,
  f.friend_id,
  p.display_name,
  f.name as saved_name,
  shared.timezone as shared_timezone,
  coalesce(shared.timezone, f.timezone) as clock_timezone,
  country.country as shared_country
from public.friends f
join public.profiles p on p.id = f.friend_id
left join public.profile_shared_timezones shared on shared.user_id = f.friend_id
left join public.profile_shared_countries country on country.user_id = f.friend_id
where exists (
  select 1 from public.friends reciprocal
  where reciprocal.owner_id = f.friend_id and reciprocal.friend_id = f.owner_id
)
and exists (
  select 1 from public.friend_requests request
  where request.status = 'accepted'
    and ((request.sender_id = f.owner_id and request.recipient_id = f.friend_id)
      or (request.sender_id = f.friend_id and request.recipient_id = f.owner_id))
);

create function public.my_friends_shared_details()
returns table (friend_row_id uuid, timezone text, country text)
language sql stable security definer set search_path = ''
as $$
  select details.friend_row_id, details.shared_timezone, details.shared_country
  from public.connected_friend_details details
  where details.owner_id = auth.uid()
    and (details.shared_timezone is not null or details.shared_country is not null)
$$;

revoke execute on function public.set_my_shared_country(text),
  public.my_friends_shared_details() from public, anon;
grant execute on function public.set_my_shared_country(text),
  public.my_friends_shared_details() to authenticated;

commit;
