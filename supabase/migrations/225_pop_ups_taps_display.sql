-- ════════════════════════════════════════════════════════════════════
--  225_pop_ups_taps_display
--
--  APPLIED to production 2026-12-23, on the founder's yes in chat. The probe
--  (docs/audit/probes/225_pop_ups_taps_display.probe.sql) passed 28 of 28 there, and the security advisor showed 0 ERROR (four expected new WARN: start_pop_up,
--  end_pop_up, confirm_pop_up and report_pop_up are SECURITY DEFINER and executable by authenticated on purpose, the same class
--  as decide_place_post, migration 223).
--  A database without it still runs the app: no pop-up can be switched on, taps read "Not counted yet", and every listing
--  shows every button.
--
--  Founder, 2026-12-23: Contributors who are mobile (a food truck, a coffee stand, a market stall) show where they are now,
--  unscheduled, until they switch it off, it ends by itself, or people report that they have left. And: the Contributor portal,
--  with "interactions (clicks, reactions, Considers) ... Social media click-throughs" and "select buttons".
--
--  WHAT THIS ADDS
--    contributor_pop_ups   "Catch us here": where a Contributor is right now. One at a time each, 12 hours at most.
--    pop_up_reports        who said "they have left", so one person counts once. Nobody reads it through the API.
--    listing_taps          a daily count for a listing: opened, directions, website, e-mail, a social account. A count and a day;
--                          no person, no device, no address.
--    display_groups, display_options
--                          what a listing can show and where (sections, buttons, social rows), in which order, how many at once,
--                          and what shows until its Contributor chooses: places everything, events only their gallery.
--    contributor_display   a Contributor's own choices, one row per group. No row = the defaults.
--    One notification kind: pop_up_check ("Are you still there?").
--
--  SECURITY (RLS is the only isolation wall):
--    * contributor_pop_ups has no insert, update or delete grant for anyone but service_role. Four functions change it and each
--      checks who is asking: the Contributor, an active editor of that listing or an admin (start, end, confirm), or any other
--      signed-in person (report). A stranger's end or confirm answers not_found, so it never confirms that an id exists.
--    * Everyone reads a pop-up only while it is running, not hidden by reports, and its Contributor is approved, not hidden and
--      not deleted. Its people (owner, active team, admin) also read a hidden one, so they can bring it back. An ended one is
--      read by nobody, and a daily job deletes it: where somebody stood last week is nobody's business.
--    * listing_taps is written only by count_listing_tap(), which only service_role may call (POST /api/listing-taps checks the
--      kind and rate-limits each address first). It looks the owner up itself, so a caller can never credit another listing.
--    * contributor_display: public to read (it holds nothing but which rows and buttons show); written and deleted by its owner,
--      an active editor or an admin, and a trigger refuses a key the group does not offer or more than it allows.
--      display_groups and display_options: public to read, changed by a migration or service_role only.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. where they are now ─────────────────────────────────────────────

