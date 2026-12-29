-- Apply shared-groups.sql and friend-requests.sql first.
begin;

-- Invite only reciprocal, accepted connections. Run in the same transaction
-- as the group save so a failed invitation cannot leave a partial save.
create or replace function public.invite_connected_group_friend()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  group_owner uuid;
  recipient uuid;
begin
  if new.friend_id is null then return new; end if;
  select owner_id into group_owner from public.groups where id = new.group_id;
  if group_owner is distinct from auth.uid() then
    raise exception 'Only the group owner can add friends.';
  end if;

  select f.friend_id into recipient
  from public.friends f
  where f.id = new.friend_id and f.owner_id = group_owner
    and f.friend_id <> group_owner
    and exists (select 1 from public.friends reciprocal
      where reciprocal.owner_id = f.friend_id and reciprocal.friend_id = group_owner)
    and exists (select 1 from public.friend_requests r
      where r.status = 'accepted'
        and ((r.sender_id = group_owner and r.recipient_id = f.friend_id)
          or (r.recipient_id = group_owner and r.sender_id = f.friend_id)));

  if recipient is not null and not exists (
    select 1 from public.group_members m
    where m.group_id = new.group_id and m.member_user_id = recipient
  ) then
    insert into public.group_invitations (group_id, recipient_id)
    values (new.group_id, recipient)
    on conflict (group_id, recipient_id) do nothing;
  end if;
  return new;
end;
$$;

revoke execute on function public.invite_connected_group_friend() from public, anon, authenticated;
drop trigger if exists invite_connected_group_friend on public.group_members;
create trigger invite_connected_group_friend
  after insert on public.group_members
  for each row execute function public.invite_connected_group_friend();

commit;
