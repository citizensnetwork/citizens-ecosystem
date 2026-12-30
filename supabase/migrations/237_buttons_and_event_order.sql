-- ════════════════════════════════════════════════════════════════════
--  237 · Every button in the owner's own order, and an event's own order
--  ------------------------------------------------------------------
--  Founder, 2026-12-29, trying the page editor: "have two hero buttons ... and have the rest of the buttons interchangeable / editable",
--  and for an event "allow that structure selection to be available in the event selection process ... and not have it determined by
--  another default preference".
--
--    display_groups      a new part, 'rest': the buttons after the main ones, in order. Chosen: only those show. The part 'button' stays
--                        what it was, the main ones beside Connect, and can now be any button there is (the new options are no default,
--                        so nothing changes by itself)
--    event / section     two more rows an event is made of, 'details' and 'updates'. They always show; the order says where
--    place_looks.rest    the same for one place, where it differs from its organisation
--    listing_details     sections, buttons, rest: how one event is set out. null = as its organisation's events are
--
--  SECURITY. No new table and no new policy: both tables keep the rules of migrations 227 and 235 (read with the listing itself, written
--  by whoever may edit it). Only the new columns are granted. Every key is checked against display_options, a button list against `most`.
--  Probe: docs/audit/probes/237_buttons_and_event_order.probe.sql. Rollback at the foot.
-- ════════════════════════════════════════════════════════════════════
begin;

-- ── what can be chosen ────────────────────────────────────────────────
alter table public.display_groups drop constraint display_groups_part_check,
  add constraint display_groups_part_check check (part in ('section', 'button', 'social', 'rest'));
comment on table public.display_groups is
  'Mig 225, 235, 237: what can be chosen where. profile, page = the full page; contributor, place, event = that kind''s map pull-up; pull_up = shared by all three. button = the main ones beside Connect, rest = the ones after them. most = how many at once (null = no limit).';

insert into public.display_groups (surface, part, most) values
  ('contributor', 'rest', null), ('place', 'rest', null), ('event', 'rest', null)
on conflict do nothing;

insert into public.display_options (surface, part, key, sort, is_default) values
  -- in the order they stand on a pull-up when nobody chose
  ('contributor', 'rest', 'save', 1, true), ('contributor', 'rest', 'directions', 2, true), ('contributor', 'rest', 'share', 3, true),
  ('contributor', 'rest', 'message', 4, true), ('contributor', 'rest', 'volunteer', 5, true), ('contributor', 'rest', 'apply', 6, true),
  ('contributor', 'rest', 'website', 7, true), ('contributor', 'rest', 'email', 8, true), ('contributor', 'rest', 'qr', 9, true),
  ('place', 'rest', 'save', 1, true), ('place', 'rest', 'directions', 2, true), ('place', 'rest', 'share', 3, true),
  ('place', 'rest', 'contact', 4, true), ('place', 'rest', 'message', 5, true), ('place', 'rest', 'volunteer', 6, true),
  ('place', 'rest', 'website', 7, true),
  ('event', 'rest', 'consider', 1, true), ('event', 'rest', 'directions', 2, true), ('event', 'rest', 'share', 3, true),
  ('event', 'rest', 'message', 4, true), ('event', 'rest', 'volunteer', 5, true), ('event', 'rest', 'website', 6, true),
  ('event', 'rest', 'calendar', 7, true),
  -- any of them can be a main one
  ('contributor', 'button', 'directions', 10, false), ('contributor', 'button', 'email', 11, false), ('contributor', 'button', 'save', 12, false),
  ('contributor', 'button', 'share', 13, false), ('contributor', 'button', 'qr', 14, false),
  ('place', 'button', 'save', 10, false), ('place', 'button', 'share', 11, false),
  ('event', 'button', 'calendar', 10, false), ('event', 'button', 'share', 11, false),
  -- what an event is made of, before its photos and rows
  ('event', 'section', 'details', -1, true), ('event', 'section', 'updates', 0, true)
on conflict do nothing;

