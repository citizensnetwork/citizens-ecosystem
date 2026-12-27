-- POST-APPLY probe for 231_lets_rooms (needs 232 as well: it removes a comment). RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on real people with throw-away rows, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  ids uuid[];
  a uuid; b uuid; c uuid;
  room uuid; mine uuid; act uuid; poll uuid;
  n bigint; k integer; s text; t integer[];
begin
  select count(*) into n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
     and relname in ('lets_activities', 'lets_weeks', 'lets_answers', 'lets_polls', 'lets_poll_votes');
  res := array_append(res, (case when n = 5 then 'PASS' else 'FAIL' end) || ' the five tables have RLS');
  res := array_append(res, (case
    when not has_table_privilege('anon', 'public.lets_answers', 'select') and not has_table_privilege('anon', 'public.lets_poll_votes', 'select')
     and not has_any_column_privilege('anon', 'public.lets_activities', 'insert') and not has_any_column_privilege('anon', 'public.lets_polls', 'insert')
     and not has_any_column_privilege('authenticated', 'public.lets_weeks', 'insert, update')
     and not has_column_privilege('authenticated', 'public.lets_activities', 'source', 'insert')
     and not has_column_privilege('authenticated', 'public.lets_polls', 'tally', 'insert')
     and not has_any_column_privilege('authenticated', 'public.lets_polls', 'update')
     and not has_table_privilege('authenticated', 'public.lets_activities', 'delete')
    then 'PASS' else 'FAIL' end) || ' a guest only reads what is public; nobody writes a total, a room or a source');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.lets_people(uuid, boolean, integer)', 'execute')
     and has_function_privilege('authenticated', 'public.lets_people(uuid, boolean, integer)', 'execute')
     and not has_function_privilege('authenticated', 'public.lets_open_week()', 'execute')
     and not has_function_privilege('authenticated', 'public.lets_setting(text, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.first_name_of(uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' names are for signed-in people; the inner functions are closed');
  select count(*) into n from public.lets_weeks w join public.lets_activities x on x.id = w.activity_id where x.source = 'connect' and w.closes_at > now();
  res := array_append(res, (case when n = public.lets_setting('per_week', '4')::integer then 'PASS' else 'FAIL' end) || ' this week has its Connect rooms: ' || n);
  k := public.lets_open_week();
  res := array_append(res, (case when k = 0 then 'PASS' else 'FAIL' end) || ' opening the week again adds nothing');
  select count(*) into n from pg_constraint where conname = 'events_lets_starter_known' and contype = 'f' and convalidated;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a gathering belongs to an activity');

  select array_agg(q.id) into ids from (
    select p.id from public.profiles p where p.deleted_at is null and p.role <> 'admin'
       and not exists (select 1 from public.user_blocks x where p.id in (x.blocker_id, x.blocked_id)) order by p.discoverable desc nulls last, p.id limit 3) q;
  a := ids[1]; b := ids[2]; c := ids[3];
  select w.id into room from public.lets_weeks w join public.lets_activities x on x.id = w.activity_id where x.source = 'connect' and w.closes_at > now() limit 1;
  if c is null or room is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people or rooms');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  -- a says yes, b says not this time
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    insert into public.content_comments (target_type, target_id, user_id, body) values ('lets_week', room, a, 'Too early');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' no comment before "I''m in"');
  insert into public.lets_answers (week_id, user_id, coming) values (room, a, true);
  begin
    insert into public.lets_answers (week_id, user_id, coming) values (room, b, true);
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nobody answers for somebody else');
  insert into public.content_comments (target_type, target_id, user_id, body) values ('lets_week', room, a, '  See you there  ');
  insert into public.lets_polls (week_id, created_by, question, options) values (room, a, ' Where do we  meet? ', array['The park', ' ', 'The hall']) returning id into poll;
  select p.question || '/' || cardinality(p.options) || '/' || p.tally::text into s from public.lets_polls p where p.id = poll;
  res := array_append(res, (case when s = 'Where do we meet?/2/{0,0}' then 'PASS' else 'FAIL ' || s end) || ' a poll is trimmed and starts at nought');
  insert into public.lets_poll_votes (poll_id, user_id, choice) values (poll, a, 1);
  update public.lets_poll_votes set choice = 2 where poll_id = poll and user_id = a;
  select p.tally into t from public.lets_polls p where p.id = poll;
  res := array_append(res, (case when t = array[0, 1] then 'PASS' else 'FAIL' end) || ' a vote moves, and counts once');
  begin
    update public.lets_poll_votes set choice = 3 where poll_id = poll and user_id = a;
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' an answer that is not there cannot be chosen');
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.lets_answers (week_id, user_id, coming) values (room, b, false);
  begin
    insert into public.lets_poll_votes (poll_id, user_id, choice) values (poll, b, 1);
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' who isn''t coming doesn''t vote');
  select count(*) into n from public.lets_answers;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a person reads only their own answer');
  select count(*) into n from public.lets_people(room, true) x where x.id = a;
  select n + count(*) into n from public.lets_people(room, false) x where x.id = b;
  execute 'reset role';
  select count(*) into k from public.profiles p where p.id in (a, b) and p.discoverable;
  res := array_append(res, (case when n = k then 'PASS' else 'FAIL' end) || ' who is coming and who isn''t can be seen, if they let themselves be: ' || n || ' of 2');
  execute 'set local role authenticated';
  delete from public.lets_polls where id = poll;
  delete from public.content_comments where target_id = room and user_id = a;
  execute 'reset role';
  select count(*) into n from public.lets_polls where id = poll;
  select n + count(*) into n from public.content_comments where target_id = room and user_id = a;
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' nobody removes what somebody else wrote');
  select w.coming_count into k from public.lets_weeks w where w.id = room;
  res := array_append(res, (case when k = 1 + (select count(*) from public.lets_answers x where x.week_id = room and x.coming and x.user_id not in (a, b)) then 'PASS' else 'FAIL' end) || ' the total counts who is coming');
  insert into public.user_blocks (blocker_id, blocked_id) values (a, c);
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.lets_people(room, true) x where x.id = a;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a block hides them');

  -- c makes their own
  insert into public.lets_activities (words, line, category, icon, created_by) values ('  Fix   bikes ', 'Bring a spanner and a smile', 'community-upliftment', 'Hammer', c)
    returning id, slug into act, s;
  res := array_append(res, (case when s ~ '^fix-bikes-[0-9a-f]{8}$' then 'PASS' else 'FAIL ' || s end) || ' a community activity gets its address');
  select w.id into mine from public.lets_weeks w where w.activity_id = act and w.coming_count = 1;
  res := array_append(res, (case when mine is not null then 'PASS' else 'FAIL' end) || ' and its room, with its maker in it');
  insert into public.lets_activities (words, line, category, icon, created_by) values ('Fix more bikes', 'Bring a spanner and a smile', 'community-upliftment', 'Hammer', c);
  begin
    insert into public.lets_activities (words, line, category, icon, created_by) values ('Fix all bikes', 'Bring a spanner and a smile', 'community-upliftment', 'Hammer', c);
    s := 'FAIL';
  exception when others then s := case when sqlerrm = 'lets_activity_limit' then 'PASS' else 'FAIL ' || sqlerrm end; end;
  res := array_append(res, s || ' a person has two open at most');
  update public.lets_activities set status = 'closed' where id = act;
  execute 'reset role';

  perform set_config('request.jwt.claims', '{}', true);
  execute 'set local role anon';
  select count(*) into n from public.lets_weeks w where w.id in (room, mine);
  execute 'reset role';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest sees an open room and not a closed one');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
