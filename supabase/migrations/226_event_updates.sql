-- ════════════════════════════════════════════════════════════════════
--  226_event_updates
--
--  APPLIED to production 2026-12-24, on the founder's yes in chat. The probe (docs/audit/probes/226_event_updates.probe.sql)
--  passed 16 of 16 there, and the security advisor showed 0 ERROR and nothing new. Builds on 214 (reactions and comments), 223
--  (the report kinds) and 225 (tap counts).
--
--  Founder, 2026-12-24: an event's Updates stand in the map's pull-up right after "What to bring" and first in the Socials
--  section of the event's page, and open into posts that people read, react to, comment on and share.
--
--  ONE LIST. Connect had two: event_updates ("Post an update": it stayed on the page and told nobody) and broadcast_messages
--  ("Announce": it told people and left the page after a day). An update is now a row of broadcast_messages with entity_type
--  'event': the daily numbers, Vision, muted sources and the notification already read that table. event_updates keeps the
--  automatic notes about a changed time or place, and nothing else is written to it.
--
--  WHAT THIS ADDS
--    broadcast_messages       up to 1000 characters, one optional photo with a description, and comments on or off
--    reactions and comments   a third kind of target beside news_post and event_bring: event_update (broadcast_messages.id)
--    map_bubbles              knows which update it came from, so a removed update also leaves the map
--    reports, listing_taps    one new kind each: event_update, updates (the strip was opened)
--    the numbers              an event's comments count (the portal) also counts these comments and those under "What to bring";
--                             Vision's reactions on a broadcast also count these reactions
--
--  SECURITY (RLS is the only isolation wall):
--    * An update is read by whoever may read its event (or place): that listing's own RLS decides. A removed one is read only by
--      those who look after the listing.
--    * It is written by the listing's owner, an active editor of that owner's team, or an admin, always in the owner's name.
--      Column rights: the audience size, the dates and the id are never sent by a client.
--    * After posting, only two things change: comments_open, and deleted_at once (a removed update never comes back).
--    * The photo sits in the writer's OWN folder of the profile-media bucket.
--    * A comment needs comments_open. It is deleted by its author, those who look after the event, or an admin.
--    * An update that is removed takes its reactions, comments and map bubble with it. A deleted event takes its updates.
--    * Text: no control (other than line breaks) or bidi-override characters, trimmed; the app renders it as plain text.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. an update: longer, with a photo, comments on or off ────────────

alter table public.broadcast_messages
  add column if not exists image_url text,
  add column if not exists image_alt text,
  add column if not exists comments_open boolean not null default true;

alter table public.broadcast_messages drop constraint if exists broadcast_messages_body_check;
alter table public.broadcast_messages add constraint broadcast_messages_body_check check (
  char_length(body) between 1 and 1000
  and body !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]');

