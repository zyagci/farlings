begin;

create table public.group_invitations (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  unique (group_id, recipient_id)
);

alter table public.group_invitations enable row level security;
revoke all on public.group_invitations from public, anon, authenticated;

create function public.invite_to_owned_group(p_group_id uuid, p_username text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target uuid;
begin
  perform 1 from public.groups
  where id = p_group_id and owner_id = caller for update;
  if not found then raise exception 'Only the group owner can invite people.'; end if;

  select id into target from public.profiles where username = lower(btrim(p_username));
  if target is null then raise exception 'No account has that username.'; end if;
  if target = caller then raise exception 'You already own this group.'; end if;
  if exists (select 1 from public.group_members where group_id = p_group_id and member_user_id = target)
    then raise exception 'This person is already a member.'; end if;

  insert into public.group_invitations (group_id, recipient_id)
  values (p_group_id, target)
  on conflict (group_id, recipient_id) do update set status = 'pending'
  where group_invitations.status <> 'pending';
  if not found then raise exception 'An invitation is already pending.'; end if;
end;
$$;

create function public.respond_to_group_invitation(p_invitation_id uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target_group uuid;
begin
  select group_id into target_group from public.group_invitations
  where id = p_invitation_id and recipient_id = caller and status = 'pending';
  if target_group is null then raise exception 'This invitation is no longer pending.'; end if;

  perform 1 from public.groups where id = target_group for update;
  update public.group_invitations
  set status = case when p_accept then 'accepted' else 'declined' end
  where id = p_invitation_id and recipient_id = caller and status = 'pending';
  if not found then raise exception 'This invitation is no longer pending.'; end if;

  if p_accept then
    insert into public.group_members (group_id, member_user_id)
    values (target_group, caller)
    on conflict (group_id, member_user_id) do nothing;
  end if;
end;
$$;

create function public.my_group_invitations()
returns table (id uuid, group_name text, owner_username text)
language sql stable security definer set search_path = ''
as $$
  select i.id, g.name, p.username
  from public.group_invitations i
  join public.groups g on g.id = i.group_id
  join public.profiles p on p.id = g.owner_id
  where i.recipient_id = auth.uid() and i.status = 'pending'
  order by g.name, i.id
$$;

create function public.my_shared_groups()
returns table (id uuid, name text, description text, owner_username text, is_owner boolean, members text[])
language sql stable security definer set search_path = ''
as $$
  select g.id, g.name, g.description, p_owner.username, g.owner_id = auth.uid(),
         array(select p.username
               from public.group_members m
               join public.profiles p on p.id = m.member_user_id
               where m.group_id = g.id and m.member_user_id <> g.owner_id
               order by p.username)
  from public.groups g
  join public.profiles p_owner on p_owner.id = g.owner_id
  where (g.owner_id = auth.uid() and exists (
           select 1 from public.group_members m
           where m.group_id = g.id and m.member_user_id <> g.owner_id
         ))
     or exists (
           select 1 from public.group_members m
           where m.group_id = g.id and m.member_user_id = auth.uid() and g.owner_id <> auth.uid()
         )
  order by g.name, g.id
$$;

revoke execute on function public.invite_to_owned_group(uuid, text),
  public.respond_to_group_invitation(uuid, boolean), public.my_group_invitations(),
  public.my_shared_groups() from public, anon;
grant execute on function public.invite_to_owned_group(uuid, text),
  public.respond_to_group_invitation(uuid, boolean), public.my_group_invitations(),
  public.my_shared_groups() to authenticated;

commit;
