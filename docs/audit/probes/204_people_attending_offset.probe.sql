-- ════════════════════════════════════════════════════════════════════
--  POST-APPLY probe for migration 204_people_attending_offset.
--  Synthetic people only. Ends with RAISE EXCEPTION so NOTHING persists.
--  The error text is one PASS or FAIL per line.
-- ════════════════════════════════════════════════════════════════════
do $probe$
declare
  organiser uuid := gen_random_uuid();
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  ev uuid;
  res text[] := '{}';
  n bigint;
  first_id uuid;
  page2_id uuid;
  cols text;
begin
  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'people_attending_event' and p.prosecdef;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' people_attending_event is SECURITY DEFINER');

  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'people_attending_event'
     and p.pronargs = 2
     and coalesce(p.proconfig, '{}') && array['search_path=""'];
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' people_attending_event(uuid, integer) pins empty search_path');

  res := array_append(res, (case
    when has_function_privilege('anon', 'public.people_attending_event(uuid, integer)', 'execute')
     and has_function_privilege('authenticated', 'public.people_attending_event(uuid, integer)', 'execute')
     and has_function_privilege('service_role', 'public.people_attending_event(uuid, integer)', 'execute')
    then 'PASS' else 'FAIL' end) || ' anon, authenticated and service_role may execute (uuid, integer)');

  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'people_attending_event' and p.pronargs = 1;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' old people_attending_event(uuid) is gone');

  select pg_get_function_result('public.people_attending_event(uuid, integer)'::regprocedure) into cols;
  res := array_append(res, (case when cols = 'TABLE(id uuid, display_name text, avatar_url text, handle text)' then 'PASS' else 'FAIL' end)
    || ' returns only id, display_name, avatar_url, handle (' || cols || ')');

  insert into auth.users (id, email) values
    (organiser, 'probe204-org@probe.example'),
    (a, 'probe204-a@probe.example'),
    (b, 'probe204-b@probe.example'),
    (c, 'probe204-c@probe.example');

  update public.profiles set
    role = 'contributor', contributor_status = 'approved', contributor_hidden = false,
    contributor_slug = 'probe204-org', full_name = 'Probe Organiser'
  where id = organiser;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Ada First', discoverable = true, handle = 'probe204_ada'
  where id = a;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Bea Second', discoverable = true, handle = 'probe204_bea'
  where id = b;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Cal Third', discoverable = true, handle = 'probe204_cal'
  where id = c;

  insert into public.events (title, date, status, visibility, attendees_visible, created_by)
  values ('Probe offset', now() + interval '7 days', 'published', 'public', 'public', organiser)
  returning id into ev;

  insert into public.rsvps (user_id, event_id, status) values
    (a, ev, 'attending'),
    (b, ev, 'attending'),
    (c, ev, 'attending');

  execute 'set local role anon';

  select count(*) into n from public.people_attending_event(ev);
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' default offset 0 returns all three (under page size)');

  select id into first_id from public.people_attending_event(ev, 0) order by 1 limit 1;
  select id into page2_id from public.people_attending_event(ev, 1) order by 1 limit 1;
  res := array_append(res, (case when first_id is distinct from page2_id then 'PASS' else 'FAIL' end)
    || ' offset 1 skips the first ordered row');

  select count(*) into n from public.people_attending_event(ev, 2);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' offset 2 returns the last one');

  select count(*) into n from public.people_attending_event(ev, 50);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' offset past the end returns zero');

  select count(*) into n from public.people_attending_event(ev, -5);
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' negative offset clamps to 0');

  select count(*) into n from public.people_attending_event(null, 0);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' null event gives zero rows');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
