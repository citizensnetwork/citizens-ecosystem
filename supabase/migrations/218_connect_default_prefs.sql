-- ════════════════════════════════════════════════════════════════════
--  218_connect_default_prefs
--
--  NOT APPLIED. Needs the founder's yes in chat first (database and security change). After applying, run
--  docs/audit/probes/218_connect_default_prefs.probe.sql and the security advisor (0 ERROR, 0 new findings:
--  same SECURITY DEFINER function, same grants, wider allow-list only).
--
--  Founder decision, 2026-12-17 (Connect Redesign / CR-22): the event Connect default from PR #459
--  (Ask me each time, Tell me about changes, Add to my calendar, Reminder time) must follow the signed-in
--  account across devices. It lived in localStorage only because update_notification_prefs accepted a fixed
--  list of boolean keys. Guests keep the device default.
--
--  What this changes on public.update_notification_prefs:
--    * Allow-list grows by four keys stored in profiles.notification_prefs (already private; column privacy
--      migrations 176/177 unchanged):
--        - connect_ask       boolean  — Ask me each time (missing = true)
--        - connect_notify    boolean  — Tell me about changes (missing = true)
--        - connect_calendar  boolean  — Add to my calendar (missing = false; client interprets)
--        - connect_reminder  text     — 'none' | '15m' | '1h' | '1d' (missing = '1h'; client interprets)
--    * connect_reminder is the one non-boolean value this RPC has ever accepted: validated against that
--      closed set. Every other key (old and new) remains boolean-only.
--    * CREATE OR REPLACE restates search_path = '' and the ACL (revoke public/anon, grant authenticated).
--    * No new table, no new column, no service_role path. A missing connect_* key means "never set": the
--      client falls back to localStorage for guests and to its own defaults for a signed-in account.
-- ════════════════════════════════════════════════════════════════════

begin;

create or replace function public.update_notification_prefs(delta jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  allowed_keys text[] := array[
    'friends_activity',
    'event_reminders',
    'contributor_updates',
    'announcements',
    'weekly_digest',
    'share_considering',
    'connect_ask',
    'connect_notify',
    'connect_calendar',
    'connect_reminder'
  ];
  reminder_values text[] := array['none', '15m', '1h', '1d'];
  k text;
  v jsonb;
  sanitized jsonb := '{}'::jsonb;
  uid uuid := auth.uid();
  merged jsonb;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;

  if jsonb_typeof(delta) is distinct from 'object' then
    raise exception 'delta must be a jsonb object' using errcode = '22023';
  end if;

  for k, v in select key, value from jsonb_each(delta) loop
    if not (k = any(allowed_keys)) then
      raise exception 'unknown preference key: %', k using errcode = '22023';
    end if;
    if k = 'connect_reminder' then
      if jsonb_typeof(v) is distinct from 'string' or not ((v #>> '{}') = any(reminder_values)) then
        raise exception 'preference connect_reminder must be one of none, 15m, 1h, 1d' using errcode = '22023';
      end if;
    elsif jsonb_typeof(v) is distinct from 'boolean' then
      raise exception 'preference % must be boolean', k using errcode = '22023';
    end if;
    sanitized := sanitized || jsonb_build_object(k, v);
  end loop;

  update public.profiles
     set notification_prefs = coalesce(notification_prefs, jsonb_build_object(
            'friends_activity',    true,
            'event_reminders',     true,
            'contributor_updates', true,
            'announcements',       true,
            'weekly_digest',       true,
            'share_considering',   true
          )) || sanitized
   where id = uid
  returning notification_prefs into merged;

  if merged is null then
    raise exception 'profile not found' using errcode = 'P0002';
  end if;

  return merged;
end;
$$;

revoke all on function public.update_notification_prefs(jsonb) from public, anon;
grant execute on function public.update_notification_prefs(jsonb) to authenticated;

comment on function public.update_notification_prefs(jsonb) is
  'Atomic jsonb merge of notification_prefs for auth.uid(). Whitelists keys; booleans for toggles; connect_reminder is none|15m|1h|1d.';

commit;

-- ROLLBACK (founder only; do not run in the same transaction as the apply):
--   Re-apply the body of supabase/migrations/191_friends_considering.sql section A
--   (the six boolean keys, no connect_*), restate search_path = '' and the ACL.
