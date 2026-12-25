-- Apply shared-groups.sql before this migration.
begin;

create table public.group_invite_links (
  token uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  claimed_by uuid references auth.users(id) on delete set null,
  claimed_at timestamptz
);

alter table public.group_invite_links enable row level security;
revoke all on public.group_invite_links from public, anon, authenticated;

create function public.create_group_invite_link(p_group_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  invite_token uuid;
begin
  insert into public.group_invite_links (group_id)
  select id from public.groups where id = p_group_id and owner_id = auth.uid()
  returning token into invite_token;

  if invite_token is null then raise exception 'Only the group owner can create an invite link.'; end if;
  return invite_token;
end;
$$;

create function public.preview_group_invite_link(p_token uuid)
returns table (group_name text, owner_username text)
language sql stable security definer set search_path = ''
as $$
  select g.name, p.username
  from public.group_invite_links l
  join public.groups g on g.id = l.group_id
  join public.profiles p on p.id = g.owner_id
  where auth.uid() is not null
    and l.token = p_token
    and l.expires_at > now()
    and (l.claimed_at is null or l.claimed_by = auth.uid())
$$;

create function public.join_group_from_invite_link(p_token uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target_group uuid;
  group_owner uuid;
  invite public.group_invite_links%rowtype;
begin
  if caller is null then raise exception 'Sign in to join the group.'; end if;

  select group_id into target_group from public.group_invite_links where token = p_token;
  -- Use the same lock order as the username invitation flow.
  select owner_id into group_owner from public.groups where id = target_group for update;
  select * into invite from public.group_invite_links where token = p_token for update;

  if group_owner is null or not found or invite.expires_at <= now()
    or (invite.claimed_at is not null and invite.claimed_by is distinct from caller) then
    raise exception 'This invite link is no longer available.';
  end if;
  if caller = group_owner then raise exception 'You already own this group.'; end if;

  if invite.claimed_at is not null then
    if exists (select 1 from public.group_members
               where group_id = target_group and member_user_id = caller) then
      return;
    end if;
    raise exception 'This invite link has already been used.';
  end if;

  insert into public.group_members (group_id, member_user_id) values (target_group, caller)
  on conflict (group_id, member_user_id) do nothing;
  if not found then raise exception 'You are already a member of this group.'; end if;

  update public.group_invite_links
  set claimed_by = caller, claimed_at = now()
  where token = p_token;

  update public.group_invitations set status = 'accepted'
  where group_id = target_group and recipient_id = caller and status = 'pending';
end;
$$;

revoke execute on function public.create_group_invite_link(uuid),
  public.preview_group_invite_link(uuid), public.join_group_from_invite_link(uuid) from public, anon;
grant execute on function public.create_group_invite_link(uuid),
  public.preview_group_invite_link(uuid), public.join_group_from_invite_link(uuid) to authenticated;

commit;
