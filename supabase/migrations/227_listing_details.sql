-- ════════════════════════════════════════════════════════════════════
--  227_listing_details
--
--  APPLIED to production 2026-12-24, on the founder's yes in chat. The probe (docs/audit/probes/227_listing_details.probe.sql)
--  passed 16 of 16 there, and the security advisor showed 0 ERROR and nothing new. On a database without it the app shows none of
--  it: it looks for listing_detail_options first, and without it draws no field, no fact and no empty place for them.
--
--  Founder, 2026-12-24: the drawing "Connect portal, round two" ("And yes, please build this"), and "NEVER any hard coding".
--
--  WHAT THIS ADDS
--    1. listing_detail_options   what a listing can say beyond its own columns: what it costs, and what is good to know. Every
--                                choice, its words and its order is a row here, never a list in the app.
--       listing_details          what one event or one place says: its cost, a page to book on, what is good to know.
--    2. a guest limit that holds  events.max_attendees was already counted by safe_rsvp, but it counted people who only consider the
--                                event as seats taken, and a direct insert went around it. Now only people who connected take a
--                                seat, and a trigger refuses the one too many whichever way it comes.
--    3. contributor_display.titles   a Contributor's own words above the rows of their pull-ups ("Our suppers" for "Events").
--
--  SECURITY (RLS is the only isolation wall):
--    * listing_details is read by whoever may read the listing itself: the policy asks events and places, so their own policies
--      decide, and a private or draft event's details stay private with it. It is written by the listing's owner, an active editor
--      of that Contributor or an admin. A row belongs to one listing for good: only the four details can be updated.
--    * A trigger refuses a choice that is not offered, and a booking address that is not https.
--    * listing_detail_options is public to read, changed by a migration or service_role only.
--    * The guest-limit trigger answers with one word and never says who or how many. It locks the event row, as safe_rsvp does, so
--      two people cannot take the last seat together.
--    * titles are plain text of at most 30 characters, drawn as text; a key the group does not offer is refused.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. what a listing says beyond its own columns ─────────────────────

create table if not exists public.listing_detail_options (
  kind  text not null check (kind in ('event', 'place')),
  part  text not null check (part in ('cost', 'know')),
  key   text not null check (key ~ '^[a-z_]{2,24}$'),
  label text not null check (char_length(label) between 2 and 30),
  sort  smallint not null,
  primary key (kind, part, key)
);
comment on table public.listing_detail_options is
  'Mig 227: the choices behind listing_details, with their words and order. part cost = what an event costs; know = what is good to know.';

insert into public.listing_detail_options (kind, part, key, label, sort) values
  ('event', 'cost', 'free', 'Free', 1), ('event', 'cost', 'paid', 'Costs money', 2), ('event', 'cost', 'gift', 'Donation', 3),
  ('event', 'know', 'parking', 'Parking', 1), ('event', 'know', 'step_free', 'Step-free', 2), ('event', 'know', 'kids', 'Kids welcome', 3),
  ('event', 'know', 'indoors', 'Indoors', 4), ('event', 'know', 'outdoors', 'Outdoors', 5), ('event', 'know', 'food', 'Food there', 6),
  ('event', 'know', 'power', 'Power backup', 7), ('event', 'know', 'quiet', 'Quiet corner', 8),
  ('place', 'know', 'parking', 'Parking', 1), ('place', 'know', 'step_free', 'Step-free', 2), ('place', 'know', 'kids', 'Kids welcome', 3),
  ('place', 'know', 'wifi', 'Wi-Fi', 4), ('place', 'know', 'toilets', 'Toilets', 5), ('place', 'know', 'food', 'Food there', 6),
  ('place', 'know', 'power', 'Power backup', 7), ('place', 'know', 'quiet', 'Quiet corner', 8)
on conflict do nothing;

create table if not exists public.listing_details (
  id          uuid primary key default gen_random_uuid(),
  event_id    uuid unique references public.events(id) on delete cascade,
  place_id    uuid unique references public.places(id) on delete cascade,
  cost        text not null default '',
  cost_words  text not null default '' check (char_length(cost_words) <= 40),
  booking_url text not null default '' check (booking_url = '' or (booking_url ~ '^https://[^[:space:]<>"]+$' and char_length(booking_url) <= 500)),
  know        text[] not null default '{}',
  updated_at  timestamptz not null default now(),
  constraint listing_details_one check (num_nonnulls(event_id, place_id) = 1)
);
comment on table public.listing_details is
  'Mig 227: what one event or place says beyond its own columns. No row = it says nothing. Choices: listing_detail_options.';

