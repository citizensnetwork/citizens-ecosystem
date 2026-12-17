-- ════════════════════════════════════════════════════════════════════
--  209_contributor_social_accounts — "Connected accounts" for a Contributor.
--
--  Founder decisions (2026-12-16, journal): organisers never handle an API key.
--  Phase 1 is YouTube read with ONE server-side key that Citizens holds: the owner
--  pastes a channel link, the server looks the channel up and caches its latest
--  public videos and upcoming livestreams, and the listing shows them. Instagram,
--  Facebook and TikTok (one-tap OAuth) come later and reuse these two tables; their
--  tokens will live in a separate, server-only table, never here.
--
--  Two tables, both PUBLIC data only (everything here is already public on the
--  platform): no tokens, no emails, no person's id beyond the Contributor's own.
--   1. contributor_social_accounts — one row per Contributor per platform.
--   2. contributor_social_posts    — the cached latest items (at most a dozen each).
--
--  Rules the schema enforces:
--   * NO client writes. anon and authenticated may only SELECT. Every write goes
--     through Connect's server (service_role) after it has checked that the caller
--     OWNS the listing (founder: owner only) or, for the daily refresh, a CRON_SECRET.
--     The fetched data is therefore never client-supplied.
--   * Public read only while the Contributor is listed (approved, not hidden, not
--     deleted); the owner and an admin always read their own.
--   * A post belongs to the same Contributor as its account (composite foreign key).
--   * A thumbnail may only come from a host the site's CSP allows for it
--     (i.ytimg.com, added to img-src in the same PR). A new platform widens this
--     check in its own migration, together with the CSP.
--   * Deleting the Contributor (profiles row) removes both; deleting an account
--     removes its posts.
--
--  Footguns restated (RESUME §3): policies use (select auth.uid()) and ONE policy per
--  command per table (no new multiple_permissive_policies debt); no SECURITY DEFINER
--  function is added, so no new EXECUTE-grant WARN.
--
--  Expected advisor: 0 ERROR, 0 new WARN.
--  After apply: docs/audit/probes/209_contributor_social_accounts.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. contributor_social_accounts ───────────────────────────────────

create table if not exists public.contributor_social_accounts (
  id              uuid primary key default gen_random_uuid(),
  contributor_id  uuid not null references public.profiles (id) on delete cascade,
  platform        text not null check (platform in ('youtube', 'instagram', 'facebook', 'tiktok')),
  -- The platform's own id (a YouTube channel id, "UC" + 22 characters).
  external_id     text not null check (char_length(external_id) between 1 and 128),
  handle          text check (handle is null or char_length(handle) between 1 and 100),
  display_name    text not null check (char_length(display_name) between 1 and 200),
  profile_url     text not null check (profile_url ~ '^https://' and char_length(profile_url) <= 500),
  -- 'public': read with Citizens' own key (no login). 'oauth': the owner logged in (Phase 2+).
  method          text not null default 'public' check (method in ('public', 'oauth')),
  -- True only once ownership is proved by a platform login. Never set by Phase 1.
  verified        boolean not null default false,
  status          text not null default 'active' check (status in ('active', 'needs_attention')),
  last_synced_at  timestamptz,
  -- A fixed phrase for the owner's card (never platform text).
  last_status     text check (last_status is null or char_length(last_status) <= 200),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  constraint contributor_social_accounts_one_per_platform unique (contributor_id, platform),
  -- Target of the posts' composite foreign key.
  constraint contributor_social_accounts_id_contributor unique (id, contributor_id),
  constraint contributor_social_accounts_verified_needs_oauth check (verified = false or method = 'oauth')
);

-- The daily refresh: oldest sync first, per platform.
create index if not exists contributor_social_accounts_sync_idx
  on public.contributor_social_accounts (platform, last_synced_at nulls first);

comment on table public.contributor_social_accounts is
  'A Contributor''s connected social account (mig 209). Public data only, no tokens. Written only by Connect''s server (service_role) after an owner check or by the daily refresh; anon/authenticated may only read, and only while the Contributor is listed.';

alter table public.contributor_social_accounts enable row level security;

revoke all on table public.contributor_social_accounts from public, anon, authenticated;
grant select on table public.contributor_social_accounts to anon, authenticated;
grant all on table public.contributor_social_accounts to service_role;

drop policy if exists contributor_social_accounts_select on public.contributor_social_accounts;
create policy contributor_social_accounts_select on public.contributor_social_accounts
  for select to anon, authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or exists (
      select 1 from public.profiles p
       where p.id = contributor_social_accounts.contributor_id
         and p.role = 'contributor'
         and p.contributor_status = 'approved'
         and p.contributor_hidden = false
         and p.deleted_at is null
    )
  );

-- ── 2. contributor_social_posts ──────────────────────────────────────

create table if not exists public.contributor_social_posts (
  id              uuid primary key default gen_random_uuid(),
  account_id      uuid not null,
  contributor_id  uuid not null,
  external_id     text not null check (char_length(external_id) between 1 and 128),
  kind            text not null check (kind in ('video', 'live_upcoming', 'live_now', 'post')),
  title           text not null check (char_length(title) between 1 and 300),
  url             text not null check (url ~ '^https://' and char_length(url) <= 500),
  thumbnail_url   text check (
    thumbnail_url is null
    or (thumbnail_url ~ '^https://i\.ytimg\.com/' and char_length(thumbnail_url) <= 500)
  ),
  published_at    timestamptz,
  -- A livestream's scheduled (or actual) start.
  starts_at       timestamptz,
  fetched_at      timestamptz not null default now(),
  constraint contributor_social_posts_one_per_item unique (account_id, external_id),
  constraint contributor_social_posts_account_fk
    foreign key (account_id, contributor_id)
    references public.contributor_social_accounts (id, contributor_id) on delete cascade,
  constraint contributor_social_posts_live_has_start check (kind not in ('live_upcoming', 'live_now') or starts_at is not null)
);

-- Covers the composite foreign key (cascade deletes; no new unindexed_foreign_keys finding).
create index if not exists contributor_social_posts_account_fk_idx
  on public.contributor_social_posts (account_id, contributor_id);
-- The listing's row (newest first) and the Reader's upcoming-livestream lookup.
create index if not exists contributor_social_posts_contributor_idx
  on public.contributor_social_posts (contributor_id, published_at desc);
create index if not exists contributor_social_posts_live_idx
  on public.contributor_social_posts (contributor_id, starts_at)
  where kind = 'live_upcoming';

comment on table public.contributor_social_posts is
  'The latest public items of a connected social account, cached by Connect''s server (mig 209): at most a dozen per account, replaced on every refresh. Read-only for anon/authenticated, and only while the Contributor is listed.';

alter table public.contributor_social_posts enable row level security;

revoke all on table public.contributor_social_posts from public, anon, authenticated;
grant select on table public.contributor_social_posts to anon, authenticated;
grant all on table public.contributor_social_posts to service_role;

drop policy if exists contributor_social_posts_select on public.contributor_social_posts;
create policy contributor_social_posts_select on public.contributor_social_posts
  for select to anon, authenticated
  using (
    contributor_id = (select auth.uid())
    or (select public.is_admin())
    or exists (
      select 1 from public.profiles p
       where p.id = contributor_social_posts.contributor_id
         and p.role = 'contributor'
         and p.contributor_status = 'approved'
         and p.contributor_hidden = false
         and p.deleted_at is null
    )
  );

notify pgrst, 'reload schema';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop table if exists public.contributor_social_posts;
-- drop table if exists public.contributor_social_accounts;
-- notify pgrst, 'reload schema';
-- commit;
