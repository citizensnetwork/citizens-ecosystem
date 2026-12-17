-- ════════════════════════════════════════════════════════════════════
--  212_event_place_purpose_bring
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/212_event_place_purpose_bring.probe.sql and the security advisor (0 ERROR, 0 new findings: one trigger
--  function is added, with no execute grant to any API role).
--
--  Founder decision, 2026-12-17 (Connect card and page spec, Q1 to Q9 approved): an Event says WHERE it happens (a Place of its
--  organiser), WHAT IT IS FOR (a short purpose) and WHAT TO BRING OR PREPARE (a short list). Until now the app guessed the place
--  from the owner's `associatedEventIds`.
--
--  Three nullable / defaulted columns on public.events, so every existing row and every existing writer is unchanged:
--    place_id     uuid  references places(id) on delete set null   the place the event happens at
--    purpose      text  1 to 280 characters, or null
--    bring_items  text[] at most 12 items, each 1 to 80 characters (trimmed, blanks dropped by the trigger)
--
--  SECURITY (RLS is the only isolation wall):
--    * No policy changes. Reading and writing these columns follows the existing events policies ("Published events visible to
--      all, drafts to creator only"; "Owners or admins can update/delete events"). Nothing here widens who can write an event.
--    * A BEFORE trigger refuses a place_id that is not a place of the event's organiser (events.created_by). Otherwise one
--      organiser could attach their event to another organiser's place and borrow its page. The check reads one boolean from
--      public.places with the function owner's rights (SECURITY DEFINER, empty-ish search_path); it returns no row data.
--    * The trigger function has no execute grant for anon, authenticated or public: only the trigger machinery runs it.
--    * Text is length-capped and control characters are refused, so the columns cannot carry markup-sized payloads or bidi
--      tricks. The app renders them as plain text only.
--    * place_id is public information already (the event is public and the place is public when published). A draft or
--      cancelled place stays hidden by its own policy: the feed returns the id only, and the page reads the place through
--      /api/v1/places, which filters on status.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.events add column if not exists place_id uuid references public.places(id) on delete set null;
alter table public.events add column if not exists purpose text;
alter table public.events add column if not exists bring_items text[] not null default '{}';

alter table public.events drop constraint if exists events_purpose_len;
alter table public.events add constraint events_purpose_len
  check (purpose is null or char_length(purpose) between 1 and 280);

alter table public.events drop constraint if exists events_bring_items_count;
alter table public.events add constraint events_bring_items_count
  check (cardinality(bring_items) <= 12);

create index if not exists events_place_id_idx on public.events(place_id) where place_id is not null;

create or replace function public.events_validate_place_purpose_bring()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  item text;
  clean text[] := '{}';
begin
  if new.purpose is not null then
    new.purpose := nullif(btrim(new.purpose), '');
    if new.purpose is not null and new.purpose ~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]' then
      raise exception 'purpose has characters that are not allowed' using errcode = '23514';
    end if;
  end if;

  if new.bring_items is null then
    new.bring_items := '{}';
  end if;
  foreach item in array new.bring_items loop
    item := btrim(coalesce(item, ''));
    if item = '' then
      continue;
    end if;
    if char_length(item) > 80 then
      raise exception 'a bring item is longer than 80 characters' using errcode = '23514';
    end if;
    if item ~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]' then
      raise exception 'a bring item has characters that are not allowed' using errcode = '23514';
    end if;
    clean := array_append(clean, item);
  end loop;
  new.bring_items := clean;

  if new.place_id is not null
     and (tg_op = 'INSERT' or new.place_id is distinct from old.place_id or new.created_by is distinct from old.created_by) then
    if not exists (select 1 from public.places p where p.id = new.place_id and p.created_by = new.created_by) then
      raise exception 'place_id must be a place of the event''s organiser' using errcode = '23514';
    end if;
  end if;

  return new;
end;
$$;

revoke all on function public.events_validate_place_purpose_bring() from public, anon, authenticated;

drop trigger if exists events_validate_place_purpose_bring_trg on public.events;
create trigger events_validate_place_purpose_bring_trg
  before insert or update of place_id, purpose, bring_items, created_by on public.events
  for each row execute function public.events_validate_place_purpose_bring();

comment on column public.events.place_id is 'The place the event happens at; must be a place of the event organiser (trigger).';
comment on column public.events.purpose is 'What the event is for: one short plain-text line, up to 280 characters.';
comment on column public.events.bring_items is 'What to bring or prepare: up to 12 short plain-text items.';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- drop trigger if exists events_validate_place_purpose_bring_trg on public.events;
-- drop function if exists public.events_validate_place_purpose_bring();
-- drop index if exists public.events_place_id_idx;
-- alter table public.events drop column if exists bring_items, drop column if exists purpose, drop column if exists place_id;
