-- POST-APPLY probe for 241_colours_that_go_together. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on a real organisation with throw-away changes, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  org uuid; boss uuid; other uuid; spot uuid; ev uuid; n bigint; bad text;
begin
  res := array_append(res, (case
    when has_column_privilege('anon', 'public.contributors', 'page_accent', 'select') and has_column_privilege('anon', 'public.contributors', 'page_ground', 'select')
     and has_column_privilege('authenticated', 'public.contributors', 'page_accent', 'select') and has_column_privilege('authenticated', 'public.contributors', 'page_ground', 'select')
     and not has_any_column_privilege('anon', 'public.contributors', 'insert, update') and not has_any_column_privilege('authenticated', 'public.contributors', 'insert, update')
    then 'PASS' else 'FAIL' end) || ' an organisation''s colours are public to read and nobody may write them directly');
  res := array_append(res, (case
    when not has_any_column_privilege('anon', 'public.place_looks', 'insert, update') and not has_any_column_privilege('anon', 'public.listing_details', 'insert, update')
     and has_column_privilege('authenticated', 'public.place_looks', 'ground', 'update') and has_column_privilege('authenticated', 'public.listing_details', 'ground', 'update')
     and (select bool_and(relrowsecurity) from pg_class where oid in ('public.place_looks'::regclass, 'public.listing_details'::regclass, 'public.contributors'::regclass))
    then 'PASS' else 'FAIL' end) || ' a guest only reads them, and row level security is on');
  select (select count(*) from public.contributors where num_nonnulls(page_accent, page_ground) > 0) + (select count(*) from public.place_looks where num_nonnulls(accent, ground) > 0)
    + (select count(*) from public.listing_details where num_nonnulls(colour, accent, ground) > 0) into n;
  res := array_append(res, (case when n = 0 then 'PASS' else 'NOTE' end) || ' nothing changed its colours by itself (' || n || ' have them)');

  select m.contributor_id, m.member_id into org, boss from public.team_memberships m join public.contributors c on c.id = m.contributor_id
   where m.role = 'owner' and m.status = 'active' and c.deleted_at is null and c.contributor_status = 'approved'
   order by not exists (select 1 from public.places p where p.contributor_id = c.id), not exists (select 1 from public.events e where e.contributor_id = c.id), m.contributor_id limit 1;
  select p.id into other from public.profiles p where p.role <> 'admin' and p.deleted_at is null
     and not exists (select 1 from public.team_memberships m where m.contributor_id = org and m.member_id = p.id) order by p.id limit 1;
  if org is null or other is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  foreach bad in array array['red;}', '#FFF', '#1F5F66', 'url(x)'] loop
    begin
      update public.contributors set page_accent = bad where id = org;
      res := array_append(res, 'FAIL kept as a colour: ' || bad);
    exception when check_violation then null;
    end;
    begin
      update public.contributors set page_ground = bad where id = org;
      res := array_append(res, 'FAIL kept as a colour: ' || bad);
    exception when check_violation then null;
    end;
  end loop;
  res := array_append(res, 'PASS only colours are kept');
  update public.contributors set page_colour = '#b80000', page_accent = '#0a0908', page_ground = '#b80000' where id = org;

  select p.id into spot from public.places p where p.contributor_id = org order by p.id limit 1;
  select e.id into ev from public.events e where e.contributor_id = org order by e.id limit 1;
  if spot is not null then delete from public.place_looks where place_id = spot; delete from public.listing_details where place_id = spot; end if;
  if ev is not null then delete from public.listing_details where event_id = ev; end if;

  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  begin
    update public.contributors set page_ground = '#000000' where id = org;
    res := array_append(res, 'FAIL an owner wrote contributors directly');
  exception when insufficient_privilege then res := array_append(res, 'PASS not even an owner writes contributors directly');
  end;
  if spot is null then res := array_append(res, 'SKIP places: that organisation has none');
  else
    insert into public.place_looks (place_id, colour, accent, ground) values (spot, '#1f5f66', '#f2a33a', '#1f5f66');
    res := array_append(res, 'PASS an owner gives a place its colours');
    begin
      insert into public.listing_details (place_id, colour) values (spot, '#1f5f66');
      res := array_append(res, 'FAIL a place kept colours among its details');
    exception when check_violation then res := array_append(res, 'PASS a place keeps its colours in its look alone');
    end;
  end if;
  if ev is null then res := array_append(res, 'SKIP events: that organisation has none');
  else
    insert into public.listing_details (event_id, colour, accent, ground) values (ev, '#1f5f66', '#f2a33a', '#1f5f66');
    res := array_append(res, 'PASS an owner gives an event its own colours');
  end if;

  execute 'reset role';
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  if spot is not null then
    update public.place_looks set ground = '#000000' where place_id = spot;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' somebody else changes no place''s colours');
  end if;
  if ev is not null then
    update public.listing_details set ground = '#000000' where event_id = ev;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' somebody else changes no event''s colours');
  end if;
  execute 'reset role';
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
