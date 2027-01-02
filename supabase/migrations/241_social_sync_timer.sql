-- ======================================================================
--  241_social_sync_timer — connected accounts are read every 15 minutes, called by the database's own timer
--  ------------------------------------------------------------------
--  Founder, 2027-01-02: "Add the 15min check". Vercel's free plan runs a cron at most once a day, and this database
--  already runs small jobs by the clock (pg_cron) and can call an address (pg_net). So it calls Connect's own read
--  (/api/cron/social-sync), which decides what is due and does all the work, as it does for the daily run.
--
--  This file only makes the timer. It is OFF until somebody with the database's own rights switches it on:
--      select public.social_sync_on('https://<where Connect lives>/api/cron/social-sync');
--      select public.social_sync_off();
--  No address is written here, so it is never a wrong or an old one.
--
--  How the call proves who it is: no lasting secret. Each time, the database makes a ticket of 32 random bytes, keeps
--  only its hash, and sends it along. Connect's server asks take_social_sync_ticket, which says yes once and only for two
--  minutes. A copied call is worth nothing, and nobody has to carry a password from Vercel to here.
--
--  Nobody but the server (service_role) and the database's owner can touch the table or the functions, and none of them
--  is SECURITY DEFINER: each acts with the rights of whoever calls it.
--
--  The daily Vercel run stays. With the timer off, or if it ever stops, that one still reads everything.
--  Probe after applying: docs/audit/probes/241_social_sync_timer.probe.sql, then the security advisor.
-- ======================================================================

begin;

create table if not exists public.social_sync_timer (
  id           boolean primary key default true,
  address      text not null,
  ticket_hash  bytea,
  ticket_until timestamptz,
  updated_at   timestamptz not null default now(),
  constraint social_sync_timer_one check (id),
  constraint social_sync_timer_address check (char_length(address) <= 300 and address ~ '^https://[a-z0-9-]+(\.[a-z0-9-]+)+(/[a-z0-9_-]+)+$')
);

comment on table public.social_sync_timer is
  'One row while the 15 minute read of connected accounts is on (mig 241): the address it calls and the hash of the ticket it sent last. SERVER ONLY: no anon/authenticated privilege, deny-all policy.';

alter table public.social_sync_timer enable row level security;
revoke all on table public.social_sync_timer from public, anon, authenticated, service_role;
-- the server takes a ticket; it never makes one and never changes the address
grant select, update (ticket_hash) on table public.social_sync_timer to service_role;

drop policy if exists social_sync_timer_deny on public.social_sync_timer;
create policy social_sync_timer_deny on public.social_sync_timer for all to anon, authenticated using (false) with check (false);

-- ── the call itself ───────────────────────────────────────────────────
create or replace function public.social_sync_tick()
returns void
language plpgsql
set search_path = ''
as $$
declare
  where_to text;
  ticket   text;
begin
  select t.address into where_to from public.social_sync_timer t;
  if where_to is null then return; end if;
  -- nothing is connected: nobody is woken
  if not exists (select 1 from public.contributor_social_accounts) then return; end if;

  ticket := encode(extensions.gen_random_bytes(32), 'hex');
  update public.social_sync_timer
     set ticket_hash = extensions.digest(ticket, 'sha256'), ticket_until = now() + interval '2 minutes', updated_at = now()
   where id;
  perform net.http_get(
    url := where_to,
    headers := jsonb_build_object('Authorization', 'Bearer ' || ticket),
    timeout_milliseconds := 60000
  );
end;
$$;

-- ── Connect's server asks: is this ticket good? Yes once, then never again ──
create or replace function public.take_social_sync_ticket(p_ticket text)
returns boolean
language plpgsql
set search_path = ''
as $$
begin
  update public.social_sync_timer
     set ticket_hash = null
   where id and ticket_hash = extensions.digest(p_ticket, 'sha256') and ticket_until > now();
  return found;
end;
$$;

-- ── on and off ────────────────────────────────────────────────────────
create or replace function public.social_sync_on(p_address text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  insert into public.social_sync_timer (id, address) values (true, p_address)
  on conflict (id) do update set address = excluded.address, ticket_hash = null, ticket_until = null, updated_at = now();
  -- off the full hour and the quarters, when this database's other jobs run; cron.schedule replaces a job of the same name
  perform cron.schedule('social-sync', '7,22,37,52 * * * *', 'select public.social_sync_tick()');
end;
$$;

create or replace function public.social_sync_off()
returns void
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from cron.job where jobname = 'social-sync') then
    perform cron.unschedule('social-sync');
  end if;
  delete from public.social_sync_timer where id;
end;
$$;

revoke all on function public.social_sync_tick() from public, anon, authenticated, service_role;
revoke all on function public.social_sync_on(text) from public, anon, authenticated, service_role;
revoke all on function public.social_sync_off() from public, anon, authenticated, service_role;
revoke all on function public.take_social_sync_ticket(text) from public, anon, authenticated;
grant execute on function public.take_social_sync_ticket(text) to service_role;

comment on function public.social_sync_on(text) is 'Switches the 15 minute read of connected accounts on, calling this address (mig 241). Only the database''s owner.';
comment on function public.social_sync_off() is 'Switches it off; the daily Vercel run stays (mig 241). Only the database''s owner.';

notify pgrst, 'reload schema';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- select public.social_sync_off();
-- drop function if exists public.social_sync_on(text), public.social_sync_off(), public.social_sync_tick(), public.take_social_sync_ticket(text);
-- drop table if exists public.social_sync_timer;
-- notify pgrst, 'reload schema';
-- commit;
