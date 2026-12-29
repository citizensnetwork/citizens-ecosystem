-- POST-APPLY probe for 234_listing_tags. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on throw-away rows of real people, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  a uuid; b uuid; adm uuid; org uuid; org_owner uuid; ev uuid; dr uuid; soon uuid; one uuid; pl uuid;
  n bigint; m bigint; k integer; most integer; s text; t text; j jsonb;
begin
  -- the database's own clean-up of this block also takes back everything below
  select count(*) into n from pg_class where relnamespace = 'public'::regnamespace and relrowsecurity
    and relname in ('tag_groups', 'tags', 'tag_rules', 'listing_tags', 'listing_hints', 'event_nudges');
  res := array_append(res, (case when n = 6 then 'PASS' else 'FAIL' end) || ' six tables have RLS');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.listing_tags', 'select') and not has_any_column_privilege('anon', 'public.listing_tags', 'insert, update')
     and not has_table_privilege('anon', 'public.listing_tags', 'delete') and not has_any_column_privilege('anon', 'public.tags', 'insert, update')
     and not has_column_privilege('authenticated', 'public.listing_tags', 'put_by', 'insert') and not has_column_privilege('authenticated', 'public.listing_tags', 'event_id', 'update')
     and not has_column_privilege('authenticated', 'public.listing_tags', 'own', 'update') and not has_column_privilege('authenticated', 'public.tags', 'key', 'update')
     and not has_table_privilege('authenticated', 'public.tags', 'delete') and not has_any_column_privilege('authenticated', 'public.tag_rules', 'insert, update')
     and not has_any_column_privilege('authenticated', 'public.listing_hints', 'insert, update')
     and not has_table_privilege('authenticated', 'public.event_nudges', 'select') and not has_table_privilege('anon', 'public.event_nudges', 'select')
    then 'PASS' else 'FAIL' end) || ' a guest only reads; nobody says who put a word there or moves it to another listing');
  res := array_append(res, (case
    when not has_function_privilege('authenticated', 'public.nudge_event_hosts()', 'execute') and not has_function_privilege('anon', 'public.nudge_event_hosts()', 'execute')
     and not has_function_privilege('authenticated', 'public.check_listing_tags()', 'execute')
     and not has_function_privilege('anon', 'public.may_edit_listing_tags(uuid, uuid, uuid)', 'execute')
     and not has_function_privilege('anon', 'public.listing_counts()', 'execute') and has_function_privilege('anon', 'public.listing_words()', 'execute')
    then 'PASS' else 'FAIL' end) || ' the helpers are closed');
  select count(*) into n from public.listing_hints h where exists (select 1 from unnest(h.suggest) x where not exists (select 1 from public.tags g where g.key = x and h.kind = any (g.kinds)));
  select count(*) into m from public.tags;
  res := array_append(res, (case when n = 0 and m >= 40 then 'PASS' else 'FAIL' end) || ' every suggested word is on the list');
  select count(*) into n from cron.job where jobname = 'nudge-event-hosts' and active;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the schedule is there');
  select r.most into most from public.tag_rules r where r.part = 'find';

  select p.id into adm from public.profiles p where p.deleted_at is null and p.role = 'admin' order by p.id limit 1;
  select c.id, tm.member_id into org, org_owner from public.contributors c join public.team_memberships tm on tm.contributor_id = c.id and tm.role = 'owner' and tm.status = 'active'
    join public.profiles p on p.id = tm.member_id and p.role <> 'admin' and p.deleted_at is null
   where c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null order by c.id limit 1;
  select p.id into b from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> org_owner
    and not exists (select 1 from public.team_memberships x where x.contributor_id = org and x.member_id = p.id) order by p.id limit 1;
  a := org_owner;
  if a is null or b is null or adm is null or org is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status, visibility)
  values ('Probe event', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', a, org, 'draft', 'public') returning id into dr;
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status, visibility)
  values ('Probe event two', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', a, org, 'draft', 'public') returning id into ev;
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status, visibility)
  values ('Probe event three', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', a, org, 'draft', 'public') returning id into soon;
  -- nobody hears of these: what the triggers write, a queued push included, is taken back with the rest
  update public.events set status = 'published' where id = ev;
  update public.events set status = 'published', date = now() - interval '1 minute', end_time = now() + interval '1 hour' where id = soon;

  execute 'set local role authenticated';
  insert into public.listing_tags (event_id, key) values (ev, 'games') returning put_by into s;
  insert into public.listing_tags (event_id, key) values (dr, 'games');
  res := array_append(res, (case when s = 'owner' then 'PASS' else 'FAIL' end) || ' the owner tags an event');
  insert into public.listing_tags (event_id, own) values (ev, '  Soup   swap ') returning own, key into s, t;
  res := array_append(res, (case when s = 'Soup swap' and t is null then 'PASS' else 'FAIL' end) || ' and adds a word of their own, tidied');
  insert into public.listing_tags (event_id, own) values (ev, 'potluck') returning own, key into s, t;
  res := array_append(res, (case when s = 'potluck' and t = 'eat-together' then 'PASS' else 'FAIL' end) || ' a word the list looks for is tied to it by itself');
  insert into public.listing_tags (event_id, own) values (ev, 'families') returning own, key into s, t;
  res := array_append(res, (case when s is null and t = 'families' then 'PASS' else 'FAIL' end) || ' a word that is on the list is that word');
  insert into public.listing_tags (event_id, part, own) values (ev, 'know', 'Dogs welcome');
  foreach s in array array['see example.com/x', 'me@example.com', '<b>hi</b>', E'a\u202Eb', '--', repeat('x', 31)] loop
    begin
      insert into public.listing_tags (event_id, own) values (ev, s);
      res := array_append(res, 'FAIL refused: ' || s);
    exception when check_violation then null; end;
  end loop;
  res := array_append(res, 'PASS links, addresses, markup and hidden characters are refused');
  begin
    insert into public.listing_tags (event_id, key) values (ev, 'no-such-word');
    s := 'FAIL';
  exception when check_violation or foreign_key_violation then s := 'PASS'; end;
  res := array_append(res, s || ' a word that is not on the list is refused');
  begin
    update public.listing_tags set key = 'games' where event_id = ev and own = 'Soup swap';
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' an owner cannot tie a word to the list');
  begin
    insert into public.tags (key, label, group_key) values ('probe', 'Probe', 'is');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' nor add to the list');
  begin
    for k in 1..most loop insert into public.listing_tags (event_id, own) values (ev, 'Probe word ' || k); end loop;
    s := 'FAIL';
  exception when program_limit_exceeded then s := 'PASS'; end;
  res := array_append(res, s || ' at most ' || most || ' words');
  insert into public.listing_tags (contributor_id, own) values (org, 'Probe word') returning id into one;
  res := array_append(res, 'PASS an organisation carries words too');
  delete from public.listing_tags where id = one;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', adm, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.tags (key, label, group_key, look_for, fills) values ('probe', 'Probe', 'is', '{probe}', '{friends}');
  update public.listing_tags set key = 'probe' where event_id = ev and own = 'Soup swap';
  get diagnostics n = row_count;
  insert into public.listing_tags (event_id, key) values (ev, 'outdoors') returning put_by into s;
  res := array_append(res, (case when n = 1 and s = 'admin' then 'PASS' else 'FAIL' end) || ' an admin adds to the list, ties a word to it and tags a listing');
  select count(*) into n from public.listing_counts();
  res := array_append(res, (case when n > 0 or not exists (select 1 from public.listing_taps) then 'PASS' else 'FAIL' end) || ' and sees how much each listing is opened');

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  update public.listing_tags set state = 'off' where event_id = ev and key = 'outdoors';
  get diagnostics n = row_count;
  j := public.listing_words() -> ('event:' || ev);
  res := array_append(res, (case when n = 1 and exists (select 1 from jsonb_array_elements(j) x where x ->> 'key' = 'outdoors' and (x ->> 'off')::boolean) then 'PASS' else 'FAIL' end) || ' the owner takes the admin''s word off again, and still sees it');

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  j := public.listing_words();
  res := array_append(res, (case when j ? ('event:' || ev) and not j ? ('event:' || dr) and not exists (select 1 from jsonb_array_elements(j -> ('event:' || ev)) x where x ? 'off') then 'PASS' else 'FAIL' end)
    || ' a stranger reads a public event''s words, not a draft''s, nor one that was taken off');
  begin
    insert into public.listing_tags (event_id, key) values (ev, 'market');
    s := 'FAIL';
  exception when insufficient_privilege then s := 'PASS'; end;
  res := array_append(res, s || ' a stranger tags nothing');
  update public.listing_tags set state = 'off' where event_id = ev;
  get diagnostics n = row_count;
  delete from public.listing_tags where event_id = ev;
  get diagnostics m = row_count;
  res := array_append(res, (case when n = 0 and m = 0 then 'PASS' else 'FAIL' end) || ' and changes nothing');
  select count(*) into n from public.listing_counts();
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor sees what is counted');

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
  j := public.listing_words();
  res := array_append(res, (case when j ? ('event:' || ev) and not j ? ('event:' || dr) then 'PASS' else 'FAIL' end) || ' a guest reads the public ones only');

  execute 'reset role';
  perform public.nudge_event_hosts();
  select count(*) into n from public.notifications x where x.user_id = a and x.type = 'event_host_nudge' and x.data ->> 'event_id' = soon::text;
  perform public.nudge_event_hosts();
  select count(*) into m from public.notifications x where x.type = 'event_host_nudge' and x.data ->> 'event_id' = soon::text and x.user_id in (a, b);
  res := array_append(res, (case when m = n and n = (select coalesce((p.notification_prefs ->> 'event_reminders')::boolean, true)::int from public.profiles p where p.id = a) then 'PASS' else 'FAIL' end)
    || ' whoever runs an event that starts is asked once, nobody else');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
