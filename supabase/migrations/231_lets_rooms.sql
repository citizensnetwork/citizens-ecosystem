-- ════════════════════════════════════════════════════════════════════
--  231_lets_rooms
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). Apply it BEFORE the code that reads it is merged; the
--  code that is live today keeps working after it. After applying, run docs/audit/probes/231_lets_rooms.probe.sql and the
--  security advisor (0 ERROR, 0 new kinds of finding).
--
--  Founder, 2026-12-27: Let's is a weekly thing. Connect encourages a few activities each week, anybody can add their own, and
--  each one has a room for its week: who is joining and who isn't, comments, polls, share and invite.
--
--  WHAT IT ADDS
--    lets_activities   the activities: Connect's own (source 'connect', they take turns) and people's (source 'community')
--    lets_weeks        one activity in one week: the room. A new week is a new room, so nothing old hangs around in it
--    lets_answers      a person's own answer for a room: coming, or not this time
--    lets_polls        a question with 2 to 6 answers in a room, and lets_poll_votes, one vote per person
--    content_comments  one more kind of target, lets_week: the room's comments (reports and removal already work on that table)
--    events.lets_starter is now the slug of an activity (it was one of eight fixed words), so a gathering of any activity counts
--    app_settings 'lets_rooms': how many of Connect's activities a week, the time zone a week turns in, after how many quiet
--                      weeks a community one rests, and how many open ones a person can have
--
--  HOW A WEEK TURNS
--    lets_open_week() makes the rooms of this week that are not there yet. It runs every hour, so a missed run heals itself.
--    A community activity gets a room for as long as somebody said yes to it in the last quiet_weeks weeks, or it is new.
--
--  SECURITY (RLS is the only isolation wall):
--    * Activities, rooms, polls and comments are public to read. A closed activity is read by its maker and admins only.
--    * Answers and votes are private: a person reads only their own row. The public sees totals, kept by triggers.
--    * Names of who is coming come from lets_people(), for signed-in people only: discoverable people, first names, never
--      across a block. The same rules as people_attending_event (204).
--    * A person writes only as themselves, only in a room of this week. Commenting, asking and voting need "I'm in" first.
--    * A poll or comment is removed by its author, the maker of a community activity, or an admin. Votes and totals can't be set.
--    * A person has at most 2 open activities (setting), 3 polls a room; a room has at most 20 polls; 60 comments an hour.
--    * Text: no control or bidi-override characters, trimmed, length-checked. The app renders it as plain text.
--    * SECURITY DEFINER functions set search_path and have no execute grant, except lets_people (signed-in people).
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. activities ─────────────────────────────────────────────────────

