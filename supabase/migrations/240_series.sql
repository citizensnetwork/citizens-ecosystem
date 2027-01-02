-- ════════════════════════════════════════════════════════════════════
--  240_series
--
--  Applied only on the founder's yes in chat (database change); the pull request and the journal say when. Without it nothing of this
--  feature is asked for or drawn. After applying, run docs/audit/probes/240_series.probe.sql and the security advisor (0 ERROR, 0 new
--  kinds of finding).
--
--  Founder, 2027-01-01: organisations add "courses, video playlists ... Bible recordings and books" to their pages. On the drawing
--  "Courses on Connect": "Yes, build it like this". A course lives on an organisation's page: it is no fourth kind of listing and no pin
--  on the map (that part of the lock of 2026-12-07 stands). Citizens Learn can show the same ones later, through Connect's /api/v1.
--
--  WHAT IT ADDS
--    series_kinds      playlist, course, audio: what each is called and what can go in it. A new kind is a row, not a new version of the app
--    series_sources    whose words a recording holds (King James Version, World English Bible, with permission, my own), and what people read
--    series            one playlist, course or recording of one organisation
--    series_items      what is in it, in order: a YouTube video, something to read, a sound file, a PDF, or one of the organisation's events
--    series_progress   where a person stopped and what they finished. Theirs alone
--    series_keeps      what a person kept for later. Theirs alone
--    series-media      a storage bucket for sound, PDFs and covers, 50 MB a file, with a ceiling for each organisation (app_settings 'series')
--    save_series()     a series and everything in it, in one go, so a save never stops half way
--    series_cards()    what a card shows, in one read
--    series_numbers()  for the people who run the page: how many started and how many finished each one. Counts, never names
--    content_comments  one more kind of target, series: the conversation under it. Reports take a series too
--
--  YOUTUBE. Its rules (developer policies III.F.3, III.E.4): nobody may be charged for, or held back from, a video in its player, so nothing
--  here can lock one; and what its API said is asked for again within 30 days (series_items.checked_at, the daily social-sync run).
--
--  SECURITY (RLS is the only isolation wall):
--    * A series is public once it is live and its organisation is approved and not hidden. A draft is read by the organisation's owner,
--      editors and admins only. Items follow their series.
--    * Written by those same people (may_edit_listing_tags, migration 234). A series stays with its organisation for good.
--    * Progress and keeps: a person reads and writes only their own rows, and only for what they may see.
--    * A file goes only into the folder of an organisation the uploader may edit, while there is room. Files are public to open by address,
--      as pictures are; nobody can list them. Nothing in the bucket can be a page or a script.
--    * Triggers refuse a part that kind of series cannot have, somebody else's event or file, control and bidi-override characters, and going
--      live with nothing in it or, for a recording, without saying whose words it holds.
--    * save_series() and series_cards() run as whoever asks. SECURITY DEFINER with a fixed search_path: series_has_room() (answers yes or no)
--      and series_numbers() (checks who asks first).
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the lists ──────────────────────────────────────────────────────

create table public.series_kinds (
  key          text primary key check (key ~ '^[a-z]{2,20}$'),
  label        text not null check (char_length(label) between 2 and 30),
  plural       text not null check (char_length(plural) between 2 and 30),
  part         text not null check (char_length(part) between 2 and 20),
  parts        text not null check (char_length(parts) between 2 and 20),
  icon         text not null check (icon ~ '^[A-Z][A-Za-z0-9]{1,30}$'),
  item_kinds   text[] not null check (cardinality(item_kinds) > 0 and item_kinds <@ array['video', 'text', 'audio', 'file', 'event']),
  needs_source boolean not null default false,
  sort         smallint not null
);
comment on table public.series_kinds is
  'Mig 240: the kinds of series. part and parts are what one thing in it is called. item_kinds = what can go in it. needs_source = it says whose words it holds before it goes live.';
