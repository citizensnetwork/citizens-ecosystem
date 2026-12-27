-- POST-APPLY probe for 230_person_details. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on real people with throw-away rows, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; b uuid; c uuid; o uuid;
  n bigint; conv uuid; refused boolean; r record;
begin
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'person_details';
  res := array_append(res, (case when n = 3 and (select relrowsecurity from pg_class where oid = 'public.person_details'::regclass) then 'PASS' else 'FAIL' end) || ' person_details has RLS and three own-row policies');
  res := array_append(res, (case when not has_table_privilege('anon', 'public.person_details', 'select') and not has_table_privilege('authenticated', 'public.person_details', 'delete') then 'PASS' else 'FAIL' end) || ' a guest reads nothing');
  res := array_append(res, (case
    when not has_function_privilege('authenticated', 'public.are_friends(uuid, uuid)', 'execute')
     and not has_function_privilege('authenticated', 'public.takes_messages(uuid, boolean)', 'execute')
     and not has_function_privilege('anon', 'public.leave_team(uuid)', 'execute')
     and has_function_privilege('anon', 'public.person_details_shown(uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' the two inner questions are closed, the page is open');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'user_interests' and cmd = 'SELECT' and qual = 'true';
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' interests are private');

  select array_agg(id) into strict r from (
    select p.id from public.profiles p where p.deleted_at is null and p.role <> 'admin'
      and not exists (select 1 from public.user_blocks x where p.id in (x.blocker_id, x.blocked_id))
      and not exists (select 1 from public.offered_services s where s.provider_id = p.id)
      and not exists (select 1 from public.conversation_participants m where m.user_id = p.id)
      and not exists (select 1 from public.team_memberships t where t.member_id = p.id)
      and not exists (select 1 from public.follows f where p.id in (f.follower_id, f.followee_id))
    order by p.id limit 3) q;
  a := r.array_agg[1]; b := r.array_agg[2]; c := r.array_agg[3];
  if c is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
  else
    update public.profiles set discoverable = false where id = a;
    insert into public.person_details (profile_id, home_area, whatsapp_number, message_from) values (a, 'Hatfield', '+27821234567', 'friends');
    insert into public.follows (follower_id, followee_id) values (a, b);
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    select count(*) into n from public.list_my_new_followers() where id = a;
    insert into public.follows (follower_id, followee_id) values (b, a);
    res := array_append(res, (case when n = 1 and not exists (select 1 from public.list_my_new_followers() where id = a) then 'PASS' else 'FAIL' end) || ' a new follower shows until followed back');

    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    select * into r from public.person_details_shown(a);
    res := array_append(res, (case when r.home_area = 'Hatfield' and r.whatsapp_number is not null then 'PASS' else 'FAIL' end) || ' a friend sees the details of a private person');
    conv := public.find_or_create_conversation(b, a);
    res := array_append(res, (case when conv is not null then 'PASS' else 'FAIL' end) || ' a friend may write');

    perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
    select count(*) into n from public.person_details_shown(a);
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger sees nothing of a private person');
    refused := false;
    begin perform public.find_or_create_conversation(c, a); exception when insufficient_privilege then refused := true; end;
    res := array_append(res, (case when refused then 'PASS' else 'FAIL' end) || ' a stranger may not write to friends only');

    update public.profiles set discoverable = true where id = a;
    select * into r from public.person_details_shown(a);
    res := array_append(res, (case when r.home_area = 'Hatfield' and r.whatsapp_number is null then 'PASS' else 'FAIL' end) || ' a stranger never gets the number');
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    select count(*) into n from public.person_details_shown(a);
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest opens an open page');

    update public.person_details set message_from = 'nobody' where profile_id = a;
    perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
    res := array_append(res, (case when public.find_or_create_conversation(b, a) = conv then 'PASS' else 'FAIL' end) || ' a conversation that exists goes on');
    res := array_append(res, (case when public.find_or_create_conversation(b, c) is not null then 'PASS' else 'FAIL' end) || ' no row means everyone');

    select t.contributor_id into o from public.team_memberships t where t.role = 'owner' and t.status = 'active' limit 1;
    if o is not null then
      insert into public.team_memberships (contributor_id, member_id, role, status) values (o, c, 'editor', 'active');
      perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
      res := array_append(res, (case when public.leave_team(o) and not public.leave_team(o) then 'PASS' else 'FAIL' end) || ' an editor leaves, once');
      select t.member_id into a from public.team_memberships t where t.contributor_id = o and t.role = 'owner' and t.status = 'active' limit 1;
      perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
      res := array_append(res, (case when not public.leave_team(o) then 'PASS' else 'FAIL' end) || ' an owner cannot walk out');
    end if;
  end if;
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
