-- Apply shared-groups.sql before this migration.
begin;

create function public.remove_shared_group_member(p_group_id uuid, p_username text)
returns void
language plpgsql security invoker set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if not exists (select 1 from public.groups where id = p_group_id and owner_id = caller) then
    raise exception 'Only the group owner can remove members.';
  end if;

  delete from public.group_members m
  using public.profiles p
  where m.group_id = p_group_id
    and m.member_user_id = p.id
    and p.username = p_username
    and p.id <> caller;

  if not found then raise exception 'This person is no longer a member under that username.'; end if;
end;
$$;

revoke execute on function public.remove_shared_group_member(uuid, text) from public, anon;
grant execute on function public.remove_shared_group_member(uuid, text) to authenticated;

commit;
