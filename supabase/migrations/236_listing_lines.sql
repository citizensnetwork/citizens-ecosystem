-- ════════════════════════════════════════════════════════════════════
--  236_listing_lines
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it the Details list
--  runs on what Connect already keeps: no line of a listing's own kind is asked for or drawn, a place has no closed days, nothing is
--  called old, and nothing can be set aside. After applying, run docs/audit/probes/236_listing_lines.probe.sql and the security advisor
--  (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-29, on the drawing "Details on Connect": "please build it". Earlier that day: a place's or a Contributor's functions,
--  services and details as "a check list and responsive object more than another wizard", with "niche options" for each kind of listing
--  (a radio station's live feed and shows, a church's service times). 2026-12-23: "NO hard coding. Ever".
--
--  WHAT IT ADDS
--    listing_line_kinds     the lines a kind of listing has on top of the ones everybody has: a menu, service times, listen live. What it is
--                           called, which listings have it, and one of four ways to answer it: a link, a line of text, a pick of words, or
--                           a list of weekly times. A new line is a row, not a new version of the app
--    listing_line_choices   the words to pick from, what a place could offer, and the words that point to each in pasted text
--    listing_lines          what one place or organisation answered
--    place_closed_days      days a place is closed although its hours say open, so nobody drives there on Christmas Day
--    public_holidays        the days to offer for that, worked out from the Public Holidays Act for ten years
--    listing_rechecks       after how many months a line is asked about again
--    listing_checklists     what its owner set aside ("not for us") and when each line was last looked at. Theirs alone
--    offered_services.contributor_id   a service its owner also shows on their organisation's own page
--    save_listing_lines()   all of it in one go, so a save never stops half way
--
--  SECURITY (RLS is the only isolation wall):
--    * listing_lines and place_closed_days are read by whoever may read the listing itself: the policies ask places and contributors, so
--      their own policies decide. Written by the listing's owner, an active editor of that Contributor or an admin
--      (may_edit_listing_tags, migration 234). A row stays with its listing for good.
--    * listing_checklists is read and written by those same people and by nobody else.
--    * A trigger refuses a line that listing does not have, an answer of the wrong shape, a link that is not a plain https address, and text
--      with markup, control or bidi-override characters. The app draws all of it as text.
--    * The lists (kinds, choices, holidays, rechecks) are public to read, changed by a migration or service_role only.
--    * save_listing_lines() is SECURITY INVOKER: the same policies and triggers hold for every row it writes.
--    * A service is tied to an organisation only by somebody who owns both; when they stop being its owner the tie goes. That one trigger
--      is SECURITY DEFINER with a fixed search_path and no execute grant: it can only clear the tie of the person who left.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the lines a kind of listing has ────────────────────────────────

create table public.listing_line_kinds (
  key            text primary key check (key ~ '^[a-z]{2,20}$'),
  label          text not null check (char_length(label) between 2 and 40),
  how            text not null check (how in ('link', 'line', 'pick', 'times')),
  icon           text not null check (icon ~ '^[A-Z][A-Za-z0-9]{1,30}$'),
  kinds          text[] not null default '{place,contributor}' check (cardinality(kinds) > 0 and kinds <@ array['place', 'contributor']),
  categories     text[] not null check (cardinality(categories) > 0 and array_to_string(categories, ' ') ~ '^[a-z -]+$'),
  button         text not null default '' check (char_length(button) <= 30),
  heading        text not null default '' check (char_length(heading) <= 40),
  hint           text not null default '' check (char_length(hint) <= 60),
  first          boolean not null default false,
  recheck_months smallint check (recheck_months between 1 and 24),
  sort           smallint not null,
  constraint listing_line_kinds_button check (how <> 'link' or char_length(button) >= 2)
);
comment on table public.listing_line_kinds is
  'Mig 236: a line that only some listings have. how = link (button is its words), line (one line of text), pick (words of listing_line_choices or their own), times (weekly, each with a name). first = drawn above everything else on the listing. icon = a Lucide name the app ships (details-lib.tsx ICONS); one it does not is drawn as a plain one.';
insert into public.listing_line_kinds (key, label, how, icon, categories, button, heading, hint, first, recheck_months, sort) values
  ('live', 'Listen live', 'link', 'Radio', '{media-broadcasting}', 'Listen live', '', 'Where your stream plays', true, 6, 10),
  ('tune', 'How to tune in', 'line', 'Mic', '{media-broadcasting}', '', '', 'Like: 98.2 FM in Pretoria', false, 12, 11),
  ('shows', 'Shows', 'times', 'CalendarDays', '{media-broadcasting}', '', 'On air', 'Like: Saturday Breakfast', false, 6, 12),
  ('playlist', 'Playlist', 'link', 'Music', '{media-broadcasting}', 'Hear the playlist', '', 'A link to it', false, 6, 13),
  ('services', 'Service times', 'times', 'CalendarDays', '{churches-ministries}', '', 'Service times', 'Like: Family service', false, 6, 20),
  ('kids', 'For the kids', 'pick', 'Baby', '{churches-ministries}', '', 'For the kids', '', false, null, 21),
  ('languages', 'Languages', 'pick', 'MessageCircle', '{churches-ministries,health-wellness,clinic,safe-spaces}', '', 'Languages', '', false, null, 22),
  ('menu', 'Menu', 'link', 'UtensilsCrossed', '{hospitality-cafes}', 'See the menu', '', 'A link to it', false, 6, 30),
  ('seating', 'Where to sit', 'pick', 'Coffee', '{hospitality-cafes}', '', 'Where to sit', '', false, null, 31),
  ('buying', 'How people buy', 'pick', 'ShoppingBag', '{retail-shopping,christian-businesses}', '', 'How to buy', '', false, null, 40),
  ('coming', 'Walk in or book?', 'pick', 'Users', '{christian-businesses,health-wellness,clinic,retreat-healing}', '', 'Walk in or book', '', false, null, 41),
  ('teaching', 'How you teach', 'pick', 'GraduationCap', '{education-training,education-equipping}', '', 'How we teach', '', false, null, 50),
  ('doing', 'What people can do there', 'pick', 'Footprints', '{recreation-sport,sport-recreation}', '', 'What you can do here', '', false, null, 60),
  ('joining', 'Join in or watch?', 'pick', 'Palette', '{arts-creative,arts-culture}', '', 'Join in or watch', '', false, null, 70),
  ('welcome', 'Who can come', 'pick', 'HeartHandshake', '{safe-spaces}', '', 'Who can come', '', false, null, 80),
  ('needed', 'What helps right now', 'pick', 'HandHeart', '{outreach-missions,rehab-development}', '', 'What helps right now', '', false, 2, 90);

create table public.listing_line_choices (
  line     text not null check (line ~ '^[a-z]{2,20}$'),
  category text not null default '' check (category ~ '^[a-z-]*$'),
  label    text not null check (char_length(label) between 2 and 40 and label ~ '^[A-Za-z0-9 .,?-]+$'),
  look_for text[] not null default '{}' check (array_to_string(look_for, ' ') ~ '^[a-z0-9'' -]*$'),
  sort     smallint not null,
  primary key (line, category, label)
);
comment on table public.listing_line_choices is
  'Mig 236: the words to pick from on a line. line = a key of listing_line_kinds, or offers (what a place could offer, by its category), or know (a label of listing_detail_options). look_for = what else points to it in pasted text, lower case, no accents.';
insert into public.listing_line_choices (line, label, look_for, sort) values
  ('kids', 'Nursery', '{babies,creche}', 1), ('kids', 'Ages 3 to 6', '{toddlers}', 2), ('kids', 'Ages 7 to 12', '{kids church,sunday school}', 3), ('kids', 'Teens', '{youth}', 4),
  ('languages', 'English', '{}', 1), ('languages', 'Afrikaans', '{}', 2), ('languages', 'Sepedi', '{northern sotho}', 3), ('languages', 'isiZulu', '{zulu}', 4),
  ('languages', 'Setswana', '{tswana}', 5), ('languages', 'isiXhosa', '{xhosa}', 6), ('languages', 'Sesotho', '{southern sotho}', 7), ('languages', 'Xitsonga', '{tsonga}', 8),
  ('languages', 'French', '{}', 9), ('languages', 'Portuguese', '{}', 10), ('languages', 'Sign language', '{sasl}', 11),
  ('seating', 'Inside', '{indoor seating}', 1), ('seating', 'Garden', '{lawn}', 2), ('seating', 'Stoep', '{veranda,patio}', 3), ('seating', 'Play area', '{playground,jungle gym}', 4), ('seating', 'Bring your laptop', '{co-working,work space}', 5),
  ('buying', 'In the shop', '{in store}', 1), ('buying', 'Online', '{online shop,online store}', 2), ('buying', 'Delivery', '{we deliver,deliveries}', 3), ('buying', 'Made to order', '{custom made}', 4), ('buying', 'Collect', '{collection}', 5),
  ('coming', 'Walk in', '{walk-ins,no appointment}', 1), ('coming', 'Book first', '{by appointment,appointments}', 2), ('coming', 'We come to you', '{call-outs,home visits}', 3),
  ('teaching', 'In person', '{}', 1), ('teaching', 'Online', '{}', 2), ('teaching', 'Evenings', '{evening classes}', 3), ('teaching', 'Weekends', '{saturday classes}', 4), ('teaching', 'One on one', '{one-on-one,private lessons}', 5),
  ('doing', 'Run', '{running,jogging}', 1), ('doing', 'Play', '{playground}', 2), ('doing', 'Swim', '{swimming,pool}', 3), ('doing', 'Hike', '{hiking,trails}', 4), ('doing', 'Cycle', '{cycling,mountain biking}', 5), ('doing', 'Braai', '{braai spots}', 6), ('doing', 'Hire a field', '{field hire}', 7),
  ('joining', 'Classes', '{workshops}', 1), ('joining', 'Open studio', '{}', 2), ('joining', 'Exhibitions', '{exhibition}', 3), ('joining', 'Commissions', '{commission}', 4), ('joining', 'Shows', '{performances}', 5),
  ('welcome', 'Women', '{}', 1), ('welcome', 'Men', '{}', 2), ('welcome', 'Families', '{}', 3), ('welcome', 'Young people', '{youth,teens}', 4), ('welcome', 'Any time, day or night', '{24 hours,24-hour}', 5),
  ('needed', 'Food', '{groceries,food parcels}', 1), ('needed', 'Clothes', '{clothing,blankets}', 2), ('needed', 'School things', '{stationery}', 3), ('needed', 'Drivers', '{transport}', 4), ('needed', 'Prayer', '{}', 5), ('needed', 'Hands', '{volunteers,helpers}', 6),
  ('know', 'Parking', '{}', 1), ('know', 'Step-free', '{wheelchair,step free,ramp}', 2), ('know', 'Kids welcome', '{children welcome,kid friendly,child friendly,family friendly}', 3),
  ('know', 'Wi-Fi', '{wifi,wi fi}', 4), ('know', 'Toilets', '{toilet,bathrooms,restrooms}', 5), ('know', 'Power backup', '{generator,inverter,backup power,solar}', 6), ('know', 'Quiet corner', '{quiet space}', 7);
insert into public.listing_line_choices (line, category, label, look_for, sort) values
  ('offers', 'hospitality-cafes', 'Breakfast', '{breakfasts}', 1), ('offers', 'hospitality-cafes', 'Lunch', '{lunches}', 2), ('offers', 'hospitality-cafes', 'Cakes to order', '{cakes}', 3),
  ('offers', 'hospitality-cafes', 'Catering', '{platters}', 4), ('offers', 'hospitality-cafes', 'Function room', '{private functions}', 5),
  ('offers', 'churches-ministries', 'Counselling', '{counsellor}', 1), ('offers', 'churches-ministries', 'Prayer', '{}', 2), ('offers', 'churches-ministries', 'Food parcels', '{}', 3),
  ('offers', 'churches-ministries', 'Hall hire', '{hall for hire}', 4), ('offers', 'churches-ministries', 'Marriage course', '{marriage courses}', 5),
  ('offers', 'media-broadcasting', 'Studio hire', '{}', 1), ('offers', 'media-broadcasting', 'Voice recording', '{voice-overs}', 2), ('offers', 'media-broadcasting', 'Adverts on air', '{advertise with us}', 3), ('offers', 'media-broadcasting', 'Outside broadcast', '{outside broadcasts}', 4), ('offers', 'media-broadcasting', 'School visits', '{}', 5),
  ('offers', 'retail-shopping', 'Gift wrapping', '{}', 1), ('offers', 'retail-shopping', 'Special orders', '{}', 2), ('offers', 'retail-shopping', 'Gift cards', '{gift vouchers}', 3), ('offers', 'retail-shopping', 'Repairs', '{}', 4),
  ('offers', 'christian-businesses', 'Free quotes', '{quotes}', 1), ('offers', 'christian-businesses', 'Repairs', '{}', 2), ('offers', 'christian-businesses', 'Hire', '{for hire}', 3), ('offers', 'christian-businesses', 'Training', '{}', 4),
  ('offers', 'health-wellness', 'Check-ups', '{check ups}', 1), ('offers', 'health-wellness', 'Counselling', '{counsellor}', 2), ('offers', 'health-wellness', 'Physio', '{physiotherapy}', 3), ('offers', 'health-wellness', 'Home visits', '{}', 4),
  ('offers', 'education-training', 'Lessons', '{classes}', 1), ('offers', 'education-training', 'Extra maths', '{maths}', 2), ('offers', 'education-training', 'Aftercare', '{after care}', 3), ('offers', 'education-training', 'Short courses', '{}', 4),
  ('offers', 'arts-creative', 'Classes', '{workshops}', 1), ('offers', 'arts-creative', 'Commissions', '{}', 2), ('offers', 'arts-creative', 'Studio space', '{}', 3), ('offers', 'arts-creative', 'Framing', '{}', 4),
  ('offers', 'recreation-sport', 'Coaching', '{coach}', 1), ('offers', 'recreation-sport', 'Field hire', '{}', 2), ('offers', 'recreation-sport', 'Kids parties', '{}', 3), ('offers', 'recreation-sport', 'Equipment hire', '{}', 4),
  ('offers', 'safe-spaces', 'A bed for the night', '{overnight}', 1), ('offers', 'safe-spaces', 'Counselling', '{counsellor}', 2), ('offers', 'safe-spaces', 'Meals', '{}', 3), ('offers', 'safe-spaces', 'Support groups', '{support group}', 4);

create table public.listing_rechecks (
  line   text primary key check (line ~ '^[a-z]{2,20}$'),
  months smallint not null check (months between 1 and 24)
);
comment on table public.listing_rechecks is
  'Mig 236: after how many months one of the lines everybody has is asked about again ("still right?"). The lines of a kind say so themselves (listing_line_kinds.recheck_months).';
insert into public.listing_rechecks (line, months) values ('hours', 6), ('contact', 6), ('web', 6), ('book', 6), ('offers', 6);

-- ── 2. the days to offer as closed ────────────────────────────────────
--  Public Holidays Act 36 of 1994: ten fixed days, Good Friday and Family Day beside Easter, and the Monday after one that falls on a
--  Sunday. A day the president declares for one year alone is a row to add.

create table public.public_holidays (
  country text not null default 'ZA' check (country ~ '^[A-Z]{2}$'),
  day     date not null,
  name    text not null check (char_length(name) between 2 and 60),
  primary key (country, day)
);
comment on table public.public_holidays is 'Mig 236: public holidays by country, offered as closed days on the Details list.';
do $holidays$
declare
  y integer; a integer; b integer; c integer; k integer; m integer; easter date;
begin
  for y in 2026..2036 loop
    -- Easter Sunday, the anonymous Gregorian rule
    a := y % 19; b := y / 100; c := y % 100;
    k := (19 * a + b - b / 4 - (b - (b + 8) / 25 + 1) / 3 + 15) % 30;
    m := (32 + 2 * (b % 4) + 2 * (c / 4) - k - c % 4) % 7;
    easter := make_date(y, (k + m - 7 * ((a + 11 * k + 22 * m) / 451) + 114) / 31, (k + m - 7 * ((a + 11 * k + 22 * m) / 451) + 114) % 31 + 1);
    insert into public.public_holidays (day, name)
    select d, n from (values
      (make_date(y, 1, 1), 'New Year''s Day'), (make_date(y, 3, 21), 'Human Rights Day'), (easter - 2, 'Good Friday'), (easter + 1, 'Family Day'),
      (make_date(y, 4, 27), 'Freedom Day'), (make_date(y, 5, 1), 'Workers'' Day'), (make_date(y, 6, 16), 'Youth Day'), (make_date(y, 8, 9), 'National Women''s Day'),
      (make_date(y, 9, 24), 'Heritage Day'), (make_date(y, 12, 16), 'Day of Reconciliation'), (make_date(y, 12, 25), 'Christmas Day'), (make_date(y, 12, 26), 'Day of Goodwill')) as h (d, n)
    on conflict do nothing;
  end loop;
  insert into public.public_holidays (day, name)
  select h.day + 1, h.name || ' (Monday)' from public.public_holidays h where extract(isodow from h.day) = 7
  on conflict do nothing;
end
$holidays$;

-- ── 3. what a listing answered ────────────────────────────────────────

create table public.listing_lines (
  id             uuid primary key default gen_random_uuid(),
  place_id       uuid references public.places (id) on delete cascade,
  contributor_id uuid references public.contributors (id) on update cascade on delete cascade,
  line           text not null references public.listing_line_kinds (key) on update cascade on delete cascade,
  words          text not null default '',
  picks          text[] not null default '{}',
  times          jsonb not null default '[]',
  updated_at     timestamptz not null default now(),
  constraint listing_lines_one check (num_nonnulls(place_id, contributor_id) = 1)
);
create unique index listing_lines_place on public.listing_lines (place_id, line) where place_id is not null;
create unique index listing_lines_contributor on public.listing_lines (contributor_id, line) where contributor_id is not null;
create index listing_lines_line_idx on public.listing_lines (line);
comment on table public.listing_lines is
  'Mig 236: one answered line of one place or organisation. words for a link or a line, picks for a pick, times for weekly times: [{ "n": name, "d": 0 (Monday) to 6, "t": "09:00" }].';

create function public.check_listing_lines()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_how text;
  v_bad constant text := '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069<>]';
  v_pick text;
  v_time jsonb;
begin
  select k.how into v_how from public.listing_line_kinds k
   where k.key = new.line and (case when new.place_id is not null then 'place' else 'contributor' end) = any (k.kinds);
  if v_how is null then raise exception 'unknown line' using errcode = 'check_violation'; end if;
  new.words := btrim(new.words);
  if (v_how in ('link', 'line')) <> (new.words <> '') or (v_how = 'pick') <> (cardinality(new.picks) > 0)
     or jsonb_typeof(new.times) <> 'array' or (v_how = 'times') <> (new.times <> '[]'::jsonb) then
    raise exception 'wrong shape' using errcode = 'check_violation';
  end if;
  if v_how = 'link' and (char_length(new.words) > 500 or new.words !~ '^https://[A-Za-z0-9.-]+\.[A-Za-z0-9-]+(:[0-9]+)?([/?#][^[:space:]<>"\\]*)?$') then
    raise exception 'not a web address' using errcode = 'check_violation';
  end if;
  if v_how = 'line' and (char_length(new.words) > 80 or new.words ~ v_bad) then
    raise exception 'not plain words' using errcode = 'check_violation';
  end if;
  if v_how = 'pick' then
    if cardinality(new.picks) > 12 or cardinality(new.picks) <> (select count(distinct lower(p)) from unnest(new.picks) p) then
      raise exception 'too many, or one of them twice' using errcode = 'check_violation';
    end if;
    foreach v_pick in array new.picks loop
      if v_pick is null or char_length(v_pick) not between 2 and 40 or v_pick <> btrim(v_pick) or v_pick ~ v_bad or v_pick !~ '[[:alnum:]]' then
        raise exception 'not plain words' using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  if v_how = 'times' then
    if jsonb_array_length(new.times) > 20 then raise exception 'too many times' using errcode = 'check_violation'; end if;
    for v_time in select * from jsonb_array_elements(new.times) loop
      if jsonb_typeof(v_time) <> 'object' or (v_time - array['n', 'd', 't']) <> '{}'::jsonb
         or coalesce(jsonb_typeof(v_time -> 'n'), '') <> 'string' or char_length(v_time ->> 'n') not between 1 and 60 or (v_time ->> 'n') ~ v_bad
         or coalesce(jsonb_typeof(v_time -> 'd'), '') <> 'number' or (v_time ->> 'd') !~ '^[0-6]$'
         or coalesce(jsonb_typeof(v_time -> 't'), '') <> 'string' or (v_time ->> 't') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then
        raise exception 'not a time' using errcode = 'check_violation';
      end if;
    end loop;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_listing_lines() from public, anon, authenticated;
create trigger listing_lines_check before insert or update on public.listing_lines
  for each row execute function public.check_listing_lines();

create table public.place_closed_days (
  place_id uuid not null references public.places (id) on delete cascade,
  day      date not null check (day between date '2026-01-01' and date '2100-01-01'),
  primary key (place_id, day)
);
create index place_closed_days_day_idx on public.place_closed_days (day);
comment on table public.place_closed_days is 'Mig 236: a day this place is closed although its weekly hours say open.';
create function public.check_place_closed_days()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('place_closed_days:' || new.place_id::text, 0));
  if (select count(*) from public.place_closed_days c where c.place_id = new.place_id and c.day >= current_date) >= 60 then
    raise exception 'too many closed days' using errcode = 'program_limit_exceeded';
  end if;
  return new;
