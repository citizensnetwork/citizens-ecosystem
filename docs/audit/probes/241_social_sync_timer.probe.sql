-- POST-APPLY probe for 241_social_sync_timer. RAISE EXCEPTION so nothing persists.
-- Rights are checked with has_*_privilege (never by calling anything as a switched role).
-- The timer is tried whole inside this block: switched on with a made-up address, ticked once, its ticket taken, switched off.
-- The call it would make waits in pg_net's queue until this block commits, and it never does: nothing leaves the database.
do $probe$
declare
  res text[] := '{}';
  t text := 'public.social_sync_timer';
  f text;
  r text;
  n bigint;
  held boolean;
  was public.social_sync_timer%rowtype;
  sent text;
begin
  res := array_append(res, (case when (select relrowsecurity from pg_class where oid = t::regclass) then 'PASS' else 'FAIL' end) || ' row security is on');
  foreach r in array array['anon', 'authenticated'] loop
    res := array_append(res, (case when not has_table_privilege(r, t, 'select') and not has_table_privilege(r, t, 'insert') and not has_table_privilege(r, t, 'update') and not has_table_privilege(r, t, 'delete')
      then 'PASS' else 'FAIL' end) || ' ' || r || ' has no right on the table');
  end loop;
  res := array_append(res, (case when has_table_privilege('service_role', t, 'select') and has_column_privilege('service_role', t, 'ticket_hash', 'update')
      and not has_column_privilege('service_role', t, 'address', 'update') and not has_table_privilege('service_role', t, 'insert') and not has_table_privilege('service_role', t, 'delete')
    then 'PASS' else 'FAIL' end) || ' the server takes a ticket and can change nothing else');

  foreach f in array array['public.social_sync_tick()', 'public.social_sync_on(text)', 'public.social_sync_off()', 'public.take_social_sync_ticket(text)'] loop
    res := array_append(res, (case when not has_function_privilege('anon', f, 'execute') and not has_function_privilege('authenticated', f, 'execute')
        and has_function_privilege('service_role', f, 'execute') = (f like '%take_social_sync_ticket%')
        and not (select prosecdef from pg_proc where oid = f::regprocedure)
      then 'PASS' else 'FAIL' end) || ' ' || f || ': only whoever should may call it, with their own rights');
  end loop;

  select * into was from public.social_sync_timer;
  res := array_append(res, 'INFO the timer is ' || case when was.id is null then 'off' else 'on' end);

  foreach r in array array['http://a.example/x', 'https://a.example', 'https://a.example/x?y=1', 'https://u@a.example/x', 'https://a.example/x y'] loop
    begin
      perform public.social_sync_on(r);
      res := array_append(res, 'FAIL this address is refused: ' || r);
    exception when check_violation then
      res := array_append(res, 'PASS this address is refused: ' || r);
    end;
  end loop;

  perform public.social_sync_on('https://probe.example/api/x');
  select count(*) into n from cron.job where jobname = 'social-sync' and schedule = '7,22,37,52 * * * *' and active;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' switched on: one job, every 15 minutes');

  res := array_append(res, (case when not public.take_social_sync_ticket(repeat('0', 64)) and not public.take_social_sync_ticket(null) then 'PASS' else 'FAIL' end) || ' with no ticket made, none is good');

  if exists (select 1 from public.contributor_social_accounts) then
    perform public.social_sync_tick();
    select substring(q.headers ->> 'Authorization' from 8) into sent from net.http_request_queue q where q.url = 'https://probe.example/api/x' order by q.id desc limit 1;
    res := array_append(res, (case when sent ~ '^[0-9a-f]{64}$' then 'PASS' else 'FAIL' end) || ' a tick sends a ticket of 64 characters');
    select ticket_hash = extensions.digest(sent, 'sha256') into held from public.social_sync_timer;
    res := array_append(res, (case when held then 'PASS' else 'FAIL' end) || ' only its hash is kept');
    res := array_append(res, (case when not public.take_social_sync_ticket(repeat('0', 64)) then 'PASS' else 'FAIL' end) || ' a wrong ticket is refused');
    res := array_append(res, (case when public.take_social_sync_ticket(sent) then 'PASS' else 'FAIL' end) || ' the right one is good');
    res := array_append(res, (case when not public.take_social_sync_ticket(sent) then 'PASS' else 'FAIL' end) || ' and only once');
    perform public.social_sync_tick();
    select substring(q.headers ->> 'Authorization' from 8) into sent from net.http_request_queue q where q.url = 'https://probe.example/api/x' order by q.id desc limit 1;
    update public.social_sync_timer set ticket_until = now() - interval '1 second';
    res := array_append(res, (case when not public.take_social_sync_ticket(sent) then 'PASS' else 'FAIL' end) || ' a late one is refused');
  else
    res := array_append(res, 'SKIP the tick: no account is connected');
  end if;

  perform public.social_sync_off();
  select count(*) into n from cron.job where jobname = 'social-sync';
  res := array_append(res, (case when n = 0 and not exists (select 1 from public.social_sync_timer) then 'PASS' else 'FAIL' end) || ' switched off: no job and no address left');
  perform public.social_sync_off();
  res := array_append(res, 'PASS switching off twice does no harm');

  raise exception E'PROBE 241 (nothing was kept)\n%', array_to_string(res, E'\n');
end
$probe$;
