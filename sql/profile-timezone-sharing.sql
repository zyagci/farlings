-- Apply friend-requests.sql first.
begin;

do $$
begin
  if to_regclass('public.friend_requests') is null then
    raise exception 'Missing public.friend_requests. Apply sql/friend-requests.sql in this Supabase project first.';
  end if;
end;
$$;

create table public.profile_shared_timezones (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  timezone text not null
);

alter table public.profile_shared_timezones enable row level security;
revoke all on public.profile_shared_timezones from public, anon, authenticated;
grant select on public.profile_shared_timezones to authenticated;

create policy "Users can read their own shared timezone"
on public.profile_shared_timezones for select to authenticated
using (user_id = (select auth.uid()));

create function public.set_my_shared_timezone(p_timezone text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Sign in first.'; end if;
  if p_timezone is null then
    delete from public.profile_shared_timezones where user_id = caller;
    return;
  end if;

  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Choose a valid time zone.';
  end if;

  insert into public.profile_shared_timezones (user_id, timezone) values (caller, p_timezone)
  on conflict (user_id) do update set timezone = excluded.timezone;
end;
$$;

create function public.my_friends_shared_timezones()
returns table (friend_row_id uuid, timezone text)
language sql stable security definer set search_path = ''
as $$
  select f.id, shared.timezone
  from public.friends f
  join public.profile_shared_timezones shared on shared.user_id = f.friend_id
  where f.owner_id = auth.uid()
    and exists (
      select 1 from public.friends reciprocal
      where reciprocal.owner_id = f.friend_id and reciprocal.friend_id = f.owner_id
    )
    and exists (
      select 1 from public.friend_requests request
      where request.status = 'accepted'
        and ((request.sender_id = f.owner_id and request.recipient_id = f.friend_id)
          or (request.sender_id = f.friend_id and request.recipient_id = f.owner_id))
    )
$$;

revoke execute on function public.set_my_shared_timezone(text),
  public.my_friends_shared_timezones() from public, anon;
grant execute on function public.set_my_shared_timezone(text),
  public.my_friends_shared_timezones() to authenticated;

commit;
