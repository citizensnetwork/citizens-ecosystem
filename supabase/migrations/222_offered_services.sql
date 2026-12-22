-- ════════════════════════════════════════════════════════════════════
--  222_offered_services
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/222_offered_services.probe.sql and the security advisor (0 ERROR, 0 new findings: two new tables,
--  RLS on, explicit policies, one invoker trigger function).
--
--  Founder decision, 2026-12-22 ("Yes, let's build!"): a citizen can turn on "Offer services" in Me and list what they
--  offer (sound, catering, venues, transport ...) in broad categories that nest into niches. Organisers find them from
--  event creation, the "Planning an event?" card in Explore, and search. Offering a service does NOT make anyone a
--  Contributor: that still comes only with a place or an event. People reach a provider by Message only; no quotes,
--  bookings or payments.
--
--  WHAT THIS ADDS
--    service_categories  the two-level list (10 categories, each with its niches). Public, read-only commons: written
--                        only by migrations (service_role). A category with needs_review = true holds new listings for an
--                        admin check (Kids & care: those providers work with children).
--    offered_services    one row per niche a person offers: a short headline, optional details, optional serving area
--                        (service_areas, migration 195), and a status: live | paused | review.
--
--  SECURITY (RLS is the only isolation wall):
--    * Read: anyone reads a LIVE service whose provider is not deleted. The provider reads all of their own rows (paused,
--      waiting for review); an admin reads every row.
--    * Write: a signed-in person inserts and changes only their own rows (provider_id = auth.uid()), at most 20, one per
--      niche. Column rights: insert (provider_id, category_id, headline, details, area_id, status); update
--      (category_id, headline, details, area_id, status, approved_at). A row can never move to another person.
--    * The trigger decides what a status may be: a niche must have a parent (no top-level category), a review category
--      stays in 'review' until an admin sets approved_at, only an admin may set or clear approved_at, and a change of
--      niche by the provider clears it again. 'paused' is always allowed (the provider's "turn off").
--    * Text: headline 3 to 80 characters, details up to 500, no control (other than line breaks) or bidi-override
--      characters; trimmed, blank details become null. The app renders plain text only.
--    * No service_role path, no API route; the app reads and writes through RLS with the signed-in session.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── the categories ────────────────────────────────────────────────────

create table if not exists public.service_categories (
  id           text primary key check (id ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(id) <= 60),
  parent_id    text references public.service_categories(id) on delete restrict,
  name         text not null check (char_length(name) between 1 and 60),
  icon         text not null default 'Sparkles' check (icon ~ '^[A-Za-z0-9]{1,40}$'),
  sort         integer not null default 0,
  needs_review boolean not null default false
);
create index if not exists service_categories_parent_idx on public.service_categories (parent_id);

comment on table public.service_categories is
  'Two-level list of services a person can offer (mig 222). Top level: parent_id null; a niche has a top-level parent. Public read-only commons, written only by migrations.';

alter table public.service_categories enable row level security;
drop policy if exists service_categories_select on public.service_categories;
create policy service_categories_select on public.service_categories for select using (true);
revoke all on table public.service_categories from public, anon, authenticated;
grant select on table public.service_categories to anon, authenticated;
grant all on table public.service_categories to service_role;

-- Keep src/frontend/app/services-lib.jsx CATEGORIES in step with this list (a test pins the two together).
insert into public.service_categories (id, parent_id, name, icon, sort, needs_review) values
  ('sound-av',       null, 'Sound, lighting & AV',   'Speaker',     1,  false),
  ('food-drink',     null, 'Food & drink',           'UtensilsCrossed', 2, false),
  ('venues',         null, 'Venues & spaces',        'Building2',   3,  false),
  ('transport',      null, 'Transport',              'Bus',         4,  false),
  ('music-worship',  null, 'Music & worship',        'Music',       5,  false),
  ('photo-media',    null, 'Photo, video & design',  'Camera',      6,  false),
  ('decor-hire',     null, 'Décor & hire',           'Flower2',     7,  false),
  ('kids-care',      null, 'Kids & care',            'Baby',        8,  true),
  ('speakers-hosts', null, 'Speakers & hosts',       'Mic',         9,  false),
  ('event-help',     null, 'Event help',             'ClipboardList', 10, false),

  ('pa-hire',          'sound-av', 'PA hire',               'Speaker',   1, false),
  ('sound-engineer',   'sound-av', 'Sound engineer',        'SlidersHorizontal', 2, false),
  ('lighting',         'sound-av', 'Lighting',              'Lightbulb', 3, false),
  ('screens',          'sound-av', 'Screens & projectors',  'Projector', 4, false),
  ('live-streaming',   'sound-av', 'Live streaming',        'Radio',     5, false),

  ('catering',         'food-drink', 'Catering',            'UtensilsCrossed', 1, false),
  ('coffee-drinks',    'food-drink', 'Coffee & drinks',     'Coffee',    2, false),
  ('cakes-baking',     'food-drink', 'Cakes & baking',      'CakeSlice', 3, false),
  ('food-trucks',      'food-drink', 'Food trucks',         'Truck',     4, false),

  ('halls',            'venues', 'Halls',                   'Building2', 1, false),
  ('outdoor-venues',   'venues', 'Outdoor & farm venues',   'Trees',     2, false),
  ('conference-rooms', 'venues', 'Conference rooms',        'Presentation', 3, false),

  ('bus-hire',         'transport', 'Bus & minibus hire',   'Bus',       1, false),
  ('shuttles',         'transport', 'Shuttles',             'Car',       2, false),
  ('trucks-moving',    'transport', 'Trucks & moving',      'Truck',     3, false),

  ('worship-band',     'music-worship', 'Worship band',     'Music',     1, false),
  ('solo-musician',    'music-worship', 'Solo musician',    'Guitar',    2, false),
  ('dj',               'music-worship', 'DJ',               'Disc3',     3, false),
  ('choir',            'music-worship', 'Choir',            'Users',     4, false),

  ('photography',      'photo-media', 'Photography',        'Camera',    1, false),
  ('videography',      'photo-media', 'Videography',        'Video',     2, false),
  ('graphic-design',   'photo-media', 'Graphic design',     'PenTool',   3, false),
  ('printing-banners', 'photo-media', 'Printing & banners', 'Printer',   4, false),

  ('decor-flowers',    'decor-hire', 'Décor & flowers',     'Flower2',   1, false),
  ('tents-marquees',   'decor-hire', 'Tents & marquees',    'Tent',      2, false),
  ('tables-chairs',    'decor-hire', 'Tables & chairs',     'Armchair',  3, false),
  ('jumping-castles',  'decor-hire', 'Jumping castles',     'PartyPopper', 4, false),

  ('kids-programmes',  'kids-care', 'Kids'' programmes',    'Baby',      1, true),
  ('face-painting',    'kids-care', 'Face painting',        'Palette',   2, true),
  ('childminding',     'kids-care', 'Childminding',         'HeartHandshake', 3, true),
  ('first-aid',        'kids-care', 'First aid',            'Cross',     4, true),

  ('speakers',         'speakers-hosts', 'Speakers',        'Mic',       1, false),
  ('mcs',              'speakers-hosts', 'MCs',             'Megaphone', 2, false),
  ('facilitators',     'speakers-hosts', 'Facilitators',    'Users',     3, false),

  ('planning',         'event-help', 'Planning & coordination', 'ClipboardList', 1, false),
  ('security',         'event-help', 'Security',            'Shield',    2, false),
  ('cleaning',         'event-help', 'Cleaning',            'Sparkles',  3, false),
  ('ushering',         'event-help', 'Ushering',            'DoorOpen',  4, false)
on conflict (id) do update set
  parent_id = excluded.parent_id, name = excluded.name, icon = excluded.icon, sort = excluded.sort, needs_review = excluded.needs_review;

-- ── the services people offer ─────────────────────────────────────────

create table if not exists public.offered_services (
  id           uuid primary key default gen_random_uuid(),
  provider_id  uuid not null references public.profiles(id) on delete cascade,
  category_id  text not null references public.service_categories(id) on delete restrict,
  headline     text not null,
  details      text,
  area_id      uuid references public.service_areas(id) on delete set null,
  status       text not null default 'live' check (status in ('live', 'paused', 'review')),
  approved_at  timestamptz,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint offered_services_headline_ok check (char_length(headline) between 3 and 80
    and headline !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  constraint offered_services_details_ok check (details is null or (char_length(details) between 1 and 500
    and details !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]'))
);

-- One row per niche per person; the finder reads live rows by niche.
create unique index if not exists offered_services_provider_category_uidx on public.offered_services (provider_id, category_id);
create index if not exists offered_services_category_live_idx on public.offered_services (category_id) where status = 'live';
create index if not exists offered_services_area_idx on public.offered_services (area_id);

comment on table public.offered_services is
  'A service a person offers (mig 222): one niche of service_categories, a headline, optional details and serving area. Public while live; written only by the provider (an admin approves review categories).';

alter table public.offered_services enable row level security;

revoke all on table public.offered_services from public, anon, authenticated;
grant select on table public.offered_services to anon, authenticated;
grant insert (provider_id, category_id, headline, details, area_id, status) on table public.offered_services to authenticated;
grant update (category_id, headline, details, area_id, status, approved_at) on table public.offered_services to authenticated;
grant delete on table public.offered_services to authenticated;
grant all on table public.offered_services to service_role;

drop policy if exists offered_services_select on public.offered_services;
create policy offered_services_select on public.offered_services
  for select to anon, authenticated
  using (
    provider_id = (select auth.uid())
    or (select public.is_admin())
    or (
      status = 'live'
      and exists (
        select 1 from public.profiles p
        where p.id = offered_services.provider_id and p.deleted_at is null
      )
    )
  );

drop policy if exists offered_services_insert on public.offered_services;
create policy offered_services_insert on public.offered_services
  for insert to authenticated
  with check (
    provider_id = (select auth.uid())
    and exists (
      select 1 from public.profiles p
      where p.id = (select auth.uid()) and p.deleted_at is null
    )
  );

drop policy if exists offered_services_update on public.offered_services;
create policy offered_services_update on public.offered_services
  for update to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin()))
  with check (provider_id = (select auth.uid()) or (select public.is_admin()));

drop policy if exists offered_services_delete on public.offered_services;
create policy offered_services_delete on public.offered_services
  for delete to authenticated
  using (provider_id = (select auth.uid()) or (select public.is_admin()));

-- Trim the texts, check the niche, decide the status, cap the count, stamp the edit time.
create or replace function public.offered_services_normalise()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_parent text;
  v_review boolean;
  v_admin  boolean := coalesce((select public.is_admin()), false);
  v_count  integer;
begin
  new.headline := regexp_replace(coalesce(new.headline, ''), '^\s+|\s+$', '', 'g');
  new.details  := nullif(regexp_replace(new.details, '^\s+|\s+$', '', 'g'), '');

  select c.parent_id, c.needs_review into v_parent, v_review
    from public.service_categories c where c.id = new.category_id;
  if v_parent is null then
    raise exception 'choose a niche, not a whole category' using errcode = '23514';
  end if;

  if tg_op = 'INSERT' then
    select count(*) into v_count from public.offered_services s where s.provider_id = new.provider_id;
    if v_count >= 20 then
      raise exception 'at most 20 services per person' using errcode = '23514';
    end if;
    new.created_at := now();
  else
    new.provider_id := old.provider_id;
    new.created_at := old.created_at;
  end if;

  -- Only an admin sets or clears the approval; the provider's change of niche clears it.
  if not v_admin then
    new.approved_at := case when tg_op = 'INSERT' then null else old.approved_at end;
    if tg_op = 'UPDATE' and new.category_id is distinct from old.category_id then
      new.approved_at := null;
    end if;
  end if;

  if new.status is null then new.status := 'live'; end if;
  -- A review category stays waiting until it is approved; pausing is always allowed.
  if v_review and new.approved_at is null and new.status <> 'paused' then
    new.status := 'review';
  end if;
  -- An approved or ordinary niche is never stuck in review.
  if new.status = 'review' and (not v_review or new.approved_at is not null) then
    new.status := 'live';
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists offered_services_normalise on public.offered_services;
create trigger offered_services_normalise
  before insert or update on public.offered_services
  for each row execute function public.offered_services_normalise();

revoke all on function public.offered_services_normalise() from public, anon, authenticated;

commit;