create table if not exists public.contributor_pop_ups (
  id             uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.profiles(id) on delete cascade,
  spot           text not null default '',
  latitude       double precision not null check (latitude between -90 and 90),
  longitude      double precision not null check (longitude between -180 and 180),
  started_at     timestamptz not null default now(),
  moved_at       timestamptz not null default now(),
  ends_at        timestamptz not null,
  ended_at       timestamptz,
  asked_at       timestamptz,
  hidden_at      timestamptz,
  confirmed_at   timestamptz,
  constraint contributor_pop_ups_window check (ends_at > moved_at and ends_at <= moved_at + interval '12 hours'),
  constraint contributor_pop_ups_spot_ok check (char_length(spot) <= 120
    and spot !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')
);
create unique index if not exists contributor_pop_ups_one_running on public.contributor_pop_ups (contributor_id) where ended_at is null;
create index if not exists contributor_pop_ups_live_idx on public.contributor_pop_ups (ends_at) where ended_at is null and hidden_at is null;

comment on table public.contributor_pop_ups is
  'Catch us here (mig 225): where a mobile Contributor is right now. One running row each, 12 hours at most. Changed only by start_pop_up, end_pop_up, confirm_pop_up and report_pop_up; ended rows are deleted daily.';

alter table public.contributor_pop_ups enable row level security;
revoke all on table public.contributor_pop_ups from public, anon, authenticated;
grant select on table public.contributor_pop_ups to anon, authenticated;
grant all on table public.contributor_pop_ups to service_role;

drop policy if exists contributor_pop_ups_select_live on public.contributor_pop_ups;
create policy contributor_pop_ups_select_live on public.contributor_pop_ups
  for select to anon, authenticated
  using (
    ended_at is null and ends_at > now() and hidden_at is null
    and exists (
      select 1 from public.profiles p
      where p.id = contributor_pop_ups.contributor_id
        and p.role = 'contributor' and p.contributor_status = 'approved'
        and coalesce(p.contributor_hidden, false) = false and p.deleted_at is null
    )
  );

drop policy if exists contributor_pop_ups_select_own on public.contributor_pop_ups;
create policy contributor_pop_ups_select_own on public.contributor_pop_ups
  for select to authenticated
  using (
    ended_at is null and ends_at > now()
    and (contributor_id = (select auth.uid())
      or public.is_active_team_member(contributor_id, array['editor', 'viewer'])
      or (select public.is_admin()))
  );

create table if not exists public.pop_up_reports (
  pop_up_id   uuid not null references public.contributor_pop_ups(id) on delete cascade,
  reporter_id uuid not null references public.profiles(id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (pop_up_id, reporter_id)
);
create index if not exists pop_up_reports_reporter_idx on public.pop_up_reports (reporter_id, created_at desc);
comment on table public.pop_up_reports is
  'Mig 225: who said a pop-up has left (once each). Written by report_pop_up; no API role reads it.';
alter table public.pop_up_reports enable row level security;
revoke all on table public.pop_up_reports from public, anon, authenticated;
grant all on table public.pop_up_reports to service_role;

drop policy if exists pop_up_reports_select_admin on public.pop_up_reports;
create policy pop_up_reports_select_admin on public.pop_up_reports
  for select to authenticated using ((select public.is_admin()));

-- The kinds are the live list (migration 223) with one added.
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
  'pop_up_check'
]::text[]));

-- May this person run this Contributor's pop-up? The Contributor themselves (approved, not hidden, not deleted), an active
-- editor of the listing (is_active_team_member checks the same three), or an admin, for an approved listing.
create or replace function public.may_run_pop_up(_contributor uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.profiles p
    where p.id = _contributor and p.role = 'contributor' and p.contributor_status = 'approved'
      and coalesce(p.contributor_hidden, false) = false and p.deleted_at is null
  ) and (
    _contributor = (select auth.uid())
    or public.is_active_team_member(_contributor, array['editor'])
    or public.is_admin()
  );
$$;
revoke all on function public.may_run_pop_up(uuid) from public, anon, authenticated;

-- Switch it on, or move it: a running one keeps its row (and its reports) and takes the new spot and time.
create or replace function public.start_pop_up(_contributor uuid, _spot text, _lat double precision, _lng double precision, _ends_at timestamptz)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_spot text := btrim(regexp_replace(coalesce(_spot, ''), '\s+', ' ', 'g'));
  v_id   uuid;