insert into public.series_kinds (key, label, plural, part, parts, icon, item_kinds, needs_source, sort) values
  ('playlist', 'Playlist', 'Playlists', 'video', 'videos', 'ListVideo', '{video}', false, 10),
  ('course', 'Course', 'Courses', 'lesson', 'lessons', 'GraduationCap', '{video,text,audio,file,event}', false, 20),
  ('audio', 'Audio', 'Audio', 'chapter', 'chapters', 'Headphones', '{audio}', true, 30);

create table public.series_sources (
  key      text primary key check (key ~ '^[a-z]{2,20}$'),
  label    text not null check (char_length(label) between 2 and 40),
  hint     text not null check (char_length(hint) between 2 and 60),
  credit   text not null check (char_length(credit) between 2 and 60),
  asks_who boolean not null default false,
  sort     smallint not null
);
comment on table public.series_sources is
  'Mig 240: whose words a recording holds. credit = what people read under it. asks_who = it also says who gave permission (series.source_who), which follows the credit.';
insert into public.series_sources (key, label, hint, credit, asks_who, sort) values
  ('kjv', 'King James Version', 'Free to record', 'King James Version', false, 10),
  ('web', 'World English Bible', 'Free to record', 'World English Bible', false, 20),
  ('permission', 'Another Bible or book', 'Say who gave permission', 'With permission from', true, 30),
  ('own', 'Our own words', 'Nothing more to do', 'Their own words', false, 40);

insert into public.app_settings (key, value) values ('series', '{"mb_each": 250}') on conflict (key) do nothing;

-- ── 2. a series and what is in it ─────────────────────────────────────

