-- POST-APPLY probe for 207_citizen_moments. RAISE EXCEPTION so nothing persists.
do $probe$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  res text[] := '{}';
  n bigint;
  mid uuid;
begin
  insert into auth.users (id, email) values
    (a, 'probe207-citizen@probe.example'),
    (b, 'probe207-contrib@probe.example');

  update public.profiles set role = 'citizen', contributor_status = 'not_applied',
    full_name = 'Probe Citizen' where id = a;
  update public.profiles set role = 'contributor', contributor_status = 'approved',
    contributor_hidden = false, full_name = 'Probe Contrib', contributor_slug = 'probe207-c'
    where id = b;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  execute 'set local role authenticated';

  begin
    insert into public.moments (contributor_id, body)
      values (a, 'Citizen note') returning id into mid;
    res := array_append(res, 'PASS citizen can post a Moment');
  exception when others then
    res := array_append(res, 'FAIL citizen post: ' || sqlstate || ' ' || sqlerrm);
  end;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', b::text, true);

  begin
    insert into public.moments (contributor_id, body) values (b, 'Contributor note');
    res := array_append(res, 'PASS approved contributor can still post');
  exception when others then
    res := array_append(res, 'FAIL contributor post: ' || sqlstate);
  end;

  -- Cap still applies to citizens
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform set_config('request.jwt.claim.sub', a::text, true);
  for n in 1..4 loop
    insert into public.moments (contributor_id, body) values (a, 'cap ' || n);
  end loop;
  begin
    insert into public.moments (contributor_id, body) values (a, 'sixth');
    res := array_append(res, 'FAIL sixth live Moment allowed');
  exception when others then
    if sqlerrm like '%moments_limit%' then
      res := array_append(res, 'PASS citizen sixth Moment refused');
    else
      res := array_append(res, 'FAIL unexpected: ' || sqlerrm);
    end if;
  end;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
