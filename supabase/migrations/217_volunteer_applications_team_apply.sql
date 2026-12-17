-- ════════════════════════════════════════════════════════════════════
--  217_volunteer_applications_team_apply
--
--  NOT APPLIED. Needs the founder's yes in chat first (database and security change). After applying, run
--  docs/audit/probes/217_volunteer_applications_team_apply.probe.sql and the security advisor (0 ERROR, 0 new findings:
--  no new table, RLS stays on, one new invoker trigger function with no execute grants).
--
--  Founder decision, 2026-12-17 (Connect card and page spec, Q1 to Q9 approved): a Contributor's page has the actions
--  Connect, Message, Volunteer and Apply (to be a part of). Volunteer (for a place or an event that is open to volunteers)
--  already exists. Apply is new: a person asks to join a Contributor's team.
--
--  What this changes on public.volunteer_applications (the same table, the same review screen and API):
--    * entity_type also allows 'team'. For a team application entity_id is the Contributor's own profile id, so one person
--      has at most one application per Contributor (the existing unique key).
--    * Writes are tightened and made explicit, because Apply makes this table a bigger surface than it was:
--        - Insert: only as oneself, always as a pending application with no response text, never for oneself, and only for
--          something real: an approved, visible Contributor and a person who is not already on (or invited to) its team;
--          or an event or place of that Contributor that is open to volunteers.
--        - Update: the person applying can only withdraw (pending or approved to withdrawn); the Contributor, an active team
--          editor of that Contributor or an admin reviews (status and a short response). Nobody can change who, what or
--          for whom an application is, and a withdrawn application is final.
--        - Column rights back this up: insert and update are granted per column, and anon cannot write at all.
--        - Reading: the applicant, the Contributor, an active team editor of that Contributor, or an admin.
--    * No new table, no service_role path, no RPC. The notification to the Contributor still goes through the existing
--      route, as it does today for events and places.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.volunteer_applications drop constraint if exists volunteer_applications_entity_type_check;
alter table public.volunteer_applications
  add constraint volunteer_applications_entity_type_check check (entity_type in ('event', 'place', 'team'));

alter table public.volunteer_applications drop constraint if exists volunteer_applications_message_text_ok;
alter table public.volunteer_applications
  add constraint volunteer_applications_message_text_ok
  check (message is null or message !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]') not valid;

alter table public.volunteer_applications enable row level security;

revoke all on table public.volunteer_applications from public, anon, authenticated;
grant select on table public.volunteer_applications to authenticated;
grant insert (applicant_id, contributor_id, entity_type, entity_id, message, status) on table public.volunteer_applications to authenticated;
grant update (status, response_message) on table public.volunteer_applications to authenticated;
grant all on table public.volunteer_applications to service_role;

drop policy if exists volunteer_select on public.volunteer_applications;
create policy volunteer_select on public.volunteer_applications
  for select to authenticated
  using (
    applicant_id = (select auth.uid())
    or contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  );

drop policy if exists volunteer_insert on public.volunteer_applications;
create policy volunteer_insert on public.volunteer_applications
  for insert to authenticated
  with check (
    applicant_id = (select auth.uid())
    and status = 'pending'
    and response_message is null
    and applicant_id <> contributor_id
    and (
      (
        entity_type = 'team'
        and entity_id = contributor_id
        and exists (
          select 1 from public.profiles p
          where p.id = volunteer_applications.contributor_id
            and p.role = 'contributor'
            and p.contributor_status = 'approved'
            and coalesce(p.contributor_hidden, false) = false
            and p.deleted_at is null
        )
        and not exists (
          select 1 from public.team_memberships t
          where t.contributor_id = volunteer_applications.contributor_id
            and t.member_id = (select auth.uid())
            and t.status in ('active', 'pending')
        )
      )
      or (
        entity_type = 'event'
        and exists (
          select 1 from public.events e
          where e.id = volunteer_applications.entity_id
            and e.created_by = volunteer_applications.contributor_id
            and e.volunteer_openings
        )
      )
      or (
        entity_type = 'place'
        and exists (
          select 1 from public.places pl
          where pl.id = volunteer_applications.entity_id
            and pl.created_by = volunteer_applications.contributor_id
            and pl.volunteer_openings
        )
      )
    )
  );

drop policy if exists volunteer_update on public.volunteer_applications;
create policy volunteer_update on public.volunteer_applications
  for update to authenticated
  using (
    applicant_id = (select auth.uid())
    or contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  )
  with check (
    applicant_id = (select auth.uid())
    or contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  );

-- Who may do what to an existing application. Runs as the caller, so auth.uid() is the caller; no JWT (service role, which
-- only inserts notifications today) and admins pass.
create or replace function public.volunteer_applications_guard()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  me uuid := (select auth.uid());
  reviewer boolean;
begin
  if me is null or (select public.is_admin()) then
    new.updated_at := now();
    return new;
  end if;

  if new.id is distinct from old.id
     or new.applicant_id is distinct from old.applicant_id
     or new.contributor_id is distinct from old.contributor_id
     or new.entity_type is distinct from old.entity_type
     or new.entity_id is distinct from old.entity_id
     or new.message is distinct from old.message
     or new.created_at is distinct from old.created_at then
    raise exception 'volunteer application: only the status and the response can change' using errcode = '42501';
  end if;

  reviewer := me = old.contributor_id or (select public.is_active_team_member(old.contributor_id, array['editor']));

  if old.status = 'withdrawn' and new.status is distinct from old.status then
    raise exception 'volunteer application: a withdrawn application is final' using errcode = '42501';
  end if;

  if not reviewer then
    -- the applicant: withdraw only, response untouched
    if new.status is distinct from 'withdrawn'
       or old.status not in ('pending', 'approved')
       or new.response_message is distinct from old.response_message then
      raise exception 'volunteer application: you can only withdraw your own application' using errcode = '42501';
    end if;
  elsif new.status = 'withdrawn' and old.status is distinct from 'withdrawn' then
    raise exception 'volunteer application: only the applicant can withdraw it' using errcode = '42501';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists volunteer_applications_guard on public.volunteer_applications;
create trigger volunteer_applications_guard
  before update on public.volunteer_applications
  for each row execute function public.volunteer_applications_guard();

revoke all on function public.volunteer_applications_guard() from public, anon, authenticated;

commit;
