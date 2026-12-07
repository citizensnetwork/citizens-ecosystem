-- ════════════════════════════════════════════════════════════════════
--  207_citizen_moments — Moments parity for every signed-in person.
--
--  Founder lock 2026-12-07: citizens get the same Moments model as
--  Contributors (server, 1-day, max 5). Migration 188 gated INSERT on
--  is_approved_contributor(); this drops that gate. Cap, window,
--  immutability, and public-while-live SELECT are unchanged.
--  contributor_id remains the author's profiles.id (citizens included).
--
--  Expected advisor: 0 ERROR (policy replace only).
--  After apply: docs/audit/probes/207_citizen_moments.probe.sql + advisor.
-- ════════════════════════════════════════════════════════════════════

begin;

drop policy if exists moments_insert_own on public.moments;

create policy moments_insert_own on public.moments
  for insert to authenticated
  with check (contributor_id = (select auth.uid()));

comment on table public.moments is
  'Short note (≤280 chars, optional image) that clears after a day. Any signed-in person posts as themselves; at most 5 live; public while live; no UPDATE; no unseen ring / countdown / view count.';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop policy if exists moments_insert_own on public.moments;
-- create policy moments_insert_own on public.moments
--   for insert to authenticated
--   with check (contributor_id = (select auth.uid()) and (select public.is_approved_contributor()));
-- commit;