-- ── one rule for a listing's own choices ──────────────────────────────
create function public.check_display_keys(_surface text, _part text, _keys text[])
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_most smallint;
begin
  if _keys is null then
    return;
  end if;
  select g.most into v_most from public.display_groups g where g.surface = _surface and g.part = _part;
  if v_most is not null and cardinality(_keys) > v_most then
    raise exception 'too many choices' using errcode = 'check_violation';
  end if;
  if cardinality(_keys) <> (select count(*) from public.display_options o where o.surface = _surface and o.part = _part and o.key = any (_keys)) then
    raise exception 'unknown choice' using errcode = 'check_violation';
  end if;
end;
$$;
comment on function public.check_display_keys(text, text, text[]) is
  'Mig 237: refuses a list with a key its group does not offer, one named twice, or more than the group allows. For the triggers of place_looks and listing_details.';
-- the triggers run as whoever writes, so they need it too; it reads two public tables and changes nothing
revoke all on function public.check_display_keys(text, text, text[]) from public, anon;
grant execute on function public.check_display_keys(text, text, text[]) to authenticated, service_role;

-- ── a place ───────────────────────────────────────────────────────────
alter table public.place_looks add column rest text[];
grant insert (rest), update (rest) on table public.place_looks to authenticated;
comment on table public.place_looks is
  'Mig 235, 237: how one place looks, where it differs from its organisation. null = the organisation''s. sections, buttons and rest: keys of display_options (surface place), in order. focus = {url, x, y, r}: what matters in the cover photo at that address, as parts of its width and height, and its width by its height.';

create function public.check_place_look_rest()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.check_display_keys('place', 'rest', new.rest);
  return new;
end;
$$;
revoke all on function public.check_place_look_rest() from public, anon, authenticated;
create trigger place_looks_rest_check before insert or update of rest on public.place_looks
  for each row execute function public.check_place_look_rest();

-- ── an event ──────────────────────────────────────────────────────────
alter table public.listing_details
  add column sections text[],
  add column buttons  text[],
  add column rest     text[],
  add constraint listing_details_order_of_event check (event_id is not null or num_nonnulls(sections, buttons, rest) = 0);
grant insert (sections, buttons, rest), update (sections, buttons, rest) on table public.listing_details to authenticated;
comment on table public.listing_details is
  'Mig 227, 237: what one event or place says beyond its own columns, and how an event is set out (sections, buttons, rest: keys of display_options, surface event, in order; null = as its organisation''s events are). No row = it says nothing. Choices: listing_detail_options. A place keeps its order in place_looks.';

create function public.check_listing_order()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  perform public.check_display_keys('event', 'section', new.sections);
  perform public.check_display_keys('event', 'button', new.buttons);
  perform public.check_display_keys('event', 'rest', new.rest);
  return new;
end;
$$;
revoke all on function public.check_listing_order() from public, anon, authenticated;
create trigger listing_details_order_check before insert or update of sections, buttons, rest on public.listing_details
  for each row execute function public.check_listing_order();

commit;

-- ── rollback ──────────────────────────────────────────────────────────
-- begin;
-- drop trigger if exists listing_details_order_check on public.listing_details;
-- drop function if exists public.check_listing_order();
-- alter table public.listing_details drop column if exists sections, drop column if exists buttons, drop column if exists rest;   -- its constraint goes with them
-- drop trigger if exists place_looks_rest_check on public.place_looks;
-- drop function if exists public.check_place_look_rest();
-- alter table public.place_looks drop column if exists rest;
-- drop function if exists public.check_display_keys(text, text, text[]);
-- delete from public.contributor_display where part = 'rest';
-- update public.contributor_display set keys = array(select k from unnest(keys) k where k not in ('details', 'updates')) where surface = 'event' and part = 'section';
-- update public.contributor_display d set keys = array(select k from unnest(d.keys) k where not exists (select 1 from public.display_options o
--   where o.surface = d.surface and o.part = 'button' and o.key = k and o.sort >= 10)) where d.part = 'button' and d.surface in ('contributor', 'place', 'event');
-- delete from public.display_options where surface = 'event' and part = 'section' and key in ('details', 'updates');
-- delete from public.display_options where part = 'button' and surface in ('contributor', 'place', 'event') and sort >= 10;
-- delete from public.display_groups where part = 'rest';   -- its options go with it
-- alter table public.display_groups drop constraint display_groups_part_check,
--   add constraint display_groups_part_check check (part in ('section', 'button', 'social'));
-- commit;
