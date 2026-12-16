-- seeds/001_category_coverage_pretoria.sql
-- ───────────────────────────────────────────────────────────────────────────
-- NOT A MIGRATION. NOT AUTO-APPLIED. Do not run until the founder says yes in chat.
--
-- Why: the Where to… tiles and the pull-up's category carousels (Connect map) now draw
-- a category only when it holds a published listing. On the live project 21 of the 27
-- categories hold nothing, so those tiles and carousels would never show. This seed adds ONE
-- obviously-placeholder listing for each of those 21 categories, near Pretoria:
--   13 events  (church-services, markets-expos, arts-culture, social-gatherings,
--               education-equipping, marriage-family, mens-community, womens-community,
--               youth-students, kids, care-recovery, members-only, conferences-summits)
--    8 places  (hospitality-cafes, recreation-sport, media-broadcasting, retail-shopping,
--               health-wellness, arts-creative, christian-businesses, safe-spaces)
-- Categories that already hold a listing (churches-ministries, worship-prayer, outreach-missions,
-- sport-recreation, community-upliftment, education-training) get nothing.
--
-- Safety:
--   * Plain INSERTs as the database owner (SQL editor / psql). No RLS change, no policy, no function,
--     no grant, no service_role key anywhere. Rows are ordinary published/public rows that
--     the existing RLS and the /api/v1 routes treat like any other listing.
--   * Owner (created_by): the first admin profile, or the profile named in
--       select set_config('seed.owner_id', '<profile uuid>', false);
--     run before this file. The file stops if neither exists.
--   * Idempotent: fixed ids (5eed0001-… places, 5eed0002-… events). Re-running leaves places
--     alone and moves the events' dates forward (they are always 1–13 days ahead, so they do
--     not fall off the map as "past").
--   * No personal data: names say "(sample)", addresses are public landmarks' streets in Pretoria,
--     no phone, no e-mail, only reserved example.org links.
--   * Remove again with seeds/001_category_coverage_pretoria_remove.sql (same ids).
--
-- Apply (after the founder's yes; see seeds/README.md): first inside a transaction you roll back,
-- check the row counts it prints, then run it for real.
-- ───────────────────────────────────────────────────────────────────────────

begin;

do $$
declare
  owner_id uuid := nullif(current_setting('seed.owner_id', true), '')::uuid;
  n_places int;
  n_events int;
begin
  if owner_id is null then
    select id into owner_id from public.profiles where role = 'admin' order by created_at limit 1;
  end if;
  if owner_id is null or not exists (select 1 from public.profiles where id = owner_id) then
    raise exception 'seed 001: no owner profile. Set one: select set_config(''seed.owner_id'', ''<profile uuid>'', false);';
  end if;

  -- 8 places ------------------------------------------------------------------
  insert into public.places (id, name, description, address, category_id, latitude, longitude, created_by, verified, status, open_hours, website)
  select v.id::uuid, v.name, 'Placeholder listing used to check the map. Safe to delete.', v.address,
         c.id, v.lat, v.lng, owner_id, true, 'published', v.hours, 'https://example.org/sample'
  from (values
    ('5eed0001-0000-4000-8000-000000000001', 'Sample Roast Café (sample)',        '12 Sample Street, Brooklyn, Pretoria',    -25.7633, 28.2381, 'Mon-Sat 07:00-17:00', 'hospitality-cafes'),
    ('5eed0001-0000-4000-8000-000000000002', 'Sample Trail Club (sample)',        '4 Sample Road, Waterkloof, Pretoria',     -25.7826, 28.2347, 'Daily 06:00-18:00',   'recreation-sport'),
    ('5eed0001-0000-4000-8000-000000000003', 'Sample Radio Studio (sample)',      '8 Sample Avenue, Arcadia, Pretoria',      -25.7455, 28.2116, 'Mon-Fri 08:00-16:00', 'media-broadcasting'),
    ('5eed0001-0000-4000-8000-000000000004', 'Sample Bookshop (sample)',          '21 Sample Street, Hatfield, Pretoria',    -25.7487, 28.2380, 'Mon-Sat 09:00-17:00', 'retail-shopping'),
    ('5eed0001-0000-4000-8000-000000000005', 'Sample Wellness Clinic (sample)',   '3 Sample Lane, Menlo Park, Pretoria',     -25.7716, 28.2754, 'Mon-Fri 08:00-17:00', 'health-wellness'),
    ('5eed0001-0000-4000-8000-000000000006', 'Sample Art Studio (sample)',        '15 Sample Road, Sunnyside, Pretoria',     -25.7539, 28.2064, 'Tue-Sun 10:00-16:00', 'arts-creative'),
    ('5eed0001-0000-4000-8000-000000000007', 'Sample Joinery Works (sample)',     '9 Sample Street, Centurion, Pretoria',    -25.8601, 28.1894, 'Mon-Fri 07:30-16:30', 'christian-businesses'),
    ('5eed0001-0000-4000-8000-000000000008', 'Sample Quiet House (sample)',       '6 Sample Close, Muckleneuk, Pretoria',    -25.7609, 28.2106, 'Daily 08:00-20:00',   'safe-spaces')
  ) as v(id, name, address, lat, lng, hours, slug)
  join public.categories c on c.slug = v.slug
  on conflict (id) do nothing;

  -- 13 events (1–13 days ahead, 10:00 South African time, two hours long) -------
  insert into public.events (id, title, description, date, end_time, location, latitude, longitude, category, category_id, created_by, status, visibility, website_url)
  select v.id::uuid, v.title, 'Placeholder listing used to check the map. Safe to delete.',
         (date_trunc('day', now() at time zone 'Africa/Johannesburg') + make_interval(days => v.ahead, hours => 10)) at time zone 'Africa/Johannesburg',
         (date_trunc('day', now() at time zone 'Africa/Johannesburg') + make_interval(days => v.ahead, hours => 12)) at time zone 'Africa/Johannesburg',
         v.location, v.lat, v.lng, v.slug, c.id, owner_id, 'published', 'public', 'https://example.org/sample'
  from (values
    ('5eed0002-0000-4000-8000-000000000001', 'Sample Sunday Service (sample)',      '1 Sample Street, Arcadia, Pretoria',      -25.7440, 28.2050,  1, 'church-services'),
    ('5eed0002-0000-4000-8000-000000000002', 'Sample Saturday Market (sample)',     '5 Sample Road, Brooklyn, Pretoria',       -25.7660, 28.2400,  2, 'markets-expos'),
    ('5eed0002-0000-4000-8000-000000000003', 'Sample Art Evening (sample)',         '7 Sample Avenue, Sunnyside, Pretoria',    -25.7520, 28.2090,  3, 'arts-culture'),
    ('5eed0002-0000-4000-8000-000000000004', 'Sample Braai Afternoon (sample)',     '11 Sample Lane, Hatfield, Pretoria',      -25.7470, 28.2440,  4, 'social-gatherings'),
    ('5eed0002-0000-4000-8000-000000000005', 'Sample Equipping Workshop (sample)',  '2 Sample Street, Muckleneuk, Pretoria',   -25.7640, 28.2160,  5, 'education-equipping'),
    ('5eed0002-0000-4000-8000-000000000006', 'Sample Couples Dinner (sample)',      '14 Sample Road, Waterkloof, Pretoria',    -25.7790, 28.2300,  6, 'marriage-family'),
    ('5eed0002-0000-4000-8000-000000000007', 'Sample Men''s Breakfast (sample)',    '3 Sample Close, Menlo Park, Pretoria',    -25.7700, 28.2700,  7, 'mens-community'),
    ('5eed0002-0000-4000-8000-000000000008', 'Sample Women''s Tea (sample)',        '10 Sample Street, Lynnwood, Pretoria',    -25.7650, 28.2800,  8, 'womens-community'),
    ('5eed0002-0000-4000-8000-000000000009', 'Sample Youth Night (sample)',         '6 Sample Avenue, Hillcrest, Pretoria',    -25.7550, 28.2350,  9, 'youth-students'),
    ('5eed0002-0000-4000-8000-000000000010', 'Sample Kids Morning (sample)',        '8 Sample Road, Queenswood, Pretoria',     -25.7300, 28.2500, 10, 'kids'),
    ('5eed0002-0000-4000-8000-000000000011', 'Sample Care Circle (sample)',         '4 Sample Lane, Pretoria West',            -25.7600, 28.1600, 11, 'care-recovery'),
    ('5eed0002-0000-4000-8000-000000000012', 'Sample Members Gathering (sample)',   '12 Sample Street, Centurion, Pretoria',   -25.8500, 28.1900, 12, 'members-only'),
    ('5eed0002-0000-4000-8000-000000000013', 'Sample Summit Day (sample)',          '1 Sample Boulevard, Pretoria CBD',        -25.7479, 28.2293, 13, 'conferences-summits')
  ) as v(id, title, location, lat, lng, ahead, slug)
  join public.categories c on c.slug = v.slug
  on conflict (id) do update set date = excluded.date, end_time = excluded.end_time;

  select count(*) into n_places from public.places where id::text like '5eed0001-%';
  select count(*) into n_events from public.events where id::text like '5eed0002-%';
  raise notice 'seed 001: % sample places, % sample events present (expect 8 and 13)', n_places, n_events;
  if n_places <> 8 or n_events <> 13 then
    raise exception 'seed 001: expected 8 places and 13 events, found % and %. Nothing is saved.', n_places, n_events;
  end if;
end $$;

commit;