create table public.series (
  id             uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.contributors (id) on update cascade on delete cascade,
  kind           text not null references public.series_kinds (key) on update cascade,
  slug           text not null unique check (slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$' and char_length(slug) <= 90),
  title          text not null check (char_length(title) between 2 and 80),
  about          text not null default '' check (char_length(about) <= 600),
  who            text not null default '' check (char_length(who) <= 60),
  learn          text[] not null default '{}' check (cardinality(learn) <= 6),
  cover_path     text,
  source         text references public.series_sources (key) on update cascade,
  source_who     text not null default '' check (char_length(source_who) <= 120),
  talk           boolean not null default false,
  live           boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index series_contributor_idx on public.series (contributor_id);
create index series_kind_idx on public.series (kind);
create index series_source_idx on public.series (source) where source is not null;
create index series_live_idx on public.series (created_at desc) where live;
comment on table public.series is
  'Mig 240: a playlist, a course or a recording of one organisation. who = who teaches or reads it. learn = what people will learn, one line each. cover_path = a picture in series-media; without one the first video''s picture is used. talk = people can comment.';

create table public.series_items (
  id          uuid primary key default gen_random_uuid(),
  series_id   uuid not null references public.series (id) on delete cascade,
  position    smallint not null check (position between 0 and 499),
  section     text not null default '' check (char_length(section) <= 40),
  kind        text not null check (kind in ('video', 'text', 'audio', 'file', 'event')),
  title       text not null default '' check (char_length(title) <= 120),
  seconds     integer check (seconds between 1 and 86400),
  youtube_id  text check (youtube_id ~ '^[A-Za-z0-9_-]{11}$'),
  yt_title    text not null default '' check (char_length(yt_title) <= 300),
  yt_channel  text not null default '' check (char_length(yt_channel) <= 200),
  yt_gone     boolean not null default false,
  checked_at  timestamptz not null default now(),
  file_path   text,
  event_id    uuid references public.events (id) on delete cascade,
  body        text not null default '' check (char_length(body) <= 20000),
  transcript  text not null default '' check (char_length(transcript) <= 100000),
  refs        text[] not null default '{}' check (cardinality(refs) <= 10)
);
create index series_items_series_idx on public.series_items (series_id, position);
create index series_items_event_idx on public.series_items (event_id) where event_id is not null;
create index series_items_checked_idx on public.series_items (checked_at) where youtube_id is not null;
comment on table public.series_items is
  'Mig 240: one part of a series. title is the organisation''s own; empty = the video''s (yt_title) or the event''s. body = something to read, or the notes under a video or recording. refs = Bible references. yt_* and seconds of a video come from YouTube and are read again within 30 days of checked_at; yt_gone = YouTube no longer plays it here.';

create table public.series_progress (
  user_id    uuid not null references public.profiles (id) on delete cascade,
  item_id    uuid not null references public.series_items (id) on delete cascade,
  at_seconds integer not null default 0 check (at_seconds between 0 and 86400),
  done_at    timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, item_id)
);
create index series_progress_item_idx on public.series_progress (item_id);
comment on table public.series_progress is 'Mig 240: where a person stopped and what they finished. Private; the organisation sees only counts (series_numbers).';

create table public.series_keeps (
  user_id   uuid not null references public.profiles (id) on delete cascade,
  series_id uuid not null references public.series (id) on delete cascade,
  kept_at   timestamptz not null default now(),
  primary key (user_id, series_id)
);
create index series_keeps_series_idx on public.series_keeps (series_id);
comment on table public.series_keeps is 'Mig 240: what a person kept for later. Private.';

-- ── 3. what the database refuses ──────────────────────────────────────

create function public.check_series()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bad constant text := '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]';
  v_line text;
begin
  if tg_op = 'UPDATE' and (new.contributor_id, new.kind, new.slug) is distinct from (old.contributor_id, old.kind, old.slug)
     and (select auth.uid()) is not null then
    raise exception 'a series stays where and what it is' using errcode = 'check_violation';
  end if;
  new.title := btrim(regexp_replace(new.title, '\s+', ' ', 'g'));
  new.who := btrim(regexp_replace(new.who, '\s+', ' ', 'g'));
  new.source_who := btrim(regexp_replace(new.source_who, '\s+', ' ', 'g'));
  new.about := btrim(new.about);
  if new.title ~ v_bad or new.who ~ v_bad or new.source_who ~ v_bad
     or new.about ~ '[\x00-\x09\x0B-\x1F\x7F\u202A-\u202E\u2066-\u2069]' then
    raise exception 'not plain words' using errcode = 'check_violation';
  end if;
  foreach v_line in array new.learn loop
    if v_line is null or char_length(v_line) not between 2 and 80 or v_line <> btrim(v_line) or v_line ~ v_bad then
      raise exception 'not plain words' using errcode = 'check_violation';
    end if;
  end loop;
  if new.cover_path is not null and new.cover_path !~ ('^' || new.contributor_id || '/[0-9a-f-]{36}\.(jpg|png|webp)$') then
    raise exception 'not a picture of theirs' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended('series:' || new.contributor_id::text, 0));
    if (select count(*) from public.series s where s.contributor_id = new.contributor_id) >= 100 then
      raise exception 'series_limit' using errcode = 'program_limit_exceeded';
    end if;
    -- words people can read, and four letters of its id so two of the same name never meet
    new.slug := btrim(left(coalesce(nullif(btrim(regexp_replace(lower(new.title), '[^a-z0-9]+', '-', 'g'), '-'), ''), new.kind), 80), '-') || '-' || left(new.id::text, 4);
    if exists (select 1 from public.series s where s.slug = new.slug) then new.slug := new.slug || substr(new.id::text, 5, 4); end if;
  end if;
  if new.live and (tg_op = 'INSERT' or not old.live or new.source is distinct from old.source or new.source_who <> old.source_who) then
    if not exists (select 1 from public.series_items i where i.series_id = new.id) then
      raise exception 'series_empty' using errcode = 'check_violation';
    end if;
    if (select k.needs_source from public.series_kinds k where k.key = new.kind) and new.source is null
       or (select x.asks_who from public.series_sources x where x.key = new.source) and new.source_who = '' then
      raise exception 'series_source' using errcode = 'check_violation';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_series() from public, anon, authenticated;
create trigger series_check before insert or update on public.series for each row execute function public.check_series();

create function public.check_series_item()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_bad constant text := '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]';
  v_long constant text := '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]';
  v_owner uuid;
  v_kinds text[];
  v_ref text;
