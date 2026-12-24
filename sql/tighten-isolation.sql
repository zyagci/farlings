-- Review check-isolation.sql first. This only changes policies.
begin;

alter policy "Users can update their own friend notes" on public.friend_notes
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (
    select 1 from public.friends f
    where f.id = friend_notes.friend_id and f.owner_id = auth.uid()
  ));

alter policy "Users can update their own friend dates" on public.friend_dates
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid() and exists (
    select 1 from public.friends f
    where f.id = friend_dates.friend_id and f.owner_id = auth.uid()
  ));

-- Until invitations exist, allow only self and owned friend records.
alter policy "Group owners can add members" on public.group_members
  with check (
    exists (select 1 from public.groups g
            where g.id = group_members.group_id and g.owner_id = auth.uid())
    and (
      member_user_id = auth.uid()
      or exists (select 1 from public.friends f
                 where f.id = group_members.friend_id and f.owner_id = auth.uid())
    )
  );

commit;
