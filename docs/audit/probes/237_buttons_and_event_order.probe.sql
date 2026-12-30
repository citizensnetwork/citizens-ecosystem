-- POST-APPLY probe for 237_buttons_and_event_order. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on real listings with throw-away changes, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  org uuid; boss uuid; other uuid; spot uuid; ev uuid; host uuid; n bigint; d jsonb; bad text;
begin
  select count(*) into n from public.display_groups where part = 'rest' and most is null;
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' three kinds have buttons after the main ones');
  select count(*) into n from public.display_options r where r.part = 'rest'
     and not exists (select 1 from public.display_options b where b.surface = r.surface and b.part = 'button' and b.key = r.key);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' any button can be a main one');
  select count(*) into n from public.display_options where part = 'button' and sort >= 10 and is_default;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' the new main buttons are nobody''s default');
  res := array_append(res, (case
    when not has_any_column_privilege('anon', 'public.listing_details', 'insert, update') and not has_any_column_privilege('anon', 'public.place_looks', 'insert, update')
     and has_column_privilege('anon', 'public.listing_details', 'sections', 'select') and has_column_privilege('anon', 'public.place_looks', 'rest', 'select')
     and has_column_privilege('authenticated', 'public.listing_details', 'rest', 'update') and not has_column_privilege('authenticated', 'public.listing_details', 'event_id', 'update')
    then 'PASS' else 'FAIL' end) || ' a guest only reads; an event''s row cannot be moved to another event');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.check_display_keys(text, text, text[])', 'execute') and not has_function_privilege('authenticated', 'public.check_listing_order()', 'execute')
     and not has_function_privilege('authenticated', 'public.check_place_look_rest()', 'execute')
    then 'PASS' else 'FAIL' end) || ' the checks are not for calling');
  select count(*) into n from public.listing_details where num_nonnulls(sections, buttons, rest) > 0;
  res := array_append(res, (case when n = 0 then 'PASS' else 'NOTE' end) || ' no event changed its order by itself (' || n || ' have one)');

  select e.id, m.contributor_id, m.member_id into ev, org, boss from public.events e join public.team_memberships m on m.contributor_id = e.contributor_id
   where m.role = 'owner' and m.status = 'active' and e.visibility = 'public' and e.status = 'published' order by e.id limit 1;
  select p.id into other from public.profiles p where p.role <> 'admin' and p.deleted_at is null and p.id is distinct from boss
     and not exists (select 1 from public.team_memberships m where m.contributor_id = org and m.member_id = p.id) order by p.id limit 1;
  if ev is null or other is null then
    res := array_append(res, 'SKIP an event: nobody''s to try');
  else
    delete from public.listing_details where event_id = ev;
    perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.listing_details (event_id, sections, buttons, rest)
    values (ev, array['details', 'updates', 'gallery', 'socials'], array['share', 'directions'], array['consider', 'calendar']);
    res := array_append(res, 'PASS an owner sets out one event');
    foreach bad in array array[
      $q$update public.listing_details set sections = array['nonsense'] where event_id = $1$q$, $q$update public.listing_details set sections = array['gallery', 'gallery'] where event_id = $1$q$,
      $q$update public.listing_details set buttons = array['share', 'directions', 'website'] where event_id = $1$q$, $q$update public.listing_details set rest = array['apply'] where event_id = $1$q$] loop
      begin
        execute bad using ev;
        res := array_append(res, 'FAIL kept: ' || bad);
      exception when check_violation then res := array_append(res, 'PASS refused: ' || substring(bad from 'set (.*) where'));
      end;
    end loop;
    perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
    update public.listing_details set sections = array['gallery'] where event_id = ev;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger changes nothing');
    execute 'reset role';
  end if;

  select p.id, p.contributor_id, m.member_id into spot, org, boss from public.places p join public.team_memberships m on m.contributor_id = p.contributor_id
   where m.role = 'owner' and m.status = 'active' order by p.id limit 1;
  if spot is null then res := array_append(res, 'SKIP places: nobody has one');
  else
    delete from public.place_looks where place_id = spot;
    perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    insert into public.place_looks (place_id, rest) values (spot, array['share', 'website']);
    begin
      update public.place_looks set rest = array['consider'] where place_id = spot;
      res := array_append(res, 'FAIL a place kept a button only events have');
    exception when check_violation then res := array_append(res, 'PASS a place keeps its own buttons, and only those it can have');
    end;
    begin
      insert into public.listing_details (place_id, sections) values (spot, array['gallery']) on conflict do nothing;
      get diagnostics n = row_count;
      res := array_append(res, (case when n = 0 then 'SKIP' else 'FAIL' end) || ' a place has no order in listing_details');
    exception when check_violation then res := array_append(res, 'PASS a place has no order in listing_details');
    end;
    delete from public.contributor_display where contributor_id = org and part = 'rest' and surface = 'contributor';
    insert into public.contributor_display (contributor_id, surface, part, keys) values (org, 'contributor', 'rest', array['share', 'save']);
    d := public.display_for(org) -> 'contributor' -> 'rest';
    res := array_append(res, (case when d -> 'show' = '["share","save"]'::jsonb and (d ->> 'chosen')::boolean then 'PASS' else 'FAIL' end) || ' an organisation orders its own, and the page reads it');
    execute 'reset role';
  end if;
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