alter table public.broadcast_messages drop constraint if exists broadcast_messages_image_ok;
alter table public.broadcast_messages add constraint broadcast_messages_image_ok check (image_url is null or (
  char_length(image_url) <= 500
  and image_url !~ '\.\.'
  and image_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/[0-9a-f-]{36}/[A-Za-z0-9/._-]+$'));

alter table public.broadcast_messages drop constraint if exists broadcast_messages_alt_ok;
alter table public.broadcast_messages add constraint broadcast_messages_alt_ok check (
  (image_url is null) = (image_alt is null)
  and (image_alt is null or (char_length(image_alt) between 1 and 300 and image_alt !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')));

comment on table public.broadcast_messages is
  'What a Contributor tells the people of an event or a place. For an event these are its Updates (mig 226): read with the event, reacted to and commented on (content_reactions, content_comments, target_type event_update).';

revoke all on table public.broadcast_messages from public, anon, authenticated;
grant select (id, contributor_id, entity_type, entity_id, body, image_url, image_alt, comments_open, created_at, deleted_at)
  on table public.broadcast_messages to anon, authenticated;
grant insert (contributor_id, entity_type, entity_id, body, image_url, image_alt) on table public.broadcast_messages to authenticated;
grant update (comments_open, deleted_at) on table public.broadcast_messages to authenticated;
grant all on table public.broadcast_messages to service_role;

drop policy if exists broadcasts_select on public.broadcast_messages;
drop policy if exists broadcasts_select_guest on public.broadcast_messages;
create policy broadcasts_select_guest on public.broadcast_messages
  for select to anon
  using (
    deleted_at is null
    and case entity_type
      when 'event' then exists (select 1 from public.events e where e.id = broadcast_messages.entity_id)
      when 'place' then exists (select 1 from public.places p where p.id = broadcast_messages.entity_id)
      else false
    end
  );

drop policy if exists broadcasts_select_member on public.broadcast_messages;
create policy broadcasts_select_member on public.broadcast_messages
  for select to authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or public.is_active_team_member(contributor_id, array['editor'])
    or (
      deleted_at is null
      and case entity_type
        when 'event' then exists (select 1 from public.events e where e.id = broadcast_messages.entity_id)
        when 'place' then exists (select 1 from public.places p where p.id = broadcast_messages.entity_id)
        else false
      end
    )
  );

drop policy if exists broadcasts_insert on public.broadcast_messages;
create policy broadcasts_insert on public.broadcast_messages
  for insert to authenticated
  with check (
    (
      contributor_id = (select auth.uid())
      or (select public.is_admin())
      or public.is_active_team_member(contributor_id, array['editor'])
    )
    and case entity_type
      when 'event' then exists (select 1 from public.events e where e.id = broadcast_messages.entity_id and e.created_by = broadcast_messages.contributor_id)
      when 'place' then exists (select 1 from public.places p where p.id = broadcast_messages.entity_id and p.created_by = broadcast_messages.contributor_id)
      else false
    end
    and (image_url is null or split_part(split_part(image_url, '/profile-media/', 2), '/', 1) = (select auth.uid())::text)
  );

-- A removed update is out of reach of this policy, so nobody brings one back.
drop policy if exists broadcasts_soft_delete on public.broadcast_messages;
drop policy if exists broadcasts_update on public.broadcast_messages;
create policy broadcasts_update on public.broadcast_messages
  for update to authenticated
  using (
    deleted_at is null
    and (
      contributor_id = (select auth.uid())
      or (select public.is_admin())
      or public.is_active_team_member(contributor_id, array['editor'])
    )
  )
  with check (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or public.is_active_team_member(contributor_id, array['editor'])
  );

create or replace function public.broadcast_messages_clean()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.body      := regexp_replace(coalesce(new.body, ''), '^\s+|\s+$', '', 'g');
  new.image_url := nullif(btrim(new.image_url), '');
  new.image_alt := nullif(btrim(new.image_alt), '');
  return new;
end;
$$;
revoke all on function public.broadcast_messages_clean() from public, anon, authenticated;

drop trigger if exists broadcast_messages_clean on public.broadcast_messages;
create trigger broadcast_messages_clean
  before insert on public.broadcast_messages
  for each row execute function public.broadcast_messages_clean();

-- What a team editor writes in the owner's name is logged, as it is for events, places and posts (migration 193).
drop trigger if exists trg_log_team_editor_broadcasts on public.broadcast_messages;
create trigger trg_log_team_editor_broadcasts
  after insert or update on public.broadcast_messages
  for each row execute function public.log_team_editor_write();

-- ── 2. its bubble on the map leaves with it ───────────────────────────

alter table public.map_bubbles
  add column if not exists broadcast_id uuid references public.broadcast_messages(id) on delete cascade;
create index if not exists map_bubbles_broadcast_idx on public.map_bubbles (broadcast_id) where broadcast_id is not null;

create or replace function public.tg_bubble_from_broadcast()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.entity_type = 'event' and exists (
    select 1 from public.events e
    where e.id = new.entity_id
      and e.visibility = 'public'
      and e.status in ('published', 'cancelled')
  ) then
    insert into public.map_bubbles (event_id, body, source, broadcast_id)
    values (new.entity_id, left(new.body, 160), 'broadcast', new.id);
  end if;
  return new;
end;
$$;

-- ── 3. reactions and comments on an update ────────────────────────────

alter table public.content_reactions drop constraint if exists content_reactions_target_type_check;
alter table public.content_reactions add constraint content_reactions_target_type_check
  check (target_type in ('news_post', 'event_bring', 'event_update'));
alter table public.content_reaction_counts drop constraint if exists content_reaction_counts_target_type_check;
alter table public.content_reaction_counts add constraint content_reaction_counts_target_type_check
  check (target_type in ('news_post', 'event_bring', 'event_update'));
alter table public.content_comments drop constraint if exists content_comments_target_type_check;
alter table public.content_comments add constraint content_comments_target_type_check
  check (target_type in ('news_post', 'event_bring', 'event_update'));

-- The policies of migration 214, each with one more kind.
drop policy if exists content_reactions_insert on public.content_reactions;
create policy content_reactions_insert on public.content_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and case content_reactions.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_reactions.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_reactions.target_id and cardinality(e.bring_items) > 0)
      when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_reactions.target_id and b.entity_type = 'event' and b.deleted_at is null)
      else false
    end
  );

drop policy if exists content_reaction_counts_select on public.content_reaction_counts;
create policy content_reaction_counts_select on public.content_reaction_counts
  for select to anon, authenticated
  using (
    case content_reaction_counts.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_reaction_counts.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_reaction_counts.target_id)
      when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_reaction_counts.target_id and b.deleted_at is null)
      else false
    end
  );

