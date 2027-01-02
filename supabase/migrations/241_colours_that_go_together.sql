-- ════════════════════════════════════════════════════════════════════
--  241 · Colours that go together
--  ------------------------------------------------------------------
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it the app runs as
--  before: the page editor offers one colour, and no event has any of its own.
--
--  Founder, 2027-01-01: "contrib pages could have editable accent colour combos ... help their environments host their org/ event atmospheres
--  as well as possible". And 2027-01-02, of the three strengths drawn for him: "let's go for atmosphere, but even softer".
--
--  WHAT IT ADDS
--    contributors.page_accent    beside page_colour (235): the colour of the small things, a chip, the circle of a link, play
--    contributors.page_ground    what the page leans to, strongest at the top and almost gone further down
--    place_looks.accent, ground  the same two for one place; its colour was there
--    listing_details.colour, accent, ground   one event's own, from its poster. Only an event: a place keeps its own in place_looks
--  null in any of them: as Connect has it, or as its place or its organisation is. So nothing changes by itself: every row starts null.
--  How much of a colour is seen, and what is readable on it, the app works out (src/frontend/app/look.tsx).
--
--  SECURITY (RLS is the only isolation wall). No new table, no new policy, no function.
--    * contributors: the two columns are public to read while the page is, like page_colour. Nobody is granted a write: the server route
--      writes them for the owner.
--    * place_looks and listing_details keep their policies (235, 227): read with the listing itself, written by whoever may edit it. Only
--      the new columns are granted, to people who are signed in.
--    * Each is six hex digits and nothing else, so nothing but a colour can reach a page's style.
--  Probe: docs/audit/probes/241_colours_that_go_together.probe.sql. Rollback at the foot.
-- ════════════════════════════════════════════════════════════════════
begin;

alter table public.contributors
  add column page_accent text constraint contributors_page_accent_hex check (page_accent ~ '^#[0-9a-f]{6}$'),
  add column page_ground text constraint contributors_page_ground_hex check (page_ground ~ '^#[0-9a-f]{6}$');
comment on column public.contributors.page_accent is 'Mig 241: goes with page_colour, on the small things of the page. #rrggbb in small letters; null = Connect''s gold.';
comment on column public.contributors.page_ground is 'Mig 241: goes with page_colour, what the page leans to behind everything. #rrggbb in small letters; null = Connect''s own paper.';
grant select (page_accent, page_ground) on public.contributors to anon, authenticated;

alter table public.place_looks
  add column accent text constraint place_looks_accent_hex check (accent ~ '^#[0-9a-f]{6}$'),
  add column ground text constraint place_looks_ground_hex check (ground ~ '^#[0-9a-f]{6}$');
grant insert (accent, ground), update (accent, ground) on table public.place_looks to authenticated;
comment on column public.place_looks.accent is 'Mig 241: goes with colour, on the small things of the page.';
comment on column public.place_looks.ground is 'Mig 241: goes with colour, what the page leans to behind everything.';

alter table public.listing_details
  add column colour text constraint listing_details_colour_hex check (colour ~ '^#[0-9a-f]{6}$'),
  add column accent text constraint listing_details_accent_hex check (accent ~ '^#[0-9a-f]{6}$'),
  add column ground text constraint listing_details_ground_hex check (ground ~ '^#[0-9a-f]{6}$'),
  add constraint listing_details_colours_of_event check (event_id is not null or num_nonnulls(colour, accent, ground) = 0);
grant insert (colour, accent, ground), update (colour, accent, ground) on table public.listing_details to authenticated;
comment on column public.listing_details.colour is 'Mig 241: one event''s own colour; null = its place''s, else its organisation''s. accent and ground go with it.';

commit;

-- ── rollback ──────────────────────────────────────────────────────────
-- begin;
-- alter table public.listing_details drop column if exists colour, drop column if exists accent, drop column if exists ground;   -- its constraints go with them
-- alter table public.place_looks drop column if exists accent, drop column if exists ground;
-- alter table public.contributors drop column if exists page_accent, drop column if exists page_ground;
-- commit;