create table public.lets_activities (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$' and char_length(slug) <= 60),
  source      text not null default 'community' check (source in ('connect', 'community')),
  words       text not null check (char_length(words) between 2 and 40 and words !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  line        text not null check (char_length(line) between 5 and 140 and line !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  steps       text[] not null default '{}' check (cardinality(steps) <= 5 and char_length(array_to_string(steps, '')) <= 600),
  meet        text check (meet is null or (char_length(meet) between 3 and 140 and meet !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')),
  category    text not null check (category ~ '^[a-z]+(?:-[a-z]+)*$'),
  icon        text not null check (icon ~ '^[A-Z][A-Za-z0-9]{1,40}$'),
  position    integer not null default 0,
  status      text not null default 'open' check (status in ('open', 'closed')),
  created_by  uuid references public.profiles(id) on delete set null,
  author_name text check (author_name is null or char_length(author_name) between 1 and 40),
  created_at  timestamptz not null default now(),
  check (source = 'community' or created_by is null)
);
create index lets_activities_maker_idx on public.lets_activities (created_by) where created_by is not null;
comment on table public.lets_activities is
  'Let''s activities (mig 231). source connect: Connect''s own, they take turns by position. source community: made by a person. words completes "Let''s ...".';

create table public.lets_weeks (
  id           uuid primary key default gen_random_uuid(),
  activity_id  uuid not null references public.lets_activities(id) on delete cascade,
  week_start   date not null,
  closes_at    timestamptz not null,
  coming_count integer not null default 0 check (coming_count >= 0),
  created_at   timestamptz not null default now(),
  unique (activity_id, week_start)
);
create index lets_weeks_closes_idx on public.lets_weeks (closes_at);
comment on table public.lets_weeks is 'One Let''s activity in one week: its room (mig 231). Made only by lets_open_week(). coming_count is kept by a trigger.';

create table public.lets_answers (
  week_id     uuid not null references public.lets_weeks(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  coming      boolean not null,
  answered_at timestamptz not null default now(),
  primary key (week_id, user_id)
);
create index lets_answers_user_idx on public.lets_answers (user_id);
comment on table public.lets_answers is 'A person''s own answer for a Let''s room: coming or not this time (mig 231). Private; names come from lets_people().';

create table public.lets_polls (
  id          uuid primary key default gen_random_uuid(),
  week_id     uuid not null references public.lets_weeks(id) on delete cascade,
  created_by  uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default 'Someone' check (char_length(author_name) between 1 and 40),
  question    text not null check (char_length(question) between 5 and 140 and question !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  options     text[] not null check (cardinality(options) between 2 and 6),
  tally       integer[] not null default '{}',
  created_at  timestamptz not null default now()
);
create index lets_polls_week_idx on public.lets_polls (week_id, created_at);
create index lets_polls_maker_idx on public.lets_polls (created_by);
comment on table public.lets_polls is 'A question in a Let''s room (mig 231). tally[n] is the number of votes for options[n], kept by a trigger.';

create table public.lets_poll_votes (
  poll_id uuid not null references public.lets_polls(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  choice  integer not null check (choice between 1 and 6),
  primary key (poll_id, user_id)
);
create index lets_poll_votes_user_idx on public.lets_poll_votes (user_id);
comment on table public.lets_poll_votes is 'One vote per person per Let''s poll (mig 231). Private: a person reads only their own.';

-- ── 2. rights ─────────────────────────────────────────────────────────

alter table public.lets_activities enable row level security;
alter table public.lets_weeks enable row level security;
alter table public.lets_answers enable row level security;
alter table public.lets_polls enable row level security;
alter table public.lets_poll_votes enable row level security;

revoke all on table public.lets_activities, public.lets_weeks, public.lets_answers, public.lets_polls, public.lets_poll_votes
  from public, anon, authenticated;
grant all on table public.lets_activities, public.lets_weeks, public.lets_answers, public.lets_polls, public.lets_poll_votes to service_role;

grant select on table public.lets_activities, public.lets_weeks, public.lets_polls to anon, authenticated;
grant select on table public.lets_answers, public.lets_poll_votes to authenticated;
grant insert (words, line, meet, category, icon, created_by) on table public.lets_activities to authenticated;
grant update (words, line, meet, status) on table public.lets_activities to authenticated;
grant insert (week_id, user_id, coming) on table public.lets_answers to authenticated;
grant update (coming) on table public.lets_answers to authenticated;
grant delete on table public.lets_answers, public.lets_polls, public.lets_poll_votes to authenticated;
grant insert (week_id, created_by, question, options) on table public.lets_polls to authenticated;
grant insert (poll_id, user_id, choice) on table public.lets_poll_votes to authenticated;
grant update (choice) on table public.lets_poll_votes to authenticated;

create policy lets_activities_select on public.lets_activities
  for select to anon, authenticated
  using (status = 'open' or created_by = (select auth.uid()) or (select public.is_admin()));
create policy lets_activities_insert on public.lets_activities
  for insert to authenticated
  with check (
    created_by = (select auth.uid()) and source = 'community'
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
  );
create policy lets_activities_update on public.lets_activities
  for update to authenticated
  using ((created_by = (select auth.uid()) and source = 'community') or (select public.is_admin()))
  with check ((created_by = (select auth.uid()) and source = 'community') or (select public.is_admin()));

-- A room is seen with its activity (the activity's own policy decides).
create policy lets_weeks_select on public.lets_weeks
  for select to anon, authenticated
  using (exists (select 1 from public.lets_activities a where a.id = lets_weeks.activity_id));

create policy lets_answers_select on public.lets_answers
  for select to authenticated using (user_id = (select auth.uid()));
create policy lets_answers_insert on public.lets_answers
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
    and exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
                 where w.id = lets_answers.week_id and w.closes_at > now() and a.status = 'open')
  );
create policy lets_answers_update on public.lets_answers
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.lets_weeks w where w.id = lets_answers.week_id and w.closes_at > now())
  );
create policy lets_answers_delete on public.lets_answers
  for delete to authenticated using (user_id = (select auth.uid()));

create policy lets_polls_select on public.lets_polls
  for select to anon, authenticated
  using (exists (select 1 from public.lets_weeks w where w.id = lets_polls.week_id));
create policy lets_polls_insert on public.lets_polls
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and exists (select 1 from public.lets_answers n join public.lets_weeks w on w.id = n.week_id
                 where n.week_id = lets_polls.week_id and n.user_id = (select auth.uid()) and n.coming and w.closes_at > now())
  );
create policy lets_polls_delete on public.lets_polls
  for delete to authenticated
  using (
    created_by = (select auth.uid())
    or (select public.is_admin())
    or exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
                where w.id = lets_polls.week_id and a.created_by = (select auth.uid()))
  );

create policy lets_poll_votes_select on public.lets_poll_votes
  for select to authenticated using (user_id = (select auth.uid()));
create policy lets_poll_votes_insert on public.lets_poll_votes
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.lets_polls p join public.lets_weeks w on w.id = p.week_id join public.lets_answers n on n.week_id = w.id
                 where p.id = lets_poll_votes.poll_id and lets_poll_votes.choice <= cardinality(p.options)
                   and n.user_id = (select auth.uid()) and n.coming and w.closes_at > now())
  );
