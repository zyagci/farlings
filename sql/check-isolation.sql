-- Read-only. Run in the Supabase SQL Editor with visibility across owners.
select
  (select count(*) from public.friend_notes n
   join public.friends f on f.id = n.friend_id
   where n.owner_id <> f.owner_id) as mismatched_notes,
  (select count(*) from public.friend_dates d
   join public.friends f on f.id = d.friend_id
   where d.owner_id <> f.owner_id) as mismatched_dates,
  (select count(*) from public.group_members m
   join public.groups g on g.id = m.group_id
   join public.friends f on f.id = m.friend_id
   where g.owner_id <> f.owner_id) as mismatched_group_friends,
  (select count(*) from public.group_members m
   join public.groups g on g.id = m.group_id
   where m.member_user_id <> g.owner_id) as other_user_memberships;
