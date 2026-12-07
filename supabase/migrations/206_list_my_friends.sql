-- ════════════════════════════════════════════════════════════════════
--  206_list_my_friends — Friends UI under follows own-rows RLS (mig 189).
--
--  Slice A locked Friend = mutual citizen follow (no request table). Me →
--  Friends could not list mutuals because follows_select_own only shows
--  outbound rows. This SECURITY DEFINER reader returns the caller's mutual
--  friends who are not approved Contributors (those stay under "Contributors
--  you follow"). Empty set when signed out. Never raises.
--
--  Expected advisor: +1 WARN authenticated SECURITY DEFINER executable
--  (signed-in only). 0 ERROR.
--  After apply: docs/audit/probes/206_list_my_friends.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

create or replace function public.list_my_friends(p_limit integer default 100)
returns table (
  id uuid,
  display_name text,
  avatar_url text,
  handle text
)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(
           nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''),
           'Citizen'
         ) as display_name,
         p.avatar_url,
         p.handle
    from public.follows f1
    join public.follows f2
      on f2.follower_id = f1.followee_id
     and f2.followee_id = f1.follower_id
    join public.profiles p on p.id = f1.followee_id
   where (select auth.uid()) is not null
     and f1.follower_id = (select auth.uid())
     and p.deleted_at is null
     and coalesce(p.contributor_status, 'not_applied') is distinct from 'approved'
   order by lower(
     coalesce(
       nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''),
       'Citizen'
     )
   ), p.id
   limit greatest(least(coalesce(p_limit, 100), 200), 1);
$$;

revoke all on function public.list_my_friends(integer) from public, anon;
grant execute on function public.list_my_friends(integer) to authenticated, service_role;

comment on function public.list_my_friends(integer) is
  'Caller''s mutual citizen friends (bidirectional follows; not approved Contributors). Empty when signed out. Cap 1..200.';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop function if exists public.list_my_friends(integer);
-- commit;