begin
  if (select auth.uid()) is null then
    return jsonb_build_object('success', false, 'reason', 'not_signed_in');
  end if;
  if not public.may_run_pop_up(_contributor) then
    return jsonb_build_object('success', false, 'reason', 'not_allowed');
  end if;
  if _lat is null or _lng is null or _lat not between -90 and 90 or _lng not between -180 and 180 then
    return jsonb_build_object('success', false, 'reason', 'no_spot');
  end if;
  if _ends_at is null or _ends_at <= now() or _ends_at > now() + interval '12 hours' then
    return jsonb_build_object('success', false, 'reason', 'bad_time');
  end if;
  if char_length(v_spot) > 120 or v_spot ~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]' then
    return jsonb_build_object('success', false, 'reason', 'bad_text');
  end if;

  -- one at a time: the owner's row is the lock, so two phones cannot both start one
  perform 1 from public.profiles p where p.id = _contributor for update;
  update public.contributor_pop_ups set ended_at = ends_at
   where contributor_id = _contributor and ended_at is null and ends_at <= now();

  update public.contributor_pop_ups
     set spot = v_spot, latitude = _lat, longitude = _lng, moved_at = now(), ends_at = _ends_at,
         hidden_at = null, asked_at = null, confirmed_at = now()
   where contributor_id = _contributor and ended_at is null
   returning id into v_id;
  if v_id is null then
    insert into public.contributor_pop_ups (contributor_id, spot, latitude, longitude, ends_at)
    values (_contributor, v_spot, _lat, _lng, _ends_at)
    returning id into v_id;
  end if;
  return jsonb_build_object('success', true, 'id', v_id);
end;
$$;

