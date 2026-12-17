-- ════════════════════════════════════════════════════════════════════
--  211_follower_count_public_from_1000
--
--  NOT APPLIED. Needs the founder's yes in chat first (privacy rule, S13). After applying, run
--  docs/audit/probes/211_follower_count_public_from_1000.probe.sql and the security advisor (0 ERROR, 0 new findings:
--  no function is added and no grant changes).
--
--  Founder decision, 2026-12-17 (Connect profile PR): a Contributor's follower number is public, shown only from 1,000
--  and abbreviated (1k, 1.1k, 12k, 1.2M), never above the true number. The bucket in migration 185 (100, 250, 500, 1000,
--  2500, ...) cannot give 1.1k, so the public function now returns the EXACT count from 1,000 up and 0 below it.
--  The app formats it (MapV2.countBucket) and never prints the digits.
--
--  Changes ONE function body. Same signature, same grants (CREATE OR REPLACE keeps them), same callers:
--    GET /api/v1/contributors and /[slug]   follower_count_public(profile id)
--    get_contributor_public_stats (192)     'followers'
--    search_contributors (186)              followers_count (ranking: under 1,000 all tie at 0 and fall back to name order,
--                                           as the 100-bucket did for the smallest)
--  Until this is applied the app shows what the old function returns (1000 -> "1k", 2500 -> "2.5k"): still never above the truth.
-- ════════════════════════════════════════════════════════════════════

begin;

create or replace function public.follower_count_public(p_followee uuid)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with n as (select count(*)::bigint as c from public.follows where followee_id = p_followee)
  select case when n.c < 1000 then 0::bigint else n.c end from n;
$$;
revoke all on function public.follower_count_public(uuid) from public;
grant execute on function public.follower_count_public(uuid) to anon, authenticated, service_role;

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- Re-run the body of migration 185 section 1 (the 100, 250, 500 ... bucket).