drop policy if exists content_comments_select on public.content_comments;
create policy content_comments_select on public.content_comments
  for select to anon, authenticated
  using (
    case content_comments.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id)
      when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id and b.deleted_at is null)
      else false
    end
  );

drop policy if exists content_comments_insert on public.content_comments;
create policy content_comments_insert on public.content_comments
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
    and case content_comments.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and cardinality(e.bring_items) > 0)
      when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id and b.entity_type = 'event' and b.deleted_at is null and b.comments_open)
      else false
    end
  );

drop policy if exists content_comments_delete on public.content_comments;
create policy content_comments_delete on public.content_comments
  for delete to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.is_admin())
    or case content_comments.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id and n.contributor_id = (select auth.uid()))
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id and e.created_by = (select auth.uid()))
      when 'event_update' then exists (select 1 from public.broadcast_messages b where b.id = content_comments.target_id
        and (b.contributor_id = (select auth.uid()) or public.is_active_team_member(b.contributor_id, array['editor'])))
      else false
    end
  );

-- As migration 214, with one more rule: the organiser answers under their own update in the organisation's whole name, because
-- the first word of an organisation's name is not a name.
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
       where c.user_id = new.user_id and c.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'comment_rate_limited' using errcode = '54000';
  end if;
  if new.target_type = 'event_update' then
    select exists (select 1 from public.broadcast_messages b where b.id = new.target_id and b.contributor_id = new.user_id) into v_whole;
  end if;
  select coalesce(nullif(btrim(left(case when v_whole then btrim(p.full_name) else split_part(btrim(p.full_name), ' ', 1) end, 40)), ''), 'Someone')
    into new.author_name
    from public.profiles p
   where p.id = new.user_id;
  new.author_name := coalesce(new.author_name, 'Someone');
  return new;
end;
$$;

-- ── 4. what leaves with an update, and with an event ──────────────────

create or replace function public.broadcast_messages_retire()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.content_comments where target_type = 'event_update' and target_id = old.id;
  delete from public.content_reactions where target_type = 'event_update' and target_id = old.id;
  delete from public.content_reaction_counts where target_type = 'event_update' and target_id = old.id;
  delete from public.map_bubbles where broadcast_id = old.id;
  return null;
end;
$$;
revoke all on function public.broadcast_messages_retire() from public, anon, authenticated;

drop trigger if exists broadcast_messages_removed on public.broadcast_messages;
create trigger broadcast_messages_removed
  after update of deleted_at on public.broadcast_messages
  for each row when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.broadcast_messages_retire();