-- Switch it off.
create or replace function public.end_pop_up(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select contributor_id into v_owner from public.contributor_pop_ups where id = _id and ended_at is null for update;
  if v_owner is null or not public.may_run_pop_up(v_owner) then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  update public.contributor_pop_ups set ended_at = now() where id = _id;
  return jsonb_build_object('success', true);
end;
$$;

-- "Yes, we are still here": brings a hidden one back. Only reports made after this count again, and each person counts once.
create or replace function public.confirm_pop_up(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select contributor_id into v_owner from public.contributor_pop_ups
   where id = _id and ended_at is null and ends_at > now() for update;
  if v_owner is null or not public.may_run_pop_up(v_owner) then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  update public.contributor_pop_ups set hidden_at = null, asked_at = null, confirmed_at = now() where id = _id;
  return jsonb_build_object('success', true);
end;
$$;

-- "They have left": the first person's report asks the Contributor; a second person's hides the pop-up until they answer.
create or replace function public.report_pop_up(_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_p   record;
  v_n   integer;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'reason', 'not_signed_in');
  end if;
  select id, contributor_id, confirmed_at into v_p from public.contributor_pop_ups
   where id = _id and ended_at is null and ends_at > now() and hidden_at is null for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  if v_p.contributor_id = v_uid or public.is_active_team_member(v_p.contributor_id, array['editor', 'viewer']) then
    return jsonb_build_object('success', false, 'reason', 'own');
  end if;
  if (select count(*) from public.pop_up_reports r where r.reporter_id = v_uid and r.created_at > now() - interval '24 hours') >= 10 then
    return jsonb_build_object('success', false, 'reason', 'limit');
  end if;

  insert into public.pop_up_reports (pop_up_id, reporter_id) values (_id, v_uid) on conflict do nothing;
  if not found then
    return jsonb_build_object('success', true, 'hidden', false);
  end if;

  select count(*) into v_n from public.pop_up_reports r
   where r.pop_up_id = _id and (v_p.confirmed_at is null or r.created_at > v_p.confirmed_at);
  if v_n >= 2 then
    update public.contributor_pop_ups set hidden_at = now(), asked_at = coalesce(asked_at, now()) where id = _id;
  else
    update public.contributor_pop_ups set asked_at = now() where id = _id;
  end if;

  -- one unread question at a time
  if not exists (
    select 1 from public.notifications n
    where n.user_id = v_p.contributor_id and n.type = 'pop_up_check' and n.read = false and (n.data->>'pop_up_id') = _id::text
  ) then
    insert into public.notifications (user_id, type, title, body, data)
    values (v_p.contributor_id, 'pop_up_check', 'Are you still there?',
            'Someone says you have left your spot on the map. Open your portal to answer.',
            jsonb_build_object('pop_up_id', _id));
  end if;
  return jsonb_build_object('success', true, 'hidden', v_n >= 2);
end;
$$;

revoke all on function public.start_pop_up(uuid, text, double precision, double precision, timestamptz) from public, anon;
revoke all on function public.end_pop_up(uuid) from public, anon;
revoke all on function public.confirm_pop_up(uuid) from public, anon;
revoke all on function public.report_pop_up(uuid) from public, anon;
grant execute on function public.start_pop_up(uuid, text, double precision, double precision, timestamptz) to authenticated;
grant execute on function public.end_pop_up(uuid) to authenticated;
grant execute on function public.confirm_pop_up(uuid) to authenticated;
grant execute on function public.report_pop_up(uuid) to authenticated;

-- ── 2. taps: a count and a day ────────────────────────────────────────

create table if not exists public.listing_taps (
  contributor_id uuid not null references public.profiles(id) on delete cascade,
  entity_type    text not null check (entity_type in ('contributor', 'event', 'place')),
  entity_id      uuid not null,
  kind           text not null check (kind in ('open', 'directions', 'website', 'email', 'social')),
  platform       text not null default '' check (platform ~ '^[a-z]{0,20}$' and ((kind = 'social') = (platform <> ''))),
  day            date not null,
  taps           integer not null default 0 check (taps >= 0),
  primary key (entity_type, entity_id, kind, platform, day)
);
create index if not exists listing_taps_contributor_idx on public.listing_taps (contributor_id, day);
comment on table public.listing_taps is
  'Mig 225: how often a listing was opened or one of its links was tapped, per day (South African days). No person, device or address. Written only by count_listing_tap() with the service role.';

alter table public.listing_taps enable row level security;
revoke all on table public.listing_taps from public, anon, authenticated;
grant select on table public.listing_taps to authenticated;
grant all on table public.listing_taps to service_role;

drop policy if exists listing_taps_select_team on public.listing_taps;
create policy listing_taps_select_team on public.listing_taps
  for select to authenticated
  using (
    contributor_id = (select auth.uid())
    or public.is_active_team_member(contributor_id, array['editor', 'viewer'])
    or (select public.is_admin())
  );

create or replace function public.count_listing_tap(_entity_type text, _entity_id uuid, _kind text, _platform text default '')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  if _entity_type = 'event' then
    select e.created_by into v_owner from public.events e where e.id = _entity_id;
  elsif _entity_type = 'place' then
    select pl.created_by into v_owner from public.places pl where pl.id = _entity_id;
  elsif _entity_type = 'contributor' then
    v_owner := _entity_id;
  end if;
  if v_owner is null or not exists (
    select 1 from public.profiles p where p.id = v_owner and p.role = 'contributor' and p.contributor_status = 'approved' and p.deleted_at is null
  ) then
    return false;
  end if;
  -- the platform is a free word, so made-up ones cannot pile up rows: twelve different ones a day for one listing at most
  if coalesce(_platform, '') <> '' and (
    select count(*) from public.listing_taps t
    where t.entity_type = _entity_type and t.entity_id = _entity_id and t.day = (now() at time zone 'Africa/Johannesburg')::date
      and t.platform not in ('', _platform)
  ) >= 12 then
    return false;
  end if;
  insert into public.listing_taps (contributor_id, entity_type, entity_id, kind, platform, day, taps)
  values (v_owner, _entity_type, _entity_id, _kind, coalesce(_platform, ''), (now() at time zone 'Africa/Johannesburg')::date, 1)
  on conflict (entity_type, entity_id, kind, platform, day) do update set taps = public.listing_taps.taps + 1;
  return true;
end;
$$;
revoke all on function public.count_listing_tap(text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.count_listing_tap(text, uuid, text, text) to service_role;

-- ── 3. what a Contributor shows ───────────────────────────────────────
--  What can be chosen, in which order, what a listing shows until its Contributor chooses, and how many: all rows, so a new
--  button or row is an insert, never a change in the app's code. The words for each key live in the app's strings.

create table if not exists public.display_groups (
  surface text not null check (surface in ('profile', 'pull_up', 'contributor', 'place', 'event')),
  part    text not null check (part in ('section', 'button', 'social')),
  most    smallint check (most > 0),
  primary key (surface, part)
);
create table if not exists public.display_options (
  surface    text not null,
  part       text not null,
  key        text not null check (key ~ '^[a-z][a-z_]{1,29}$'),
  sort       smallint not null default 0,
  is_default boolean not null default true,
  primary key (surface, part, key),
  foreign key (surface, part) references public.display_groups (surface, part) on delete cascade
);
create table if not exists public.contributor_display (
  contributor_id uuid not null references public.profiles(id) on delete cascade,
  surface        text not null,
  part           text not null,
  keys           text[] not null default '{}',
  updated_at     timestamptz not null default now(),
  primary key (contributor_id, surface, part),
  foreign key (surface, part) references public.display_groups (surface, part) on delete cascade
);
comment on table public.display_groups is
  'Mig 225: what can be chosen where. profile = the full page; contributor, place, event = that kind''s map pull-up; pull_up = shared by all three. most = how many at once (null = no limit).';
comment on table public.display_options is
  'Mig 225: the choices in each group, in the order they show. is_default = shown until the Contributor chooses.';
comment on table public.contributor_display is
  'Mig 225: a Contributor''s own choice for one group. No row = the defaults of display_options.';

insert into public.display_groups (surface, part, most) values
  ('profile', 'button', null), ('profile', 'social', null), ('pull_up', 'social', 2),
  ('contributor', 'section', null), ('contributor', 'button', 2),
  ('place', 'section', null), ('place', 'button', 2),
  ('event', 'section', null), ('event', 'button', 2)
on conflict do nothing;

-- Founder, 2026-12-23: "allow places to show everything by default. Allow Events only to show a gallery by default."
insert into public.display_options (surface, part, key, sort, is_default) values
  ('profile', 'button', 'message', 1, true), ('profile', 'button', 'volunteer', 2, true),
  ('profile', 'button', 'apply', 3, true), ('profile', 'button', 'share', 4, true),
  ('profile', 'social', 'youtube', 1, true), ('profile', 'social', 'instagram', 2, true),
  ('profile', 'social', 'facebook', 3, true), ('profile', 'social', 'tiktok', 4, true),
  ('pull_up', 'social', 'youtube', 1, true), ('pull_up', 'social', 'instagram', 2, true),
  ('pull_up', 'social', 'facebook', 3, true), ('pull_up', 'social', 'tiktok', 4, true),
  ('contributor', 'section', 'gallery', 1, true), ('contributor', 'section', 'events', 2, true),
  ('contributor', 'section', 'posts', 3, true), ('contributor', 'section', 'socials', 4, true),
  ('contributor', 'button', 'message', 1, true), ('contributor', 'button', 'volunteer', 2, true),
  ('contributor', 'button', 'apply', 3, true), ('contributor', 'button', 'website', 4, true),
  ('place', 'section', 'gallery', 1, true), ('place', 'section', 'events', 2, true),
  ('place', 'section', 'posts', 3, true), ('place', 'section', 'socials', 4, true),
  ('place', 'button', 'directions', 1, true), ('place', 'button', 'contact', 2, true),
  ('place', 'button', 'message', 3, true), ('place', 'button', 'volunteer', 4, true), ('place', 'button', 'website', 5, true),
  ('event', 'section', 'gallery', 1, true), ('event', 'section', 'events', 2, false),
  ('event', 'section', 'posts', 3, false), ('event', 'section', 'socials', 4, false),
  ('event', 'button', 'consider', 1, true), ('event', 'button', 'directions', 2, true),
  ('event', 'button', 'volunteer', 3, true), ('event', 'button', 'message', 4, true), ('event', 'button', 'website', 5, true)
on conflict do nothing;

-- A choice holds only keys its group offers, each once, and no more than the group allows.
create or replace function public.check_contributor_display()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_most smallint;
begin
  select g.most into v_most from public.display_groups g where g.surface = new.surface and g.part = new.part;
  if v_most is not null and cardinality(new.keys) > v_most then
    raise exception 'too many choices' using errcode = 'check_violation';
  end if;
  if cardinality(new.keys) <> (
    select count(*) from public.display_options o where o.surface = new.surface and o.part = new.part and o.key = any (new.keys)
  ) then
    raise exception 'unknown choice' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_contributor_display() from public, anon, authenticated;
drop trigger if exists contributor_display_check on public.contributor_display;
create trigger contributor_display_check before insert or update on public.contributor_display
  for each row execute function public.check_contributor_display();

-- What a listing shows, in one read: { surface: { part: { show: [keys], most, chosen } } }. Until the Contributor chooses, `show`
-- is every default in order and can hold more than `most`: the app draws the first ones that have something behind them.
create or replace function public.display_for(_contributor uuid)
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select coalesce(jsonb_object_agg(s.surface, s.parts), '{}'::jsonb) from (
    select g.surface, jsonb_object_agg(g.part, jsonb_build_object(
      'show', coalesce(to_jsonb(d.keys), (
        select jsonb_agg(o.key order by o.sort, o.key) from public.display_options o
         where o.surface = g.surface and o.part = g.part and o.is_default), '[]'::jsonb),
      'most', g.most, 'chosen', d.keys is not null)) as parts
    from public.display_groups g
    left join public.contributor_display d on d.surface = g.surface and d.part = g.part and d.contributor_id = _contributor
    group by g.surface
  ) s;
$$;
revoke all on function public.display_for(uuid) from public;
grant execute on function public.display_for(uuid) to anon, authenticated, service_role;

alter table public.display_groups enable row level security;
alter table public.display_options enable row level security;
alter table public.contributor_display enable row level security;
revoke all on table public.display_groups, public.display_options, public.contributor_display from public, anon, authenticated;
grant select on table public.display_groups, public.display_options, public.contributor_display to anon, authenticated;
grant insert (contributor_id, surface, part, keys), update (contributor_id, surface, part, keys), delete
  on table public.contributor_display to authenticated;
grant all on table public.display_groups, public.display_options, public.contributor_display to service_role;

drop policy if exists display_groups_select on public.display_groups;
create policy display_groups_select on public.display_groups for select to anon, authenticated using (true);
drop policy if exists display_options_select on public.display_options;
create policy display_options_select on public.display_options for select to anon, authenticated using (true);

drop policy if exists contributor_display_select on public.contributor_display;
create policy contributor_display_select on public.contributor_display
  for select to anon, authenticated using (true);

drop policy if exists contributor_display_insert on public.contributor_display;
create policy contributor_display_insert on public.contributor_display
  for insert to authenticated
  with check (contributor_id = (select auth.uid()) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));

drop policy if exists contributor_display_update on public.contributor_display;
create policy contributor_display_update on public.contributor_display
  for update to authenticated
  using (contributor_id = (select auth.uid()) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()))
  with check (contributor_id = (select auth.uid()) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));

