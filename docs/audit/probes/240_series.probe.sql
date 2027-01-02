-- POST-APPLY probe for 240_series. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on throw-away rows of real people, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; b uuid; org uuid; org2 uuid; ev uuid; ev2 uuid;
  sid uuid; aid uuid; i1 uuid; n bigint; m bigint; s text; j jsonb; fld text;
  f1 constant text := '/11111111-1111-4111-8111-111111111111.mp3';
begin
  select count(*) into n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('series_kinds', 'series_sources', 'series', 'series_items', 'series_progress', 'series_keeps');
  res := array_append(res, (case when n = 6 then 'PASS' else 'FAIL' end) || ' six tables have RLS');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.series', 'select') and not has_any_column_privilege('anon', 'public.series', 'insert, update') and not has_table_privilege('anon', 'public.series', 'delete')
     and not has_any_column_privilege('anon', 'public.series_items', 'insert, update') and not has_any_column_privilege('anon', 'public.series_progress', 'select, insert, update')
     and not has_any_column_privilege('anon', 'public.series_keeps', 'select, insert, update') and not has_any_column_privilege('authenticated', 'public.series_kinds', 'insert, update')
     and not has_any_column_privilege('authenticated', 'public.series_sources', 'insert, update') and not has_column_privilege('authenticated', 'public.series', 'contributor_id', 'update')
     and not has_column_privilege('authenticated', 'public.series', 'slug', 'insert, update') and not has_column_privilege('authenticated', 'public.series', 'live', 'insert')
     and not has_column_privilege('authenticated', 'public.series_items', 'yt_gone', 'insert, update') and not has_column_privilege('authenticated', 'public.series_items', 'file_path', 'update')
    then 'PASS' else 'FAIL' end) || ' a guest only reads, never the private side; nobody moves a series or changes the lists');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.save_series(uuid, jsonb, jsonb)', 'execute') and not has_function_privilege('anon', 'public.series_numbers(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.series_has_room(uuid)', 'execute') and has_function_privilege('anon', 'public.series_cards(uuid, uuid[])', 'execute')
     and not has_function_privilege('authenticated', 'public.check_series()', 'execute') and not has_function_privilege('authenticated', 'public.check_series_item()', 'execute')
     and not (select bool_or(p.prosecdef) from pg_proc p where p.oid in ('public.save_series(uuid, jsonb, jsonb)'::regprocedure, 'public.series_cards(uuid, uuid[])'::regprocedure))
    then 'PASS' else 'FAIL' end) || ' the helpers are closed, and saving runs as whoever asks');
  select count(*) into n from storage.buckets k where k.id = 'series-media' and k.file_size_limit = 52428800 and not (k.allowed_mime_types && array['text/html', 'image/svg+xml']);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the bucket takes sound, PDFs and pictures up to 50 MB');

  select c.id, tm.member_id, e.id into org, a, ev from public.contributors c
    join public.team_memberships tm on tm.contributor_id = c.id and tm.role = 'owner' and tm.status = 'active'
    join public.profiles p on p.id = tm.member_id and p.role <> 'admin' and p.deleted_at is null
    left join public.events e on e.contributor_id = c.id and e.visibility = 'public' and e.status = 'published'
   where c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null order by (e.id is null), c.id limit 1;
  select p.id into b from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> a
    and not exists (select 1 from public.team_memberships x where x.contributor_id = org and x.member_id = p.id) order by p.id limit 1;
  select e.id into ev2 from public.events e where e.contributor_id is distinct from org and e.visibility = 'public' and e.status = 'published' limit 1;
  select c.id into org2 from public.contributors c where c.id <> org limit 1;
  if a is null or b is null or org is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  -- the owner makes a course
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.save_series(org, '{"kind": "course", "title": "  Probe   course ", "who": "A Teacher", "learn": ["Host well"], "talk": true, "live": true}',
    jsonb_build_array(
      '{"kind": "video", "youtube_id": "abcdefghijk", "yt_title": "Why we eat", "seconds": 720, "section": "Start here", "body": "Write down three.\nInvite one.", "refs": ["Luke 14:12-14"]}'::jsonb,
      '{"kind": "text", "title": "Read this", "body": "Words"}'::jsonb)
      || case when ev is null then '[]'::jsonb else jsonb_build_array(jsonb_build_object('kind', 'event', 'event_id', ev)) end);
  sid := (j ->> 'id')::uuid;
  select count(*), min(x.title) into n, s from public.series x where x.id = sid and x.live and x.slug like 'probe-course-%';
  select count(*) into m from public.series_items i where i.series_id = sid;
  res := array_append(res, (case when n = 1 and s = 'Probe course' and m = 2 + (ev is not null)::int then 'PASS' else 'FAIL' end) || ' the owner saves a course in one go, and it is live');
  select i.id into i1 from public.series_items i where i.series_id = sid and i.kind = 'text';

  -- somebody else
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  begin perform public.save_series(org, '{"kind": "playlist", "title": "Not mine"}', '[]'); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  update public.series set title = 'Taken' where id = sid; get diagnostics n = row_count;
  delete from public.series_items where series_id = sid; get diagnostics m = row_count;
  res := array_append(res, (case when s = 'refused' and n = 0 and m = 0 then 'PASS' else 'FAIL' end) || ' somebody else changes nothing');
  insert into public.series_progress (user_id, item_id, at_seconds, done_at) values (b, i1, 12, now());
  insert into public.series_keeps (user_id, series_id) values (b, sid);
  begin insert into public.series_progress (user_id, item_id) values (a, i1); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  res := array_append(res, (case when s = 'refused' then 'PASS' else 'FAIL' end) || ' progress is written only as oneself');
  insert into public.content_comments (target_type, target_id, user_id, body) values ('series', sid, b, 'Probe: we did soup');
  select count(*) into n from public.content_comments c where c.target_type = 'series' and c.target_id = sid and c.author_name not like '% %';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a person talks under it by first name');
  begin perform public.series_numbers(org); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  res := array_append(res, (case when s = 'refused' then 'PASS' else 'FAIL' end) || ' somebody else gets no numbers');
  begin insert into storage.objects (bucket_id, name) values ('series-media', org || f1); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  res := array_append(res, (case when s = 'refused' then 'PASS' else 'FAIL' end) || ' somebody else uploads nothing into its folder');

  -- a guest
  perform set_config('request.jwt.claims', '{"role": "anon"}', true);
  execute 'set local role anon';
  select count(*) into n from public.series_items i where i.series_id = sid;
  select count(*) into m from jsonb_array_elements(public.series_cards()) x where x ->> 'id' = sid::text and (x ->> 'parts')::int = 2 + (ev is not null)::int and x ->> 'video' = 'abcdefghijk';
  res := array_append(res, (case when n = 2 + (ev is not null)::int and m = 1 then 'PASS' else 'FAIL' end) || ' a guest reads a live course and its card');

  -- the owner again
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.series_progress; select count(*) into m from public.series_keeps where user_id = b;
  res := array_append(res, (case when n = (select count(*) from public.series_progress p where p.user_id = a) and m = 0 then 'PASS' else 'FAIL' end) || ' nobody reads another person''s progress');
  select x.started, x.finished into n, m from public.series_numbers(org) x where x.series_id = sid;
  res := array_append(res, (case when n = 1 and m = 0 then 'PASS' else 'FAIL' end) || ' the owner sees how many, not who');
  insert into public.content_comments (target_type, target_id, user_id, body) values ('series', sid, a, 'Probe: well done') returning id into aid;
  select count(*) into n from public.content_comments c join public.contributors o on o.id = org where c.id = aid and c.author_name = left(btrim(o.full_name), 40);
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the organisation answers under its own name');
  perform public.save_series(org, jsonb_build_object('id', sid, 'title', 'Probe course two'), jsonb_build_array(jsonb_build_object('id', i1, 'title', 'Read this first'),
    '{"kind": "video", "youtube_id": "zyxwvutsrqp", "yt_title": "New"}'::jsonb));
  select count(*), string_agg(i.kind || ':' || i.position, ',' order by i.position) into n, s from public.series_items i where i.series_id = sid;
  select x.started into m from public.series_numbers(org) x where x.series_id = sid;
  res := array_append(res, (case when s = 'text:0,video:1' and m = 1 then 'PASS' else 'FAIL' end) || ' a new order keeps people''s progress, and what was left out goes');

  s := '';
  begin perform public.save_series(org, '{"kind": "audio", "title": "Probe John", "live": true}', jsonb_build_array(jsonb_build_object('kind', 'audio', 'title', 'John 1', 'file_path', org || f1))); s := s || 'source '; exception when check_violation then null; end;
  begin perform public.save_series(org, '{"kind": "audio", "title": "Probe book", "source": "permission", "live": true}', jsonb_build_array(jsonb_build_object('kind', 'audio', 'title', 'One', 'file_path', org || f1))); s := s || 'who '; exception when check_violation then null; end;
  begin perform public.save_series(org, '{"kind": "playlist", "title": "Probe list"}', '[{"kind": "text", "title": "No", "body": "No"}]'); s := s || 'kind '; exception when check_violation then null; end;
  begin perform public.save_series(org, '{"kind": "course", "title": "Probe file"}', jsonb_build_array(jsonb_build_object('kind', 'file', 'title', 'No', 'file_path', coalesce(org2, gen_random_uuid()) || '/11111111-1111-4111-8111-111111111111.pdf'))); s := s || 'file '; exception when check_violation then null; end;
  begin perform public.save_series(org, '{"kind": "course", "title": "Probe id"}', '[{"kind": "video", "youtube_id": "javascript:x", "yt_title": "No"}]'); s := s || 'id '; exception when check_violation then null; end;
  if ev2 is not null then
    begin perform public.save_series(org, '{"kind": "course", "title": "Probe event"}', jsonb_build_array(jsonb_build_object('kind', 'event', 'event_id', ev2))); s := s || 'event '; exception when check_violation then null; end;
  end if;
  begin j := public.save_series(org, '{"kind": "playlist", "title": "Probe empty"}', '[]'); update public.series set live = true where id = (j ->> 'id')::uuid; s := s || 'empty '; exception when check_violation then null; end;
  res := array_append(res, (case when s = '' then 'PASS' else 'FAIL ' || s end) || ' refused: no source, no permission, a part of the wrong kind, another''s file, a bad video, another''s event, nothing in it');
  j := public.save_series(org, '{"kind": "audio", "title": "Probe John", "source": "kjv", "live": true}', jsonb_build_array(jsonb_build_object('kind', 'audio', 'title', 'John 1', 'file_path', org || f1, 'seconds', 378)));
  res := array_append(res, (case when (select x.live from public.series x where x.id = (j ->> 'id')::uuid) then 'PASS' else 'FAIL' end) || ' a recording goes live once it says whose words it holds');
  insert into storage.objects (bucket_id, name) values ('series-media', org || f1);
  begin insert into storage.objects (bucket_id, name) values ('series-media', org || '/11111111-1111-4111-8111-111111111112.html'); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  res := array_append(res, (case when s = 'refused' then 'PASS' else 'FAIL' end) || ' the owner uploads sound, and never a page');
  execute 'reset role';
  update storage.objects set metadata = '{"size": 999999999}' where bucket_id = 'series-media' and name = org || f1;
  execute 'set local role authenticated';
  begin insert into storage.objects (bucket_id, name) values ('series-media', org || '/11111111-1111-4111-8111-111111111113.mp3'); s := 'let in'; exception when insufficient_privilege then s := 'refused'; end;
  res := array_append(res, (case when s = 'refused' then 'PASS' else 'FAIL' end) || ' a full folder takes no more');

  -- a draft, and a series that goes
  update public.series set live = false where id = sid;
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  select count(*) into n from public.series x where x.id = sid; select count(*) into m from public.content_comments c where c.target_id = sid;
  res := array_append(res, (case when n = 0 and m = 0 then 'PASS' else 'FAIL' end) || ' a draft is not seen, nor what was said under it');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  delete from public.series where id = sid;
  execute 'reset role';
  select (select count(*) from public.content_comments c where c.target_id = sid) + (select count(*) from public.series_progress p where p.item_id = i1) into n;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a deleted series takes its comments and progress with it');
  raise exception '%', array_to_string(res, E'\n');
end
$probe$;