drop trigger if exists broadcast_messages_deleted on public.broadcast_messages;
create trigger broadcast_messages_deleted
  after delete on public.broadcast_messages
  for each row execute function public.broadcast_messages_retire();

create or replace function public.events_delete_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.broadcast_messages where entity_type = 'event' and entity_id = old.id;
  return null;
end;
$$;
revoke all on function public.events_delete_updates() from public, anon, authenticated;

drop trigger if exists events_delete_updates on public.events;
create trigger events_delete_updates
  after delete on public.events
  for each row execute function public.events_delete_updates();

-- ── 5. one report kind, one kind of tap ───────────────────────────────

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'event', 'user', 'place', 'comment', 'conversation', 'moment', 'place_post', 'event_update'
]::text[]));

alter table public.listing_taps drop constraint listing_taps_kind_check;
alter table public.listing_taps add constraint listing_taps_kind_check check (kind in ('open', 'directions', 'website', 'email', 'social', 'updates'));

-- ── 6. the numbers ────────────────────────────────────────────────────
-- Each function is the live one (read 2026-12-24) with one part changed; the grants are the live ones, stated again.

-- Migration 116: the comments of an event now count the ones people can write today.
CREATE OR REPLACE FUNCTION public.aggregate_contributor_analytics_daily(
  p_target_date date DEFAULT (CURRENT_DATE - INTERVAL '1 day')::date
)
RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows_written integer := 0;
BEGIN
  -- ── Per-event metrics ──────────────────────────────────────
  -- views (event_views)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'views',
    COUNT(v.id)::bigint
  FROM events e
  LEFT JOIN event_views v
    ON v.event_id = e.id
   AND v.viewed_at >= p_target_date
   AND v.viewed_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  HAVING COUNT(v.id) > 0
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();
  GET DIAGNOSTICS v_rows_written = ROW_COUNT;

  -- rsvps (attending) per event
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'rsvps',
    COUNT(r.id)::bigint
  FROM events e
  JOIN rsvps r
    ON r.event_id = e.id
   AND r.status = 'attending'
   AND r.created_at >= p_target_date
   AND r.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- cancellations per event (un-RSVPs — source: rsvp_cancellations)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'cancellations',
    COUNT(rc.id)::bigint
  FROM events e
  JOIN rsvp_cancellations rc
    ON rc.event_id = e.id
   AND rc.cancelled_at >= p_target_date
   AND rc.cancelled_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- shares per event (source: shares)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'shares',
    COUNT(s.id)::bigint
  FROM events e
  JOIN shares s
    ON s.entity_type = 'event'
   AND s.entity_id = e.id
   AND s.created_at >= p_target_date
   AND s.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- joins (consider_joins — public-safe social signal per A19)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'joins',
    COUNT(cj.id)::bigint
  FROM events e
  JOIN rsvps r          ON r.event_id = e.id
  JOIN consider_joins cj ON cj.rsvp_id = r.id
   AND cj.created_at >= p_target_date
   AND cj.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- comments per event (226: also under "What to bring" and under its updates)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'comments',
    COUNT(c.id)::bigint
  FROM events e
  JOIN (
    SELECT o.id, o.event_id, o.created_at FROM comments o
    UNION ALL
    SELECT o.id, o.target_id, o.created_at FROM content_comments o WHERE o.target_type = 'event_bring'
    UNION ALL
    SELECT o.id, b.entity_id, o.created_at FROM content_comments o
      JOIN broadcast_messages b ON b.id = o.target_id AND b.entity_type = 'event'
     WHERE o.target_type = 'event_update'
  ) c
    ON c.event_id = e.id
   AND c.created_at >= p_target_date
   AND c.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- convinces per event
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'convinces',
    COUNT(cv.id)::bigint
  FROM events e
  JOIN convinces cv
    ON cv.event_id = e.id
   AND cv.created_at >= p_target_date
   AND cv.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- reports targeting events
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    e.created_by, 'event', e.id, p_target_date, 'reports',
    COUNT(rp.id)::bigint
  FROM events e
  JOIN reports rp
    ON rp.target_type = 'event'
   AND rp.target_id = e.id
   AND rp.created_at >= p_target_date
   AND rp.created_at <  p_target_date + INTERVAL '1 day'
  WHERE e.created_by IS NOT NULL
  GROUP BY e.created_by, e.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- broadcasts per event
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    bm.contributor_id, 'event', bm.entity_id, p_target_date, 'broadcasts',
    COUNT(bm.id)::bigint
  FROM broadcast_messages bm
  WHERE bm.entity_type = 'event'
    AND bm.deleted_at IS NULL
    AND bm.created_at >= p_target_date
    AND bm.created_at <  p_target_date + INTERVAL '1 day'
  GROUP BY bm.contributor_id, bm.entity_id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- ── Per-place metrics ──────────────────────────────────────
  -- follows (place_follows — public-safe)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    p.created_by, 'place', p.id, p_target_date, 'follows',
    COUNT(pf.id)::bigint
  FROM places p
  JOIN place_follows pf
    ON pf.place_id = p.id
   AND pf.created_at >= p_target_date
   AND pf.created_at <  p_target_date + INTERVAL '1 day'
  WHERE p.created_by IS NOT NULL
  GROUP BY p.created_by, p.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- shares per place (source: shares)
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    p.created_by, 'place', p.id, p_target_date, 'shares',
    COUNT(s.id)::bigint
  FROM places p
  JOIN shares s
    ON s.entity_type = 'place'
   AND s.entity_id = p.id
   AND s.created_at >= p_target_date
   AND s.created_at <  p_target_date + INTERVAL '1 day'
  WHERE p.created_by IS NOT NULL
  GROUP BY p.created_by, p.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- reports targeting places
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    p.created_by, 'place', p.id, p_target_date, 'reports',
    COUNT(rp.id)::bigint
  FROM places p
  JOIN reports rp
    ON rp.target_type = 'place'
   AND rp.target_id = p.id
   AND rp.created_at >= p_target_date
   AND rp.created_at <  p_target_date + INTERVAL '1 day'
  WHERE p.created_by IS NOT NULL
  GROUP BY p.created_by, p.id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- broadcasts per place
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    bm.contributor_id, 'place', bm.entity_id, p_target_date, 'broadcasts',
    COUNT(bm.id)::bigint
  FROM broadcast_messages bm
  WHERE bm.entity_type = 'place'
    AND bm.deleted_at IS NULL
    AND bm.created_at >= p_target_date
    AND bm.created_at <  p_target_date + INTERVAL '1 day'
  GROUP BY bm.contributor_id, bm.entity_id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- ── Contributor-level rollup metrics ───────────────────────
  -- follows on contributor profile itself
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    f.followee_id, 'contributor', NULL, p_target_date, 'follows',
    COUNT(*)::bigint
  FROM follows f
  WHERE f.created_at >= p_target_date
    AND f.created_at <  p_target_date + INTERVAL '1 day'
  GROUP BY f.followee_id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- shares of the contributor profile itself
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    s.entity_id, 'contributor', NULL, p_target_date, 'shares',
    COUNT(*)::bigint
  FROM shares s
  WHERE s.entity_type = 'contributor'
    AND s.created_at >= p_target_date
    AND s.created_at <  p_target_date + INTERVAL '1 day'
  GROUP BY s.entity_id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  -- reports targeting contributor profile (target_type='user')
  INSERT INTO contributor_analytics
    (contributor_id, entity_type, entity_id, date, metric, value)
  SELECT
    rp.target_id, 'contributor', NULL, p_target_date, 'reports',
    COUNT(*)::bigint
  FROM reports rp
  WHERE rp.target_type = 'user'
    AND rp.created_at >= p_target_date
    AND rp.created_at <  p_target_date + INTERVAL '1 day'
  GROUP BY rp.target_id
  ON CONFLICT (contributor_id, entity_type, entity_id, date, metric)
    DO UPDATE SET value = EXCLUDED.value, updated_at = now();

  RETURN v_rows_written;
