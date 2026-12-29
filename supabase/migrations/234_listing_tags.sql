-- ════════════════════════════════════════════════════════════════════
--  234_listing_tags
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it the app runs as
--  before: no tag is asked for, drawn, searched or saved, and the wizard still makes events and places. After applying, run
--  docs/audit/probes/234_listing_tags.probe.sql and the security advisor (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-27: "We must make sure it all is accounted for and no section is found withheld ... please allow tags to be part of
--  the creation process for events and all asset types, asking with suggestions ... as well as controllable/ editable by contributors at
--  any point in time". 2026-12-29: one wizard for everything, people add their own words, and an update before and during an event.
--
--  WHAT IT ADDS
--    tag_groups, tags    the words a listing can carry, in groups: what each is called, which listings can carry it, the words that point
--                        to it in what somebody wrote, and the parts of Explore it fills. Rows, not code: change or add to them here, or
--                        from the admin panel's Listings
--    tag_rules           how many words one listing carries: found by, and said about it
--    listing_tags        the words one event, place or organisation carries. A word from the list, or one of its owner's own
--    listing_hints       what a first sentence says about a new listing: the kind it is, how long that usually takes, the words to suggest
--    listing_words()     every listing's words in one read, for Explore, search and the admin table
--    listing_counts()    how much each listing is opened, pressed and joined, for the admin table
--    event_nudges, nudge_event_hosts()   the day before an event and as it starts, whoever runs it is asked once to post an update
--
--  The event_tags tables of migration 056 are for events only, know nothing of Explore and are used by no screen. They stay as they are.
--
--  SECURITY (RLS is the only isolation wall):
--    * listing_tags is read by whoever may read the listing itself: the policy asks events, places and contributors, so their own policies
--      decide. A word that was taken off is read only by those who may change the listing.
--    * Written by the listing's owner, an active editor of that Contributor or an admin. A row stays with its listing for good; a
--      trigger says who put it there, and only an admin can tie somebody's own word to one of the list.
--    * A person's own word is 2 to 30 characters of plain text, no link, no address, no control or bidi-override characters. The app
--      draws it as text.
--    * tags is public to read, changed by admins; the other lists by a migration or service_role only.
--    * listing_counts() is SECURITY DEFINER with a fixed search_path: it answers an admin only, with totals and never with who.
--    * nudge_event_hosts() is SECURITY DEFINER with a fixed search_path and no execute grant: only the schedule runs it. It says an
--      event's own name to the people who run it, and nothing about anybody else.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the words ──────────────────────────────────────────────────────

create table public.tag_groups (
  key   text primary key check (key ~ '^[a-z]{2,20}$'),
  label text not null check (char_length(label) between 2 and 30),
  sort  smallint not null
);
insert into public.tag_groups (key, label, sort) values
  ('is', 'What it is', 1),
  ('happens', 'What happens', 2),
  ('for', 'Who it is for', 3),
  ('feels', 'How it feels', 4),
  ('join', 'How to join', 5);

create table public.tags (
  key        text primary key check (key ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(key) <= 40),
  label      text not null unique check (char_length(label) between 2 and 30 and label !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  group_key  text not null references public.tag_groups (key),
  sort       integer not null default 999,
  kinds      text[] not null default '{event,place,contributor}' check (cardinality(kinds) > 0 and kinds <@ array['event', 'place', 'contributor']),
  look_for   text[] not null default '{}' check (cardinality(look_for) <= 60 and array_to_string(look_for, ' ') ~ '^[a-z0-9'' -]*$'),
  fills      text[] not null default '{}' check (cardinality(fills) <= 12 and array_to_string(fills, ' ') ~ '^[a-z -]*$'),
  created_at timestamptz not null default now()
);
comment on table public.tags is
  'Mig 234: the words a listing can carry. look_for = what points to it in somebody''s own text, whole words, no accents. fills = the parts of Explore it brings a listing to (explore-lib.tsx, PARTS); one the app does not know is ignored.';
insert into public.tags (key, label, group_key, sort, kinds, look_for, fills) values
  ('church', 'Church', 'is', 101, array['event', 'place', 'contributor']::text[],
    array['church', 'fellowship', 'congregation']::text[], array['community', 'faith', 'wider', 'near-worship']::text[]),
  ('coffee-food', 'Coffee and food', 'is', 102, array['event', 'place', 'contributor']::text[],
    array['cafe', 'coffee', 'bakery', 'bakes', 'tea garden', 'restaurant', 'food truck', 'sourdough']::text[], array['unwind', 'coffee', 'near-eat']::text[]),
  ('shop', 'Shop', 'is', 103, array['place', 'contributor']::text[],
    array['shop', 'bookshop', 'store', 'stores']::text[], array['shop', 'biz']::text[]),
  ('market', 'Market', 'is', 104, array['event', 'place', 'contributor']::text[],
    array['market', 'stalls', 'expo']::text[], array['market', 'unwind', 'near-meet']::text[]),
  ('handmade', 'Handmade', 'is', 105, array['event', 'place', 'contributor']::text[],
    array['handmade', 'homemade', 'crafters', 'woodwork', 'pottery']::text[], array['create', 'biz']::text[]),
  ('trade', 'Trade or service', 'is', 106, array['place', 'contributor']::text[],
    array['joinery', 'plumbing', 'electrical', 'repairs', 'builder', 'handyman']::text[], array['biz']::text[]),
  ('books', 'Books', 'is', 107, array['event', 'place', 'contributor']::text[],
    array['book', 'bookshop', 'author', 'authors', 'reading club']::text[], array['learn', 'shop']::text[]),
  ('radio-podcasts', 'Radio and podcasts', 'is', 108, array['event', 'place', 'contributor']::text[],
    array['radio', 'podcast', 'podcasts', 'broadcast']::text[], array['wider']::text[]),
  ('charity', 'Charity', 'is', 109, array['event', 'place', 'contributor']::text[],
    array['charity', 'non-profit', 'food parcels', 'relief']::text[], array['wider', 'near-serve']::text[]),
  ('worship', 'Worship', 'happens', 201, array['event', 'place', 'contributor']::text[],
    array['worship', 'praise']::text[], array['express', 'faith', 'near-worship']::text[]),
  ('prayer', 'Prayer', 'happens', 202, array['event', 'place', 'contributor']::text[],
    array['prayer', 'pray', 'intercession']::text[], array['express', 'faith', 'near-worship', 'quiet']::text[]),
  ('bible-teaching', 'Bible and teaching', 'happens', 203, array['event', 'place', 'contributor']::text[],
    array['bible', 'sermon', 'sermons', 'devotional']::text[], array['faith', 'learn']::text[]),
  ('workshop', 'Workshop', 'happens', 204, array['event', 'place', 'contributor']::text[],
    array['workshop', 'hands-on', 'beginners']::text[], array['learn', 'lessons']::text[]),
  ('course', 'Course', 'happens', 205, array['event', 'place', 'contributor']::text[],
    array['course', 'courses', 'classes', 'lessons']::text[], array['learn', 'lessons']::text[]),
  ('talk', 'Talk', 'happens', 206, array['event', 'place', 'contributor']::text[],
    array['talk', 'speaker', 'summit']::text[], array['learn', 'faith']::text[]),
  ('live-music', 'Live music', 'happens', 207, array['event', 'place', 'contributor']::text[],
    array['live music', 'band', 'concert', 'choir']::text[], array['express', 'artists', 'create']::text[]),
  ('art-craft', 'Art and craft', 'happens', 208, array['event', 'place', 'contributor']::text[],
    array['art', 'artist', 'artists', 'painting', 'pottery', 'crafts']::text[], array['express', 'artists', 'create']::text[]),
  ('games', 'Games', 'happens', 209, array['event', 'place', 'contributor']::text[],
    array['games', 'board games', 'quiz']::text[], array['friends', 'near-meet']::text[]),
  ('eat-together', 'Eat together', 'happens', 210, array['event', 'place', 'contributor']::text[],
    array['braai', 'dinner', 'breakfast', 'lunch', 'supper', 'potluck', 'shared meal']::text[], array['friends', 'near-meet']::text[]),
  ('run-walk', 'Run or walk', 'happens', 211, array['event', 'place', 'contributor']::text[],
    array['run', 'running', 'walk', 'walking', 'hike', 'hiking', 'trail']::text[], array['friends', 'run', 'unwind']::text[]),
  ('sport', 'Sport', 'happens', 212, array['event', 'place', 'contributor']::text[],
    array['sport', 'soccer', 'rugby', 'cricket', 'padel', 'cycling', 'fitness']::text[], array['friends', 'run', 'unwind']::text[]),
  ('outreach', 'Outreach', 'happens', 213, array['event', 'place', 'contributor']::text[],
    array['outreach', 'mission', 'missions', 'evangelism']::text[], array['express', 'wider', 'near-serve']::text[]),
  ('community-project', 'Community project', 'happens', 214, array['event', 'place', 'contributor']::text[],
    array['clean-up', 'clean up', 'upliftment', 'food parcels', 'soup kitchen']::text[], array['express', 'friends', 'near-serve']::text[]),
  ('women', 'Women', 'for', 301, array['event', 'place', 'contributor']::text[],
    array['women', 'women''s', 'womens', 'ladies']::text[], array['friends', 'community', 'near-meet']::text[]),
  ('men', 'Men', 'for', 302, array['event', 'place', 'contributor']::text[],
    array['men''s', 'mens', 'guys']::text[], array['friends', 'community', 'near-meet']::text[]),
  ('young-people', 'Young people', 'for', 303, array['event', 'place', 'contributor']::text[],
    array['youth', 'teens', 'students', 'high-school', 'young adults']::text[], array['friends', 'community', 'near-meet']::text[]),
  ('kids', 'Kids', 'for', 304, array['event', 'place', 'contributor']::text[],
    array['kids', 'children', 'children''s', 'creche']::text[], array['community', 'near-meet']::text[]),
  ('families', 'Families', 'for', 305, array['event', 'place', 'contributor']::text[],
    array['families', 'family day', 'parents']::text[], array['community', 'near-meet']::text[]),
  ('couples', 'Couples', 'for', 306, array['event', 'place', 'contributor']::text[],
    array['couples', 'married', 'marriage']::text[], array['friends', 'community', 'near-meet']::text[]),
  ('seniors', 'Seniors', 'for', 307, array['event', 'place', 'contributor']::text[],
    array['seniors', 'pensioners']::text[], array['community', 'near-meet']::text[]),
  ('new-in-town', 'New in town', 'for', 308, array['event', 'place', 'contributor']::text[],
    array['new in town', 'newcomers', 'new here']::text[], array['friends', 'community']::text[]),
  ('business-owners', 'Business owners', 'for', 309, array['event', 'place', 'contributor']::text[],
    array['business owners', 'entrepreneurs']::text[], array['learn']::text[]),
  ('quiet', 'Quiet', 'feels', 401, array['event', 'place', 'contributor']::text[],
    array['quiet', 'calm', 'silence']::text[], array['quiet']::text[]),
  ('rest', 'Rest', 'feels', 402, array['event', 'place', 'contributor']::text[],
    array['rest', 'retreat', 'relaxed']::text[], array['quiet', 'unwind']::text[]),
  ('outdoors', 'Garden or outdoors', 'feels', 403, array['event', 'place', 'contributor']::text[],
    array['garden', 'lawn', 'outdoors', 'dam', 'farm', 'picnic']::text[], array['quiet', 'unwind']::text[]),
  ('small-group', 'Small group', 'feels', 404, array['event', 'place', 'contributor']::text[],
    array['small group', 'small groups', 'home group', 'home groups', 'homecell']::text[], array['friends', 'community']::text[]),
  ('counselling', 'Counselling', 'feels', 405, array['event', 'place', 'contributor']::text[],
    array['counselling', 'counsellor']::text[], array['heal']::text[]),
  ('grief', 'Grief', 'feels', 406, array['event', 'place', 'contributor']::text[],
    array['grief', 'bereavement']::text[], array['heal']::text[]),
  ('recovery', 'Recovery', 'feels', 407, array['event', 'place', 'contributor']::text[],
    array['recovery', 'rehab', 'addiction']::text[], array['heal']::text[]),
  ('health', 'Health', 'feels', 408, array['event', 'place', 'contributor']::text[],
    array['clinic', 'health', 'wellness']::text[], array['heal']::text[]),
  ('join-online', 'Join online', 'join', 501, array['event', 'place', 'contributor']::text[],
    array['online', 'zoom', 'livestream', 'live stream']::text[], array['online']::text[]),
  ('every-week', 'Every week', 'join', 502, array['event', 'place', 'contributor']::text[],
    array['weekly', 'midweek', 'every week']::text[], array['joining']::text[]),
  ('every-month', 'Every month', 'join', 503, array['event', 'place', 'contributor']::text[],
    array['monthly', 'every month']::text[], array['joining']::text[]);

create table public.tag_rules (
  part text primary key check (part in ('find', 'know')),
  most smallint not null check (most > 0)
);
comment on table public.tag_rules is
  'Mig 234: how many words one listing carries. find = what it is found by; know = the owner''s own words under what is good to know.';
insert into public.tag_rules (part, most) values ('find', 8), ('know', 4);

-- ── 2. what a listing carries ─────────────────────────────────────────

create table public.listing_tags (
  id             uuid primary key default gen_random_uuid(),
  event_id       uuid references public.events (id) on delete cascade,
  place_id       uuid references public.places (id) on delete cascade,
  contributor_id uuid references public.contributors (id) on update cascade on delete cascade,
  part           text not null default 'find' references public.tag_rules (part),
  key            text references public.tags (key) on update cascade on delete cascade,
  own            text check (own is null or (char_length(own) between 2 and 30 and own ~ '[[:alnum:]]'
                   and own !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069<>@/\\]')),
  state          text not null default 'on' check (state in ('on', 'off')),
  put_by         text not null default 'owner' check (put_by in ('owner', 'admin')),
  created_at     timestamptz not null default now(),
  constraint listing_tags_one check (num_nonnulls(event_id, place_id, contributor_id) = 1),
  constraint listing_tags_word check (num_nonnulls(key, own) > 0 and (part = 'find' or key is null))
);
create unique index listing_tags_event_key on public.listing_tags (event_id, key) where event_id is not null and own is null;
create unique index listing_tags_place_key on public.listing_tags (place_id, key) where place_id is not null and own is null;
create unique index listing_tags_contributor_key on public.listing_tags (contributor_id, key) where contributor_id is not null and own is null;
create unique index listing_tags_event_own on public.listing_tags (event_id, part, lower(own)) where event_id is not null and own is not null;
create unique index listing_tags_place_own on public.listing_tags (place_id, part, lower(own)) where place_id is not null and own is not null;
create unique index listing_tags_contributor_own on public.listing_tags (contributor_id, part, lower(own)) where contributor_id is not null and own is not null;
create index listing_tags_key_idx on public.listing_tags (key) where key is not null;
comment on table public.listing_tags is
  'Mig 234: one word of one listing. key = a word of the list; own = the owner''s own, with a key as well once an admin has tied it to one. state off = taken off, so it is not suggested again.';

-- the listing's owner, an active editor of that Contributor, or an admin
create function public.may_edit_listing_tags(_event uuid, _place uuid, _contributor uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select case when _contributor is null then public.may_edit_listing(_event, _place)
    else public.owns_contributor(_contributor) or public.is_active_team_member(_contributor, array['editor']) or (select public.is_admin()) end;
$$;
revoke all on function public.may_edit_listing_tags(uuid, uuid, uuid) from public, anon;
grant execute on function public.may_edit_listing_tags(uuid, uuid, uuid) to authenticated, service_role;

create function public.check_listing_tags()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_listing uuid := coalesce(new.event_id, new.place_id, new.contributor_id);
  v_kind text := case when new.event_id is not null then 'event' when new.place_id is not null then 'place' else 'contributor' end;
  v_word text;
begin
  if tg_op = 'UPDATE' and new.key is distinct from old.key and (select auth.uid()) is not null and not public.is_admin() then
    raise exception 'only an admin ties a word to the list' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    new.own := nullif(regexp_replace(btrim(coalesce(new.own, '')), '\s+', ' ', 'g'), '');
    -- somebody's own word that is already on the list is that word: it fills the same parts of Explore
    if new.own is not null and new.key is null and new.part = 'find' then
      select t.key, t.label into new.key, v_word from public.tags t
       where v_kind = any (t.kinds) and (lower(t.label) = lower(new.own) or lower(new.own) = any (t.look_for))
       order by (lower(t.label) = lower(new.own)) desc, t.sort limit 1;
      if lower(v_word) = lower(new.own) then new.own := null; end if;
    end if;
    new.put_by := case
      when (select auth.uid()) is null or (public.is_admin() and not case
        when new.contributor_id is not null then public.owns_contributor(new.contributor_id)
        else exists (
          select 1 from public.events e where e.id = new.event_id and public.owns_listing(e.created_by, e.contributor_id)
          union all
          select 1 from public.places p where p.id = new.place_id and public.owns_listing(p.created_by, p.contributor_id)) end)
      then 'admin' else 'owner' end;
  end if;
  if new.key is not null and not exists (select 1 from public.tags t where t.key = new.key and v_kind = any (t.kinds)) then
    raise exception 'unknown word' using errcode = 'check_violation';
  end if;
  if new.state = 'on' then
    perform pg_advisory_xact_lock(hashtextextended('listing_tags:' || v_listing::text, 0));
    if (select count(*) from public.listing_tags l
         where l.id <> new.id and l.part = new.part and l.state = 'on'
           and l.event_id is not distinct from new.event_id and l.place_id is not distinct from new.place_id
           and l.contributor_id is not distinct from new.contributor_id)
       >= (select r.most from public.tag_rules r where r.part = new.part) then
      raise exception 'tag_limit' using errcode = 'program_limit_exceeded';
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.check_listing_tags() from public, anon, authenticated;
create trigger listing_tags_check before insert or update on public.listing_tags
  for each row execute function public.check_listing_tags();

-- ── 3. what a first sentence says about a new listing ─────────────────

create table public.listing_hints (
  kind     text not null check (kind in ('event', 'place')),
  category text not null check (category ~ '^[a-z]+(?:-[a-z]+)*$'),
  sort     smallint not null,
  hours    numeric(3, 1) check (hours > 0 and hours <= 24),
  look_for text[] not null default '{}' check (array_to_string(look_for, ' ') ~ '^[a-z0-9'' -]*$'),
  suggest  text[] not null default '{}',
  primary key (kind, category)
);
comment on table public.listing_hints is
  'Mig 234: for the wizard. The first row (by sort) whose look_for is in the sentence is the kind of listing it is taken for; hours = how long one usually runs; suggest = tags to offer first.';
insert into public.listing_hints (kind, category, sort, hours, look_for, suggest) values
  ('event', 'church-services', 1, 2, array['church service', 'sunday service', 'gathering', 'service']::text[], array['church', 'families', 'new-in-town', 'live-music', 'kids']::text[]),
  ('event', 'worship-prayer', 2, 2, array['worship', 'praise', 'prayer', 'pray', 'bible study']::text[], array['worship', 'live-music', 'young-people', 'families', 'quiet']::text[]),
  ('event', 'kids', 3, 2, array['kids club', 'holiday club', 'kids morning', 'children']::text[], array['kids', 'families', 'games', 'art-craft']::text[]),
  ('event', 'youth-students', 4, 3, array['youth', 'students', 'teens', 'young adults']::text[], array['young-people', 'games', 'live-music', 'eat-together']::text[]),
  ('event', 'mens-community', 5, 2, array['men''s', 'mens', 'guys']::text[], array['men', 'eat-together', 'small-group', 'sport']::text[]),
  ('event', 'womens-community', 6, 2, array['women''s', 'womens', 'ladies']::text[], array['women', 'small-group', 'eat-together', 'bible-teaching']::text[]),
  ('event', 'marriage-family', 7, 3, array['couples', 'marriage', 'family day', 'family']::text[], array['couples', 'families', 'talk', 'eat-together']::text[]),
  ('event', 'markets-expos', 8, 4, array['market', 'stalls', 'expo']::text[], array['market', 'families', 'handmade', 'coffee-food', 'outdoors']::text[]),
  ('event', 'sport-recreation', 9, 2, array['run', 'hike', 'hiking', 'soccer', 'cricket', 'padel', 'cycling', 'walk']::text[], array['run-walk', 'sport', 'outdoors', 'families', 'every-week']::text[]),
  ('event', 'education-equipping', 10, 3, array['workshop', 'course', 'class', 'lesson', 'training', 'learn']::text[], array['workshop', 'course', 'talk', 'business-owners', 'small-group']::text[]),
  ('event', 'community-upliftment', 11, 3, array['clean-up', 'clean up', 'food parcels', 'soup kitchen']::text[], array['community-project', 'outreach', 'families', 'new-in-town']::text[]),
  ('event', 'care-recovery', 12, 2, array['grief', 'recovery', 'support group']::text[], array['grief', 'recovery', 'small-group', 'quiet', 'counselling']::text[]),
  ('event', 'conferences-summits', 13, 6, array['conference', 'summit', 'outside broadcast']::text[], array['talk', 'business-owners', 'families', 'live-music', 'radio-podcasts']::text[]),
  ('event', 'arts-culture', 14, 2, array['art', 'concert', 'music', 'painting', 'film', 'pottery', 'theatre', 'exhibition', 'book launch']::text[], array['art-craft', 'live-music', 'families', 'handmade']::text[]),
  ('event', 'outreach-missions', 15, 3, array['outreach', 'mission']::text[], array['outreach', 'community-project', 'prayer', 'young-people']::text[]),
  ('event', 'social-gatherings', 16, 3, array['games', 'braai', 'social', 'picnic', 'coffee', 'breakfast', 'dinner', 'party', 'supper']::text[], array['eat-together', 'games', 'families', 'new-in-town', 'young-people']::text[]),
  ('event', 'members-only', 17, 2, array['members only']::text[], array['small-group']::text[]),
  ('place', 'churches-ministries', 18, null, array['church', 'chapel', 'ministry']::text[], array['church', 'worship', 'prayer', 'families', 'kids']::text[]),
  ('place', 'hospitality-cafes', 19, null, array['cafe', 'coffee', 'bakery', 'restaurant', 'tea garden', 'guest house']::text[], array['coffee-food', 'outdoors', 'quiet', 'families', 'handmade']::text[]),
  ('place', 'retail-shopping', 20, null, array['shop', 'store', 'bookshop', 'boutique']::text[], array['shop', 'books', 'handmade', 'families']::text[]),
  ('place', 'education-training', 21, null, array['school', 'academy', 'college', 'training']::text[], array['course', 'workshop', 'young-people', 'kids']::text[]),
  ('place', 'arts-creative', 22, null, array['studio', 'gallery', 'pottery', 'art']::text[], array['art-craft', 'handmade', 'workshop', 'live-music']::text[]),
  ('place', 'recreation-sport', 23, null, array['gym', 'sports ground', 'park', 'trail', 'field']::text[], array['sport', 'run-walk', 'outdoors', 'families']::text[]),
  ('place', 'media-broadcasting', 24, null, array['radio', 'podcast', 'broadcast']::text[], array['radio-podcasts', 'live-music', 'talk']::text[]),
  ('place', 'health-wellness', 25, null, array['clinic', 'doctor', 'health', 'wellness']::text[], array['health', 'counselling', 'families']::text[]),
  ('place', 'safe-spaces', 26, null, array['shelter', 'safe house', 'safe space', 'counselling']::text[], array['counselling', 'recovery', 'grief', 'quiet']::text[]),
  ('place', 'christian-businesses', 27, null, array['business', 'workshop', 'repairs', 'hall', 'venue']::text[], array['trade', 'handmade', 'shop', 'families']::text[]);

-- ── 4. who reads and writes ───────────────────────────────────────────

alter table public.tag_groups enable row level security;
alter table public.tags enable row level security;
alter table public.tag_rules enable row level security;
alter table public.listing_hints enable row level security;
alter table public.listing_tags enable row level security;
revoke all on table public.tag_groups, public.tags, public.tag_rules, public.listing_hints, public.listing_tags from public, anon, authenticated;
grant all on table public.tag_groups, public.tags, public.tag_rules, public.listing_hints, public.listing_tags to service_role;
grant select on table public.tag_groups, public.tags, public.tag_rules, public.listing_hints, public.listing_tags to anon, authenticated;
grant insert (key, label, group_key, sort, kinds, look_for, fills), update (label, group_key, sort, kinds, look_for, fills) on table public.tags to authenticated;
grant insert (event_id, place_id, contributor_id, part, key, own, state), update (key, state), delete on table public.listing_tags to authenticated;

create policy tag_groups_select on public.tag_groups for select to anon, authenticated using (true);
create policy tag_rules_select on public.tag_rules for select to anon, authenticated using (true);
create policy listing_hints_select on public.listing_hints for select to anon, authenticated using (true);
create policy tags_select on public.tags for select to anon, authenticated using (true);
create policy tags_insert on public.tags for insert to authenticated with check ((select public.is_admin()));
create policy tags_update on public.tags for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));

create policy listing_tags_select_guest on public.listing_tags
  for select to anon
  using (state = 'on' and (
    exists (select 1 from public.events e where e.id = listing_tags.event_id)
    or exists (select 1 from public.places p where p.id = listing_tags.place_id)
    or exists (select 1 from public.contributors c where c.id = listing_tags.contributor_id)));
create policy listing_tags_select_member on public.listing_tags
  for select to authenticated
  using ((state = 'on' and (
    exists (select 1 from public.events e where e.id = listing_tags.event_id)
    or exists (select 1 from public.places p where p.id = listing_tags.place_id)
    or exists (select 1 from public.contributors c where c.id = listing_tags.contributor_id)))
    or public.may_edit_listing_tags(event_id, place_id, contributor_id));
create policy listing_tags_insert on public.listing_tags
  for insert to authenticated with check (public.may_edit_listing_tags(event_id, place_id, contributor_id));
create policy listing_tags_update on public.listing_tags
  for update to authenticated
  using (public.may_edit_listing_tags(event_id, place_id, contributor_id)) with check (public.may_edit_listing_tags(event_id, place_id, contributor_id));
create policy listing_tags_delete on public.listing_tags
  for delete to authenticated using (public.may_edit_listing_tags(event_id, place_id, contributor_id));

-- ── 5. all of it in one read ──────────────────────────────────────────
--  Runs as whoever asks, so the policies above decide what is in the answer.

create function public.listing_words()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(w.listing, w.words), '{}'::jsonb) from (
    select case when l.event_id is not null then 'event:' || l.event_id when l.place_id is not null then 'place:' || l.place_id
             else 'contributor:' || l.contributor_id end as listing,
           jsonb_agg(jsonb_strip_nulls(jsonb_build_object('id', l.id, 'part', l.part, 'key', l.key, 'own', l.own,
             'off', case when l.state = 'off' then true end, 'admin', case when l.put_by = 'admin' then true end)) order by l.created_at, l.id) as words
      from public.listing_tags l
     group by l.event_id, l.place_id, l.contributor_id
  ) w;
$$;
comment on function public.listing_words() is 'Mig 234: { "event:<id>": [{ id, part, key?, own?, off?, admin? }] } for every listing the caller may read.';
revoke all on function public.listing_words() from public;
grant execute on function public.listing_words() to anon, authenticated, service_role;

-- how much each listing is looked at, pressed and joined: numbers only, and only for an admin. rsvps and follows are private to the
-- people in them, so this one runs as its owner and asks is_admin() first
create function public.listing_counts()
returns table (entity_type text, entity_id uuid, views bigint, taps bigint, connects bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select n.entity_type, n.entity_id, sum(n.views)::bigint, sum(n.taps)::bigint, sum(n.connects)::bigint from (
    select t.entity_type, t.entity_id, case when t.kind = 'open' then t.taps else 0 end as views, case when t.kind = 'open' then 0 else t.taps end as taps, 0 as connects
      from public.listing_taps t
    union all select 'event', r.event_id, 0, 0, 1 from public.rsvps r where r.status = 'attending'
    union all select 'place', f.place_id, 0, 0, 1 from public.place_follows f
    union all select 'contributor', f.followee_id, 0, 0, 1 from public.follows f join public.contributors c on c.id = f.followee_id
  ) n
  where (select public.is_admin())
  group by n.entity_type, n.entity_id;
$$;
comment on function public.listing_counts() is 'Mig 234: for the admin''s table of listings. views = opened, taps = its buttons and links, connects = people going or following. Nobody but an admin gets a row.';
revoke all on function public.listing_counts() from public, anon;
grant execute on function public.listing_counts() to authenticated, service_role;

-- ── 6. a word to whoever runs an event ────────────────────────────────

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'new_event_match', 'event_cancelled', 'new_follower', 'event_update', 'new_message',
  'review_prompt', 'admin_elevation_request', 'friend_convince', 'friend_attending', 'contributor_approved',
  'contributor_rejected', 'contributor_type_change_request', 'admin_on_behalf_action', 'broadcast_sent', 'spam_flag',
  'broadcast_flood', 'dm_received', 'dm_response', 'team_invite', 'team_invite_response', 'team_owner_transfer',
  'volunteer_application', 'volunteer_application_response', 'suggestion_response',
  'cohost_invite', 'cohost_invite_response',
  'followed_new_event', 'followed_new_news',
  'place_post_waiting', 'place_post_approved',
  'pop_up_check', 'contributor_ownerless',
  'event_host_nudge'
]::text[]));

