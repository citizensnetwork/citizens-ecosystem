-- ════════════════════════════════════════════════════════════════════
--  214_content_reactions_comments
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). Needs 212 first (events.bring_items). After applying,
--  run docs/audit/probes/214_content_reactions_comments.probe.sql and the security advisor (0 ERROR, 0 new findings: the three
--  new tables are RLS-on with explicit policies, and the two SECURITY DEFINER trigger functions have no execute grant).
--
--  Founder decision, 2026-12-17 (Connect card and page spec, Q1 to Q9 approved): a news post, and an event's "Bring or
--  prepare" list, can be reacted to and commented on. Two kinds of target, named by (target_type, target_id):
--    news_post    public.news_posts.id
--    event_bring  public.events.id (an event whose bring_items is not empty); one thread for the whole list
--
--  Three tables:
--    content_reactions        one row per person per target (their emoji). PRIVATE: a person reads only their own row.
--    content_reaction_counts  the aggregate per (target, emoji). PUBLIC, no identity (the same idea as migration 128).
--                             Kept by a trigger; clients cannot write it.
--    content_comments         up to 500 characters, public with the target, shown with the author's first name only
--                             (copied from the author's own profile when the comment is written, so no profile is ever read for others).
--
--  SECURITY (RLS is the only isolation wall):
--    * Nothing reaches a client except through these policies; anon may only read counts and comments.
--    * A person writes only as themselves (user_id = auth.uid()) and only on a target they can already see: the target's
--      own RLS decides (news_posts, events), so a private event, a hidden Contributor's post or a draft cannot be commented on.
--    * A reaction can change its emoji and nothing else (column grant); a comment cannot be edited.
--    * A comment is deleted by its author, the owner of the target (the post's Contributor, the event's creator) or an admin.
--    * Text: 1 to 500 characters, no control or bidi-override characters; trimmed by a trigger. At most 20 comments per person
--      per hour (trigger). The app renders it as plain text only.
--    * The two SECURITY DEFINER functions (count upkeep, purge when a target is deleted) set search_path and have NO execute
--      grant for anon, authenticated or public: only the triggers call them.
--    * Deleting a person's profile removes their reactions and comments; deleting a post or event removes its engagement.
--    * Reports: the existing /api/reports accepts target_type 'comment' with a uuid, so a comment can be reported by its id.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Tables ────────────────────────────────────────────────────────

create table if not exists public.content_reactions (
  target_type text not null check (target_type in ('news_post', 'event_bring')),
  target_id   uuid not null,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  emoji       text not null check (emoji in ('🙏', '❤️', '🎉', '🙌', '🔥')),
  created_at  timestamptz not null default now(),
  primary key (target_type, target_id, user_id)
);
-- Covers the foreign key (cascade on account deletion).
create index if not exists content_reactions_user_idx on public.content_reactions (user_id);

create table if not exists public.content_reaction_counts (
  target_type text not null check (target_type in ('news_post', 'event_bring')),
  target_id   uuid not null,
  emoji       text not null check (emoji in ('🙏', '❤️', '🎉', '🙌', '🔥')),
  count       integer not null check (count >= 0),
  primary key (target_type, target_id, emoji)
);

create table if not exists public.content_comments (
  id          uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('news_post', 'event_bring')),
  target_id   uuid not null,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  body        text not null check (
    char_length(body) between 1 and 500
    and body !~ '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F\u202A-\u202E\u2066-\u2069]'
  ),
  author_name text not null default 'Someone' check (char_length(author_name) between 1 and 40),
  created_at  timestamptz not null default now()
);
create index if not exists content_comments_target_idx on public.content_comments (target_type, target_id, created_at);
create index if not exists content_comments_user_idx on public.content_comments (user_id, created_at desc);

comment on table public.content_reactions is
  'One reaction per person per news post or event bring list (mig 214). Private: a person reads only their own row; the public sees only content_reaction_counts.';
comment on table public.content_reaction_counts is
  'Aggregate reaction counts per target and emoji (mig 214). Public, no identity. Written only by a trigger.';
comment on table public.content_comments is
  'Comments on a news post or an event bring list (mig 214). Public with the target; written only as oneself, on a target the writer can see.';

-- ── 2. Row level security ────────────────────────────────────────────

alter table public.content_reactions enable row level security;
alter table public.content_reaction_counts enable row level security;
alter table public.content_comments enable row level security;

revoke all on table public.content_reactions, public.content_reaction_counts, public.content_comments from public, anon, authenticated;

