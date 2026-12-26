-- Apply profile-timezone-sharing.sql before this migration.
begin;

-- A live view for the database dashboard. Keep it off the client API:
-- callers should use my_friends_shared_timezones() for their own connections.
create view public.connected_friend_details
with (security_invoker = true)
as
select
  f.id as friend_row_id,
  f.owner_id,
  f.friend_id,
  p.display_name,
  f.name as saved_name,
  shared.timezone as shared_timezone,
  coalesce(shared.timezone, f.timezone) as clock_timezone
from public.friends f
join public.profiles p on p.id = f.friend_id
left join public.profile_shared_timezones shared on shared.user_id = f.friend_id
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

revoke all on public.connected_friend_details from public, anon, authenticated;

-- Keep the app's clock and the database dashboard on the same live data.
create or replace function public.my_friends_shared_timezones()
returns table (friend_row_id uuid, timezone text)
language sql stable security definer set search_path = ''
as $$
  select details.friend_row_id, details.shared_timezone
  from public.connected_friend_details details
  where details.owner_id = auth.uid() and details.shared_timezone is not null
$$;

commit;