create or replace function public.check_listing_details()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_kind text := case when new.event_id is not null then 'event' else 'place' end;
begin
  if new.cost <> '' and not exists (
    select 1 from public.listing_detail_options o where o.kind = v_kind and o.part = 'cost' and o.key = new.cost
  ) then
    raise exception 'unknown choice' using errcode = 'check_violation';
  end if;
  if cardinality(new.know) <> (
    select count(*) from public.listing_detail_options o where o.kind = v_kind and o.part = 'know' and o.key = any (new.know)
  ) then
    raise exception 'unknown choice' using errcode = 'check_violation';
  end if;
  new.cost_words := btrim(regexp_replace(new.cost_words, '[[:cntrl:]]', ' ', 'g'));
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.check_listing_details() from public, anon, authenticated;
drop trigger if exists listing_details_check on public.listing_details;
create trigger listing_details_check before insert or update on public.listing_details
  for each row execute function public.check_listing_details();

alter table public.listing_detail_options enable row level security;
alter table public.listing_details enable row level security;
revoke all on table public.listing_detail_options, public.listing_details from public, anon, authenticated;
grant select on table public.listing_detail_options, public.listing_details to anon, authenticated;
grant insert (event_id, place_id, cost, cost_words, booking_url, know), update (cost, cost_words, booking_url, know), delete
  on table public.listing_details to authenticated;
grant all on table public.listing_detail_options, public.listing_details to service_role;

drop policy if exists listing_detail_options_select on public.listing_detail_options;
create policy listing_detail_options_select on public.listing_detail_options for select to anon, authenticated using (true);

drop policy if exists listing_details_select on public.listing_details;
create policy listing_details_select on public.listing_details
  for select to anon, authenticated
  using (
    exists (select 1 from public.events e where e.id = listing_details.event_id)
    or exists (select 1 from public.places p where p.id = listing_details.place_id)
  );

-- one rule for the three writes: the listing's owner, an active editor of that Contributor, or an admin
create or replace function public.may_edit_listing(_event uuid, _place uuid)
returns boolean
language sql
stable
security invoker
set search_path = ''
as $$
  select exists (
    select 1 from (
      select e.created_by as owner from public.events e where e.id = _event
      union all
      select p.created_by from public.places p where p.id = _place
    ) l
    where l.owner = (select auth.uid()) or public.is_active_team_member(l.owner, array['editor']) or (select public.is_admin())
  );
$$;
comment on function public.may_edit_listing(uuid, uuid) is
  'Mig 227: may the signed-in caller change this event or place? Its owner, an active editor of that Contributor, or an admin.';
revoke all on function public.may_edit_listing(uuid, uuid) from public, anon;
grant execute on function public.may_edit_listing(uuid, uuid) to authenticated, service_role;

drop policy if exists listing_details_insert on public.listing_details;
create policy listing_details_insert on public.listing_details
  for insert to authenticated with check (public.may_edit_listing(event_id, place_id));
drop policy if exists listing_details_update on public.listing_details;
create policy listing_details_update on public.listing_details
  for update to authenticated using (public.may_edit_listing(event_id, place_id)) with check (public.may_edit_listing(event_id, place_id));
drop policy if exists listing_details_delete on public.listing_details;
create policy listing_details_delete on public.listing_details
  for delete to authenticated using (public.may_edit_listing(event_id, place_id));

-- ── 2. a guest limit that holds ───────────────────────────────────────

create or replace function public.keep_guest_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max int;
begin
  if new.status is distinct from 'attending' then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.status = 'attending' and old.event_id = new.event_id then
    return new;
  end if;
  select e.max_attendees into v_max from public.events e where e.id = new.event_id;
  if v_max is null then
    return new;
  end if;
  perform 1 from public.events e where e.id = new.event_id for update;
  if (select count(*) from public.rsvps r where r.event_id = new.event_id and r.status = 'attending' and r.user_id <> new.user_id) >= v_max then
    raise exception 'event_full' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.keep_guest_limit() from public, anon, authenticated;
drop trigger if exists rsvps_keep_guest_limit on public.rsvps;
create trigger rsvps_keep_guest_limit before insert or update of status, event_id on public.rsvps
  for each row execute function public.keep_guest_limit();