end;
$$;
revoke all on function public.check_place_closed_days() from public, anon, authenticated;
create trigger place_closed_days_check before insert on public.place_closed_days
  for each row execute function public.check_place_closed_days();

create table public.listing_checklists (
  id             uuid primary key default gen_random_uuid(),
  place_id       uuid unique references public.places (id) on delete cascade,
  contributor_id uuid unique references public.contributors (id) on update cascade on delete cascade,
  skipped        text[] not null default '{}' check (cardinality(skipped) <= 40 and array_to_string(skipped, ' ') ~ '^[a-z -]*$'),
  checked        jsonb not null default '{}' check (jsonb_typeof(checked) = 'object' and pg_column_size(checked) < 4000),
  constraint listing_checklists_one check (num_nonnulls(place_id, contributor_id) = 1)
);
comment on table public.listing_checklists is
  'Mig 236: the private side of the Details list. skipped = lines its owner set aside; checked = { line: the day it was last changed or said to be right }.';

-- ── 4. who reads and writes ───────────────────────────────────────────

alter table public.listing_line_kinds enable row level security;
alter table public.listing_line_choices enable row level security;
alter table public.listing_rechecks enable row level security;
alter table public.public_holidays enable row level security;
alter table public.listing_lines enable row level security;
alter table public.place_closed_days enable row level security;
alter table public.listing_checklists enable row level security;
revoke all on table public.listing_line_kinds, public.listing_line_choices, public.listing_rechecks, public.public_holidays, public.listing_lines,
  public.place_closed_days, public.listing_checklists from public, anon, authenticated;