begin
  if tg_op = 'UPDATE' and new.series_id <> old.series_id then raise exception 'a part stays in its series' using errcode = 'check_violation'; end if;
  select s.contributor_id, k.item_kinds into v_owner, v_kinds
    from public.series s join public.series_kinds k on k.key = s.kind where s.id = new.series_id;
  if v_owner is null or not (new.kind = any (v_kinds)) then raise exception 'not in this kind of series' using errcode = 'check_violation'; end if;
  new.title := btrim(regexp_replace(new.title, '\s+', ' ', 'g'));
  new.section := btrim(regexp_replace(new.section, '\s+', ' ', 'g'));
  new.body := btrim(new.body);
  new.transcript := btrim(new.transcript);
  if new.title ~ v_bad or new.section ~ v_bad or new.yt_title ~ v_bad or new.yt_channel ~ v_bad or new.body ~ v_long or new.transcript ~ v_long then
    raise exception 'not plain words' using errcode = 'check_violation';
  end if;
  foreach v_ref in array new.refs loop
    if v_ref is null or char_length(v_ref) not between 2 and 40 or v_ref <> btrim(v_ref) or v_ref !~ '^[[:alnum:] .,:;–-]+$' then
      raise exception 'not a reference' using errcode = 'check_violation';
    end if;
  end loop;
  if (new.kind = 'video') <> (new.youtube_id is not null) or (new.kind in ('audio', 'file')) <> (new.file_path is not null)
     or (new.kind = 'event') <> (new.event_id is not null) or (new.kind = 'text' and new.body = '')
     or (new.kind in ('text', 'audio', 'file') and new.title = '') or (new.kind = 'video' and new.title = '' and new.yt_title = '') then
    raise exception 'wrong shape' using errcode = 'check_violation';
  end if;
  if new.file_path is not null and new.file_path !~ ('^' || v_owner || '/[0-9a-f-]{36}\.' || case new.kind when 'audio' then '(mp3|m4a)' else 'pdf' end || '$') then
    raise exception 'not a file of theirs' using errcode = 'check_violation';
  end if;
  if new.event_id is not null and (tg_op = 'INSERT' or new.event_id is distinct from old.event_id)
     and not exists (select 1 from public.events e where e.id = new.event_id and e.contributor_id = v_owner and e.visibility = 'public') then
    raise exception 'not an event of theirs' using errcode = 'check_violation';
  end if;
  if tg_op = 'INSERT' and (select count(*) from public.series_items i where i.series_id = new.series_id) >= 200 then
    raise exception 'series_parts_limit' using errcode = 'program_limit_exceeded';
  end if;
  return new;
end;
$$;
revoke all on function public.check_series_item() from public, anon, authenticated;
create trigger series_items_check before insert or update on public.series_items for each row execute function public.check_series_item();

-- ── 4. who reads and writes ───────────────────────────────────────────

alter table public.series_kinds enable row level security;
alter table public.series_sources enable row level security;
alter table public.series enable row level security;
alter table public.series_items enable row level security;
alter table public.series_progress enable row level security;
alter table public.series_keeps enable row level security;
revoke all on table public.series_kinds, public.series_sources, public.series, public.series_items, public.series_progress, public.series_keeps
  from public, anon, authenticated;
grant all on table public.series_kinds, public.series_sources, public.series, public.series_items, public.series_progress, public.series_keeps to service_role;
grant select on table public.series_kinds, public.series_sources, public.series, public.series_items to anon, authenticated;
grant insert (id, contributor_id, kind, title, about, who, learn, cover_path, source, source_who, talk),
  update (title, about, who, learn, cover_path, source, source_who, talk, live), delete on table public.series to authenticated;
grant insert (id, series_id, position, section, kind, title, seconds, youtube_id, yt_title, yt_channel, file_path, event_id, body, transcript, refs),
  update (position, section, title, seconds, body, transcript, refs), delete on table public.series_items to authenticated;
grant select, insert (user_id, item_id, at_seconds, done_at, updated_at), update (at_seconds, done_at, updated_at), delete on table public.series_progress to authenticated;
grant select, insert (user_id, series_id), delete on table public.series_keeps to authenticated;
alter table public.series alter column slug set default '';