create policy lets_poll_votes_update on public.lets_poll_votes
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.lets_polls p join public.lets_weeks w on w.id = p.week_id
                 where p.id = lets_poll_votes.poll_id and lets_poll_votes.choice <= cardinality(p.options) and w.closes_at > now())
  );
create policy lets_poll_votes_delete on public.lets_poll_votes
  for delete to authenticated using (user_id = (select auth.uid()));

-- ── 3. settings, and a week turning ───────────────────────────────────

insert into public.app_settings (key, value) values
  ('lets_rooms', '{"per_week": 4, "timezone": "Africa/Johannesburg", "quiet_weeks": 2, "open_per_person": 2}'::jsonb)
on conflict (key) do nothing;

create function public.lets_setting(p_key text, p_default text)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select s.value ->> p_key from public.app_settings s where s.key = 'lets_rooms'), p_default);
$$;

-- The rooms of this week that are not there yet. Safe to run at any time, as often as you like.
create function public.lets_open_week()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_zone   text := public.lets_setting('timezone', 'Africa/Johannesburg');
  v_take   integer := greatest(public.lets_setting('per_week', '4')::integer, 1);
  v_quiet  integer := greatest(public.lets_setting('quiet_weeks', '2')::integer, 1);
  v_monday date := date_trunc('week', now() at time zone v_zone)::date;
  v_closes timestamptz := ((v_monday + 7)::timestamp at time zone v_zone);
  v_all    integer;
  v_made   integer := 0;
  n        integer;