grant all on table public.listing_line_kinds, public.listing_line_choices, public.listing_rechecks, public.public_holidays, public.listing_lines,
  public.place_closed_days, public.listing_checklists to service_role;
grant select on table public.listing_line_kinds, public.listing_line_choices, public.listing_rechecks, public.public_holidays, public.listing_lines,
  public.place_closed_days to anon, authenticated;
grant insert (place_id, contributor_id, line, words, picks, times), update (words, picks, times), delete on table public.listing_lines to authenticated;
grant insert (place_id, day), delete on table public.place_closed_days to authenticated;
grant select, insert (place_id, contributor_id, skipped, checked), update (skipped, checked) on table public.listing_checklists to authenticated;

create policy listing_line_kinds_select on public.listing_line_kinds for select to anon, authenticated using (true);
create policy listing_line_choices_select on public.listing_line_choices for select to anon, authenticated using (true);
create policy listing_rechecks_select on public.listing_rechecks for select to anon, authenticated using (true);
create policy public_holidays_select on public.public_holidays for select to anon, authenticated using (true);

create policy listing_lines_select on public.listing_lines
  for select to anon, authenticated
  using (exists (select 1 from public.places p where p.id = listing_lines.place_id)
    or exists (select 1 from public.contributors c where c.id = listing_lines.contributor_id));