create policy series_kinds_select on public.series_kinds for select to anon, authenticated using (true);
create policy series_sources_select on public.series_sources for select to anon, authenticated using (true);

create policy series_select_public on public.series
  for select to anon, authenticated
  using (live and exists (select 1 from public.contributors c where c.id = series.contributor_id
    and c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null));
create policy series_select_team on public.series
  for select to authenticated using (public.may_edit_listing_tags(null, null, contributor_id));
create policy series_insert on public.series
  for insert to authenticated with check (public.may_edit_listing_tags(null, null, contributor_id));
create policy series_update on public.series
  for update to authenticated
  using (public.may_edit_listing_tags(null, null, contributor_id)) with check (public.may_edit_listing_tags(null, null, contributor_id));
create policy series_delete on public.series
  for delete to authenticated using (public.may_edit_listing_tags(null, null, contributor_id));

create policy series_items_select on public.series_items
  for select to anon, authenticated using (exists (select 1 from public.series s where s.id = series_items.series_id));
create policy series_items_insert on public.series_items
  for insert to authenticated
  with check (exists (select 1 from public.series s where s.id = series_items.series_id and public.may_edit_listing_tags(null, null, s.contributor_id)));
create policy series_items_update on public.series_items
  for update to authenticated
  using (exists (select 1 from public.series s where s.id = series_items.series_id and public.may_edit_listing_tags(null, null, s.contributor_id)))
  with check (exists (select 1 from public.series s where s.id = series_items.series_id and public.may_edit_listing_tags(null, null, s.contributor_id)));
create policy series_items_delete on public.series_items
  for delete to authenticated
  using (exists (select 1 from public.series s where s.id = series_items.series_id and public.may_edit_listing_tags(null, null, s.contributor_id)));

create policy series_progress_select on public.series_progress for select to authenticated using (user_id = (select auth.uid()));
create policy series_progress_insert on public.series_progress
  for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.series_items i where i.id = series_progress.item_id));
create policy series_progress_update on public.series_progress
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy series_progress_delete on public.series_progress for delete to authenticated using (user_id = (select auth.uid()));

create policy series_keeps_select on public.series_keeps for select to authenticated using (user_id = (select auth.uid()));
create policy series_keeps_insert on public.series_keeps
  for insert to authenticated with check (user_id = (select auth.uid()) and exists (select 1 from public.series s where s.id = series_keeps.series_id));
create policy series_keeps_delete on public.series_keeps for delete to authenticated using (user_id = (select auth.uid()));

-- ── 5. files ──────────────────────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('series-media', 'series-media', true, 52428800,
  array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'application/pdf', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create function public.series_has_room(_contributor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o
                    where o.bucket_id = 'series-media' and o.name like _contributor::text || '/%'), 0)
    < coalesce((select (a.value ->> 'mb_each')::bigint from public.app_settings a where a.key = 'series'), 0) * 1048576;
$$;
comment on function public.series_has_room(uuid) is 'Mig 240: is there still room for files of this organisation? app_settings series.mb_each is the ceiling.';
revoke all on function public.series_has_room(uuid) from public, anon;
grant execute on function public.series_has_room(uuid) to authenticated, service_role;

create policy "Series media upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'series-media'
    and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f-]{36}\.(mp3|m4a|pdf|jpg|png|webp)$'
    and case when bucket_id = 'series-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
      then public.may_edit_listing_tags(null, null, left(name, 36)::uuid) and public.series_has_room(left(name, 36)::uuid) else false end);
create policy "Series media read for its team" on storage.objects
  for select to authenticated
  using (case when bucket_id = 'series-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
      then public.may_edit_listing_tags(null, null, left(name, 36)::uuid) else false end);
create policy "Series media delete" on storage.objects
  for delete to authenticated
  using (case when bucket_id = 'series-media' and name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/'
      then public.may_edit_listing_tags(null, null, left(name, 36)::uuid) else false end);