begin
  -- Connect's own take turns, v_take at a time in the order of their position, round and round. A week that has begun keeps what it
  -- has, also when somebody changes the list.
  if not exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
                  where w.week_start = v_monday and a.source = 'connect') then
    select count(*) into v_all from public.lets_activities a where a.source = 'connect' and a.status = 'open';
    if v_all > 0 then
      insert into public.lets_weeks (activity_id, week_start, closes_at)
      select t.id, v_monday, v_closes
        from (select a.id, row_number() over (order by a.position, a.slug) - 1 as place
                from public.lets_activities a where a.source = 'connect' and a.status = 'open') t
       where mod(t.place - mod(((v_monday - date '2024-01-01') / 7)::bigint * v_take, v_all) + v_all, v_all) < v_take
      on conflict (activity_id, week_start) do nothing;
      get diagnostics v_made = row_count;
    end if;
  end if;

  insert into public.lets_weeks (activity_id, week_start, closes_at)
  select a.id, v_monday, v_closes
    from public.lets_activities a
   where a.source = 'community' and a.status = 'open'
     and (a.created_at > now() - make_interval(weeks => v_quiet)
          or exists (select 1 from public.lets_weeks w
                      where w.activity_id = a.id and w.coming_count > 0 and w.week_start >= v_monday - 7 * v_quiet))
  on conflict (activity_id, week_start) do nothing;
  get diagnostics n = row_count;
  return v_made + n;
end;
$$;

-- ── 4. triggers ───────────────────────────────────────────────────────

