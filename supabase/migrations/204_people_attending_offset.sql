-- ════════════════════════════════════════════════════════════════════
--  204_people_attending_offset — Slice A optional polish (pagination).
--
--  people_attending_event stayed at a hard limit of 20. Organisers with
--  larger discoverable RSVP lists need a stable offset so "See more" can
--  page without a second reader. Same security rules as 203; only the
--  signature grows by p_offset (default 0).
--
--  DROP + CREATE: CREATE OR REPLACE cannot change the argument list.
--  Call sites that pass only p_event keep working (default offset 0).
--
--  Expected advisor: same +1 WARN anon_security_definer_function_executable
--  (intentional, as in 203). 0 ERROR.
--  After apply: docs/audit/probes/204_people_attending_offset.probe.sql
--  + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

drop function if exists public.people_attending_event(uuid);

create function public.people_attending_event(
  p_event uuid,
  p_offset integer default 0
)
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
    from public.rsvps r
    join public.profiles p on p.id = r.user_id
    join public.events e on e.id = r.event_id
   where p_event is not null
     and e.id = p_event
     and e.status = 'published'
     and (
       coalesce(e.visibility, 'public') is distinct from 'private'
       or public.caller_may_read_private_event(p_event)
     )
     and (
       (e.attendees_visible = 'public')
       or (
         e.attendees_visible = 'authenticated'
         and (select auth.uid()) is not null
       )
     )
     and r.event_id = p_event
     and r.status = 'attending'
     and p.discoverable is true
     and p.deleted_at is null
     and (
       (select auth.uid()) is null
       or not exists (
         select 1 from public.user_blocks b
         where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
            or (b.blocker_id = p.id and b.blocked_id = (select auth.uid()))
       )
     )
   order by lower(
     coalesce(
       nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''),
       'Citizen'
     )
   ), p.id
   limit 20
  offset greatest(coalesce(p_offset, 0), 0);
$$;

revoke all on function public.people_attending_event(uuid, integer) from public;
grant execute on function public.people_attending_event(uuid, integer)
  to anon, authenticated, service_role;

comment on function public.people_attending_event(uuid, integer) is
  'Discoverable citizens attending one published event the caller may read: id, first-name display_name, avatar_url, handle. Honours events.attendees_visible (public / authenticated / count_only). p_offset pages past the first 20 (clamped at 0). Empty set, never an error, when the list is not allowed.';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop function if exists public.people_attending_event(uuid, integer);
-- -- restore 203 signature (limit 20, no offset) from
-- -- supabase/migrations/203_people_attending.sql if needed
-- commit;