-- ── 6. all of it in one go ────────────────────────────────────────────
--  _series: { id?, kind, title, about, who, learn, cover_path, source, source_who, talk, live }. _items: everything in it, in order; one
--  with an id it already has keeps its people's progress, one left out goes. A key left out of an item leaves that part as it is.

create function public.save_series(_contributor uuid, _series jsonb, _items jsonb)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_id uuid := (_series ->> 'id')::uuid;
  v_slug text;
  v_item jsonb;
  v_item_id uuid;
  v_n integer := 0;
  v_kept uuid[] := '{}';
  v_learn text[];
begin
  if not public.may_edit_listing_tags(null, null, _contributor) then
    raise exception 'not yours to change' using errcode = 'insufficient_privilege';
  end if;
  if jsonb_typeof(_items) <> 'array' or jsonb_array_length(_items) > 200 then
    raise exception 'series_parts_limit' using errcode = 'program_limit_exceeded';
  end if;
  select coalesce(array_agg(x.v order by x.n), '{}') into v_learn
    from jsonb_array_elements_text(case when jsonb_typeof(_series -> 'learn') = 'array' then _series -> 'learn' else '[]'::jsonb end) with ordinality as x (v, n);
  if v_id is null then
    v_id := gen_random_uuid();
    insert into public.series (id, contributor_id, kind, title, about, who, learn, cover_path, source, source_who, talk)
    values (v_id, _contributor, _series ->> 'kind', coalesce(_series ->> 'title', ''), coalesce(_series ->> 'about', ''), coalesce(_series ->> 'who', ''), v_learn,
      _series ->> 'cover_path', _series ->> 'source', coalesce(_series ->> 'source_who', ''), coalesce((_series ->> 'talk')::boolean, false));
  elsif not exists (select 1 from public.series s where s.id = v_id and s.contributor_id = _contributor) then
    raise exception 'not yours to change' using errcode = 'insufficient_privilege';
  end if;
  for v_item in select value from jsonb_array_elements(_items) loop
    v_item_id := null;
    if v_item ? 'id' then
      update public.series_items i set position = v_n, section = coalesce(v_item ->> 'section', i.section), title = coalesce(v_item ->> 'title', i.title),
             seconds = case when v_item ? 'seconds' then (v_item ->> 'seconds')::integer else i.seconds end,
             body = coalesce(v_item ->> 'body', i.body), transcript = coalesce(v_item ->> 'transcript', i.transcript),
             refs = case when jsonb_typeof(v_item -> 'refs') = 'array' then array(select jsonb_array_elements_text(v_item -> 'refs')) else i.refs end
       where i.id = (v_item ->> 'id')::uuid and i.series_id = v_id returning i.id into v_item_id;
    end if;
    if v_item_id is null then
      v_item_id := gen_random_uuid();
      insert into public.series_items (id, series_id, position, section, kind, title, seconds, youtube_id, yt_title, yt_channel, file_path, event_id, body, transcript, refs)
      values (v_item_id, v_id, v_n, coalesce(v_item ->> 'section', ''), v_item ->> 'kind', coalesce(v_item ->> 'title', ''), (v_item ->> 'seconds')::integer,
        v_item ->> 'youtube_id', coalesce(v_item ->> 'yt_title', ''), coalesce(v_item ->> 'yt_channel', ''), v_item ->> 'file_path', (v_item ->> 'event_id')::uuid,
        coalesce(v_item ->> 'body', ''), coalesce(v_item ->> 'transcript', ''),
        case when jsonb_typeof(v_item -> 'refs') = 'array' then array(select jsonb_array_elements_text(v_item -> 'refs')) else '{}' end);
    end if;
    v_kept := v_kept || v_item_id;
    v_n := v_n + 1;
  end loop;
  delete from public.series_items i where i.series_id = v_id and not (i.id = any (v_kept));
  update public.series s set title = coalesce(_series ->> 'title', s.title), about = coalesce(_series ->> 'about', s.about), who = coalesce(_series ->> 'who', s.who),
         learn = case when _series ? 'learn' then v_learn else s.learn end, cover_path = case when _series ? 'cover_path' then _series ->> 'cover_path' else s.cover_path end,
         source = case when _series ? 'source' then _series ->> 'source' else s.source end, source_who = coalesce(_series ->> 'source_who', s.source_who),
         talk = coalesce((_series ->> 'talk')::boolean, s.talk), live = coalesce((_series ->> 'live')::boolean, s.live) and v_n > 0
   where s.id = v_id returning s.slug into v_slug;
  return jsonb_build_object('id', v_id, 'slug', v_slug);