drop policy if exists contributor_display_delete on public.contributor_display;
create policy contributor_display_delete on public.contributor_display
  for delete to authenticated
  using (contributor_id = (select auth.uid()) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));

-- ── 4. clean-up: an ended pop-up is unreadable at once and gone within a day ──

select cron.schedule('pop-ups-cleanup', '27 2 * * *',
  $cron$delete from public.contributor_pop_ups where coalesce(ended_at, ends_at) < now()$cron$);

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- select cron.unschedule('pop-ups-cleanup');
-- drop function if exists public.start_pop_up(uuid, text, double precision, double precision, timestamptz);
-- drop function if exists public.end_pop_up(uuid);
-- drop function if exists public.confirm_pop_up(uuid);
-- drop function if exists public.report_pop_up(uuid);
-- drop function if exists public.may_run_pop_up(uuid);
-- drop function if exists public.count_listing_tap(text, uuid, text, text);
-- drop table if exists public.pop_up_reports, public.contributor_pop_ups, public.listing_taps, public.contributor_display,
--   public.display_options, public.display_groups;
-- drop function if exists public.display_for(uuid);
-- drop function if exists public.check_contributor_display();
-- delete from public.notifications where type = 'pop_up_check';
-- (then restate notifications_type_check without the new kind: migration 223)
-- commit;
