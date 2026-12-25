-- Read-only. Run with visibility across owners. Returns counts only.
-- A shared legacy ID is a clue, not proof that two records are copies.
with imports as (
  select 'friends' as kind, owner_id, legacy_id, null::uuid as parent_id
  from public.friends
  union all
  select 'groups', owner_id, legacy_id, null::uuid from public.groups
  union all
  select 'dates', owner_id, legacy_id, friend_id from public.friend_dates
), per_owner as (
  select kind, owner_id, legacy_id, parent_id, count(*) as copies
  from imports
  where legacy_id is not null
  group by kind, owner_id, legacy_id, parent_id
), per_id as (
  select kind, legacy_id, count(distinct owner_id) as owners,
         sum(copies) as imported_rows, sum(copies - 1) as extra_rows
  from per_owner
  group by kind, legacy_id
)
select kinds.kind,
       coalesce(sum(imported_rows), 0) as imported_rows,
       coalesce(sum(extra_rows), 0) as same_owner_extra_rows,
       count(*) filter (where owners > 1) as ids_across_accounts
from (values ('friends'), ('groups'), ('dates')) as kinds(kind)
left join per_id using (kind)
group by kinds.kind
order by kinds.kind;