create table public.event_nudges (
  event_id  uuid not null references public.events (id) on delete cascade,
  moment    text not null check (moment in ('day_before', 'start')),
  starts_at timestamptz not null,
  sent_at   timestamptz not null default now(),
  primary key (event_id, moment, starts_at)
);
comment on table public.event_nudges is
  'Mig 234: which events'' hosts were asked for an update, so each is asked once. An event moved to another time is asked again. No API role reads it.';
alter table public.event_nudges enable row level security;
revoke all on table public.event_nudges from public, anon, authenticated;
grant all on table public.event_nudges to service_role;
create policy event_nudges_select_admin on public.event_nudges for select to authenticated using ((select public.is_admin()));

create function public.nudge_event_hosts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_local timestamp := now() at time zone 'Africa/Johannesburg';
  v_sent integer;
begin
  with due as (
    select e.id, e.title, e.date, e.created_by, e.contributor_id,
           case when e.date <= now() then 'start' else 'day_before' end as moment
      from public.events e
     where e.status = 'published'
       and ((e.date > now() - interval '20 minutes' and e.date <= now())
         or (e.date > now() and (e.date at time zone 'Africa/Johannesburg')::date = v_local::date + 1 and extract(hour from v_local) between 10 and 19))
       -- somebody who has just posted needs no asking
       and not exists (
         select 1 from public.broadcast_messages b
          where b.entity_type = 'event' and b.entity_id = e.id and b.deleted_at is null
            and b.created_at > now() - case when e.date <= now() then interval '2 hours' else interval '1 day' end)
  ), asked as (
    insert into public.event_nudges (event_id, moment, starts_at) select d.id, d.moment, d.date from due d
    on conflict do nothing returning event_id, moment
  ), told as (
    insert into public.notifications (user_id, type, title, body, data)
    select distinct p.id, 'event_host_nudge',
           left(case when a.moment = 'start' then d.title || ' is on' else 'Tomorrow: ' || d.title end, 200),
           case when a.moment = 'start' then 'Post a photo or a few words while it happens.' else 'Post an update so people know what to expect.' end,
           jsonb_build_object('event_id', d.id, 'moment', a.moment)
      from asked a
      join due d on d.id = a.event_id and d.moment = a.moment
      join public.profiles p on p.deleted_at is null and coalesce((p.notification_prefs ->> 'event_reminders')::boolean, true)
       and case when d.contributor_id is null then p.id = d.created_by
             else exists (select 1 from public.team_memberships t
                           where t.contributor_id = d.contributor_id and t.member_id = p.id and t.status = 'active' and t.role in ('owner', 'editor')) end
    returning 1
  )
  select count(*) into v_sent from told;
  return v_sent;
end;
$$;
revoke all on function public.nudge_event_hosts() from public, anon, authenticated;
grant execute on function public.nudge_event_hosts() to service_role;
select cron.schedule('nudge-event-hosts', '*/10 * * * *', 'select public.nudge_event_hosts()');

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- select cron.unschedule('nudge-event-hosts');
-- drop function public.nudge_event_hosts(), public.listing_words(), public.listing_counts();
-- drop table public.event_nudges, public.listing_tags, public.listing_hints, public.tags, public.tag_groups, public.tag_rules;
-- drop function public.check_listing_tags(), public.may_edit_listing_tags(uuid, uuid, uuid);
-- delete from public.notifications where type = 'event_host_nudge';
-- alter table public.notifications drop constraint notifications_type_check;  -- then add it again without event_host_nudge
-- commit;