create policy listing_lines_insert on public.listing_lines
  for insert to authenticated with check (public.may_edit_listing_tags(null, place_id, contributor_id));
create policy listing_lines_update on public.listing_lines
  for update to authenticated
  using (public.may_edit_listing_tags(null, place_id, contributor_id)) with check (public.may_edit_listing_tags(null, place_id, contributor_id));
create policy listing_lines_delete on public.listing_lines
  for delete to authenticated using (public.may_edit_listing_tags(null, place_id, contributor_id));

create policy place_closed_days_select on public.place_closed_days
  for select to anon, authenticated using (exists (select 1 from public.places p where p.id = place_closed_days.place_id));
create policy place_closed_days_insert on public.place_closed_days
  for insert to authenticated with check (public.may_edit_listing(null, place_id));
create policy place_closed_days_delete on public.place_closed_days
  for delete to authenticated using (public.may_edit_listing(null, place_id));

create policy listing_checklists_select on public.listing_checklists
  for select to authenticated using (public.may_edit_listing_tags(null, place_id, contributor_id));
create policy listing_checklists_insert on public.listing_checklists
  for insert to authenticated with check (public.may_edit_listing_tags(null, place_id, contributor_id));
create policy listing_checklists_update on public.listing_checklists
  for update to authenticated
  using (public.may_edit_listing_tags(null, place_id, contributor_id)) with check (public.may_edit_listing_tags(null, place_id, contributor_id));