END;
$$;

revoke all on function public.aggregate_contributor_analytics_daily(date) from public, anon, authenticated;
grant execute on function public.aggregate_contributor_analytics_daily(date) to service_role;

-- Migration 150: reactions on an update count beside the older anonymous ones.
create or replace function vision.broadcast_effectiveness(
  p_org_id        uuid,
  p_lookback_days integer default 90
) returns table (
  broadcasts_sent   integer,
  audience_total    bigint,
  rsvps_within_48h  bigint,
  follows_within_48h bigint,
  reactions_total   bigint,
  conversion_pct    numeric
)
language plpgsql stable security definer
set search_path = vision, public, pg_catalog
as $$
declare
  v_cc uuid;
begin
  if not (vision.is_org_member(p_org_id) or vision.is_platform_admin()) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  select o.connect_contributor_id into v_cc
  from vision.organisations o
  where o.id = p_org_id;

  if v_cc is null then
    return;
  end if;

  return query
  with base as (
    select
      count(*)::integer                                as sent,
      coalesce(sum(b.audience_size_at_post), 0)::bigint as aud,
      coalesce(sum(r48.cnt), 0)::bigint                 as rsvps,
      coalesce(sum(f48.cnt), 0)::bigint                 as fols,
      coalesce(sum(rx.cnt), 0)::bigint                  as reacts
    from public.broadcast_messages b
    left join lateral (
      select count(*) as cnt
      from public.rsvps r
      join public.events e on e.id = r.event_id
      where e.created_by = v_cc
        and r.created_at >= b.created_at
        and r.created_at <  b.created_at + interval '48 hours'
    ) r48 on true
    left join lateral (
      select count(*) as cnt
      from public.follows f
      where f.followee_id = v_cc
        and f.created_at >= b.created_at
        and f.created_at <  b.created_at + interval '48 hours'
    ) f48 on true
    left join lateral (
      select coalesce((select sum(br.count) from public.broadcast_reactions br where br.broadcast_id = b.id), 0)
           + coalesce((select sum(c.count) from public.content_reaction_counts c where c.target_type = 'event_update' and c.target_id = b.id), 0) as cnt
    ) rx on true
    where b.contributor_id = v_cc
      and b.deleted_at is null
      and b.created_at >= now() - make_interval(days => p_lookback_days)
  )
  select
    base.sent, base.aud, base.rsvps, base.fols, base.reacts,
    case when base.aud = 0 then null
         else round((base.rsvps + base.fols)::numeric / base.aud * 100, 1) end
  from base;
