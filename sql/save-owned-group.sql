begin;

create or replace function public.save_owned_group(
  p_group_id uuid,
  p_create boolean,
  p_name text,
  p_description text,
  p_friend_ids uuid[],
  p_include_self boolean
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  account_id uuid := auth.uid();
  saved_id uuid;
begin
  if account_id is null or nullif(btrim(p_name), '') is null then
    raise exception 'A signed-in account and group name are required';
  end if;

  if p_create then
    insert into public.groups (id, owner_id, name, description)
    values (p_group_id, account_id, btrim(p_name), p_description)
    on conflict (id) do nothing;
  end if;

  -- The update locks the group while its memberships are being changed.
  update public.groups
  set name = btrim(p_name), description = p_description
  where id = p_group_id and owner_id = account_id
  returning id into saved_id;

  if saved_id is null then
    raise exception 'Group not found for this account';
  end if;

  delete from public.group_members
  where group_id = saved_id
    and (
      (friend_id is not null and not (friend_id = any(p_friend_ids)))
      or (member_user_id = account_id and not p_include_self)
    );

  insert into public.group_members (group_id, friend_id)
  select saved_id, friend_id from unnest(p_friend_ids) as requested(friend_id)
  on conflict (group_id, friend_id) do nothing;

  if p_include_self then
    insert into public.group_members (group_id, member_user_id)
    values (saved_id, account_id)
    on conflict (group_id, member_user_id) do nothing;
  end if;

  return saved_id;
end;
$$;

revoke execute on function public.save_owned_group(uuid, boolean, text, text, uuid[], boolean)
  from public, anon;
grant execute on function public.save_owned_group(uuid, boolean, text, text, uuid[], boolean)
  to authenticated;

commit;