create function public.first_name_of(p_person uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((select nullif(btrim(left(split_part(btrim(p.full_name), ' ', 1), 40)), '') from public.profiles p where p.id = p_person), 'Someone');
$$;

create function public.lets_activities_before_write()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.words := regexp_replace(btrim(coalesce(new.words, '')), '\s+', ' ', 'g');
  new.line  := regexp_replace(btrim(coalesce(new.line, '')), '\s+', ' ', 'g');
  new.meet  := nullif(regexp_replace(btrim(coalesce(new.meet, '')), '\s+', ' ', 'g'), '');
  -- Two open at a time (the setting), also when a closed one is opened again, and five new ones a day.
  if new.source = 'community' and new.status = 'open' and new.created_by is not null and (tg_op = 'INSERT' or old.status <> 'open') then
    perform pg_advisory_xact_lock(hashtextextended('lets_activities:' || new.created_by::text, 0));
    if (select count(*) from public.lets_activities a where a.created_by = new.created_by and a.status = 'open' and a.id <> new.id)
         >= public.lets_setting('open_per_person', '2')::integer
       or (tg_op = 'INSERT' and (select count(*) from public.lets_activities a
             where a.created_by = new.created_by and a.created_at > now() - interval '1 day') >= 5) then
      raise exception 'lets_activity_limit' using errcode = '54000';
    end if;
  end if;
  if tg_op = 'INSERT' and new.source = 'community' then
    new.slug := left(coalesce(nullif(regexp_replace(regexp_replace(lower(new.words), '[^a-z0-9]+', '-', 'g'), '^[^a-z]+|-+$', '', 'g'), ''), 'lets'), 48)
      || '-' || substr(replace(new.id::text, '-', ''), 1, 8);
    new.slug := regexp_replace(new.slug, '-{2,}', '-', 'g');
    new.author_name := public.first_name_of(new.created_by);
  end if;
  return new;
end;
$$;
create trigger lets_activities_before_write
  before insert or update on public.lets_activities
  for each row execute function public.lets_activities_before_write();

-- A new activity has its room at once, and its maker is the first one in.
create function public.lets_activities_open_room()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.lets_open_week();
  insert into public.lets_answers (week_id, user_id, coming)
  select w.id, new.created_by, true from public.lets_weeks w where w.activity_id = new.id and w.closes_at > now()
  on conflict do nothing;
  return null;
end;
$$;
create trigger lets_activities_open_room
  after insert on public.lets_activities
  for each row when (new.source = 'community' and new.created_by is not null)
  execute function public.lets_activities_open_room();

create function public.lets_answers_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_by integer := (case when tg_op <> 'DELETE' and new.coming then 1 else 0 end) - (case when tg_op <> 'INSERT' and old.coming then 1 else 0 end);
begin
  if v_by <> 0 then
    update public.lets_weeks set coming_count = greatest(coming_count + v_by, 0) where id = coalesce(new.week_id, old.week_id);
  end if;
  return null;
end;
$$;
create trigger lets_answers_count
  after insert or update of coming or delete on public.lets_answers
  for each row execute function public.lets_answers_count();

create function public.lets_polls_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_options text[];
begin
  perform pg_advisory_xact_lock(hashtextextended('lets_polls:' || new.week_id::text, 0));
  if (select count(*) from public.lets_polls p where p.week_id = new.week_id) >= 20
     or (select count(*) from public.lets_polls p where p.week_id = new.week_id and p.created_by = new.created_by) >= 3 then
    raise exception 'lets_poll_limit' using errcode = '54000';
  end if;
  new.question := regexp_replace(btrim(coalesce(new.question, '')), '\s+', ' ', 'g');
  select array_agg(o.words order by o.n) into v_options
    from (select regexp_replace(btrim(u.words), '\s+', ' ', 'g') as words, u.n from unnest(new.options) with ordinality u(words, n)) o
   where o.words <> '';
  if v_options is null or cardinality(v_options) < 2
     or exists (select 1 from unnest(v_options) x where char_length(x) > 60 or x ~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')
     or (select count(distinct lower(x)) from unnest(v_options) x) <> cardinality(v_options) then
    raise exception 'a poll needs 2 to 6 different answers of up to 60 characters' using errcode = '23514';
  end if;
  new.options := v_options;
  new.tally := array_fill(0, array[cardinality(v_options)]);
  new.author_name := public.first_name_of(new.created_by);
  return new;
end;
$$;
create trigger lets_polls_before_insert
  before insert on public.lets_polls
  for each row execute function public.lets_polls_before_insert();

create function public.lets_poll_votes_count()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op <> 'INSERT' then
    update public.lets_polls set tally[old.choice] = greatest(tally[old.choice] - 1, 0) where id = old.poll_id;
  end if;
  if tg_op <> 'DELETE' then
    update public.lets_polls set tally[new.choice] = tally[new.choice] + 1 where id = new.poll_id;
  end if;
  return null;
end;
$$;
create trigger lets_poll_votes_count
  after insert or update of choice or delete on public.lets_poll_votes
  for each row execute function public.lets_poll_votes_count();

-- ── 5. who is coming, and who isn't ───────────────────────────────────

create function public.lets_people(p_week uuid, p_coming boolean default true, p_offset integer default 0)
returns table (id uuid, display_name text, avatar_url text, handle text)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id, coalesce(nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''), 'Citizen'), p.avatar_url, p.handle
    from public.lets_answers n
    join public.lets_weeks w on w.id = n.week_id
    join public.lets_activities a on a.id = w.activity_id and a.status = 'open'
    join public.profiles p on p.id = n.user_id
   where (select auth.uid()) is not null
     and n.week_id = p_week
     and n.coming = coalesce(p_coming, true)
     and p.discoverable is true
     and p.deleted_at is null
     and not exists (
       select 1 from public.user_blocks b
        where (b.blocker_id = (select auth.uid()) and b.blocked_id = p.id)
           or (b.blocker_id = p.id and b.blocked_id = (select auth.uid())))
   order by n.answered_at, p.id
   limit 20
  offset greatest(coalesce(p_offset, 0), 0);
$$;
comment on function public.lets_people(uuid, boolean, integer) is
  'Discoverable people who said they are coming to (or not coming to) one Let''s room: id, first name, picture, handle. Signed-in callers only, never across a block, 20 at a time.';

revoke all on function public.lets_setting(text, text), public.lets_open_week(), public.first_name_of(uuid), public.lets_activities_before_write(),
  public.lets_activities_open_room(), public.lets_answers_count(), public.lets_polls_before_insert(), public.lets_poll_votes_count(),
  public.lets_people(uuid, boolean, integer) from public, anon, authenticated;
grant execute on function public.lets_setting(text, text), public.lets_open_week(), public.first_name_of(uuid) to service_role;
grant execute on function public.lets_people(uuid, boolean, integer) to authenticated, service_role;

-- ── 6. comments in a room ─────────────────────────────────────────────

alter table public.content_comments drop constraint content_comments_target_type_check;
alter table public.content_comments add constraint content_comments_target_type_check
  check (target_type in ('news_post', 'event_bring', 'event_update', 'lets_week'));

-- The live policies (229), each with one more kind.
alter policy content_comments_select on public.content_comments using (
  case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id)
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id and b.deleted_at is null)
    when 'lets_week' then exists (select 1 from public.lets_weeks w where w.id = content_comments.target_id)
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
    else false
  end);

