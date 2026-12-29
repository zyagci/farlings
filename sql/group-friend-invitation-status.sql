-- Apply shared-groups.sql first.
begin;
create or replace function public.owned_group_friend_status(p_group_id uuid)
returns table (friend_row_id uuid, status text)
language sql stable security definer set search_path = ''
as $$
  select f.id,
    case when exists (select 1 from public.group_members joined
      where joined.group_id = g.id and joined.member_user_id = f.friend_id)
      then 'accepted' else coalesce(i.status, 'not_invited') end
  from public.groups g
  join public.group_members m on m.group_id = g.id
  join public.friends f on f.id = m.friend_id and f.owner_id = g.owner_id
  left join public.group_invitations i on i.group_id = g.id and i.recipient_id = f.friend_id
  where g.id = p_group_id and g.owner_id = auth.uid() and f.friend_id is not null
$$;
revoke execute on function public.owned_group_friend_status(uuid) from public, anon;
grant execute on function public.owned_group_friend_status(uuid) to authenticated;
commit;