-- ── 5. all of it in one go ────────────────────────────────────────────
--  An argument left out leaves that part as it is. _lines: { "<line>": { words } | { picks } | { times } | null }, null takes a line away.
--  _closed: every closed day from today on. _skipped: every line set aside. _checked: the lines that were changed or said to be right now.

create function public.save_listing_lines(_place uuid default null, _contributor uuid default null, _lines jsonb default null,
  _closed date[] default null, _skipped text[] default null, _checked text[] default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_line text;
  v_said jsonb;
  v_picks text[];
begin
  if num_nonnulls(_place, _contributor) <> 1 or not public.may_edit_listing_tags(null, _place, _contributor) then
    raise exception 'not yours to change' using errcode = 'insufficient_privilege';
  end if;
  for v_line, v_said in select key, value from jsonb_each(coalesce(_lines, '{}'::jsonb)) loop
    if jsonb_typeof(v_said) <> 'object' then
      delete from public.listing_lines l where l.line = v_line and l.place_id is not distinct from _place and l.contributor_id is not distinct from _contributor;
      continue;
    end if;
    select coalesce(array_agg(x.v order by x.n), '{}') into v_picks
      from jsonb_array_elements_text(case when jsonb_typeof(v_said -> 'picks') = 'array' then v_said -> 'picks' else '[]'::jsonb end) with ordinality as x (v, n);
    update public.listing_lines l set words = coalesce(v_said ->> 'words', ''), picks = v_picks, times = coalesce(v_said -> 'times', '[]'::jsonb)
     where l.line = v_line and l.place_id is not distinct from _place and l.contributor_id is not distinct from _contributor;
    if not found then
      insert into public.listing_lines (place_id, contributor_id, line, words, picks, times)
      values (_place, _contributor, v_line, coalesce(v_said ->> 'words', ''), v_picks, coalesce(v_said -> 'times', '[]'::jsonb));
    end if;
  end loop;
  if _closed is not null and _place is not null then
    delete from public.place_closed_days c where c.place_id = _place and c.day >= current_date and not (c.day = any (_closed));
    insert into public.place_closed_days (place_id, day)
    select distinct _place, d from unnest(_closed) d
     where d >= current_date and not exists (select 1 from public.place_closed_days c where c.place_id = _place and c.day = d);
  end if;
  if _skipped is not null or cardinality(_checked) > 0 then
    update public.listing_checklists k set skipped = coalesce(_skipped, k.skipped),
           checked = k.checked || coalesce((select jsonb_object_agg(x, current_date) from unnest(_checked) x), '{}'::jsonb)
     where k.place_id is not distinct from _place and k.contributor_id is not distinct from _contributor;
    if not found then
      insert into public.listing_checklists (place_id, contributor_id, skipped, checked)
      values (_place, _contributor, coalesce(_skipped, '{}'), coalesce((select jsonb_object_agg(x, current_date) from unnest(_checked) x), '{}'::jsonb));
    end if;
  end if;
end;
$$;
comment on function public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[]) is
  'Mig 236: saves the Details list of one place or organisation in one transaction, as whoever asks. A part left out stays as it is.';
