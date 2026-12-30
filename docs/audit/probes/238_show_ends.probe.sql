-- POST-APPLY probe for 238_show_ends. RAISE EXCEPTION so nothing persists.
-- The rules are exercised on throw-away rows of real people, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; org uuid;
  n bigint; s text;
begin
  select count(*) into n from public.listing_line_kinds k where k.ends <> (k.key in ('shows', 'services'));
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' shows and service times have an end, and nothing else does');
  res := array_append(res, (case
    when has_column_privilege('anon', 'public.listing_line_kinds', 'ends', 'select') and has_column_privilege('authenticated', 'public.listing_line_kinds', 'ends', 'select')
     and not has_any_column_privilege('anon', 'public.listing_line_kinds', 'insert, update') and not has_any_column_privilege('authenticated', 'public.listing_line_kinds', 'insert, update')
     and not has_function_privilege('anon', 'public.check_listing_lines()', 'execute') and not has_function_privilege('authenticated', 'public.check_listing_lines()', 'execute')
     and not (select p.prosecdef from pg_proc p where p.oid = 'public.check_listing_lines()'::regprocedure)
    then 'PASS' else 'FAIL' end) || ' everybody reads it, nobody changes it or calls the check');
  -- every saved line still passes the check: writing it back as it is changes nothing but its date
  begin
    update public.listing_lines set times = times where times <> '[]'::jsonb;
    get diagnostics n = row_count;
    s := 'PASS';
  exception when check_violation then s := 'FAIL'; end;
  res := array_append(res, s || ' what was saved before is still right (' || n || ' lines)');

  select c.id, tm.member_id into org, a from public.contributors c
    join public.team_memberships tm on tm.contributor_id = c.id and tm.role = 'owner' and tm.status = 'active'
    join public.profiles p on p.id = tm.member_id and p.role <> 'admin' and p.deleted_at is null
   where c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null order by c.id limit 1;
  if a is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.save_listing_lines(_contributor => org, _lines => jsonb_build_object('shows', jsonb_build_object('times',
    (select jsonb_agg(jsonb_build_object('n', 'Morning Drive', 'd', d, 't', '06:00', 'e', '09:00')) from generate_series(0, 4) d)
    || '[{"n": "Night shift", "d": 5, "t": "22:00", "e": "02:00"}, {"n": "Sunday songs", "d": 6, "t": "09:00"}]'::jsonb)));
  select jsonb_array_length(l.times) into n from public.listing_lines l where l.contributor_id = org and l.line = 'shows';
  res := array_append(res, (case when n = 7 then 'PASS' else 'FAIL' end) || ' a show on five days with an end, one past midnight, and one without');
  perform public.save_listing_lines(_contributor => org, _lines => jsonb_build_object('shows', jsonb_build_object('times',
    (select jsonb_agg(jsonb_build_object('n', 'Show ' || i, 'd', d, 't', '06:00')) from generate_series(1, 40) i, generate_series(0, 6) d))));
  select jsonb_array_length(l.times) into n from public.listing_lines l where l.contributor_id = org and l.line = 'shows';
  res := array_append(res, (case when n = 280 then 'PASS' else 'FAIL' end) || ' forty shows on every day fit');
  begin
    perform public.save_listing_lines(_contributor => org, _lines => jsonb_build_object('shows', jsonb_build_object('times',
      (select jsonb_agg(jsonb_build_object('n', 'Show', 'd', 0, 't', '06:00')) from generate_series(1, 281)))));
    s := 'FAIL';
  exception when check_violation then s := 'PASS'; end;
  res := array_append(res, s || ' and more do not');
  foreach s in array array['"e": "24:00"', '"e": "6"', '"e": 9', '"e": null', '"e": ""', '"e": "06:00"', '"e": "<b>"', '"e": "09:00", "z": 1'] loop
    begin
      perform public.save_listing_lines(_contributor => org, _lines => ('{"shows": {"times": [{"n": "x", "d": 1, "t": "06:00", ' || s || '}]}}')::jsonb);
      res := array_append(res, 'FAIL accepted: ' || s);
    exception when check_violation then null; end;
  end loop;
  res := array_append(res, 'PASS an end that is no time, or the start itself, is refused');
  execute 'reset role';
  update public.listing_line_kinds set ends = false where key = 'shows';
  execute 'set local role authenticated';
  begin
    perform public.save_listing_lines(_contributor => org, _lines => '{"shows": {"times": [{"n": "x", "d": 1, "t": "06:00", "e": "09:00"}]}}'::jsonb);
    s := 'FAIL';
  exception when check_violation then s := 'PASS'; end;
  res := array_append(res, s || ' and so is one on a line that has none');
  execute 'reset role';
  raise exception '%', array_to_string(res, E'\n');
end
$probe$;