alter policy content_comments_delete on public.content_comments using (
  user_id = (select auth.uid())
  or (select public.is_admin())
  or case target_type
    when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id and public.owns_contributor(n.contributor_id))
    when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and public.owns_listing(e.created_by, e.contributor_id))
    when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id
      and (public.owns_listing(b.author_id, b.contributor_id) or public.is_active_team_member(b.contributor_id, array['editor'])))
    when 'lets_week' then exists (select 1 from public.lets_weeks w join public.lets_activities a on a.id = w.activity_id
      where w.id = content_comments.target_id and a.created_by = (select auth.uid()))
    else false
  end);

-- The live function (229) with one change: a room is a conversation, so it takes 60 comments an hour where the others take 20.
create or replace function public.content_comments_before_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
declare
  v_whole boolean := false;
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
    select exists (select 1 from public.broadcast_messages b where b.id = new.target_id and public.owns_contributor(b.contributor_id)) into v_whole;
  end if;
  -- The organisation answers under its own name, a person under their first name.
  if v_whole then
    select nullif(btrim(left(btrim(c.full_name), 40)), '') into new.author_name
      from public.broadcast_messages b join public.contributors c on c.id = b.contributor_id where b.id = new.target_id;
  else
    select nullif(btrim(left(split_part(btrim(p.full_name), ' ', 1), 40)), '') into new.author_name
      from public.profiles p where p.id = new.user_id;
  end if;
  new.author_name := coalesce(new.author_name, 'Someone');
  return new;
end;
$$;

create trigger lets_weeks_purge_engagement
  after delete on public.lets_weeks
  for each row execute function public.content_engagement_purge('lets_week');

-- New comments and polls reach an open room at once. Realtime asks the same row policies.
alter publication supabase_realtime add table public.content_comments, public.lets_polls;

-- ── 7. two kinds of report ────────────────────────────────────────────

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'event', 'user', 'place', 'comment', 'conversation', 'moment', 'place_post', 'event_update', 'lets_activity', 'lets_poll'
]::text[]));

-- ── 8. Connect's own activities ───────────────────────────────────────
-- The first eight are the words events already carry (migration 202). Change, close or add to them here in the table, not in code.