end;
$$;
revoke all on function vision.broadcast_effectiveness(uuid, integer) from public, anon;
grant execute on function vision.broadcast_effectiveness(uuid, integer) to authenticated, service_role;

commit;

-- ── To undo ───────────────────────────────────────────────────────────
-- Remove the rows of the new kinds first (content_reactions, content_reaction_counts, content_comments, reports: 'event_update';
-- listing_taps: 'updates'), then:
-- drop trigger if exists events_delete_updates on public.events;
-- drop function if exists public.events_delete_updates();
-- drop trigger if exists broadcast_messages_removed on public.broadcast_messages;
-- drop trigger if exists broadcast_messages_deleted on public.broadcast_messages;
-- drop trigger if exists broadcast_messages_clean on public.broadcast_messages;
-- drop trigger if exists trg_log_team_editor_broadcasts on public.broadcast_messages;
-- drop function if exists public.broadcast_messages_retire(), public.broadcast_messages_clean();
-- alter table public.map_bubbles drop column if exists broadcast_id;
-- (restate tg_bubble_from_broadcast: migration 129; content_comments_before_insert and the content_* policies: 214;
--  reports_target_type_check: 223; listing_taps_kind_check: 225; the two counting functions: 116 and 150. Keep the new
--  policies and column rights of broadcast_messages; its three new columns can stay.)
