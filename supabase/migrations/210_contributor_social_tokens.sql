-- ════════════════════════════════════════════════════════════════════
--  210_contributor_social_tokens — Connected accounts, Phase 2: Facebook + Instagram.
--
--  Founder decisions (2026-12-16, journal): Facebook and Instagram connect through
--  Facebook Login (one Meta app). The owner taps Connect, approves on Facebook, then
--  confirms which Page on Connect; the Page's linked Instagram account comes with it.
--  Post pictures may load from Meta's image hosts (images only, no referrer).
--
--  Three changes:
--   1. contributor_social_posts.thumbnail_url may also be on Instagram's and
--      Facebook's image hosts (*.cdninstagram.com, *.fbcdn.net), the same hosts the
--      CSP img-src allows in the same PR. Meta's signed image links are long, so the
--      length cap rises from 500 to 2000.
--   2. contributor_social_tokens — the access token for each connected Meta account,
--      ENCRYPTED by Connect's server (AES-256-GCM, a key held only in Vercel) before
--      it is stored. One row per account; deleting the account deletes its token.
--   3. contributor_social_pending — between Facebook's answer and the owner's
--      "Connect this Page" on Connect: the (encrypted) Facebook login token and the
--      names of the Pages it can reach. It lives 15 minutes and is deleted on use.
--
--  Rules the schema enforces:
--   * Tables 2 and 3 are SERVER ONLY: anon and authenticated have no privilege at all
--     (not even select) and the one policy on each is deny-all (it documents intent
--     and keeps the advisor's rls_enabled_no_policy quiet). Only service_role
--     (Connect's server, after its own owner check) reads or writes them.
--   * A token belongs to the same Contributor as its account (composite foreign key).
--   * provider_user_id (Meta's app-scoped user id) is how Meta's data-deletion and
--     deauthorize callbacks find what to delete; it is indexed for that.
--   * A pending row cannot outlive 15 minutes by construction (check on expires_at).
--
--  Footguns restated (RESUME §3): no SECURITY DEFINER function is added; policies use
--  constant false (no auth.uid() call to wrap); one policy per table.
--
--  Expected advisor: 0 ERROR, 0 new findings.
--  After apply: docs/audit/probes/210_contributor_social_tokens.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Meta image hosts for post pictures ───────────────────────────

alter table public.contributor_social_posts
  drop constraint if exists contributor_social_posts_thumbnail_url_check;
alter table public.contributor_social_posts
  add constraint contributor_social_posts_thumbnail_url_check check (
    thumbnail_url is null
    or (
      char_length(thumbnail_url) <= 2000
      and (
        thumbnail_url ~ '^https://i\.ytimg\.com/'
        or thumbnail_url ~ '^https://([a-z0-9-]+\.)+(cdninstagram\.com|fbcdn\.net)/'
      )
    )
  );

-- ── 2. contributor_social_tokens (server only) ──────────────────────

create table if not exists public.contributor_social_tokens (
  account_id        uuid primary key,
  contributor_id    uuid not null,
  -- Meta's app-scoped id of the person who connected (data-deletion callback key).
  provider_user_id  text not null check (char_length(provider_user_id) between 1 and 64),
  -- "v1." + base64url(iv | tag | ciphertext); never the plain token.
  token_ciphertext  text not null check (token_ciphertext ~ '^v1\.[A-Za-z0-9_-]+$' and char_length(token_ciphertext) <= 4000),
  expires_at        timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint contributor_social_tokens_account_fk
    foreign key (account_id, contributor_id)
    references public.contributor_social_accounts (id, contributor_id) on delete cascade
);

create index if not exists contributor_social_tokens_account_fk_idx
  on public.contributor_social_tokens (account_id, contributor_id);
create index if not exists contributor_social_tokens_provider_user_idx
  on public.contributor_social_tokens (provider_user_id);

comment on table public.contributor_social_tokens is
  'Encrypted access token per connected Meta account (mig 210). SERVER ONLY: no anon/authenticated privilege, deny-all policy. Encrypted by Connect''s server with a key held only in Vercel. Deleted with its account, on disconnect, and by Meta''s data-deletion callback.';

alter table public.contributor_social_tokens enable row level security;

revoke all on table public.contributor_social_tokens from public, anon, authenticated;
grant all on table public.contributor_social_tokens to service_role;

drop policy if exists contributor_social_tokens_deny on public.contributor_social_tokens;
create policy contributor_social_tokens_deny on public.contributor_social_tokens
  for select to anon, authenticated
  using (false);

-- ── 3. contributor_social_pending (server only) ─────────────────────

create table if not exists public.contributor_social_pending (
  id                uuid primary key default gen_random_uuid(),
  contributor_id    uuid not null references public.profiles (id) on delete cascade,
  -- The signed-in person who started the connection; only they may finish it.
  user_id           uuid not null references auth.users (id) on delete cascade,
  provider          text not null check (provider in ('meta')),
  provider_user_id  text not null check (char_length(provider_user_id) between 1 and 64),
  token_ciphertext  text not null check (token_ciphertext ~ '^v1\.[A-Za-z0-9_-]+$' and char_length(token_ciphertext) <= 4000),
  -- [{ "id": "<page id>", "name": "...", "instagram": "<username>" | null }], public names only.
  pages             jsonb not null default '[]'::jsonb check (jsonb_typeof(pages) = 'array' and jsonb_array_length(pages) <= 50),
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default (now() + interval '15 minutes'),
  constraint contributor_social_pending_short check (expires_at <= created_at + interval '15 minutes'),
  constraint contributor_social_pending_one unique (contributor_id, provider)
);

create index if not exists contributor_social_pending_user_idx
  on public.contributor_social_pending (user_id);
create index if not exists contributor_social_pending_provider_user_idx
  on public.contributor_social_pending (provider_user_id);

comment on table public.contributor_social_pending is
  'A Meta connection waiting for the owner''s "Connect this Page" (mig 210): the encrypted login token and the Page names it reaches, for at most 15 minutes. SERVER ONLY. Deleted on use, on expiry, and by Meta''s data-deletion callback.';

alter table public.contributor_social_pending enable row level security;

revoke all on table public.contributor_social_pending from public, anon, authenticated;
grant all on table public.contributor_social_pending to service_role;

drop policy if exists contributor_social_pending_deny on public.contributor_social_pending;
create policy contributor_social_pending_deny on public.contributor_social_pending
  for select to anon, authenticated
  using (false);

notify pgrst, 'reload schema';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop table if exists public.contributor_social_pending;
-- drop table if exists public.contributor_social_tokens;
-- delete from public.contributor_social_posts
--  where thumbnail_url is not null and (char_length(thumbnail_url) > 500 or thumbnail_url !~ '^https://i\.ytimg\.com/');
-- alter table public.contributor_social_posts drop constraint if exists contributor_social_posts_thumbnail_url_check;
-- alter table public.contributor_social_posts add constraint contributor_social_posts_thumbnail_url_check
--   check (thumbnail_url is null or (thumbnail_url ~ '^https://i\.ytimg\.com/' and char_length(thumbnail_url) <= 500));
-- notify pgrst, 'reload schema';
-- commit;
