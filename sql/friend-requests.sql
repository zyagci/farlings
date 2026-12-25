begin;

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  recipient_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined')),
  created_at timestamptz not null default now(),
  check (sender_id <> recipient_id)
);

create unique index friend_requests_pending_pair on public.friend_requests
  (least(sender_id, recipient_id), greatest(sender_id, recipient_id))
  where status = 'pending';

alter table public.friend_requests enable row level security;
revoke all on public.friend_requests from public, anon, authenticated;
grant select on public.friend_requests to authenticated;

create policy "Participants can read their friend requests"
on public.friend_requests for select to authenticated
using ((select auth.uid()) in (sender_id, recipient_id));

create function public.send_friend_request(p_username text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  target uuid;
begin
  if caller is null then raise exception 'Sign in first.'; end if;

  select id into target from public.profiles where username = lower(btrim(p_username));
  if target is null then raise exception 'No account has that username.'; end if;
  if target = caller then raise exception 'Choose another username.'; end if;

  -- Serialize sends and responses for the same pair.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    least(caller, target)::text || greatest(caller, target)::text, 0
  ));

  if exists (select 1 from public.friends
             where owner_id = caller and friend_id = target) then
    raise exception 'This person is already in your circle.';
  end if;

  insert into public.friend_requests (sender_id, recipient_id)
  values (caller, target)
  on conflict do nothing;

  if not found then raise exception 'A request is already pending between you.'; end if;
end;
$$;

create function public.respond_to_friend_request(p_request_id uuid, p_accept boolean)
returns setof public.friends
language plpgsql
security definer
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  sender uuid;
begin
  select sender_id into sender from public.friend_requests
  where id = p_request_id and recipient_id = caller and status = 'pending';
  if sender is null then raise exception 'This request is no longer pending.'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    least(caller, sender)::text || greatest(caller, sender)::text, 0
  ));

  update public.friend_requests
  set status = case when p_accept then 'accepted' else 'declined' end
  where id = p_request_id and recipient_id = caller and status = 'pending';
  if not found then raise exception 'This request is no longer pending.'; end if;

  if p_accept then
    insert into public.friends (owner_id, friend_id, name, city, country, timezone, color, is_favorite)
    select pair.owner_id, profile.id, profile.display_name, 'UTC', 'Location unset', 'UTC', '#B98568', false
    from (values (caller, sender), (sender, caller)) as pair(owner_id, friend_id)
    join public.profiles profile on profile.id = pair.friend_id
    on conflict (owner_id, friend_id) do nothing;

    return query select f.* from public.friends f
    where f.owner_id = caller and f.friend_id = sender;
  end if;
end;
$$;

revoke execute on function public.send_friend_request(text) from public, anon;
revoke execute on function public.respond_to_friend_request(uuid, boolean) from public, anon;
grant execute on function public.send_friend_request(text) to authenticated;
grant execute on function public.respond_to_friend_request(uuid, boolean) to authenticated;

commit;
