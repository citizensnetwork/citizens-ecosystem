-- POST-APPLY probe for 206_list_my_friends. RAISE EXCEPTION so nothing persists.
do $probe$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  res text[] := '{}';
  n bigint;
  nm text;
begin
  select count(*) into n from pg_proc p
    join pg_namespace s on s.oid = p.pronamespace
   where s.nspname = 'public' and p.proname = 'list_my_friends' and p.prosecdef;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' list_my_friends is SECURITY DEFINER');

  res := array_append(res, (case
    when has_function_privilege('authenticated', 'public.list_my_friends(integer)', 'execute')
     and not has_function_privilege('anon', 'public.list_my_friends(integer)', 'execute')
    then 'PASS' else 'FAIL' end) || ' authenticated may execute; anon may not');

  insert into auth.users (id, email) values
    (a, 'probe206-a@probe.example'),
    (b, 'probe206-b@probe.example'),
    (c, 'probe206-c@probe.example');

  update public.profiles set role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Ada Mutual', discoverable = true, handle = 'probe206_ada' where id = a;
  update public.profiles set role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Bea Mutual', discoverable = true, handle = 'probe206_bea' where id = b;
  update public.profiles set role = 'contributor', contributor_status = 'approved', contributor_hidden = false,
    full_name = 'Org Mutual', contributor_slug = 'probe206-org' where id = c;

  insert into public.follows (follower_id, followee_id) values (a, b), (b, a), (a, c), (c, a);

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  execute 'set local role authenticated';

  select count(*) into n from public.list_my_friends(50);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL (' || n || ')' end)
    || ' mutual citizen listed; approved contributor excluded');

  select display_name into nm from public.list_my_friends(50) limit 1;
  res := array_append(res, (case when nm = 'Bea' then 'PASS' else 'FAIL (' || coalesce(nm, 'null') || ')' end)
    || ' display_name is first name');

  execute 'set local role anon';
  begin
    perform public.list_my_friends(10);
    res := array_append(res, 'FAIL anon executed list_my_friends');
  exception when insufficient_privilege then
    res := array_append(res, 'PASS anon cannot execute');
  when others then
    res := array_append(res, 'PASS anon blocked (' || sqlstate || ')');
  end;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