-- safe_rsvp: migration 192's body; the one change is that only people who connected are counted, not those who consider it.
create or replace function public.safe_rsvp(p_user_id uuid, p_event_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_status text;
  v_visibility text;
  v_max int;
  v_current int;
  v_remaining int;
begin
  if auth.uid() is null or auth.uid() <> p_user_id then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select status, visibility, max_attendees
    into v_status, v_visibility, v_max
  from public.events
  where id = p_event_id
  for update;

  if not found then
    return jsonb_build_object('success', false, 'error', 'Event not found', 'status', 404);
  end if;

  if v_visibility = 'private' and not public.caller_may_read_private_event(p_event_id) then
    return jsonb_build_object('success', false, 'error', 'Event not found', 'status', 404);
  end if;

  if v_status <> 'published' then
    return jsonb_build_object('success', false, 'error',
      'Cannot RSVP to a ' || v_status || ' event', 'status', 400);
  end if;

  if v_max is not null then
    select count(*)::int into v_current
    from public.rsvps
    where event_id = p_event_id and status = 'attending';

    if v_current >= v_max then
      return jsonb_build_object('success', false, 'error', 'Event is full',
        'remaining', 0, 'status', 409);
    end if;

    v_remaining := v_max - v_current - 1;
  else
    v_remaining := null;
  end if;

  begin
    insert into public.rsvps (user_id, event_id, location_snapshot)
    values (
      p_user_id,
      p_event_id,
      (select connect_home_province from public.profiles where id = p_user_id)
    );
  exception when unique_violation then
    return jsonb_build_object('success', false, 'error',
      'Already RSVPed to this event', 'status', 409);
  end;

  return jsonb_build_object('success', true, 'remaining', v_remaining, 'status', 201);
end;
$$;
revoke all on function public.safe_rsvp(uuid, uuid) from public, anon;
grant execute on function public.safe_rsvp(uuid, uuid) to authenticated;

-- ── 3. a Contributor's own words above their rows ─────────────────────

alter table public.contributor_display add column if not exists titles jsonb not null default '{}'::jsonb;
comment on column public.contributor_display.titles is
  'Mig 227: { key: words } for the rows of this group, where the Contributor chose their own. No key = the app''s own words.';
grant insert (titles), update (titles) on table public.contributor_display to authenticated;

create or replace function public.check_contributor_display_titles()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if jsonb_typeof(new.titles) <> 'object' then
    raise exception 'titles is not a list of words' using errcode = 'check_violation';
  end if;
  if exists (
    select 1 from jsonb_each(new.titles) t
    where jsonb_typeof(t.value) <> 'string'
       or char_length(btrim(t.value #>> '{}')) not between 1 and 30
       or (t.value #>> '{}') ~ '[[:cntrl:]]'
       or not exists (select 1 from public.display_options o where o.surface = new.surface and o.part = new.part and o.key = t.key)
  ) then
    raise exception 'unknown or too long' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke all on function public.check_contributor_display_titles() from public, anon, authenticated;
drop trigger if exists contributor_display_titles_check on public.contributor_display;
create trigger contributor_display_titles_check before insert or update of titles on public.contributor_display
  for each row execute function public.check_contributor_display_titles();

-- display_for: migration 225's body, with the titles beside what shows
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
      'most', g.most, 'chosen', d.keys is not null, 'titles', coalesce(d.titles, '{}'::jsonb))) as parts
    from public.display_groups g
    left join public.contributor_display d on d.surface = g.surface and d.part = g.part and d.contributor_id = _contributor
    group by g.surface
  ) s;
$$;
revoke all on function public.display_for(uuid) from public;
grant execute on function public.display_for(uuid) to anon, authenticated, service_role;

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- drop trigger if exists rsvps_keep_guest_limit on public.rsvps;
-- drop function if exists public.keep_guest_limit();
-- -- safe_rsvp: run migration 192's body again; display_for: migration 225's
-- drop trigger if exists contributor_display_titles_check on public.contributor_display;
-- drop function if exists public.check_contributor_display_titles();
-- alter table public.contributor_display drop column if exists titles;
-- drop table if exists public.listing_details;
-- drop table if exists public.listing_detail_options;
-- drop function if exists public.check_listing_details();
-- drop function if exists public.may_edit_listing(uuid, uuid);
-- commit;
