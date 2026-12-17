-- ════════════════════════════════════════════════════════════════════
--  POST-APPLY probe for migration 218_connect_default_prefs.
--  Synthetic user only. Ends with RAISE EXCEPTION so nothing persists.
--  Checks: allow-list (old keys still work; connect_* accepted; junk refused),
--  connect_reminder enum, grants, search_path, get_my_profile_private read-back.
-- ════════════════════════════════════════════════════════════════════
do $probe$
declare
  u uuid := gen_random_uuid();
  res text[] := '{}';
  t text;
  j jsonb;
  ok boolean;
begin
  insert into auth.users (id, email) values (u, 'probe-connect-pref@probe.example');
  update public.profiles set full_name = 'Probe Connect Pref' where id = u;

  execute $f$ create function pg_temp.as_user(uid uuid) returns void language plpgsql as $b$
    begin
      perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
      perform set_config('request.jwt.claim.sub', uid::text, true);
      execute 'set local role authenticated';
    end $b$ $f$;

  -- grants and search_path (catalogue; do not call as owner to "test" a refuse — that restarts the database)
  res := array_append(res, (case
    when has_function_privilege('authenticated', 'public.update_notification_prefs(jsonb)'::regprocedure, 'execute')
     and not has_function_privilege('anon', 'public.update_notification_prefs(jsonb)'::regprocedure, 'execute')
     and not has_function_privilege('public', 'public.update_notification_prefs(jsonb)'::regprocedure, 'execute')
    then 'PASS' else 'FAIL' end) || ' update_notification_prefs: authenticated execute only');

  -- Postgres stores SET search_path TO '' as proconfig entry search_path="" (quoted empty), not search_path=.
  select exists (
    select 1 from pg_proc
    where oid = 'public.update_notification_prefs(jsonb)'::regprocedure
      and prosecdef
      and (
        'search_path=""' = any (coalesce(proconfig, '{}'::text[]))
        or 'search_path=' = any (coalesce(proconfig, '{}'::text[]))
      )
  ) into ok;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end)
    || ' SECURITY DEFINER with empty search_path');

  -- signed-in: old boolean key still merges
  perform pg_temp.as_user(u);
  select public.update_notification_prefs('{"share_considering": false}'::jsonb) into j;
  res := array_append(res, (case when j->>'share_considering' = 'false' then 'PASS' else 'FAIL' end)
    || ' old key share_considering still merges');

  -- connect_* booleans + reminder
  select public.update_notification_prefs('{"connect_ask": false, "connect_notify": true, "connect_calendar": true, "connect_reminder": "1d"}'::jsonb) into j;
  res := array_append(res, (case
    when j->>'connect_ask' = 'false'
     and j->>'connect_notify' = 'true'
     and j->>'connect_calendar' = 'true'
     and j->>'connect_reminder' = '1d'
     and j->>'share_considering' = 'false'
    then 'PASS' else 'FAIL' end) || ' connect_* keys merge and leave older keys alone');

  select notification_prefs into j from public.get_my_profile_private();
  res := array_append(res, (case when j->>'connect_reminder' = '1d' then 'PASS' else 'FAIL' end)
    || ' owner reads connect_reminder through get_my_profile_private');

  -- refuse unknown key
  begin
    perform public.update_notification_prefs('{"bogus_key": true}'::jsonb);
    ok := false;
  exception when others then
    ok := sqlstate = '22023';
  end;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end) || ' unknown key refused');

  -- refuse non-boolean on a boolean key
  begin
    perform public.update_notification_prefs('{"connect_ask": "no"}'::jsonb);
    ok := false;
  exception when others then
    ok := sqlstate = '22023';
  end;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end) || ' connect_ask rejects non-boolean');

  -- refuse bad reminder
  begin
    perform public.update_notification_prefs('{"connect_reminder": "weekly"}'::jsonb);
    ok := false;
  exception when others then
    ok := sqlstate = '22023';
  end;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end) || ' connect_reminder rejects unknown value');

  -- refuse boolean for reminder
  begin
    perform public.update_notification_prefs('{"connect_reminder": true}'::jsonb);
    ok := false;
  exception when others then
    ok := sqlstate = '22023';
  end;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end) || ' connect_reminder rejects boolean');

  -- no sign-in refused
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  perform set_config('request.jwt.claim.sub', '', true);
  begin
    perform public.update_notification_prefs('{"connect_ask": true}'::jsonb);
    ok := false;
  exception when others then
    ok := sqlstate = '28000';
  end;
  res := array_append(res, (case when ok then 'PASS' else 'FAIL' end) || ' no auth.uid() refused');

  raise notice '%', array_to_string(res, E'\n');
  if exists (select 1 from unnest(res) x where x like 'FAIL%') then
    raise exception '218_connect_default_prefs probe FAILED: %', array_to_string(res, E'\n');
  end if;
  raise exception '218_connect_default_prefs probe PASSED (% checks) — rolling back', array_length(res, 1);
end;
$probe$;
