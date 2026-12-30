-- POST-APPLY probe for 235_page_look. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the rules are exercised on a real organisation with throw-away changes, the caller set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  org uuid; boss uuid; other uuid; spot uuid; n bigint; d jsonb; keys text[]; bad text;
begin
  res := array_append(res, (case
    when has_column_privilege('anon', 'public.contributors', 'page_colour', 'select') and has_column_privilege('anon', 'public.contributors', 'page_plain', 'select')
     and has_column_privilege('authenticated', 'public.contributors', 'page_colour', 'select')
     and not has_any_column_privilege('anon', 'public.contributors', 'insert, update') and not has_any_column_privilege('authenticated', 'public.contributors', 'insert, update')
    then 'PASS' else 'FAIL' end) || ' the look is public to read and nobody may write it directly');
  res := array_append(res, (case
    when (select relrowsecurity from pg_class where oid = 'public.place_looks'::regclass) and has_table_privilege('anon', 'public.place_looks', 'select')
     and not has_any_column_privilege('anon', 'public.place_looks', 'insert, update') and not has_table_privilege('anon', 'public.place_looks', 'delete')
     and not has_function_privilege('authenticated', 'public.check_place_look()', 'execute')
    then 'PASS' else 'FAIL' end) || ' a place''s look has RLS and a guest only reads it');
  select count(*) into n from public.contributors where page_colour is not null or page_plain;
  res := array_append(res, (case when n = 0 then 'PASS' else 'NOTE' end) || ' no page changed its look by itself (' || n || ' have one)');
  select count(*) into n from public.display_options where surface = 'page' and part = 'section' and is_default;
  res := array_append(res, (case when n = 11 then 'PASS' else 'FAIL' end) || ' eleven parts of a page can be put in order');

  select m.contributor_id, m.member_id into org, boss from public.team_memberships m join public.contributors c on c.id = m.contributor_id
   where m.role = 'owner' and m.status = 'active' and c.deleted_at is null and c.contributor_status = 'approved'
   order by not exists (select 1 from public.places p where p.contributor_id = c.id), m.contributor_id limit 1;      -- one with a place, if there is one
  select p.id into other from public.profiles p where p.role <> 'admin' and p.deleted_at is null
     and not exists (select 1 from public.team_memberships m where m.contributor_id = org and m.member_id = p.id) order by p.id limit 1;
  if org is null or other is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
    raise exception '%', array_to_string(res, E'\n');
  end if;

  begin
    update public.contributors set page_colour = 'red;}' where id = org;
    res := array_append(res, 'FAIL something that is no colour was kept');
  exception when check_violation then res := array_append(res, 'PASS only a colour is kept');
  end;
  update public.contributors set page_colour = '#1f5f66', page_plain = true where id = org;
  delete from public.contributor_display where contributor_id = org and surface = 'page' and part = 'section';

  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.contributor_display (contributor_id, surface, part, keys, titles) values (org, 'page', 'section', array['gallery', 'events'], '{"events":"On air"}');
  d := public.display_for(org) -> 'page' -> 'section';
  res := array_append(res, (case when d -> 'show' = '["gallery","events"]'::jsonb and (d ->> 'chosen')::boolean and d -> 'titles' ->> 'events' = 'On air' then 'PASS' else 'FAIL' end) || ' an owner puts the page in order, and the page reads it');
  begin
    update public.contributor_display set keys = array['gallery', 'nonsense'] where contributor_id = org and surface = 'page' and part = 'section';
    res := array_append(res, 'FAIL an unknown part was kept');
  exception when check_violation then res := array_append(res, 'PASS an unknown part is refused');
  end;
  begin
    update public.contributors set page_colour = '#000000' where id = org;
    res := array_append(res, 'FAIL an owner wrote contributors directly');
  exception when insufficient_privilege then res := array_append(res, 'PASS not even an owner writes contributors directly');
  end;

  select p.id into spot from public.places p where p.contributor_id = org order by p.id limit 1;
  if spot is null then res := array_append(res, 'SKIP places: that organisation has none');
  else
    delete from public.place_looks where place_id = spot;
    select array_agg(x.key order by x.sort desc) into keys from public.display_options x where x.surface = 'place' and x.part = 'section';
    insert into public.place_looks (place_id, colour, sections, buttons, titles, focus)
    values (spot, '#1f5f66', keys, array['directions'], '{"events":"On here"}', '{"url":"https://example.org/a.jpg","x":0.5,"y":0.2,"r":1.5}');
    res := array_append(res, 'PASS an owner gives a place its own look');
    foreach bad in array array[
      $q$update public.place_looks set sections = array['nonsense'] where place_id = $1$q$, $q$update public.place_looks set colour = 'red' where place_id = $1$q$,
      $q$update public.place_looks set buttons = (select array_agg(key) from public.display_options where surface = 'place' and part = 'button') where place_id = $1$q$,
      $q$update public.place_looks set logo_url = 'javascript:alert(1)' where place_id = $1$q$, $q$update public.place_looks set titles = '{"nonsense":"x"}' where place_id = $1$q$,
      $q$update public.place_looks set focus = '{"url":"https://example.org/a.jpg","x":7,"y":0.2,"r":1.5}' where place_id = $1$q$] loop
      begin
        execute bad using spot;
        res := array_append(res, 'FAIL kept: ' || bad);
      exception when check_violation then res := array_append(res, 'PASS refused: ' || substring(bad from 'set (.*) where'));
      end;
    end loop;
  end if;

  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  update public.contributor_display set keys = array['gallery'] where contributor_id = org and surface = 'page' and part = 'section';
  get diagnostics n = row_count;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger changes nothing');
  if spot is not null then
    update public.place_looks set colour = '#000000' where place_id = spot;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor on a place');
  end if;
  execute 'reset role';
  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
