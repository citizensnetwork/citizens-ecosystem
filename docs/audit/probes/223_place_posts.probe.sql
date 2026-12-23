-- POST-APPLY probe for 223_place_posts. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue; the triggers and the decision are exercised on throw-away rows, with the
-- signed-in person set through request.jwt.claims. A refused function is never called as the owner (journal, 2026-11-14).
do $probe$
declare
  res text[] := '{}';
  n bigint;
  s text;
  r jsonb;
  v_place uuid;
  v_owner uuid;
  v_author uuid;
  v_stranger uuid;
  v_post uuid;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relname = 'place_posts' and c.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' place_posts exists with RLS on');

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'place_posts';
  res := array_append(res, (case when n = 4 then 'PASS' else 'FAIL' end) || ' four policies: guest read, member read, insert, delete');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'place_posts' and cmd = 'UPDATE';
  res := array_append(res, (case when n = 0 and not has_any_column_privilege('authenticated', 'public.place_posts', 'update')
    then 'PASS' else 'FAIL' end) || ' nobody updates a post through the API');
  res := array_append(res, (case
    when has_column_privilege('anon', 'public.place_posts', 'body', 'select')
     and not has_column_privilege('anon', 'public.place_posts', 'decided_by', 'select')
     and not has_column_privilege('authenticated', 'public.place_posts', 'decided_by', 'select')
     and not has_any_column_privilege('anon', 'public.place_posts', 'insert')
     and not has_table_privilege('anon', 'public.place_posts', 'delete')
    then 'PASS' else 'FAIL' end) || ' guests only read, and who decided is private');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.place_posts', 'body', 'insert')
     and not has_column_privilege('authenticated', 'public.place_posts', 'status', 'insert')
     and not has_column_privilege('authenticated', 'public.place_posts', 'author_name', 'insert')
    then 'PASS' else 'FAIL' end) || ' a person never sends the status or the name');
  res := array_append(res, (case
    when has_function_privilege('authenticated', 'public.decide_place_post(uuid, text)', 'execute')
     and not has_function_privilege('anon', 'public.decide_place_post(uuid, text)', 'execute')
     and not has_function_privilege('authenticated', 'public.place_posts_before_insert()', 'execute')
     and not has_function_privilege('authenticated', 'public.place_posts_notify_owner()', 'execute')
    then 'PASS' else 'FAIL' end) || ' only signed-in people can call the decision; the trigger functions are closed');

  select pl.id, pl.created_by into v_place, v_owner
    from public.places pl join public.profiles o on o.id = pl.created_by
   where pl.status = 'published' and o.deleted_at is null and o.role <> 'admin' limit 1;
  select p.id into v_author from public.profiles p
   where p.deleted_at is null and p.role <> 'admin' and p.id <> v_owner
     and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner)
     and not exists (select 1 from public.user_blocks b where p.id in (b.blocker_id, b.blocked_id)) limit 1;
  select p.id into v_stranger from public.profiles p
   where p.deleted_at is null and p.role <> 'admin' and p.id not in (v_owner, v_author)
     and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) limit 1;

  if v_place is null or v_author is null or v_stranger is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people or places');
  else
    perform set_config('request.jwt.claims', json_build_object('sub', v_author, 'role', 'authenticated')::text, true);
    insert into public.place_posts (place_id, author_id, body) values (v_place, v_author, '  A warm welcome here  ') returning id, status into v_post, s;
    res := array_append(res, (case when s = 'pending' then 'PASS' else 'FAIL' end) || ' a visitor''s post waits');
    select count(*) into n from public.place_posts where id = v_post and body = 'A warm welcome here';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the text is trimmed');
    insert into public.place_posts (place_id, author_id, body) values (v_place, v_author, 'Second'), (v_place, v_author, 'Third');
    select count(*) into n from public.notifications where user_id = v_owner and type = 'place_post_waiting' and read = false and data->>'place_id' = v_place::text;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' three waiting posts, one notification');
    begin
      insert into public.place_posts (place_id, author_id, body) values (v_place, v_author, 'Fourth');
      res := array_append(res, 'FAIL a fourth waiting post was accepted');
    exception when program_limit_exceeded then
      res := array_append(res, 'PASS at most three wait per person and place');
    end;
    begin
      insert into public.place_posts (place_id, author_id, body, image_url, image_alt)
      values (v_place, v_stranger, 'Photo', 'https://x.supabase.co/storage/v1/object/public/profile-media/' || v_author || '/a.jpg', 'A photo');
      res := array_append(res, 'FAIL a photo from someone else''s folder was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a photo must sit in the author''s own folder');
    end;

    r := public.decide_place_post(v_post, 'approve');
    res := array_append(res, (case when r->>'reason' = 'not_found' then 'PASS' else 'FAIL' end) || ' the author cannot approve their own post');
    perform set_config('request.jwt.claims', json_build_object('sub', v_stranger, 'role', 'authenticated')::text, true);
    r := public.decide_place_post(v_post, 'approve');
    res := array_append(res, (case when r->>'reason' = 'not_found' then 'PASS' else 'FAIL' end) || ' a stranger gets not_found');

    execute 'set local role anon';
    select count(*) into n from public.place_posts where place_id = v_place and author_id = v_author;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a guest does not see a waiting post');
    execute 'set local role authenticated';
    select count(*) into n from public.place_posts where id = v_post;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor does another signed-in person');

    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.place_posts where id = v_post;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the owner sees it waiting');
    r := public.decide_place_post(v_post, 'approve');
    select count(*) into n from public.notifications where user_id = v_author and type = 'place_post_approved' and data->>'place_id' = v_place::text;
    res := array_append(res, (case when r->>'status' = 'approved' and n >= 1 then 'PASS' else 'FAIL' end) || ' the owner approves and the author hears of it');
    execute 'set local role anon';
    select count(*) into n from public.place_posts where id = v_post;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest sees it once approved (the owner is visible)');
    r := public.decide_place_post(v_post, 'decline');
    execute 'set local role anon';
    select count(*) into n from public.place_posts where id = v_post;
    execute 'reset role';
    res := array_append(res, (case when r->>'status' = 'declined' and n = 0 then 'PASS' else 'FAIL' end) || ' the owner takes it down again');
    insert into public.place_posts (place_id, author_id, body) values (v_place, v_owner, 'From the owner') returning status into s;
    res := array_append(res, (case when s = 'approved' then 'PASS' else 'FAIL' end) || ' the owner''s own post shows at once');
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
