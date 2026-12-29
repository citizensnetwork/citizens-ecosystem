-- ════════════════════════════════════════════════════════════════════
--  235_page_look
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it the app runs as
--  before: the page editor offers no colour and no order for the full page, and every page keeps the order it always had. After applying,
--  run docs/audit/probes/235_page_look.probe.sql and the security advisor (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-29: "Based on this current create option, could we do something similar and as dynamic for redesigning, previewing
--  and customizing one's contributor page/ looks on their different surfaces?" and "The aim for contrib is to make it easy to look great".
--  And on places: they "are longstanding and need their own "relationship" and personality": "Yes, places to the editor".
--
--  WHAT IT ADDS
--    contributors.page_colour   the organisation's own colour (#rrggbb), or null for Connect's gold. The app works out what is readable
--                               on it; dates, Moments, the tick and the navigation stay gold
--    contributors.page_plain    true: the page opens on its colour and logo, without a photo. The photos it has are kept
--    ('page', 'section')        what stands on the full page, in which order and by which name. Rows, not code: the same three tables
--                               the pull-up already uses (display_groups, display_options, contributor_display; migrations 225 and 227).
--                               A surface of its own, not 'profile': the editor that was live before this one asks for the rows of
--                               'profile' and would have offered a list that did nothing yet
--    place_looks                a place's own look: logo, colour, which part of its photo shows, buttons, rows. No row, or null in one of
--                               them: the place has its organisation's. An event has no look of its own: it borrows its place's or
--                               its organisation's
--
--  Which part of an organisation's cover photo shows needs no change here: it is kept beside that photo in contributors.cover_photo_urls, and the
--  server route that writes it checks it (api/contributor/cover-photos).
--
--  SECURITY (RLS is the only isolation wall):
--    * contributors keeps its policies. The two columns are public to read, like the rest of a page, and only while the page is.
--    * Nobody is granted a write on them: like every column of contributors they are written by the server route, for the owner.
--    * A colour is six hex digits and nothing else, so nothing but a colour can reach a page's style.
--    * place_looks is read by whoever may read the place itself: the policy asks places, so its own policies decide. It is written by
--      the place's owner, an active editor of that organisation or an admin (may_edit_listing, migration 229), for the place a row
--      was about and the one it is about after. A trigger lets in only rows and buttons the database offers places, no more than it allows, and plain names.
--    * contributor_display keeps its policies: its owner, an active editor of that organisation, or an admin.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.contributors
  add column if not exists page_colour text constraint contributors_page_colour_hex check (page_colour ~ '^#[0-9a-f]{6}$'),
  add column if not exists page_plain boolean not null default false;
comment on column public.contributors.page_colour is 'Mig 235: the organisation''s own colour, #rrggbb in small letters; null = Connect''s gold.';
comment on column public.contributors.page_plain is 'Mig 235: open the page on its colour and logo instead of the first cover photo.';
grant select (page_colour, page_plain) on public.contributors to anon, authenticated;

alter table public.display_groups drop constraint display_groups_surface_check,
  add constraint display_groups_surface_check check (surface in ('profile', 'pull_up', 'contributor', 'place', 'event', 'page'));
insert into public.display_groups (surface, part, most) values ('page', 'section', null) on conflict do nothing;
-- in the order the page has always had; posts and social rows were on their own tab and come onto the page once an order is chosen
insert into public.display_options (surface, part, key, sort, is_default) values
  ('page', 'section', 'places', 1, true), ('page', 'section', 'events', 2, true),
  ('page', 'section', 'past', 3, true), ('page', 'section', 'services', 4, true),
  ('page', 'section', 'activity', 5, true), ('page', 'section', 'about', 6, true),
  ('page', 'section', 'serve', 7, true), ('page', 'section', 'contact', 8, true),
  ('page', 'section', 'gallery', 9, true), ('page', 'section', 'socials', 10, true),
  ('page', 'section', 'posts', 11, true)
on conflict do nothing;

-- ── a place's own look ────────────────────────────────────────────────

create table public.place_looks (
  place_id   uuid primary key references public.places (id) on delete cascade,
  logo_url   text check (logo_url ~ '^https://[^[:space:]"''<>\\]+$' and char_length(logo_url) <= 2000),
  colour     text check (colour ~ '^#[0-9a-f]{6}$'),
  plain      boolean not null default false,
  focus      jsonb check (jsonb_typeof(focus) = 'object'),
  sections   text[],
  titles     jsonb not null default '{}'::jsonb check (jsonb_typeof(titles) = 'object'),
  buttons    text[],
  updated_at timestamptz not null default now()
);
comment on table public.place_looks is
  'Mig 235: how one place looks, where it differs from its organisation. null = the organisation''s. sections and buttons: keys of display_options (surface place), in order. focus = {url, x, y, r}: what matters in the cover photo at that address, as parts of its width and height, and its width by its height.';

create function public.check_place_look()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_part text;
  v_keys text[];
  v_most smallint;
begin
  foreach v_part in array array['section', 'button'] loop
    v_keys := case v_part when 'section' then new.sections else new.buttons end;
    continue when v_keys is null;
    select g.most into v_most from public.display_groups g where g.surface = 'place' and g.part = v_part;
    if v_most is not null and cardinality(v_keys) > v_most then
      raise exception 'too many choices' using errcode = 'check_violation';
    end if;
    if cardinality(v_keys) <> (select count(*) from public.display_options o where o.surface = 'place' and o.part = v_part and o.key = any (v_keys)) then
      raise exception 'unknown choice' using errcode = 'check_violation';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_each(new.titles) t
    where jsonb_typeof(t.value) <> 'string'
       or char_length(btrim(t.value #>> '{}')) not between 1 and 30
       or (t.value #>> '{}') ~ '[[:cntrl:]]'
       or not exists (select 1 from public.display_options o where o.surface = 'place' and o.part = 'section' and o.key = t.key)
  ) then
    raise exception 'unknown or too long' using errcode = 'check_violation';
  end if;
  if new.focus is not null and not coalesce(
    jsonb_typeof(new.focus -> 'url') = 'string' and char_length(new.focus ->> 'url') <= 2000
    and jsonb_typeof(new.focus -> 'x') = 'number' and (new.focus ->> 'x')::numeric between 0 and 1
    and jsonb_typeof(new.focus -> 'y') = 'number' and (new.focus ->> 'y')::numeric between 0 and 1
    and jsonb_typeof(new.focus -> 'r') = 'number' and (new.focus ->> 'r')::numeric between 0.1 and 10
    and (select count(*) from jsonb_object_keys(new.focus)) = 4, false) then
    raise exception 'not a spot in a photo' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_place_look() from public, anon, authenticated;
create trigger place_looks_check before insert or update on public.place_looks for each row execute function public.check_place_look();

alter table public.place_looks enable row level security;
revoke all on table public.place_looks from public, anon, authenticated;
grant select on table public.place_looks to anon, authenticated;
grant insert (place_id, logo_url, colour, plain, focus, sections, titles, buttons), update (place_id, logo_url, colour, plain, focus, sections, titles, buttons), delete
  on table public.place_looks to authenticated;
grant all on table public.place_looks to service_role;

create policy place_looks_select on public.place_looks for select to anon, authenticated
  using (exists (select 1 from public.places p where p.id = place_looks.place_id));
create policy place_looks_insert on public.place_looks for insert to authenticated with check (public.may_edit_listing(null, place_id));
create policy place_looks_update on public.place_looks for update to authenticated
  using (public.may_edit_listing(null, place_id)) with check (public.may_edit_listing(null, place_id));
create policy place_looks_delete on public.place_looks for delete to authenticated using (public.may_edit_listing(null, place_id));

commit;

-- ── rollback ──────────────────────────────────────────────────────────
-- begin;
-- drop table if exists public.place_looks;
-- drop function if exists public.check_place_look();
-- delete from public.display_groups where surface = 'page';   -- its options and choices go with it
-- alter table public.display_groups drop constraint display_groups_surface_check,
--   add constraint display_groups_surface_check check (surface in ('profile', 'pull_up', 'contributor', 'place', 'event'));
-- alter table public.contributors drop column if exists page_colour, drop column if exists page_plain;
-- commit;
