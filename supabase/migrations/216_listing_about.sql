-- ════════════════════════════════════════════════════════════════════
--  216_listing_about
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/216_listing_about.probe.sql and the security advisor (0 ERROR, 0 new findings: one new table, RLS on,
--  explicit policies, one invoker trigger function).
--
--  Founder decision, 2026-12-17 (Connect card and page spec, Q1 to Q9 approved): a Contributor's page and each of their
--  Places can carry five optional "About" sections: History, Beliefs, How to get involved, Vision, Schedules.
--
--  One row per listing: place_id IS NULL is the Contributor's own About, place_id set is that Place's. Five nullable text
--  columns; an empty section is null and is never shown.
--
--  SECURITY (RLS is the only isolation wall):
--    * Read: anon and signed-in people read a row while its listing is public: the Contributor is approved, not hidden and
--      not deleted (the same rule as news_posts, migration 192), and for a Place row the place itself must be visible to the
--      reader (the places policies decide). The owner and an admin always read their own.
--    * Write: only the Contributor themselves (an approved, non-deleted Contributor, or an admin) and an active team editor
--      of that Contributor (is_active_team_member, migration 193). A Place row may only be created for a place that
--      Contributor owns (places.created_by).
--    * Column rights: insert (contributor_id, place_id and the five texts); update only the five texts, so a row can never be
--      moved to another listing. No service_role path, no API route.
--    * Text: each section is 1 to 2000 characters when present, no control (other than tab and line breaks) or
--      bidi-override characters; a trigger trims and turns blank into null. The app renders plain text only.
-- ════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.listing_about (
  id             uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.profiles(id) on delete cascade,
  place_id       uuid references public.places(id) on delete cascade,
  history        text,
  beliefs        text,
  involved       text,
  vision         text,
  schedules      text,
  updated_at     timestamptz not null default now(),
  constraint listing_about_history_ok   check (history   is null or (char_length(history)   between 1 and 2000 and history   !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  constraint listing_about_beliefs_ok   check (beliefs   is null or (char_length(beliefs)   between 1 and 2000 and beliefs   !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  constraint listing_about_involved_ok  check (involved  is null or (char_length(involved)  between 1 and 2000 and involved  !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  constraint listing_about_vision_ok    check (vision    is null or (char_length(vision)    between 1 and 2000 and vision    !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  constraint listing_about_schedules_ok check (schedules is null or (char_length(schedules) between 1 and 2000 and schedules !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]'))
);

-- One row for the Contributor, one for each of their places.
create unique index if not exists listing_about_contributor_uidx on public.listing_about (contributor_id) where place_id is null;
create unique index if not exists listing_about_place_uidx on public.listing_about (place_id) where place_id is not null;
create index if not exists listing_about_place_contributor_idx on public.listing_about (contributor_id, place_id);

comment on table public.listing_about is
  'Optional About sections (history, beliefs, involved, vision, schedules) of a Contributor (place_id null) or one of their places (mig 216). Public with the listing; written only by the owner or an active team editor.';

alter table public.listing_about enable row level security;

revoke all on table public.listing_about from public, anon, authenticated;
grant select on table public.listing_about to anon, authenticated;
grant insert (contributor_id, place_id, history, beliefs, involved, vision, schedules) on table public.listing_about to authenticated;
grant update (history, beliefs, involved, vision, schedules) on table public.listing_about to authenticated;
grant delete on table public.listing_about to authenticated;
grant all on table public.listing_about to service_role;

drop policy if exists listing_about_select on public.listing_about;
create policy listing_about_select on public.listing_about
  for select to anon, authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (
      exists (
        select 1 from public.profiles p
        where p.id = listing_about.contributor_id
          and p.role = 'contributor'
          and p.contributor_status = 'approved'
          and coalesce(p.contributor_hidden, false) = false
          and p.deleted_at is null
      )
      and (
        listing_about.place_id is null
        or exists (select 1 from public.places pl where pl.id = listing_about.place_id)
      )
    )
  );

-- Who may write the About of a Contributor: themselves (approved Contributor or admin) or an active editor of that Contributor.
drop policy if exists listing_about_insert on public.listing_about;
create policy listing_about_insert on public.listing_about
  for insert to authenticated
  with check (
    (
      (
        contributor_id = (select auth.uid())
        and exists (
          select 1 from public.profiles p
          where p.id = (select auth.uid())
            and p.deleted_at is null
            and (p.role = 'admin' or (p.role = 'contributor' and p.contributor_status = 'approved'))
        )
      )
      or (select public.is_admin())
      or (select public.is_active_team_member(contributor_id, array['editor']))
    )
    and (
      place_id is null
      or exists (select 1 from public.places pl where pl.id = listing_about.place_id and pl.created_by = listing_about.contributor_id)
    )
  );

drop policy if exists listing_about_update on public.listing_about;
create policy listing_about_update on public.listing_about
  for update to authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  )
  with check (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  );

drop policy if exists listing_about_delete on public.listing_about;
create policy listing_about_delete on public.listing_about
  for delete to authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or (select public.is_active_team_member(contributor_id, array['editor']))
  );

-- Trim every section, turn a blank one into null, stamp the edit time.
create or replace function public.listing_about_normalise()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.history   := nullif(regexp_replace(new.history,   '^\s+|\s+$', '', 'g'), '');
  new.beliefs   := nullif(regexp_replace(new.beliefs,   '^\s+|\s+$', '', 'g'), '');
  new.involved  := nullif(regexp_replace(new.involved,  '^\s+|\s+$', '', 'g'), '');
  new.vision    := nullif(regexp_replace(new.vision,    '^\s+|\s+$', '', 'g'), '');
  new.schedules := nullif(regexp_replace(new.schedules, '^\s+|\s+$', '', 'g'), '');
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists listing_about_normalise on public.listing_about;
create trigger listing_about_normalise
  before insert or update on public.listing_about
  for each row execute function public.listing_about_normalise();

revoke all on function public.listing_about_normalise() from public, anon, authenticated;

commit;