insert into public.lets_activities (slug, source, position, words, line, icon, category, steps) values
  ('pray',       'connect', 10, 'go out and pray',      'Stop, gather and pray together.',             'HeartHandshake', 'worship-prayer',
    array['Pick one street, school or family to pray for.', 'Read a psalm to start. A sentence each is enough.', 'Before you go, ask who needs something this week.']),
  ('social',     'connect', 20, 'socialise',            'Games, a braai or a picnic. No agenda.',      'Users',          'social-gatherings',
    array['Bring something to share, and one game.', 'Look out for whoever came alone.', 'Say when it ends, so it is easy to say yes.']),
  ('soup-drive', 'connect', 30, 'do a soup drive',      'A warm meal for whoever needs one.',          'Soup',           'community-upliftment',
    array['Split it up: pots, bread, cups and transport.', 'Ask a shelter or church where it helps most.', 'Sit and talk. The soup is half of it.']),
  ('run',        'connect', 40, 'run',                  'Move together, at any pace.',                 'Footprints',     'sport-recreation',
    array['Choose a loop with parking and water.', 'Pray first, then pair people up.', 'Wait for the last one in.']),
  ('evangelise', 'connect', 50, 'evangelise',           'Share your faith, kindly, in twos.',          'Megaphone',      'outreach-missions',
    array['Pray first, then go out in twos.', 'Start with a question, and listen more than you talk.', 'Know a church nearby you can invite people to.']),
  ('coffee',     'connect', 60, 'have coffee',          'A table, a cup and somebody new.',            'Coffee',         'social-gatherings',
    array['Pick a place with a big table.', 'Be there first, so nobody waits alone.', 'Ask everyone the same easy question to start.']),
  ('outreach',   'connect', 70, 'do an outreach',       'Go where people are, and help.',              'HandHeart',      'outreach-missions',
    array['Ask the people there what would really help.', 'Go with somebody who already serves there.', 'Go back. The second visit says the most.']),
  ('worship',    'connect', 80, 'worship',              'Sing together, indoors or out.',              'Music',          'worship-prayer',
    array['Three or four songs everybody knows is plenty.', 'Share the words on a phone.', 'Outside, keep the sound kind to the neighbours.']),
  ('flashmob',   'connect', 90, 'flash mob',            'A short surprise that makes people smile.',   'Flame',          'arts-culture',
    array['Learn one song or routine, and practise it twice.', 'Ask the venue first.', 'Keep it under five minutes, then greet people.']),
  ('clean-up',   'connect', 100, 'clean up',            'Leave a spot better than it was.',            'Sparkles',       'community-upliftment',
    array['Choose one small spot: a park, a stream, a corner.', 'Bring gloves, bags and water.', 'Find out beforehand where the bags can go.']),
  ('visit',      'connect', 110, 'visit somebody',      'An hour with someone who is often alone.',    'House',          'care-recovery',
    array['Phone first, and ask what time suits them.', 'Go in twos. Bring something small to eat.', 'Listen. You do not have to fix anything.']),
  ('encourage',  'connect', 120, 'encourage somebody',  'A note, a call or a card that says I see you.', 'Mail',         'social-gatherings',
    array['Think of three names, and start with the quiet one.', 'Say one true thing you value about them.', 'Do it today, before it slips away.']);

-- ── 9. a gathering belongs to an activity ─────────────────────────────

alter table public.events drop constraint events_lets_starter_known;
alter table public.events add constraint events_lets_starter_known
  foreign key (lets_starter) references public.lets_activities (slug) on update cascade;
comment on column public.events.lets_starter is
  'The Let''s activity (lets_activities.slug, mig 231) this gathering belongs to. Null is an ordinary event and counts toward app_settings.community_event_rate_limit; a set one counts toward the separate Let''s cap (migration 202). Non-admins cannot change the marker or the category afterwards.';

-- ── 10. the first week, and every week after ──────────────────────────

select public.lets_open_week();
select cron.schedule('lets-open-week', '7 * * * *', 'select public.lets_open_week()');

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- select cron.unschedule('lets-open-week');
-- alter table public.events drop constraint events_lets_starter_known;
-- -- first set lets_starter to null, or to one of the eight words of migration 202, where it is another; then add migration 202's check again
-- alter publication supabase_realtime drop table public.content_comments, public.lets_polls;
-- delete from public.content_comments where target_type = 'lets_week';
-- delete from public.reports where target_type in ('lets_activity', 'lets_poll');
-- drop table public.lets_poll_votes, public.lets_polls, public.lets_answers, public.lets_weeks, public.lets_activities cascade;
-- drop function if exists public.lets_people(uuid, boolean, integer), public.lets_open_week(), public.lets_setting(text, text), public.first_name_of(uuid),
--   public.lets_activities_before_write(), public.lets_activities_open_room(), public.lets_answers_count(), public.lets_polls_before_insert(), public.lets_poll_votes_count();
-- delete from public.app_settings where key = 'lets_rooms';
-- -- content_comments, reports: the checks of migrations 226; its three policies and content_comments_before_insert(): migration 229
-- commit;
