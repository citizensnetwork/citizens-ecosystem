-- POST-APPLY probe for 233_public_asks. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on real people with throw-away rows, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; b uuid; org uuid; one uuid;
  n bigint; k integer; days integer; most integer; s text; t text; ends timestamptz;
begin
  select count(*) into n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity and relname in ('asks', 'search_words');
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' both tables have RLS');
  res := array_append(res, (case
    when has_column_privilege('anon', 'public.asks', 'what', 'select') and not has_column_privilege('anon', 'public.asks', 'created_by', 'select')
     and not has_any_column_privilege('anon', 'public.asks', 'insert, update') and not has_any_column_privilege('anon', 'public.search_words', 'insert, update')
     and not has_any_column_privilege('authenticated', 'public.search_words', 'insert, update')
     and not has_column_privilege('authenticated', 'public.asks', 'author_name', 'insert') and not has_column_privilege('authenticated', 'public.asks', 'closes_at', 'insert')
     and not has_column_privilege('authenticated', 'public.asks', 'status', 'insert') and not has_column_privilege('authenticated', 'public.asks', 'what', 'update')
     and not has_table_privilege('authenticated', 'public.asks', 'delete')
     and not has_function_privilege('authenticated', 'public.asks_before_insert()', 'execute')
    then 'PASS' else 'FAIL' end) || ' a guest reads and never sees who posted; nobody sets a name, a date or a state');
  select count(*) into n from public.search_words w where 'tutor' = any (w.words) and 'course' = any (w.words);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' tutor and course belong together');
  select count(*) into n from public.service_categories where id = 'tutoring' and parent_id = 'kids-care' and needs_review;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' tutoring can be offered, and is checked first');
  select (x.value ->> 'days')::integer, (x.value ->> 'open_per_person')::integer into days, most from public.app_settings x where x.key = 'asks';

  select p.id into a from public.profiles p where p.deleted_at is null and p.role <> 'admin' and not exists (select 1 from public.asks q where q.created_by = p.id) order by p.id limit 1;
  select p.id into b from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> a order by p.id desc limit 1;
  select c.id into org from public.contributors c where c.deleted_at is null
     and not exists (select 1 from public.team_memberships m where m.contributor_id = c.id and m.member_id = a) limit 1;
  if a is null or b is null or org is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.asks (created_by, what, more) values (a, '  A maths   tutor ', ' ') returning id, what, more, closes_at into one, s, t, ends;
  res := array_append(res, (case when s = 'A maths tutor' and t is null and ends = now() + make_interval(days => days) then 'PASS' else 'FAIL' end) || ' an ask is tidied and closes by itself');
  begin
    insert into public.asks (created_by, what) values (b, 'Somebody else''s ask');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nobody asks as somebody else');
  begin
    insert into public.asks (created_by, contributor_id, what) values (a, org, 'As their organisation');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nor as an organisation they do not own');
  for k in 2..most loop insert into public.asks (created_by, what) values (a, 'Another one ' || k); end loop;
  begin
    insert into public.asks (created_by, what) values (a, 'One too many');
    s := 'FAIL';
  exception when program_limit_exceeded then s := 'PASS'; end;
  res := array_append(res, s || ' a person has at most ' || most || ' open');

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(id) into n from public.asks where id = one;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest sees it');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.asks set status = 'closed' where id = one;
  get diagnostics n = row_count;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nobody closes somebody else''s');
  insert into public.reports (reporter_id, target_type, target_id, reason) values (b, 'ask', one, 'spam');
  res := array_append(res, 'PASS an ask can be reported');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.asks set status = 'answered' where id = one;
  get diagnostics n = row_count;
  begin
    update public.asks set status = 'open' where id = one;
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, (case when n = 1 then s else 'FAIL' end) || ' its owner closes it, and it stays closed');
  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  select count(id) into n from public.asks where id = one;
  execute 'reset role';
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' and then a guest no longer sees it');
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
