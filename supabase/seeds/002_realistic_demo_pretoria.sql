-- seeds/002_realistic_demo_pretoria.sql
-- ───────────────────────────────────────────────────────────────────────────
-- NOT A MIGRATION. NOT AUTO-APPLIED. Run by hand, after the founder says yes in chat.
--
-- Why: every place on live Connect (48) and every upcoming event belonged to the no-login "Citizens Builder"
-- Contributor (migration 215): 40 invented organisations from migration 054 (example.org links, real-sounding
-- names) and 21 "(sample)" listings from seed 001. The founder wants the map to keep showing what it can do,
-- with demo data that looks realistic but cannot mislead anyone. This file:
--   1. deletes EVERY place and event owned by Citizens Builder except this file's own ids
--      (first run: 48 places + 14 events; re-run: nothing),
--   2. rewrites the Citizens Builder bio so its page says these are demo listings,
--   3. adds 10 demo places (one per place category, ids 5eed0003-…) and 22 demo events (one per event category plus
--      five more, ids 5eed0004-…), all owned by Citizens Builder, all in Pretoria,
--   4. gives each of them a free Unsplash cover photo (step 5 below; added 23 Dec 2026).
-- Connect shows a "Demo listing" line on the Place and Event pages of anything Citizens Builder owns, and hides its
-- Message button (apps/connect/src/frontend/app/listing-pages.jsx).
--
-- Demo data rules (so nobody tries to reach a ministry that does not exist):
--   * Invented names. A web search on 21 Dec 2026 found no Pretoria organisation with any of the 10 place names.
--   * No phone, no e-mail, no website, no social links. Addresses are a suburb only ("Lynnwood, Pretoria"), never a
--     street number. Pins sit near the suburb's centre. verified = false.
--
-- Re-run: safe. Places are left alone; every demo event's date moves to its next weekday slot, 1 to 4 weeks ahead,
-- so the events do not fall off the map as "past". Re-run it every week or two (by hand) to keep them current.
--
-- Triggers: like migration 215, this turns the tables' user triggers off for its own statements and straight back on.
-- Followers must not get 22 "new event" notifications, the contributor billing tally must not count demo rows, and the
-- six-month place delete guard (089) would otherwise refuse the 16 Dec samples. Content labels of deleted rows are
-- deleted by hand because their cleanup trigger is off.
--
-- What the delete also removes (cascades, counted live on 21 Dec 2026): 1 place follow and 1 event impression on the
-- old demo rows. No RSVPs, reviews, saves, photos, updates or events of other owners point at them.
--
-- Undo the new demo set: seeds/002_realistic_demo_pretoria_remove.sql. The 62 deleted rows are not restored by any
-- file here (054 refuses to run on non-empty tables); restore them from a Supabase backup if ever needed.
--
-- Apply (after the founder's yes): first inside a transaction you roll back, check the counts it prints, then for real.
-- ───────────────────────────────────────────────────────────────────────────

begin;

alter table public.places disable trigger user;
alter table public.events disable trigger user;

do $$
declare
  builder constant uuid := '5e1f0000-b017-4de2-8c11-000000000001';
  today date := (now() at time zone 'Africa/Johannesburg')::date;
  n_old_places int;
  n_old_events int;
  n_places int;
  n_events int;
begin
  if not exists (select 1 from public.profiles where id = builder and role = 'contributor') then
    raise exception 'seed 002: the Citizens Builder Contributor (migration 215) is missing. Nothing is saved.';
  end if;

  -- 1. Remove the old demo rows (everything Citizens Builder owns that is not this file's) ---------------------
  select count(*) into n_old_places from public.places
   where created_by = builder and id::text not like '5eed0003-%';
  select count(*) into n_old_events from public.events
   where created_by = builder and id::text not like '5eed0004-%';

  delete from public.content_labels
   where entity_id::text in (
     select id::text from public.places where created_by = builder and id::text not like '5eed0003-%'
     union all
     select id::text from public.events where created_by = builder and id::text not like '5eed0004-%');

  delete from public.events where created_by = builder and id::text not like '5eed0004-%';
  delete from public.places where created_by = builder and id::text not like '5eed0003-%';
  raise notice 'seed 002: removed % old places and % old events', n_old_places, n_old_events;

  -- 2. Say on the Citizens Builder page what these listings are --------------------------------------------------
  update public.profiles
     set bio = 'Citizens Builder hosts the demo places and events that show how Connect works while the community adds its own. They are not real organisations or events.'
   where id = builder;

  -- 3. Ten demo places ---------------------------------------------------------------------------------------------
  insert into public.places (id, name, description, address, category_id, latitude, longitude, created_by, verified, status, open_hours)
  select v.id::uuid, v.name, v.descr, v.address, c.id, v.lat, v.lng, builder, false, 'published', v.hours
  from (values
    ('5eed0003-0000-4000-8000-000000000001', 'Riverstone Fellowship', 'A neighbourhood church of about 200 people. Sunday gatherings, midweek home groups, and a strong kids and youth team.', 'Lynnwood, Pretoria', -25.7650, 28.2800, 'Sun 08:30-12:00; Wed 18:00-20:00', 'churches-ministries'),
    ('5eed0003-0000-4000-8000-000000000002', 'Ember & Bread Café', 'Bakery café run by a husband-and-wife team. Sourdough, filter coffee and a back room that small groups can book for morning meetings.', 'Brooklyn, Pretoria', -25.7660, 28.2400, 'Mon-Sat 07:00-16:00', 'hospitality-cafes'),
    ('5eed0003-0000-4000-8000-000000000003', 'Ridgeback Trail Club', 'Social trail-running and walking club. Saturday 6 km and 10 km routes for every pace, with coffee afterwards.', 'Waterkloof, Pretoria', -25.7826, 28.2347, 'Sat 06:00-08:30', 'recreation-sport'),
    ('5eed0003-0000-4000-8000-000000000004', 'Lanternlight Studios', 'Small recording and podcast studio that helps churches and ministries record sermons, worship sets and podcasts.', 'Arcadia, Pretoria', -25.7455, 28.2116, 'Mon-Fri 09:00-17:00', 'media-broadcasting'),
    ('5eed0003-0000-4000-8000-000000000005', 'Parchment & Pine Books', 'Independent Christian bookshop with new and second-hand books, a children''s corner and monthly author evenings.', 'Hatfield, Pretoria', -25.7487, 28.2380, 'Mon-Fri 09:00-17:30; Sat 09:00-13:00', 'retail-shopping'),
    ('5eed0003-0000-4000-8000-000000000006', 'Wholehearted Counselling Rooms', 'Faith-based counselling practice offering individual, couples and grief counselling, with fees on a sliding scale.', 'Menlo Park, Pretoria', -25.7716, 28.2754, 'Mon-Fri 08:00-17:00', 'health-wellness'),
    ('5eed0003-0000-4000-8000-000000000007', 'Toolbox Skills Academy', 'Six-week courses in basic plumbing, tiling and electrical work for young adults looking for their first job.', 'Pretoria West, Pretoria', -25.7600, 28.1600, 'Mon-Fri 08:00-15:00', 'education-training'),
    ('5eed0003-0000-4000-8000-000000000008', 'Ochre Room Art Studio', 'Community art studio with painting and pottery classes, and open studio evenings for local artists.', 'Sunnyside, Pretoria', -25.7539, 28.2064, 'Tue-Sat 10:00-18:00', 'arts-creative'),
    ('5eed0003-0000-4000-8000-000000000009', 'Cedarline Joinery', 'Family-owned joinery making church furniture, kitchens and built-in cupboards. Takes on one apprentice each year.', 'Silverton, Pretoria', -25.7320, 28.3000, 'Mon-Fri 07:30-16:30', 'christian-businesses'),
    ('5eed0003-0000-4000-8000-000000000010', 'Quiet Acre House', 'A calm drop-in house for anyone who needs a quiet place to rest, pray or talk. Tea and a listening ear, no appointment needed.', 'Muckleneuk, Pretoria', -25.7609, 28.2106, 'Daily 08:00-20:00', 'safe-spaces')
  ) as v(id, name, descr, address, lat, lng, hours, slug)
  join public.categories c on c.slug = v.slug
  on conflict (id) do nothing;

  -- 4. Twenty-two demo events --------------------------------------------------------------------------------------
  -- dow = ISO weekday (1 Mon … 7 Sun); wk = extra weeks after the next such weekday; time is South African time.
  -- An event at a demo place takes that place's suburb, pin and id; the others give their own.
  insert into public.events (id, title, description, date, end_time, location, latitude, longitude, category, category_id,
                             created_by, status, visibility, community_contributor, place_id, bring_items)
  select v.id::uuid, v.title, v.descr,
         (s.day + make_interval(hours => v.hh, mins => v.mi)) at time zone 'Africa/Johannesburg',
         (s.day + make_interval(hours => v.hh, mins => v.mi + v.dur)) at time zone 'Africa/Johannesburg',
         coalesce(p.name || ', ' || p.address, v.loc), coalesce(p.latitude, v.lat), coalesce(p.longitude, v.lng),
         v.slug, c.id, builder, 'published', 'public', false, p.id, v.bring
  from (values
    ('5eed0004-0000-4000-8000-000000000001', 'Night of Worship', 'An evening of songs and prayer with the Riverstone worship team. Everyone welcome.', 1, null::text, null::numeric, null::numeric, 5, 0, 19, 0, 120, 'worship-prayer', '{}'::text[]),
    ('5eed0004-0000-4000-8000-000000000002', 'Sunday Gathering', 'Sunday morning service with a kids programme running alongside. Coffee in the foyer afterwards.', 1, null, null, null, 7, 0, 9, 0, 90, 'church-services', '{}'),
    ('5eed0004-0000-4000-8000-000000000003', 'Saturday Soup Run', 'Volunteers cook and serve soup and bread at the community hall. Come for an hour or stay for the morning.', null, 'Mamelodi East, Pretoria', -25.7100, 28.3950, 6, 0, 10, 0, 180, 'outreach-missions', '{"Bread","A soup pot","Serving gloves"}'),
    ('5eed0004-0000-4000-8000-000000000004', 'Makers'' Morning Market', 'Local bakers, crafters and small businesses on the café lawn. Free entry.', 2, null, null, null, 6, 1, 8, 0, 240, 'markets-expos', '{}'),
    ('5eed0004-0000-4000-8000-000000000005', '5 km Parkland Fun Run', 'An easy 5 km loop for runners, walkers and prams. Coffee at the finish.', 3, null, null, null, 6, 0, 6, 30, 90, 'sport-recreation', '{}'),
    ('5eed0004-0000-4000-8000-000000000006', 'Open Studio Evening', 'See work by local artists and try a quick pottery demo.', 8, null, null, null, 4, 0, 18, 0, 150, 'arts-culture', '{}'),
    ('5eed0004-0000-4000-8000-000000000007', 'Neighbourhood Bring-and-Braai', 'Bring your own meat and something to share. Fires are lit at four.', 1, null, null, null, 6, 1, 16, 0, 180, 'social-gatherings', '{"Meat for your family","A salad to share","Camping chairs"}'),
    ('5eed0004-0000-4000-8000-000000000008', 'Sunnyside Street Clean-Up', 'Two hours of picking up litter around the studio block, then tea together.', 8, null, null, null, 6, 2, 8, 0, 180, 'community-upliftment', '{"Gloves","A water bottle","A hat"}'),
    ('5eed0004-0000-4000-8000-000000000009', 'Budgeting Basics Workshop', 'A practical evening on making a monthly budget and paying off debt. Free.', 7, null, null, null, 2, 1, 18, 0, 120, 'education-equipping', '{}'),
    ('5eed0004-0000-4000-8000-000000000010', 'Couples'' Dinner Night', 'A relaxed dinner for married and engaged couples, with a short talk between courses.', 2, null, null, null, 5, 1, 18, 30, 150, 'marriage-family', '{}'),
    ('5eed0004-0000-4000-8000-000000000011', 'Men''s Breakfast', 'Breakfast, a short talk and time to talk in small groups.', 2, null, null, null, 6, 0, 7, 0, 90, 'mens-community', '{}'),
    ('5eed0004-0000-4000-8000-000000000012', 'Women''s Morning Tea', 'Tea, scones and a guest speaker. Bring a friend.', 1, null, null, null, 4, 1, 10, 0, 120, 'womens-community', '{}'),
    ('5eed0004-0000-4000-8000-000000000013', 'Friday Youth Night', 'Games, music and a short talk for high-school students.', 1, null, null, null, 5, 1, 18, 30, 150, 'youth-students', '{}'),
    ('5eed0004-0000-4000-8000-000000000014', 'Holiday Kids Club', 'Three hours of games, crafts and Bible stories for ages 5 to 11.', 1, null, null, null, 1, 0, 9, 0, 180, 'kids', '{}'),
    ('5eed0004-0000-4000-8000-000000000015', 'Grief Support Circle', 'A small, gentle group for anyone who has lost someone. Come as you are.', 6, null, null, null, 3, 0, 18, 0, 90, 'care-recovery', '{}'),
    ('5eed0004-0000-4000-8000-000000000016', 'Volunteer Team Meeting', 'Monthly planning meeting for the drop-in house volunteer team.', 10, null, null, null, 2, 0, 18, 30, 60, 'members-only', '{}'),
    ('5eed0004-0000-4000-8000-000000000017', 'Marketplace Leaders Summit', 'A one-day summit for Christian business owners on leading teams and growing well.', null, 'Pretoria CBD, Pretoria', -25.7479, 28.2293, 4, 3, 8, 30, 480, 'conferences-summits', '{}'),
    ('5eed0004-0000-4000-8000-000000000018', 'Author Evening', 'A local author reads from a new devotional and answers questions.', 5, null, null, null, 4, 2, 18, 0, 90, 'arts-culture', '{}'),
    ('5eed0004-0000-4000-8000-000000000019', 'Wednesday Prayer Breakfast', 'Coffee, rusks and half an hour of prayer before work.', 2, null, null, null, 3, 0, 6, 30, 60, 'worship-prayer', '{}'),
    ('5eed0004-0000-4000-8000-000000000020', 'Podcasting for Ministries', 'A hands-on morning on recording and publishing a simple podcast.', 4, null, null, null, 6, 1, 9, 0, 180, 'education-equipping', '{}'),
    ('5eed0004-0000-4000-8000-000000000021', 'Woodwork for Beginners', 'Build a small bookshelf with the joinery team. Tools and wood provided.', 9, null, null, null, 6, 2, 8, 0, 240, 'education-equipping', '{}'),
    ('5eed0004-0000-4000-8000-000000000022', 'Board Games Night', 'Board games, snacks and good company. Bring your favourite game.', 2, null, null, null, 5, 2, 18, 0, 180, 'social-gatherings', '{"Your favourite board game"}')
  ) as v(id, title, descr, place_no, loc, lat, lng, dow, wk, hh, mi, dur, slug, bring)
  cross join lateral (
    select today + (case when (v.dow - extract(isodow from today)::int + 7) % 7 = 0 then 7
                         else (v.dow - extract(isodow from today)::int + 7) % 7 end)
                 + v.wk * 7 as day
  ) s
  join public.categories c on c.slug = v.slug
  left join public.places p on p.id = ('5eed0003-0000-4000-8000-' || lpad(v.place_no::text, 12, '0'))::uuid
  on conflict (id) do update set date = excluded.date, end_time = excluded.end_time;

  -- 5. Cover photos -----------------------------------------------------------------------------------------------
  -- Free photos under the Unsplash License (https://unsplash.com/license), hot-linked from images.unsplash.com, the
  -- one photo host Connect's CSP (img-src) already allows. Each was looked at on 23 Dec 2026: no people, no brand names
  -- or logos. The photographer of each is in the comment beside it. Re-runs set the same photo again.
  update public.places p
     set image_url = 'https://images.unsplash.com/' || v.photo || '?w=1200&h=750&fit=crop&q=70&auto=format'
    from (values
    ('5eed0003-0000-4000-8000-000000000001', 'photo-1763410723546-db98ef034af5'), -- Kaylee Stoll
    ('5eed0003-0000-4000-8000-000000000002', 'photo-1586765501508-cffc1fe200c8'), -- Tommaso Urli
    ('5eed0003-0000-4000-8000-000000000003', 'photo-1703579996025-c31d66789a9d'), -- Anders Norén
    ('5eed0003-0000-4000-8000-000000000004', 'photo-1709846486154-f9172678be6f'), -- Mikey Rogers
    ('5eed0003-0000-4000-8000-000000000005', 'photo-1685303276798-05e7f07d3927'), -- Julie May
    ('5eed0003-0000-4000-8000-000000000006', 'photo-1758024836397-2c9c698087f0'), -- Clay Banks
    ('5eed0003-0000-4000-8000-000000000007', 'photo-1426927308491-6380b6a9936f'), -- Barn Images
    ('5eed0003-0000-4000-8000-000000000008', 'photo-1658301720419-d1c963f7993b'), -- Jennie Razumnaya
    ('5eed0003-0000-4000-8000-000000000009', 'photo-1788296817269-8df0458ab799'), -- HENG YIN
    ('5eed0003-0000-4000-8000-000000000010', 'photo-1513021644609-692e9ecb6b4f')  -- Seb Cumberbirch
    ) as v(id, photo)
   where p.id = v.id::uuid and p.created_by = builder;

  update public.events e
     set image_url = 'https://images.unsplash.com/' || v.photo || '?w=1200&h=750&fit=crop&q=70&auto=format' || v.extra
    from (values
    ('5eed0004-0000-4000-8000-000000000001', 'photo-1761925116230-d24410fbe1a0', ''),          -- Liana S
    ('5eed0004-0000-4000-8000-000000000002', 'photo-1699134115116-e5444558651d', ''),          -- Sixteen Miles Out
    ('5eed0004-0000-4000-8000-000000000003', 'photo-1695960682129-d35477676196', ''),          -- Wenhao Ruan
    ('5eed0004-0000-4000-8000-000000000004', 'photo-1567306295427-94503f8300d7', ''),          -- Shelley Pauls
    ('5eed0004-0000-4000-8000-000000000005', 'photo-1793280445244-03d64348ce92', ''),          -- Joao Viegas
    ('5eed0004-0000-4000-8000-000000000006', 'photo-1796566407281-7cc7bec081f8', ''),          -- Anna Khromova
    ('5eed0004-0000-4000-8000-000000000007', 'photo-1613244528600-2343a17843a4', ''),          -- Sincerely Media
    ('5eed0004-0000-4000-8000-000000000008', 'photo-1701220828972-32dedec43aab', ''),          -- MAK
    ('5eed0004-0000-4000-8000-000000000009', 'photo-1789551479810-96e50efdeebb', ''),          -- Numbers On Your Tip
    ('5eed0004-0000-4000-8000-000000000010', 'photo-1631606305238-b76ec0f86af3', ''),          -- Michael Fousert
    ('5eed0004-0000-4000-8000-000000000011', 'photo-1710533788728-800be38530a8', ''),          -- Luke Tokaryk
    ('5eed0004-0000-4000-8000-000000000012', 'photo-1571030863530-022438ab3049', ''),          -- Priscilla Du Preez
    ('5eed0004-0000-4000-8000-000000000013', 'photo-1793387279181-62c76ac921c3', ''),          -- Rúben Marques
    ('5eed0004-0000-4000-8000-000000000014', 'photo-1698850802074-043fe927453e', ''),          -- Jonathan Greenaway
    ('5eed0004-0000-4000-8000-000000000015', 'photo-1643482013409-a371987f9fbd', '&crop=top'), -- Keith Misner
    ('5eed0004-0000-4000-8000-000000000016', 'photo-1743385779331-15e7e53c2253', ''),          -- Kelly Sikkema
    ('5eed0004-0000-4000-8000-000000000017', 'photo-1575819974033-21c1faf2adf0', ''),          -- something magical
    ('5eed0004-0000-4000-8000-000000000018', 'photo-1647616470401-15849e7aa511', ''),          -- Tim Wildsmith
    ('5eed0004-0000-4000-8000-000000000019', 'photo-1771736385651-c071580a9d78', ''),          -- Charmil Gandhi
    ('5eed0004-0000-4000-8000-000000000020', 'photo-1627667049482-dd134b1f6366', ''),          -- Jacob Hodgson
    ('5eed0004-0000-4000-8000-000000000021', 'photo-1772207896656-4210003d65ee', ''),          -- Val Vesa
    ('5eed0004-0000-4000-8000-000000000022', 'photo-1629760946220-5693ee4c46ac', '')           -- Nik Korba
    ) as v(id, photo, extra)
   where e.id = v.id::uuid and e.created_by = builder;

  select count(*) into n_places from public.places where created_by = builder;
  select count(*) into n_events from public.events where created_by = builder;
  raise notice 'seed 002: Citizens Builder now owns % places and % events (expect 10 and 22)', n_places, n_events;
  if n_places <> 10 or n_events <> 22 then
    raise exception 'seed 002: expected 10 places and 22 events, found % and %. Nothing is saved.', n_places, n_events;
  end if;
end $$;

alter table public.places enable trigger user;
alter table public.events enable trigger user;

commit;
