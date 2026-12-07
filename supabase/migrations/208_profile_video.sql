-- ════════════════════════════════════════════════════════════════════
--  208_profile_video — optional intro video URL on profiles.
--
--  Founder lock 2026-12-07: ~60s intro on Me + /u/<handle>; audience
--  follows public profile rules (discoverable / self). Column is public
--  read (like avatar_url); visibility is enforced by citizens API /
--  discoverable, not by a separate column.
--
--  Expected advisor: 0 ERROR.
--  After apply: docs/audit/probes/208_profile_video.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.profiles
  add column if not exists profile_video_url text
  check (profile_video_url is null or char_length(profile_video_url) between 1 and 500);

comment on column public.profiles.profile_video_url is
  'Optional https intro video URL (≈60s). Public column; Connect gates stranger reads via discoverable on /u.';

-- Column privacy lineage (mig 176): re-grant this column to Data API roles.
grant select (profile_video_url) on table public.profiles to anon, authenticated;

notify pgrst, 'reload schema';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- revoke select (profile_video_url) on table public.profiles from anon, authenticated;
-- alter table public.profiles drop column if exists profile_video_url;
-- commit;
