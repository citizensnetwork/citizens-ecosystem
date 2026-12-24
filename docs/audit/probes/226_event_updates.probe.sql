-- POST-APPLY probe for 226_event_updates. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue; the rules are exercised on throw-away rows, with the signed-in person set
-- through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  s text;
  v_event uuid;
  v_owner uuid;
  v_visitor uuid;
  v_up uuid;
  v_photo text;
begin
  select count(*) into n from information_schema.columns where table_schema = 'public' and table_name = 'broadcast_messages'
     and column_name in ('image_url', 'image_alt', 'comments_open');
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' an update has a photo, its description and a comments switch');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'broadcast_messages';
  res := array_append(res, (case when n = 4 then 'PASS' else 'FAIL' end) || ' four policies: guest read, member read, insert, update');
  res := array_append(res, (case
    when not has_any_column_privilege('anon', 'public.broadcast_messages', 'insert')
     and not has_any_column_privilege('anon', 'public.broadcast_messages', 'update')
     and not has_table_privilege('anon', 'public.broadcast_messages', 'delete')
     and not has_table_privilege('authenticated', 'public.broadcast_messages', 'delete')
     and not has_table_privilege('authenticated', 'public.broadcast_messages', 'truncate')
     and has_column_privilege('authenticated', 'public.broadcast_messages', 'comments_open', 'update')
     and not has_column_privilege('authenticated', 'public.broadcast_messages', 'body', 'update')
     and not has_column_privilege('authenticated', 'public.broadcast_messages', 'audience_size_at_post', 'insert')
    then 'PASS' else 'FAIL' end) || ' guests only read; a member writes the words once and then only the switch and the removal');
  res := array_append(res, (case
    when not has_function_privilege('authenticated', 'public.broadcast_messages_retire()', 'execute')
     and not has_function_privilege('authenticated', 'public.broadcast_messages_clean()', 'execute')
     and not has_function_privilege('authenticated', 'public.events_delete_updates()', 'execute')
     and not has_function_privilege('authenticated', 'public.aggregate_contributor_analytics_daily(date)', 'execute')
     and not has_function_privilege('anon', 'vision.broadcast_effectiveness(uuid, integer)', 'execute')
    then 'PASS' else 'FAIL' end) || ' the trigger and counting functions are closed');

  select e.id, e.created_by into v_event, v_owner
    from public.events e join public.profiles o on o.id = e.created_by
   where e.status = 'published' and e.visibility = 'public' and o.deleted_at is null and o.role <> 'admin' limit 1;
  select p.id into v_visitor from public.profiles p
   where p.deleted_at is null and p.role <> 'admin' and p.id <> v_owner
     and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) limit 1;

  if v_event is null or v_visitor is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people or events');
  else
    -- the organiser posts
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    v_photo := 'https://x.supabase.co/storage/v1/object/public/profile-media/' || v_owner || '/event-updates/a.jpg';
    execute 'set local role authenticated';
    insert into public.broadcast_messages (contributor_id, entity_type, entity_id, body, image_url, image_alt)
      values (v_owner, 'event', v_event, '  Gates open at eight  ', v_photo, 'The gate') returning id, body into v_up, s;
    execute 'reset role';
    res := array_append(res, (case when s = 'Gates open at eight' then 'PASS' else 'FAIL' end) || ' the organiser posts, and the text is trimmed');
    select count(*) into n from public.map_bubbles where broadcast_id = v_up;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' it stands on the map');

    -- a guest
    perform set_config('request.jwt.claims', '{}', true);
    execute 'set local role anon';
    select count(*) into n from public.broadcast_messages where id = v_up;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest reads it with the event');

    -- a visitor
    perform set_config('request.jwt.claims', json_build_object('sub', v_visitor, 'role', 'authenticated')::text, true);
    begin
      execute 'set local role authenticated';
      insert into public.broadcast_messages (contributor_id, entity_type, entity_id, body) values (v_visitor, 'event', v_event, 'Not mine');
      res := array_append(res, 'FAIL a visitor posted on an event of someone else');
    exception when insufficient_privilege then
      res := array_append(res, 'PASS a visitor cannot post on an event of someone else');
    end;
    begin
      execute 'set local role authenticated';
      insert into public.broadcast_messages (contributor_id, entity_type, entity_id, body) values (v_owner, 'event', v_event, 'In your name');
      res := array_append(res, 'FAIL a visitor posted in the organiser''s name');
    exception when insufficient_privilege then
      res := array_append(res, 'PASS nor in the organiser''s name');
    end;
    execute 'set local role authenticated';
    update public.broadcast_messages set comments_open = false where id = v_up;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor switch its comments');
    insert into public.content_reactions (target_type, target_id, user_id, emoji) values ('event_update', v_up, v_visitor, '🎉');
    insert into public.content_comments (target_type, target_id, user_id, body) values ('event_update', v_up, v_visitor, 'See you there');
    select count(*) into n from public.content_reaction_counts where target_type = 'event_update' and target_id = v_up and count = 1;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a visitor reacts and comments');
    execute 'reset role';

    -- the organiser switches comments off, then removes it
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.content_comments (target_type, target_id, user_id, body) values ('event_update', v_up, v_owner, 'Welcome') returning author_name into s;
    update public.broadcast_messages set comments_open = false where id = v_up;
    execute 'reset role';
    select count(*) into n from public.profiles where id = v_owner and btrim(left(btrim(full_name), 40)) = s;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the organiser answers in the whole name');
    perform set_config('request.jwt.claims', json_build_object('sub', v_visitor, 'role', 'authenticated')::text, true);
    begin
      execute 'set local role authenticated';
      insert into public.content_comments (target_type, target_id, user_id, body) values ('event_update', v_up, v_visitor, 'One more');
      res := array_append(res, 'FAIL a comment was accepted with comments off');
    exception when insufficient_privilege then
      res := array_append(res, 'PASS no comment when comments are off');
    end;
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    update public.broadcast_messages set deleted_at = now() where id = v_up;
    update public.broadcast_messages set deleted_at = null where id = v_up;
    get diagnostics n = row_count;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a removed update never comes back');
    select (select count(*) from public.content_comments where target_id = v_up) + (select count(*) from public.content_reactions where target_id = v_up)
         + (select count(*) from public.content_reaction_counts where target_id = v_up) + (select count(*) from public.map_bubbles where broadcast_id = v_up) into n;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' its reactions, comments and bubble leave with it');
    perform set_config('request.jwt.claims', '{}', true);
    execute 'set local role anon';
    select count(*) into n from public.broadcast_messages where id = v_up;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' and a guest no longer reads it');
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
