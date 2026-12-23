-- ════════════════════════════════════════════════════════════════════
--  223_place_posts
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/223_place_posts.probe.sql and the security advisor (0 ERROR; one expected new WARN: decide_place_post is
--  SECURITY DEFINER and executable by authenticated on purpose, the same class as edit_listing_suggestion, migration 199).
--
--  Founder, 2026-12-22: "I wonder if we can allow users to post to places, for a place owner to approve."
--
--  WHAT THIS ADDS
--    place_posts          a short note, with one optional photo, that a signed-in person shares on a Place. It waits
--                         ('pending') until the place's owner approves it; only then does anybody else see it.
--    decide_place_post()  the owner, an active editor of that listing or an admin approves or declines. Declining a post that
--                         already shows takes it down; approving a declined one brings it back.
--    Two notification kinds (place_post_waiting to the owner, place_post_approved to the author) and one report kind
--    (place_post).
--
--  WHY A TABLE OF ITS OWN, not columns on news_posts: every news_posts row is a Contributor's own public voice. It notifies
--  their followers on insert (187), is served to the other apps by /api/v1, and carries reactions and comments (214). A
--  visitor's waiting post in that table would have to be filtered out in each of those places, and one miss would publish it.
--
--  SECURITY (RLS is the only isolation wall):
--    * Read: everyone reads APPROVED posts of a place whose owner is not hidden or deleted, by an author who is not deleted.
--      The author also reads their own waiting and declined posts; the place's owner, their active editors and viewers, and an
--      admin read every post on that place. `decided_by` is granted to nobody.
--    * Write: a signed-in person inserts only as themselves, on a published place. Column rights: (place_id, author_id, body,
--      image_url, image_alt). Nobody updates a row through the API: no update grant and no update policy. The status is set by
--      the insert trigger and changed only by decide_place_post(). The author or an admin may delete.
--    * The insert trigger (definer, no execute grant) sets the status: approved when the writer may decide on this place
--      (owner, active editor, admin), else pending. It refuses a post between two people who blocked each other, a 4th waiting
--      post by one person on one place, and an 11th post by one person in 24 hours.
--    * Text: 3 to 1000 characters, no control (other than line breaks) or bidi-override characters, trimmed; rendered as text.
--      The photo must sit in the author's OWN folder of the profile-media bucket and carries a description.
--    * A stranger who calls decide_place_post() gets not_found, so the answer never confirms that an id exists.
--    * The owner gets at most one unread "waiting" notification per place, so many posts cannot flood them. A decline is quiet.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the posts ──────────────────────────────────────────────────────

create table if not exists public.place_posts (
  id          uuid primary key default gen_random_uuid(),
  place_id    uuid not null references public.places(id) on delete cascade,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  author_name text not null default 'Someone' check (char_length(author_name) between 1 and 40),
  body        text not null,
  image_url   text,
  image_alt   text,
  status      text not null default 'pending' check (status in ('pending', 'approved', 'declined')),
  decided_at  timestamptz,
  decided_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint place_posts_body_ok check (char_length(body) between 3 and 1000
    and body !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]'),
  constraint place_posts_image_ok check (image_url is null or (char_length(image_url) <= 500
    and image_url !~ '\.\.'
    and image_url ~ ('^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/' || author_id::text || '/[A-Za-z0-9/._-]+$'))),
  constraint place_posts_alt_ok check ((image_url is null) = (image_alt is null)
    and (image_alt is null or (char_length(image_alt) between 1 and 300
      and image_alt !~ '[\x00-\x1F\x7F\u202A-\u202E\u2066-\u2069]')))
);

create index if not exists place_posts_place_idx on public.place_posts (place_id, status, created_at desc);
create index if not exists place_posts_author_idx on public.place_posts (author_id, created_at desc);
create index if not exists place_posts_decided_by_idx on public.place_posts (decided_by) where decided_by is not null;

comment on table public.place_posts is
  'A note (and one optional photo) a signed-in person shares on a Place (mig 223). Public only once the place''s owner, an active editor or an admin approved it through decide_place_post().';

alter table public.place_posts enable row level security;

revoke all on table public.place_posts from public, anon, authenticated;
grant select (id, place_id, author_id, author_name, body, image_url, image_alt, status, decided_at, created_at)
  on table public.place_posts to anon, authenticated;
grant insert (place_id, author_id, body, image_url, image_alt) on table public.place_posts to authenticated;
grant delete on table public.place_posts to authenticated;
grant all on table public.place_posts to service_role;

