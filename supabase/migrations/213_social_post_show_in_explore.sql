-- ════════════════════════════════════════════════════════════════════
--  213_social_post_show_in_explore
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/213_social_post_show_in_explore.probe.sql and the security advisor (0 ERROR, 0 new findings: no new
--  function, table or policy).
--
--  Founder decision, 2026-12-17 (Connect card and page spec, Q1 to Q9 approved): the Contributor chooses which of their
--  connected-account items (videos, posts, livestreams) appear in the Explore pull-up. The Contributor's own page keeps
--  showing all the cached items.
--
--  One column on public.contributor_social_posts:
--    show_in_explore  boolean not null default true
--  Every existing row, and every item the refresh caches from now on, shows in Explore until the owner turns it off.
--
--  SECURITY (RLS is the only isolation wall):
--    * No policy or grant changes. The table stays read-only for anon and authenticated (migration 209): the flag is written
--      only by Connect's server with the service role, after it has checked that the caller OWNS the listing, and only on a
--      row of that listing (the update is filtered by contributor_id and external_id).
--    * The refresh upserts a post by (account_id, external_id) WITHOUT this column, so an owner's choice survives every
--      refresh. When an item drops out of the latest set it is deleted, and its choice with it.
--    * The flag is public information (it only says whether an already public item is listed in the pull-up).
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.contributor_social_posts
  add column if not exists show_in_explore boolean not null default true;

comment on column public.contributor_social_posts.show_in_explore is
  'Whether the Contributor wants this item in the Explore pull-up (mig 213). Default true. Written only by Connect''s server after an owner check; a refresh never changes it.';

commit;