end;
$$;
comment on function public.save_series(uuid, jsonb, jsonb) is 'Mig 240: saves a series and everything in it in one transaction, as whoever asks. Returns { id, slug }.';
revoke all on function public.save_series(uuid, jsonb, jsonb) from public, anon;
grant execute on function public.save_series(uuid, jsonb, jsonb) to authenticated, service_role;

-- ── 7. what a card shows ──────────────────────────────────────────────
--  Runs as whoever asks, so the policies above decide what is in the answer.

create function public.series_cards(_contributor uuid default null, _ids uuid[] default null)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'slug', s.slug, 'kind', s.kind, 'title', s.title, 'about', s.about, 'who', s.who, 'live', s.live,
      'cover', s.cover_path, 'video', (select i.youtube_id from public.series_items i where i.series_id = s.id and i.youtube_id is not null and not i.yt_gone order by i.position limit 1),
      'contributor', s.contributor_id, 'by', c.full_name, 'by_slug', c.contributor_slug, 'by_logo', coalesce(c.logo_url, c.avatar_url), 'by_category', c.contributor_category,
      'parts', n.parts, 'seconds', n.seconds,
      'next', (select min(e.date) from public.series_items i join public.events e on e.id = i.event_id
                where i.series_id = s.id and e.date > now() and e.status = 'published'),
      'at', s.created_at) order by s.created_at desc), '[]'::jsonb)
    from (select * from public.series x
           where (_contributor is null or x.contributor_id = _contributor) and (_ids is null or x.id = any (_ids)) and (x.live or _contributor is not null or _ids is not null)
           order by x.created_at desc limit 200) s
    join public.contributors c on c.id = s.contributor_id
    cross join lateral (select count(*) as parts, coalesce(sum(i.seconds), 0) as seconds from public.series_items i where i.series_id = s.id) n;
$$;
comment on function public.series_cards(uuid, uuid[]) is 'Mig 240: the cards of every live series, of one organisation''s (its drafts too, for those who may see them), or of the ones named.';
revoke all on function public.series_cards(uuid, uuid[]) from public;
grant execute on function public.series_cards(uuid, uuid[]) to anon, authenticated, service_role;

create function public.series_numbers(_contributor uuid)
returns table (series_id uuid, started bigint, finished bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.may_edit_listing_tags(null, null, _contributor) then
    raise exception 'not yours to see' using errcode = 'insufficient_privilege';
  end if;
  return query
    select s.id, count(p.user_id), count(p.user_id) filter (where p.done >= n.parts)
      from public.series s
      cross join lateral (select count(*) as parts from public.series_items i where i.series_id = s.id) n
      left join lateral (select g.user_id, count(g.done_at) as done from public.series_progress g join public.series_items i on i.id = g.item_id
                          where i.series_id = s.id group by g.user_id) p on true
     where s.contributor_id = _contributor group by s.id;
end;
$$;
comment on function public.series_numbers(uuid) is 'Mig 240: how many signed-in people started and finished each series of this organisation. For its owner, editors and admins. Counts only.';
revoke all on function public.series_numbers(uuid) from public, anon;
grant execute on function public.series_numbers(uuid) to authenticated, service_role;

-- ── 8. talk about it, and report it ───────────────────────────────────

alter table public.content_comments drop constraint content_comments_target_type_check;
alter table public.content_comments add constraint content_comments_target_type_check
  check (target_type in ('news_post', 'event_bring', 'event_update', 'lets_week', 'series'));

-- The live policies (231, 232), each with one more kind.
alter policy content_comments_select on public.content_comments using (
  case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id)
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id and b.deleted_at is null)
    when 'lets_week' then exists (select 1 from public.lets_weeks w where w.id = content_comments.target_id)
    when 'series' then exists (select 1 from public.series s where s.id = content_comments.target_id)
    else false
  end);