-- Guests: approved posts only.
drop policy if exists place_posts_select_guest on public.place_posts;
create policy place_posts_select_guest on public.place_posts
  for select to anon
  using (
    status = 'approved'
    and exists (select 1 from public.profiles a where a.id = place_posts.author_id and a.deleted_at is null)
    and exists (
      select 1
      from public.places pl
      left join public.profiles o on o.id = pl.created_by
      where pl.id = place_posts.place_id and o.deleted_at is null and coalesce(o.contributor_hidden, false) = false
    )
  );

-- Signed in: the same, plus one's own posts and every post on a place one looks after.
drop policy if exists place_posts_select_member on public.place_posts;
create policy place_posts_select_member on public.place_posts
  for select to authenticated
  using (
    author_id = (select auth.uid())
    or (select public.is_admin())
    or exists (
      select 1 from public.places pl
      where pl.id = place_posts.place_id
        and (pl.created_by = (select auth.uid()) or public.is_active_team_member(pl.created_by, array['editor', 'viewer']))
    )
    or (
      status = 'approved'
      and exists (select 1 from public.profiles a where a.id = place_posts.author_id and a.deleted_at is null)
      and exists (
        select 1
        from public.places pl
        left join public.profiles o on o.id = pl.created_by
        where pl.id = place_posts.place_id and o.deleted_at is null and coalesce(o.contributor_hidden, false) = false
      )
    )
  );

drop policy if exists place_posts_insert on public.place_posts;
create policy place_posts_insert on public.place_posts
  for insert to authenticated
  with check (
    author_id = (select auth.uid())
    and exists (select 1 from public.profiles p where p.id = (select auth.uid()) and p.deleted_at is null)
    and exists (select 1 from public.places pl where pl.id = place_posts.place_id and pl.status = 'published')
  );

drop policy if exists place_posts_delete on public.place_posts;
create policy place_posts_delete on public.place_posts
  for delete to authenticated
  using (author_id = (select auth.uid()) or (select public.is_admin()));

-- ── 2. the two kinds of notification and the report kind ──────────────
-- Each list is the live one (read 2026-12-23) with the new kinds added.

alter table public.notifications drop constraint notifications_type_check;
alter table public.notifications add constraint notifications_type_check check (type = any (array[
  'event_reminder', 'new_event_match', 'event_cancelled', 'new_follower', 'event_update', 'new_message',
  'review_prompt', 'admin_elevation_request', 'friend_convince', 'friend_attending', 'contributor_approved',
  'contributor_rejected', 'contributor_type_change_request', 'admin_on_behalf_action', 'broadcast_sent', 'spam_flag',
  'broadcast_flood', 'dm_received', 'dm_response', 'team_invite', 'team_invite_response', 'team_owner_transfer',
  'volunteer_application', 'volunteer_application_response', 'suggestion_response',
  'cohost_invite', 'cohost_invite_response',
  'followed_new_event', 'followed_new_news',
  'place_post_waiting', 'place_post_approved'
]::text[]));

alter table public.reports drop constraint reports_target_type_check;
alter table public.reports add constraint reports_target_type_check check (target_type = any (array[
  'event', 'user', 'place', 'comment', 'conversation', 'moment', 'place_post'
]::text[]));

-- ── 3. a new post: clean it, limit it, decide where it starts ─────────

create or replace function public.place_posts_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner   uuid;
  v_decider boolean;
begin
  -- EXECUTE revoked; only this trigger calls it. Insert RLS already requires author_id = auth.uid().
  new.body      := regexp_replace(coalesce(new.body, ''), '^\s+|\s+$', '', 'g');
  new.image_url := nullif(btrim(new.image_url), '');
  new.image_alt := nullif(btrim(new.image_alt), '');
  new.created_at := now();
  new.decided_at := null;
  new.decided_by := null;

  select pl.created_by into v_owner from public.places pl where pl.id = new.place_id;

  v_decider := coalesce(
    auth.uid() is not null and auth.uid() = new.author_id
    and (v_owner = auth.uid() or public.is_admin() or public.is_active_team_member(v_owner, array['editor'])), false);

  if not v_decider then
    if exists (
      select 1 from public.user_blocks b
      where (b.blocker_id = v_owner and b.blocked_id = new.author_id)
         or (b.blocker_id = new.author_id and b.blocked_id = v_owner)
    ) then
      raise exception 'place_post_not_allowed' using errcode = '42501';
    end if;
    if (select count(*) from public.place_posts p
         where p.place_id = new.place_id and p.author_id = new.author_id and p.status = 'pending') >= 3 then
      raise exception 'place_post_waiting_limit' using errcode = '54000';
    end if;
    if (select count(*) from public.place_posts p
         where p.author_id = new.author_id and p.created_at > now() - interval '24 hours') >= 10 then
      raise exception 'place_post_daily_limit' using errcode = '54000';
    end if;
  end if;

  new.status := case when v_decider then 'approved' else 'pending' end;
  if v_decider then
    new.decided_at := now();
    new.decided_by := auth.uid();
  end if;

  -- Signed with the author's first name only, as a comment is (mig 214).
  select coalesce(nullif(left(split_part(btrim(p.full_name), ' ', 1), 40), ''), 'Someone')
    into new.author_name
    from public.profiles p where p.id = new.author_id;
  new.author_name := coalesce(new.author_name, 'Someone');
  return new;
