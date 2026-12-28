-- ════════════════════════════════════════════════════════════════════
--  233_public_asks
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Apply it before the code
--  that reads it is merged: the code that is live today does not look at any of this. After applying, run
--  docs/audit/probes/233_public_asks.probe.sql and the security advisor (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-28: "Find it in the Kingdom". What a search can't find can be left as a public ask, and somebody who can help
--  answers it. New asks show right away, each with a report button.
--
--  WHAT IT ADDS
--    asks            what somebody is looking for: a few words, a line more, an area (never an address), as themself or as an
--                    organisation they own. It closes by itself; the days are a setting
--    search_words    which everyday words belong together, so "tutor" finds the courses. Rows, not code: change or add to them here
--    service_categories 'tutoring'   Tutoring & lessons, under Kids & care, so an admin checks it first like the rest of that group
--    app_settings 'asks'   how long an ask stands and how many open ones a person can have
--    reports         one more kind of target, ask
--
--  SECURITY (RLS is the only isolation wall):
--    * An open ask that has not run out is public, while whoever posted it has an account. A guest never gets who posted it (created_by): only the first name or the
--      organisation's name that the trigger wrote. Its owner and admins also see it once it is closed.
--    * A person posts only as themself, or as an organisation they own. Names, dates and the state can't be set when posting.
--    * Afterwards only the state changes, and only to answered or closed, by the owner or an admin. An ask is not edited or reopened.
--    * At most 3 open asks a person (setting) and 5 new ones a day.
--    * Text: no control or bidi-override characters, trimmed, length-checked. The app renders it as plain text.
--    * SECURITY DEFINER functions set search_path and have no execute grant.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. words that belong together ─────────────────────────────────────

create table public.search_words (
  id    text primary key check (id ~ '^[a-z]+(?:-[a-z]+)*$'),
  icon  text not null check (icon ~ '^[a-z]{2,20}$'),
  words text[] not null check (cardinality(words) between 1 and 40 and array_to_string(words, ' ') ~ '^[a-z -]+$'),
  sort  integer not null default 0
);
comment on table public.search_words is
  'Words that belong together in Connect''s search (mig 233): somebody who types one is also shown what says another. A word of five letters or more is the start of a word ("teach" is also teacher); a shorter one is the word itself. icon is one of explore-kit''s.';
alter table public.search_words enable row level security;
revoke all on table public.search_words from public, anon, authenticated;
grant select on table public.search_words to anon, authenticated;
grant all on table public.search_words to service_role;
create policy search_words_select on public.search_words for select to anon, authenticated using (true);

insert into public.search_words (id, sort, icon, words) values
  ('learning',   10, 'book',    array['teach', 'tutor', 'lesson', 'class', 'course', 'train', 'skill', 'workshop', 'learn', 'academy', 'educat', 'homework', 'maths', 'coach', 'mentor']),
  ('food',       20, 'food',    array['food', 'meal', 'dinner', 'lunch', 'breakfast', 'supper', 'restaurant', 'cater', 'braai', 'bake', 'baker', 'bread', 'eat']),
  ('coffee',     30, 'coffee',  array['coffee', 'cafe', 'tea', 'barista', 'scone']),
  ('music',      40, 'music',   array['music', 'band', 'choir', 'sing', 'guitar', 'keyboard', 'piano', 'drum', 'concert', 'worship']),
  ('art',        50, 'palette', array['art', 'artist', 'paint', 'pottery', 'craft', 'draw', 'creative']),
  ('getting-there', 60, 'bus',  array['lift', 'transport', 'shuttle', 'bus', 'taxi', 'driver', 'ride']),
  ('care',       70, 'pulse',   array['counsel', 'therap', 'grief', 'recovery', 'addict', 'clinic', 'doctor', 'nurse', 'health', 'support group']),
  ('prayer',     80, 'heart',   array['pray', 'prayer', 'intercess', 'devotion']),
  ('church',     90, 'church',  array['church', 'fellowship', 'congregation', 'sermon', 'bible', 'home group', 'homecell']),
  ('children',  100, 'baby',    array['kid', 'child', 'babysit', 'nanny', 'creche', 'daycare', 'aftercare']),
  ('young',     110, 'users',   array['youth', 'teen', 'teenage', 'student', 'young adult']),
  ('trades',    120, 'store',   array['plumb', 'electric', 'tiling', 'carpent', 'joiner', 'woodwork', 'handyman', 'cupboard', 'repair']),
  ('books',     130, 'book',    array['book', 'author', 'read', 'library', 'novel']),
  ('sport',     140, 'run',     array['run', 'hike', 'hiking', 'walk', 'sport', 'soccer', 'rugby', 'cycle', 'cycling', 'gym', 'fitness', 'trail']),
  ('venue',     150, 'hall',    array['venue', 'hall', 'conference', 'boardroom']),
  ('party',     160, 'tent',    array['tent', 'chairs', 'marquee', 'gazebo', 'decor', 'flowers', 'wedding']),
  ('on-air',    170, 'mic',     array['podcast', 'radio', 'record', 'studio', 'broadcast', 'voice over']),
  ('money',     180, 'list',    array['budget', 'debt', 'financ', 'money', 'accountant', 'bookkeep']),
  ('company',   190, 'users',   array['friend', 'social', 'company', 'games', 'lonely']),
  ('helping',   200, 'hands',   array['volunteer', 'serve', 'outreach', 'clean-up', 'charity', 'soup']),
  ('quiet',     210, 'flower',  array['quiet', 'rest', 'retreat', 'calm', 'silence']),
  ('shopping',  220, 'bag',     array['market', 'shop', 'store', 'stall', 'handmade', 'homemade', 'gift']),
  ('work',      230, 'list',    array['job', 'career', 'apprentice', 'intern', 'vacancy']);

-- ── 2. asks ───────────────────────────────────────────────────────────

create table public.asks (
  id             uuid primary key default gen_random_uuid(),
  created_by     uuid not null references public.profiles(id) on delete cascade,
  contributor_id uuid references public.contributors(id) on delete cascade,
  what           text not null check (char_length(what) between 3 and 60 and what !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  more           text check (more is null or (char_length(more) between 1 and 200 and more !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  area_id        uuid references public.service_areas(id) on delete set null,
  status         text not null default 'open' check (status in ('open', 'answered', 'closed')),
  author_name    text not null default 'Someone' check (char_length(author_name) between 1 and 120),
  created_at     timestamptz not null default now(),
  closes_at      timestamptz not null default now()
);
create index asks_open_idx on public.asks (closes_at desc) where status = 'open';
create index asks_maker_idx on public.asks (created_by, created_at desc);
create index asks_contributor_idx on public.asks (contributor_id) where contributor_id is not null;
create index asks_area_idx on public.asks (area_id) where area_id is not null;
comment on table public.asks is
  'What somebody is looking for, left in public (mig 233): "Looking for <what>". author_name and closes_at are written by a trigger. An answer is an ordinary message.';

alter table public.asks enable row level security;
revoke all on table public.asks from public, anon, authenticated;
grant all on table public.asks to service_role;
grant select (id, contributor_id, what, more, area_id, status, author_name, created_at, closes_at) on table public.asks to anon;
grant select on table public.asks to authenticated;
grant insert (created_by, contributor_id, what, more, area_id) on table public.asks to authenticated;
grant update (status) on table public.asks to authenticated;

create policy asks_select_public on public.asks
  for select to anon
  using (
    status = 'open' and closes_at > now()
    and exists (select 1 from public.profiles p where p.id = asks.created_by and p.deleted_at is null)
  );
create policy asks_select on public.asks
  for select to authenticated
  using (
    created_by = (select auth.uid())
    or (select public.is_admin())
    or (
      status = 'open' and closes_at > now()
      and exists (select 1 from public.profiles p where p.id = asks.created_by and p.deleted_at is null)
    )
  );
create policy asks_insert on public.asks
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
    and (contributor_id is null or public.owns_contributor(contributor_id))
  );
create policy asks_update on public.asks
  for update to authenticated
  using (created_by = (select auth.uid()) or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) or (select public.is_admin())) and status in ('answered', 'closed'));

insert into public.app_settings (key, value) values ('asks', '{"days": 30, "open_per_person": 3}'::jsonb)
on conflict (key) do nothing;

create function public.asks_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_set jsonb := coalesce((select s.value from public.app_settings s where s.key = 'asks'), '{}'::jsonb);
begin
  perform pg_advisory_xact_lock(hashtextextended('asks:' || new.created_by::text, 0));
  if (select count(*) from public.asks a where a.created_by = new.created_by and a.status = 'open' and a.closes_at > now())
       >= coalesce((v_set ->> 'open_per_person')::integer, 3)
     or (select count(*) from public.asks a where a.created_by = new.created_by and a.created_at > now() - interval '1 day') >= 5 then
    raise exception 'ask_limit' using errcode = '54000';
  end if;
  new.what := regexp_replace(btrim(coalesce(new.what, '')), '\s+', ' ', 'g');
  new.more := nullif(regexp_replace(btrim(coalesce(new.more, '')), '\s+', ' ', 'g'), '');
  new.status := 'open';
  new.created_at := now();
  new.closes_at := now() + make_interval(days => least(greatest(coalesce((v_set ->> 'days')::integer, 30), 1), 365));
  new.author_name := coalesce(
    (select nullif(btrim(left(c.full_name, 120)), '') from public.contributors c where c.id = new.contributor_id),
    public.first_name_of(new.created_by));
  return new;
end;
$$;
create trigger asks_before_insert
  before insert on public.asks
  for each row execute function public.asks_before_insert();
revoke all on function public.asks_before_insert() from public, anon, authenticated;

-- ── 3. a report about one ─────────────────────────────────────────────

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'event', 'user', 'place', 'comment', 'conversation', 'moment', 'place_post', 'event_update', 'lets_activity', 'lets_poll', 'ask'
]::text[]));

-- ── 4. somebody who teaches can say so ────────────────────────────────

insert into public.service_categories (id, parent_id, name, icon, sort, needs_review) values
  ('tutoring', 'kids-care', 'Tutoring & lessons', 'BookOpen', 5, true)
on conflict (id) do update set
  parent_id = excluded.parent_id, name = excluded.name, icon = excluded.icon, sort = excluded.sort, needs_review = excluded.needs_review;

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- -- first remove any offered_services row with category_id 'tutoring', or give it another
-- delete from public.service_categories where id = 'tutoring';
-- delete from public.reports where target_type = 'ask';
-- alter table public.reports drop constraint reports_target_type_check;  -- then add the check of migration 231 again
-- drop table public.asks, public.search_words;
-- drop function public.asks_before_insert();
-- delete from public.app_settings where key = 'asks';
-- commit;
