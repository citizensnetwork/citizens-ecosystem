-- ════════════════════════════════════════════════════════════════════
--  POST-APPLY probe for migration 203_people_attending.
--  Synthetic people only. Ends with RAISE EXCEPTION so NOTHING persists.
--  The error text is one PASS or FAIL per line.
-- ════════════════════════════════════════════════════════════════════
do $probe$
declare
  organiser uuid := gen_random_uuid();
  visible uuid := gen_random_uuid();
  hidden uuid := gen_random_uuid();
  stranger uuid := gen_random_uuid();
  blocker uuid := gen_random_uuid();
  ev_auth uuid;
  ev_public uuid;
  ev_count uuid;
  ev_priv uuid;
  res text[] := '{}';
  n bigint;
  nm text;
  cols text;
begin
  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'people_attending_event' and p.prosecdef;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' people_attending_event is SECURITY DEFINER');

  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'people_attending_event'
     and coalesce(p.proconfig, '{}') && array['search_path=""'];
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' people_attending_event pins empty search_path');

  res := array_append(res, (case
    when has_function_privilege('anon', 'public.people_attending_event(uuid)', 'execute')
     and has_function_privilege('authenticated', 'public.people_attending_event(uuid)', 'execute')
     and has_function_privilege('service_role', 'public.people_attending_event(uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' anon, authenticated and service_role may execute');

  select pg_get_function_result('public.people_attending_event(uuid)'::regprocedure) into cols;
  res := array_append(res, (case when cols = 'TABLE(id uuid, display_name text, avatar_url text, handle text)' then 'PASS' else 'FAIL' end)
    || ' returns only id, display_name, avatar_url, handle (' || cols || ')');

  insert into auth.users (id, email) values
    (organiser, 'probe203-org@probe.example'),
    (visible, 'probe203-visible@probe.example'),
    (hidden, 'probe203-hidden@probe.example'),
    (stranger, 'probe203-stranger@probe.example'),
    (blocker, 'probe203-blocker@probe.example');

  update public.profiles set
    role = 'contributor', contributor_status = 'approved', contributor_hidden = false,
    contributor_slug = 'probe203-org', full_name = 'Probe Organiser'
  where id = organiser;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Visible First Last', discoverable = true, handle = 'probe_visible'
  where id = visible;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Hidden Person', discoverable = false, handle = 'probe_hidden'
  where id = hidden;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Stranger Person', discoverable = true, handle = 'probe_stranger'
  where id = stranger;
  update public.profiles set
    role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Blocker Person', discoverable = true, handle = 'probe_blocker'
  where id = blocker;

  insert into public.events (title, date, status, visibility, attendees_visible, created_by)
  values ('Probe auth attendees', now() + interval '7 days', 'published', 'public', 'authenticated', organiser)
  returning id into ev_auth;
  insert into public.events (title, date, status, visibility, attendees_visible, created_by)
  values ('Probe public attendees', now() + interval '7 days', 'published', 'public', 'public', organiser)
  returning id into ev_public;
  insert into public.events (title, date, status, visibility, attendees_visible, created_by)
  values ('Probe count only', now() + interval '7 days', 'published', 'public', 'count_only', organiser)
  returning id into ev_count;
  insert into public.events (title, date, status, visibility, attendees_visible, created_by)
  values ('Probe private', now() + interval '7 days', 'published', 'private', 'public', organiser)
  returning id into ev_priv;

  insert into public.rsvps (user_id, event_id, status) values
    (visible, ev_auth, 'attending'),
    (hidden, ev_auth, 'attending'),
    (visible, ev_public, 'attending'),
    (hidden, ev_public, 'attending'),
    (visible, ev_count, 'attending'),
    (visible, ev_priv, 'attending'),
    (blocker, ev_auth, 'attending');

  insert into public.user_blocks (blocker_id, blocked_id) values (blocker, stranger);

  execute $f$ create function pg_temp.as_user(u uuid) returns void language plpgsql as $b$
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', u::text, true);
      execute 'set local role authenticated';
    end $b$ $f$;

  perform pg_temp.as_user(stranger);
  select count(*) into n from public.people_attending_event(ev_auth);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' authenticated sees one discoverable attendee on auth-mode event');

  select display_name into nm from public.people_attending_event(ev_auth) limit 1;
  res := array_append(res, (case when nm = 'Visible' then 'PASS' else 'FAIL (' || coalesce(nm, 'null') || ')' end)
    || ' display_name is first name only');

  select count(*) into n from public.people_attending_event(ev_count);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' count_only returns no identity rows');

  select count(*) into n from public.people_attending_event(ev_priv);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' private event returns nothing to a stranger');

  select count(*) into n from public.people_attending_event(ev_auth) where id = blocker;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' blocked discoverable attendee is omitted');

  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';

  select count(*) into n from public.people_attending_event(ev_public);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' anon sees discoverable attendee on public-mode event');

  select count(*) into n from public.people_attending_event(ev_auth);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' anon sees nobody on authenticated-mode event');

  execute 'reset role';
  update public.rsvps set status = 'considering' where user_id = visible and event_id = ev_public;
  execute 'set local role anon';
  select count(*) into n from public.people_attending_event(ev_public);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' considering RSVP is never listed');

  select count(*) into n from public.people_attending_event(null);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end)
    || ' null event gives zero rows');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
