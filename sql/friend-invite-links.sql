-- Apply friend-requests.sql before this migration.
begin;

create table public.friend_invite_links (
  token uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '7 days'),
  claimed_by uuid references public.profiles(id) on delete cascade,
  request_id uuid references public.friend_requests(id) on delete set null
);

alter table public.friend_invite_links enable row level security;
revoke all on public.friend_invite_links from public, anon, authenticated;

create function public.create_friend_invite_link()
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  invite_token uuid;
begin
  insert into public.friend_invite_links (sender_id)
  select id from public.profiles where id = auth.uid()
  returning token into invite_token;

  if invite_token is null then raise exception 'Set up your profile before sharing an invite.'; end if;
  return invite_token;
end;
$$;

create function public.claim_friend_invite_link(p_token uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  invite public.friend_invite_links%rowtype;
  linked_request uuid;
begin
  if caller is null then raise exception 'Sign in to open the invite.'; end if;

  select * into invite from public.friend_invite_links where token = p_token for update;
  if not found then raise exception 'This invite link is unavailable.'; end if;
  if invite.sender_id = caller then raise exception 'Share this invite link with your friend.'; end if;

  if invite.claimed_by = caller then
    return invite.request_id;
  end if;
  if invite.claimed_by is not null or invite.expires_at <= now() then
    raise exception 'This invite link has expired or already been used. Ask for a new link.';
  end if;

  -- Use the same pair lock as username requests and responses.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    least(caller, invite.sender_id)::text || greatest(caller, invite.sender_id)::text, 0
  ));

  if exists (select 1 from public.friends
             where owner_id = caller and friend_id = invite.sender_id) then
    return null;
  end if;

  -- Reuse an existing pending request. If it went the other way, the
  -- sender's link lets the opener review and accept it as an incoming request.
  update public.friend_requests
  set sender_id = invite.sender_id, recipient_id = caller
  where status = 'pending'
    and ((sender_id = caller and recipient_id = invite.sender_id)
      or (sender_id = invite.sender_id and recipient_id = caller))
  returning id into linked_request;

  if linked_request is null then
    insert into public.friend_requests (sender_id, recipient_id)
    values (invite.sender_id, caller)
    returning id into linked_request;
  end if;

  update public.friend_invite_links
  set claimed_by = caller, request_id = linked_request
  where token = p_token;

  return linked_request;
end;
$$;

revoke execute on function public.create_friend_invite_link(),
  public.claim_friend_invite_link(uuid) from public, anon;
grant execute on function public.create_friend_invite_link(),
  public.claim_friend_invite_link(uuid) to authenticated;

commit;