revoke all on function public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[]) from public, anon;
grant execute on function public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[]) to authenticated, service_role;

-- ── 6. a service on the organisation's own page ───────────────────────

alter table public.offered_services add column contributor_id uuid references public.contributors (id) on update cascade on delete set null;
create index offered_services_contributor_idx on public.offered_services (contributor_id) where contributor_id is not null;
comment on column public.offered_services.contributor_id is
  'Mig 236: the organisation whose own page also shows this service. Its owner chose that; null = only in the service finder.';
grant insert (contributor_id), update (contributor_id) on table public.offered_services to authenticated;

create function public.check_service_page()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if new.contributor_id is null or (tg_op = 'UPDATE' and new.contributor_id is not distinct from old.contributor_id) then return new; end if;
  if (select auth.uid()) is not null and (new.provider_id <> (select auth.uid()) or not public.owns_contributor(new.contributor_id)) then
    raise exception 'not your organisation' using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;
revoke all on function public.check_service_page() from public, anon, authenticated;
create trigger offered_services_page before insert or update of contributor_id on public.offered_services
  for each row execute function public.check_service_page();

create function public.untie_services_of_former_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active' and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active' or new.member_id <> old.member_id) then
    update public.offered_services s set contributor_id = null where s.provider_id = old.member_id and s.contributor_id = old.contributor_id;
  end if;
  return null;
end;
$$;
revoke all on function public.untie_services_of_former_owner() from public, anon, authenticated;
create trigger team_memberships_untie_services after update or delete on public.team_memberships
  for each row execute function public.untie_services_of_former_owner();

commit;
