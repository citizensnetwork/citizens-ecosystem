-- ════════════════════════════════════════════════════════════════════
--  220_moment_about_listing
--
--  APPLIED live 2026-12-17 (founder yes in chat). Probe 220_moment_about_listing.probe.sql
--  + security advisor run after apply (0 ERROR / 0 unexpected new findings).
--
--  Founder decision 2026-12-17 (PR6 of Moments stack):
--    A Moment may optionally be "about" one Place or one Event the author owns (or
--    co-hosts). That narrows the unread gold ring from the Contributor avatar to
--    that listing's map icon. Still no countdown, no public view counts, no ranking.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. Columns ───────────────────────────────────────────────────────

alter table public.moments
  add column if not exists about_place_id uuid references public.places(id) on delete set null,
  add column if not exists about_event_id uuid references public.events(id) on delete set null;

comment on column public.moments.about_place_id is
  'Optional Place this Moment is about (mig 220). When set, unread ring draws on that Place pin, not the Contributor avatar.';
comment on column public.moments.about_event_id is
  'Optional Event this Moment is about (mig 220). When set, unread ring draws on that Event pin, not the Contributor avatar.';

-- At most one of about_place_id / about_event_id.
alter table public.moments drop constraint if exists moments_about_one;
alter table public.moments
  add constraint moments_about_one
  check (about_place_id is null or about_event_id is null);

-- Partial `expires_at > now()` is not IMMUTABLE (same trap as mig 129). Index the
-- about_* FK and let the live query filter expiry; matches moments_contributor_live_idx.
create index if not exists moments_about_place_live_idx
  on public.moments (about_place_id, expires_at desc)
  where about_place_id is not null;
create index if not exists moments_about_event_live_idx
  on public.moments (about_event_id, expires_at desc)
  where about_event_id is not null;

-- ── 2. Ownership trigger ─────────────────────────────────────────────
-- Place must be created_by = contributor; Event must be organiser or accepted co-host.

create or replace function public.moments_about_owner_check()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
begin
  if new.about_place_id is not null then
    if not exists (
      select 1 from public.places p
      where p.id = new.about_place_id
        and p.created_by = new.contributor_id
    ) then
      raise exception 'moments_about_place_not_owned' using errcode = 'P0001';
    end if;
  end if;
  if new.about_event_id is not null then
    if not exists (
      select 1 from public.events e
      where e.id = new.about_event_id
        and (
          e.created_by = new.contributor_id
          or exists (
            select 1 from public.event_cohosts c
            where c.event_id = e.id
              and c.contributor_id = new.contributor_id
              and c.status = 'accepted'
          )
        )
    ) then
      raise exception 'moments_about_event_not_owned' using errcode = 'P0001';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists moments_about_owner_trg on public.moments;
create trigger moments_about_owner_trg
  before insert or update of about_place_id, about_event_id, contributor_id
  on public.moments
  for each row
  execute function public.moments_about_owner_check();

comment on function public.moments_about_owner_check() is
  'mig 220: Moment about_place_id / about_event_id must be a listing the author owns (or accepted co-hosts).';

comment on table public.moments is
  'Short notes that clear after a day (mig 188/207/219/220). Unread gold ring on the Contributor avatar by default; when about_place_id or about_event_id is set, the ring narrows to that listing pin. No countdown, no public view counts, no urgency ranking.';

commit;
