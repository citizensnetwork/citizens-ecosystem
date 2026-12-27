-- POST-APPLY probe for 232_comment_removal. RAISE EXCEPTION so nothing persists.
do $probe$
declare
  res text[] := '{}';
  a uuid; room uuid;
  n bigint; s text;
begin
  select p.qual into s from pg_policies p where p.schemaname = 'public' and p.tablename = 'content_comments' and p.policyname = 'content_comments_delete';
  res := array_append(res, (case when s not like '%author_id%' and s like '%lets_week%' then 'PASS' else 'FAIL' end) || ' the rule reads nothing a person may not');
  res := array_append(res, (case when not has_column_privilege('authenticated', 'public.broadcast_messages', 'author_id', 'select') then 'PASS' else 'FAIL' end) || ' nobody got a new right');

  select p.id into a from public.profiles p where p.deleted_at is null and p.role <> 'admin' order by p.id limit 1;
  select w.id into room from public.lets_weeks w join public.lets_activities x on x.id = w.activity_id where x.source = 'connect' and w.closes_at > now() limit 1;
  if a is null or room is null then
    res := array_append(res, 'SKIP removing a comment: no person or room');
    raise exception '%', array_to_string(res, E'\n');
  end if;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.lets_answers (week_id, user_id, coming) values (room, a, true) on conflict (week_id, user_id) do update set coming = true;
  insert into public.content_comments (target_type, target_id, user_id, body) values ('lets_week', room, a, 'Said and taken back');
  delete from public.content_comments where target_id = room and user_id = a and body = 'Said and taken back';
  get diagnostics n = row_count;
  execute 'reset role';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a person removes their own comment');
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