grant select, insert, delete on table public.content_reactions to authenticated;
grant update (emoji) on table public.content_reactions to authenticated;
grant select on table public.content_reaction_counts to anon, authenticated;
grant select on table public.content_comments to anon, authenticated;
grant insert (target_type, target_id, user_id, body) on table public.content_comments to authenticated;
grant delete on table public.content_comments to authenticated;
grant all on table public.content_reactions, public.content_reaction_counts, public.content_comments to service_role;

-- A person may react or comment only on a target they can already see (the target's own RLS decides).
-- reactions
drop policy if exists content_reactions_select on public.content_reactions;
create policy content_reactions_select on public.content_reactions
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists content_reactions_insert on public.content_reactions;
create policy content_reactions_insert on public.content_reactions
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and case content_reactions.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_reactions.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_reactions.target_id and cardinality(e.bring_items) > 0)
      else false
    end
  );

drop policy if exists content_reactions_update on public.content_reactions;
create policy content_reactions_update on public.content_reactions
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists content_reactions_delete on public.content_reactions;
create policy content_reactions_delete on public.content_reactions
  for delete to authenticated
  using (user_id = (select auth.uid()));

-- counts: public read, no client write (no write policy exists)
drop policy if exists content_reaction_counts_select on public.content_reaction_counts;
create policy content_reaction_counts_select on public.content_reaction_counts
  for select to anon, authenticated
  using (
    case content_reaction_counts.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_reaction_counts.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_reaction_counts.target_id)
      else false
    end
  );

-- comments
drop policy if exists content_comments_select on public.content_comments;
create policy content_comments_select on public.content_comments
  for select to anon, authenticated
  using (
    case content_comments.target_type
      when 'news_post' then exists (select 1 from public.news_posts n where n.id = content_comments.target_id)
      when 'event_bring' then exists (select 1 from public.events e where e.id = content_comments.target_id)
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
      else false
    end
  );

-- ── 3. Triggers ──────────────────────────────────────────────────────

-- A comment: trimmed, not empty, at most 20 per person per hour, signed with the author's first name only.
create or replace function public.content_comments_before_insert()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  new.body := regexp_replace(new.body, '^\s+|\s+$', '', 'g');
  if new.body = '' then
    raise exception 'comment is empty' using errcode = '23514';
  end if;
  if (select count(*) from public.content_comments c
       where c.user_id = new.user_id and c.created_at > now() - interval '1 hour') >= 20 then
    raise exception 'comment_rate_limited' using errcode = '54000';
  end if;
  select coalesce(nullif(left(split_part(btrim(p.full_name), ' ', 1), 40), ''), 'Someone')
    into new.author_name
    from public.profiles p
   where p.id = new.user_id;
  new.author_name := coalesce(new.author_name, 'Someone');
  return new;
end;
$$;

drop trigger if exists content_comments_before_insert on public.content_comments;
create trigger content_comments_before_insert
  before insert on public.content_comments
  for each row execute function public.content_comments_before_insert();

-- The public counts follow the reactions. Definer: clients have no write on the counts table.
create or replace function public.content_reactions_count()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if tg_op in ('DELETE', 'UPDATE') then
    update public.content_reaction_counts
       set count = count - 1
     where target_type = old.target_type and target_id = old.target_id and emoji = old.emoji;
    delete from public.content_reaction_counts
     where target_type = old.target_type and target_id = old.target_id and emoji = old.emoji and count <= 0;
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    insert into public.content_reaction_counts as c (target_type, target_id, emoji, count)
    values (new.target_type, new.target_id, new.emoji, 1)
    on conflict (target_type, target_id, emoji) do update set count = c.count + 1;
  end if;
  return null;
end;
$$;

drop trigger if exists content_reactions_count on public.content_reactions;
create trigger content_reactions_count
  after insert or update of emoji or delete on public.content_reactions
  for each row execute function public.content_reactions_count();

-- A deleted post or event takes its engagement with it (a polymorphic target cannot have a foreign key).
create or replace function public.content_engagement_purge()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  delete from public.content_comments where target_type = tg_argv[0] and target_id = old.id;
  delete from public.content_reactions where target_type = tg_argv[0] and target_id = old.id;
  delete from public.content_reaction_counts where target_type = tg_argv[0] and target_id = old.id;
  return null;
end;
$$;

drop trigger if exists news_posts_purge_engagement on public.news_posts;
create trigger news_posts_purge_engagement
  after delete on public.news_posts
  for each row execute function public.content_engagement_purge('news_post');

drop trigger if exists events_purge_engagement on public.events;
create trigger events_purge_engagement
  after delete on public.events
  for each row execute function public.content_engagement_purge('event_bring');

revoke all on function public.content_comments_before_insert() from public, anon, authenticated;
revoke all on function public.content_reactions_count() from public, anon, authenticated;
revoke all on function public.content_engagement_purge() from public, anon, authenticated;

commit;
