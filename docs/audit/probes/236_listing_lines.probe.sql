-- POST-APPLY probe for 236_listing_lines. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on throw-away rows of real people, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; b uuid; adm uuid; org uuid; pl uuid; sv uuid; mem uuid;
  n bigint; s text; j jsonb;
  probe_day constant date := current_date + 30;
begin
  select count(*) into n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('listing_line_kinds', 'listing_line_choices', 'listing_rechecks', 'public_holidays', 'listing_lines', 'place_closed_days', 'listing_checklists');
  res := array_append(res, (case when n = 7 then 'PASS' else 'FAIL' end) || ' seven tables have RLS');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.listing_lines', 'select') and not has_any_column_privilege('anon', 'public.listing_lines', 'insert, update')
     and not has_table_privilege('anon', 'public.listing_lines', 'delete') and not has_any_column_privilege('anon', 'public.place_closed_days', 'insert, update')
     and not has_any_column_privilege('anon', 'public.listing_checklists', 'select, insert, update')
     and not has_column_privilege('authenticated', 'public.listing_lines', 'place_id', 'update') and not has_column_privilege('authenticated', 'public.listing_lines', 'line', 'update')
     and not has_any_column_privilege('authenticated', 'public.listing_line_kinds', 'insert, update') and not has_any_column_privilege('authenticated', 'public.listing_line_choices', 'insert, update')
     and not has_any_column_privilege('authenticated', 'public.public_holidays', 'insert, update') and not has_any_column_privilege('authenticated', 'public.listing_rechecks', 'insert, update')
    then 'PASS' else 'FAIL' end) || ' a guest only reads, never the private side; nobody moves a row or changes the lists');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[])', 'execute')
     and has_function_privilege('authenticated', 'public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[])', 'execute')
     and not has_function_privilege('authenticated', 'public.untie_services_of_former_owner()', 'execute') and not has_function_privilege('authenticated', 'public.check_listing_lines()', 'execute')
     and not has_function_privilege('authenticated', 'public.check_place_closed_days()', 'execute') and not has_function_privilege('authenticated', 'public.check_service_page()', 'execute')
     and not (select p.prosecdef from pg_proc p where p.oid = 'public.save_listing_lines(uuid, uuid, jsonb, date[], text[], text[])'::regprocedure)
    then 'PASS' else 'FAIL' end) || ' the helpers are closed, and saving runs as whoever asks');
  select count(*) into n from public.listing_line_kinds k where k.how = 'pick' and not exists (select 1 from public.listing_line_choices c where c.line = k.key);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every pick has words to pick from');
  select count(*) into n from public.public_holidays h where (h.day, h.name) in ((date '2027-03-26', 'Good Friday'), (date '2027-03-29', 'Family Day'),
    (date '2027-03-22', 'Human Rights Day (Monday)'), (date '2028-04-14', 'Good Friday'), (date '2030-04-22', 'Family Day'), (date '2027-12-25', 'Christmas Day'));
  res := array_append(res, (case when n = 6 then 'PASS' else 'FAIL' end) || ' Easter and the Mondays fall where they should');

  select p.id into adm from public.profiles p where p.deleted_at is null and p.role = 'admin' order by p.id limit 1;
  select c.id, tm.member_id, pp.id into org, a, pl from public.contributors c
    join public.team_memberships tm on tm.contributor_id = c.id and tm.role = 'owner' and tm.status = 'active'
    join public.profiles p on p.id = tm.member_id and p.role <> 'admin' and p.deleted_at is null
    join public.places pp on pp.contributor_id = c.id
   where c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null order by c.id limit 1;
  select p.id into b from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> a
    and not exists (select 1 from public.team_memberships x where x.contributor_id = org and x.member_id = p.id) order by p.id limit 1;
  if a is null or b is null or org is null or pl is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  perform public.save_listing_lines(_place => pl, _lines => '{"menu": {"words": " https://example.org/menu?x=1 "}, "tune": {"words": "98.2 FM in Pretoria"},
    "seating": {"picks": ["Garden", "On the roof"]}, "services": {"times": [{"n": "Family service", "d": 6, "t": "09:00"}]}}'::jsonb,
    _closed => array[probe_day, probe_day, current_date - 3], _skipped => array['book'], _checked => array['hours']);
  select count(*) into n from public.listing_lines l where l.place_id = pl and l.line in ('menu', 'tune', 'seating', 'services');
  select l.words into s from public.listing_lines l where l.place_id = pl and l.line = 'menu';
  res := array_append(res, (case when n = 4 and s = 'https://example.org/menu?x=1' then 'PASS' else 'FAIL' end) || ' the owner answers four kinds of line in one go');
  select count(*) into n from public.place_closed_days c where c.place_id = pl and c.day in (probe_day, current_date - 3);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a closed day is kept once, and one that is over is not');
  select k.checked into j from public.listing_checklists k where k.place_id = pl and k.skipped @> array['book'];
  res := array_append(res, (case when j ->> 'hours' = current_date::text then 'PASS' else 'FAIL' end) || ' what was set aside and looked at is kept');
  perform public.save_listing_lines(_place => pl, _lines => '{"menu": null, "tune": {"words": "Online only"}}'::jsonb, _checked => array['contact']);
  select string_agg(l.line || '=' || l.words, ',' order by l.line) into s from public.listing_lines l where l.place_id = pl and l.line in ('menu', 'tune', 'seating');
  select k.checked into j from public.listing_checklists k where k.place_id = pl;
  select count(*) into n from public.place_closed_days c where c.place_id = pl and c.day = probe_day;
  res := array_append(res, (case when s = 'seating=,tune=Online only' and j ? 'hours' and j ? 'contact' and n = 1 then 'PASS' else 'FAIL' end) || ' a second save changes only what it names');
  perform public.save_listing_lines(_place => pl, _closed => '{}');
  select count(*) into n from public.place_closed_days c where c.place_id = pl and c.day >= current_date;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' and closed days can go again');
  perform public.save_listing_lines(_contributor => org, _lines => '{"live": {"words": "https://example.org/live"}}'::jsonb);

  foreach s in array array[
    '{"menu": {"words": "javascript:alert(1)"}}', '{"menu": {"words": "http://example.org"}}', '{"menu": {"words": "https://me:pw@example.org/"}}', '{"menu": {"words": "https://example.org/\"onx"}}',
    '{"menu": {"picks": ["Garden"]}}', '{"tune": {"words": "<b>hi</b>"}}', E'{"tune": {"words": "a\u202Eb"}}', '{"seating": {"picks": ["Garden", "garden"]}}', '{"seating": {"picks": ["<i>"]}}',
    '{"services": {"times": [{"n": "x", "d": 7, "t": "09:00"}]}}', '{"services": {"times": [{"n": "x", "d": 1, "t": "25:00"}]}}', '{"services": {"times": [{"n": "x", "d": 1, "t": "09:00", "z": 1}]}}',
    '{"services": {"times": {"n": 1}}}', '{"nosuchline": {"words": "hello"}}'] loop
    begin
      perform public.save_listing_lines(_place => pl, _lines => s::jsonb);
      res := array_append(res, 'FAIL accepted: ' || s);
    exception when check_violation then null; end;
  end loop;
  res := array_append(res, 'PASS wrong links, markup, hidden characters, wrong shapes and unknown lines are refused');
  begin
    insert into public.place_closed_days (place_id, day) select pl, current_date + g from generate_series(100, 170) g;
    s := 'FAIL';
  exception when program_limit_exceeded then s := 'PASS'; end;
  res := array_append(res, s || ' sixty closed days are the most');

  insert into public.offered_services (provider_id, category_id, headline, contributor_id)
  select a, c.id, 'Probe service', org from public.service_categories c where c.parent_id is not null and not c.needs_review order by c.id limit 1 returning id into sv;
  res := array_append(res, (case when sv is not null then 'PASS' else 'FAIL' end) || ' an owner shows a service on their own page');

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin
    perform public.save_listing_lines(_place => pl, _lines => '{"tune": {"words": "Mine now"}}'::jsonb);
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' somebody else cannot save to it');
  begin
    insert into public.listing_lines (place_id, line, words) values (pl, 'menu', 'https://example.org/');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nor write a line directly');
  begin
    insert into public.place_closed_days (place_id, day) values (pl, probe_day);
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nor close the place');
  update public.listing_lines set words = 'x' where place_id = pl;
  get diagnostics n = row_count;
  select count(*) + n into n from public.listing_checklists k where k.place_id = pl;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor change a line, nor see what was set aside');
  begin
    insert into public.offered_services (provider_id, category_id, headline, contributor_id)
    select b, c.id, 'Probe service', org from public.service_categories c where c.parent_id is not null and not c.needs_review order by c.id limit 1;
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nor put a service on somebody else''s page');

  execute 'set local role anon';
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  select count(*) into n from public.listing_lines l where l.place_id = pl or l.contributor_id = org;
  res := array_append(res, (case when n >= 4 then 'PASS' else 'FAIL' end) || ' a guest reads the lines of a listing they can see');
  execute 'reset role';
  update public.contributors set contributor_hidden = true where id = org;
  execute 'set local role anon';
  select count(*) into n from public.listing_lines l where l.contributor_id = org;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' and not of one that is hidden');
  execute 'reset role';
  update public.contributors set contributor_hidden = false where id = org;

  select t.id into mem from public.team_memberships t where t.contributor_id = org and t.member_id = a;
  update public.team_memberships set role = 'viewer' where id = mem;
  select count(*) into n from public.offered_services o where o.id = sv and o.contributor_id is null;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a service leaves the page with the owner who put it there');
  raise exception '%', array_to_string(res, E'\n');
end
$probe$;
