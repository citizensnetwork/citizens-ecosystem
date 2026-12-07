-- ════════════════════════════════════════════════════════════════════
--  203_people_attending — Slice A step 4 (founder yes in chat 2026-12-05).
--
--  RSVPs are readable only by the owner and the event organiser (RLS), so the
--  public "People attending" surface cannot be a plain select. This file adds
--  one SECURITY DEFINER reader that returns ONLY discoverable attenders,
--  respects events.attendees_visible, and never raises.
--
--  people_attending_event(p_event):
--    rows (id, display_name, avatar_url, handle) — first name only, max 20
--    attendees_visible = 'public'         → anon + signed-in
--    attendees_visible = 'authenticated'  → signed-in only
--    attendees_visible = 'count_only'     → zero identity rows
--    private / cancelled / unread / junk  → zero rows
--    discoverable = true, attending only, not deleted, not blocked either way
--
--  Expected advisor: +1 WARN anon_security_definer_function_executable
--  (on purpose, like get_active_map_bubbles); 0 ERROR.
--  After apply: docs/audit/probes/203_people_attending.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

create or replace function public.people_attending_event(p_event uuid)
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
   limit 20;
$$;

revoke all on function public.people_attending_event(uuid) from public;
grant execute on function public.people_attending_event(uuid)
  to anon, authenticated, service_role;

comment on function public.people_attending_event(uuid) is
  'Discoverable citizens attending one published event the caller may read: id, first-name display_name, avatar_url, handle. Honours events.attendees_visible (public / authenticated / count_only). Empty set, never an error, when the list is not allowed.';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop function if exists public.people_attending_event(uuid);
-- commit;