end;
$$;
revoke all on function public.place_posts_before_insert() from public, anon, authenticated;

drop trigger if exists place_posts_before_insert on public.place_posts;
create trigger place_posts_before_insert
  before insert on public.place_posts
  for each row execute function public.place_posts_before_insert();

-- Tell the owner that something waits: at most one unread notification per place.
create or replace function public.place_posts_notify_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner uuid;
  v_place text;
begin
  select pl.created_by, pl.name into v_owner, v_place from public.places pl where pl.id = new.place_id;
  if v_owner is null then return null; end if;
  if exists (
    select 1 from public.notifications n
    where n.user_id = v_owner and n.type = 'place_post_waiting' and n.read = false
      and (n.data->>'place_id') = new.place_id::text
  ) then
    return null;
  end if;
  insert into public.notifications (user_id, type, title, body, data)
  values (v_owner, 'place_post_waiting', 'A post is waiting for you',
          new.author_name || ' shared something about ' || v_place || '. It shows once you approve it.',
          jsonb_build_object('place_id', new.place_id));
  return null;
end;
$$;
revoke all on function public.place_posts_notify_owner() from public, anon, authenticated;

drop trigger if exists place_posts_notify_owner on public.place_posts;
create trigger place_posts_notify_owner
  after insert on public.place_posts
  for each row when (new.status = 'pending')
  execute function public.place_posts_notify_owner();

-- ── 4. the decision ───────────────────────────────────────────────────

create or replace function public.decide_place_post(_id uuid, _action text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid    uuid := auth.uid();
  v_p      record;
  v_editor boolean := false;
  v_next   text;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'reason', 'not_signed_in');
  end if;
  if _action is null or _action not in ('approve', 'decline') then
    return jsonb_build_object('success', false, 'reason', 'invalid_action');
  end if;

  select pp.id, pp.status, pp.author_id, pp.place_id, pl.created_by as owner_id, pl.name as place_name
    into v_p
    from public.place_posts pp
    join public.places pl on pl.id = pp.place_id
   where pp.id = _id
     for update of pp;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;

  if v_p.owner_id is not distinct from v_uid then
    v_editor := false;
  elsif public.is_active_team_member(v_p.owner_id, array['editor']) then
    v_editor := true;
  elsif not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;

  v_next := case when _action = 'approve' then 'approved' else 'declined' end;
  if v_p.status = v_next then
    return jsonb_build_object('success', true, 'status', v_next);
  end if;

  update public.place_posts
     set status = v_next, decided_at = now(), decided_by = v_uid
   where id = _id;

  -- The author hears of the first yes. A decline, or bringing a post back, is quiet.
  if v_p.status = 'pending' and v_next = 'approved' and v_p.author_id <> v_uid then
    insert into public.notifications (user_id, type, title, body, data)
    values (v_p.author_id, 'place_post_approved', 'Your post is up',
            'What you shared about ' || v_p.place_name || ' now shows on its page.',
            jsonb_build_object('place_id', v_p.place_id));
  end if;

  if v_editor then
    insert into public.activity_log (contributor_id, actor_id, actor_role, action, entity_type, entity_id, metadata)
    values (v_p.owner_id, v_uid, 'team_editor', _action || '_place_post', 'place_post', _id::text,
            jsonb_build_object('place_id', v_p.place_id));
  end if;

  return jsonb_build_object('success', true, 'status', v_next);
end;
$$;
revoke all on function public.decide_place_post(uuid, text) from public, anon;
grant execute on function public.decide_place_post(uuid, text) to authenticated;

comment on function public.decide_place_post(uuid, text) is
  'Mig 223: the place''s owner, an active editor of that listing or an admin approves or declines a visitor''s post. A stranger gets not_found. Authenticated EXECUTE is by design.';

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- drop function if exists public.decide_place_post(uuid, text);
-- drop table if exists public.place_posts;
-- drop function if exists public.place_posts_before_insert();
-- drop function if exists public.place_posts_notify_owner();
-- delete from public.notifications where type in ('place_post_waiting', 'place_post_approved');
-- delete from public.reports where target_type = 'place_post';
-- (then restate both checks without the new kinds: migrations 187 and 188)
-- commit;