alter policy content_comments_insert on public.content_comments with check (
  user_id = (select auth.uid())
  and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
  and case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and cardinality(e.bring_items) > 0)
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id and b.entity_type = 'event' and b.deleted_at is null and b.comments_open)
    when 'lets_week' then exists (select 1 from public.lets_answers n join public.lets_weeks w on w.id = n.week_id
      where n.week_id = content_comments.target_id and n.user_id = (select auth.uid()) and n.coming and w.closes_at > now())
    when 'series' then exists (select 1 from public.series s where s.id = content_comments.target_id and s.talk and s.live)
    else false
  end);

alter policy content_comments_delete on public.content_comments using (
  user_id = (select auth.uid())
  or (select public.is_admin())
  or case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id and public.owns_contributor(n.contributor_id))
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and public.owns_listing(e.created_by, e.contributor_id))
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id
      and (public.owns_contributor(b.contributor_id) or public.is_active_team_member(b.contributor_id, array['editor'])))
    when 'lets_week' then exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
      where w.id = content_comments.target_id and a.created_by = (select auth.uid()))
    when 'series' then exists (select 1 from public.series s where s.id = content_comments.target_id and public.may_edit_listing_tags(null, null, s.contributor_id))
    else false
  end);

-- The live function (231) with one change: under its own series, as under its own update, an organisation answers under its own name.
create or replace function public.content_comments_before_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_whole uuid;
begin
  new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
  if new.body = '' then
    raise exception 'comment is empty' using errcode = '23514';
  end if;
  if (select count(*) from public.content_comments c
       where c.user_id = new.user_id and (c.target_type = 'lets_week') = (new.target_type = 'lets_week')
         and c.created_at > now() - interval '1 hour') >= (case when new.target_type = 'lets_week' then 60 else 20 end) then
    raise exception 'comment_rate_limited' using errcode = '54000';
  end if;
  if new.target_type = 'event_update' then
    select b.contributor_id into v_whole from public.broadcast_messages b where b.id = new.target_id and public.owns_contributor(b.contributor_id);
  elsif new.target_type = 'series' then
    select s.contributor_id into v_whole from public.series s where s.id = new.target_id and public.owns_contributor(s.contributor_id);
  end if;
  -- The organisation answers under its own name, a person under their first name.
  if v_whole is not null then
    select nullif(btrim(left(btrim(c.full_name), 40)), '') into new.author_name from public.contributors c where c.id = v_whole;
  else
    select nullif(btrim(left(split_part(btrim(p.full_name), ' ', 1), 40)), '') into new.author_name
      from public.profiles p where p.id = new.user_id;
  end if;
  new.author_name := coalesce(new.author_name, 'Someone');
  return new;
end;
$$;

create trigger series_purge_engagement after delete on public.series for each row execute function public.content_engagement_purge('series');

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'event', 'user', 'place', 'comment', 'conversation', 'moment', 'place_post', 'event_update', 'lets_activity', 'lets_poll', 'ask', 'series'
]::text[]));

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- -- empty the bucket series-media first (Storage, in the dashboard), then:
-- drop policy "Series media upload" on storage.objects; drop policy "Series media read for its team" on storage.objects; drop policy "Series media delete" on storage.objects;
-- delete from storage.buckets where id = 'series-media';
-- delete from public.content_comments where target_type = 'series'; delete from public.reports where target_type = 'series';
-- -- content_comments: its check and content_comments_before_insert() of migration 231, its three policies of 231 and 232; reports: the check of migration 233
-- drop function public.series_numbers(uuid), public.series_cards(uuid, uuid[]), public.save_series(uuid, jsonb, jsonb), public.series_has_room(uuid);
-- drop table public.series_keeps, public.series_progress, public.series_items, public.series, public.series_sources, public.series_kinds;
-- drop function public.check_series_item(), public.check_series();
-- delete from public.app_settings where key = 'series';
-- commit;
