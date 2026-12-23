-- ════════════════════════════════════════════════════════════════════
--  224_app_interest
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/224_app_interest.probe.sql and the security advisor (0 ERROR, 0 new findings).
--  Until it is applied, POST /api/app-interest answers 503 and the app ignores it: nothing breaks, nothing is counted.
--
--  Founder, 2026-12-21: "Maybe this can inform which features become their own fully dev apps through usage."
--  Founder, 2026-12-23: "Build both in one PR" (stages 2 and 3 of Explore's app hero).
--
--  WHAT THIS ADDS
--    app_interest   one row per counted moment on Explore's app hero: a tab chosen ('tab', once per visit) or
--                   "I would use this" on a Coming app's card ('want', once per device). Only the app, the kind and the
--                   time are kept: no person, no device, no address. The founder reads the totals (see the query below).
--
--  SECURITY (RLS is the only isolation wall):
--    * Nobody but service_role writes. The only writer is POST /api/app-interest, which checks the app and the kind and
--      rate-limits each address before it inserts with the service-role client. anon and authenticated get no insert, so
--      nobody can fill the table by calling the database directly, around that limit.
--    * Read: an admin only (the totals are the founder's product signal, not public figures). No update, no delete.
--    * The app and the kind are closed lists (check constraints), so the table cannot carry free text.
--
--  THE FOUNDER'S QUERY
--    select app, kind, count(*) from public.app_interest group by app, kind order by app, kind;
-- ════════════════════════════════════════════════════════════════════

begin;

create table if not exists public.app_interest (
  id         bigint generated always as identity primary key,
  app        text not null check (app in ('connect', 'wear', 'learn', 'impact', 'move')),
  kind       text not null check (kind in ('tab', 'want')),
  created_at timestamptz not null default now()
);

create index if not exists app_interest_app_kind_idx on public.app_interest (app, kind, created_at);

comment on table public.app_interest is
  'Explore''s app hero (mig 224): a tab chosen (once per visit) or "I would use this" on a Coming app (once per device). App, kind and time only. Written by POST /api/app-interest with the service role; read by admins.';

alter table public.app_interest enable row level security;

revoke all on table public.app_interest from public, anon, authenticated;
grant select on table public.app_interest to authenticated;
grant all on table public.app_interest to service_role;

-- Admins read the counts; everyone else sees nothing.
drop policy if exists app_interest_select_admin on public.app_interest;
create policy app_interest_select_admin on public.app_interest
  for select to authenticated
  using ((select public.is_admin()));

commit;
