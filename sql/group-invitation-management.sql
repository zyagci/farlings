-- Apply shared-groups.sql and group-invite-links.sql first.
begin;

do $$
begin
  if to_regclass('public.group_invitations') is null then
    raise exception 'Missing public.group_invitations. Apply sql/shared-groups.sql in this Supabase project first.';
  end if;
  if to_regclass('public.group_invite_links') is null then
    raise exception 'Missing public.group_invite_links. Apply sql/group-invite-links.sql in this Supabase project first.';
  end if;
end;
$$;

create function public.list_owned_group_invitations(p_group_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'pending', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'username', p.username) order by p.username)
      from public.group_invitations i
      join public.profiles p on p.id = i.recipient_id
      where i.group_id = g.id and i.status = 'pending'
    ), '[]'::jsonb),
    'links', coalesce((
      select jsonb_agg(jsonb_build_object('token', l.token, 'expires_at', l.expires_at)
                       order by l.expires_at desc, l.token)
      from public.group_invite_links l
      where l.group_id = g.id and l.claimed_at is null and l.expires_at > now()
    ), '[]'::jsonb)
  )
  from public.groups g
  where g.id = p_group_id and g.owner_id = auth.uid()
$$;

create function public.cancel_owned_group_invitation(p_group_id uuid, p_invitation_id uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.groups where id = p_group_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Only the group owner can cancel an invitation.'; end if;

  delete from public.group_invitations
  where id = p_invitation_id and group_id = p_group_id and status = 'pending';
  if not found then raise exception 'This invitation is no longer pending.'; end if;
end;
$$;

create function public.revoke_owned_group_invite_link(p_group_id uuid, p_token uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.groups where id = p_group_id and owner_id = auth.uid() for update;
  if not found then raise exception 'Only the group owner can revoke a link.'; end if;

  delete from public.group_invite_links
  where group_id = p_group_id and token = p_token and claimed_at is null;
  if not found then raise exception 'This invite link has already been used or revoked.'; end if;
end;
$$;

revoke execute on function public.list_owned_group_invitations(uuid),
  public.cancel_owned_group_invitation(uuid, uuid),
  public.revoke_owned_group_invite_link(uuid, uuid) from public, anon;
grant execute on function public.list_owned_group_invitations(uuid),
  public.cancel_owned_group_invitation(uuid, uuid),
  public.revoke_owned_group_invite_link(uuid, uuid) to authenticated;

commit;
