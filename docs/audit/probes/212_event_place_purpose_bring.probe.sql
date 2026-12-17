-- POST-APPLY probe for 212_event_place_purpose_bring. RAISE EXCEPTION so nothing persists (rollback-only).
do $probe$
declare
  res text[] := '{}';
  mine uuid;
  other uuid;
  my_place uuid;
  other_place uuid;
  ev uuid;
  got text[];
  failed boolean;
begin
  res := array_append(res, (case when (select count(*) from information_schema.columns
      where table_schema = 'public' and table_name = 'events' and column_name in ('place_id', 'purpose', 'bring_items')) = 3
    then 'PASS' else 'FAIL' end) || ' the three columns exist');

  res := array_append(res, (case when exists (select 1 from pg_trigger where tgname = 'events_validate_place_purpose_bring_trg' and not tgisinternal)
    then 'PASS' else 'FAIL' end) || ' the validation trigger exists');

  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.events_validate_place_purpose_bring()', 'execute')
     and not has_function_privilege('authenticated', 'public.events_validate_place_purpose_bring()', 'execute')
    then 'PASS' else 'FAIL' end) || ' no API role can execute the trigger function');

  select p.id into mine from public.profiles p order by p.created_at limit 1;
  select p.id into other from public.profiles p where p.id <> mine order by p.created_at limit 1;
  if mine is null or other is null then
    res := array_append(res, 'SKIP needs two profiles to test the place rule');
  else
    insert into public.places (name, address, latitude, longitude, created_by) values ('probe place A', 'x', 0, 0, mine) returning id into my_place;
    insert into public.places (name, address, latitude, longitude, created_by) values ('probe place B', 'x', 0, 0, other) returning id into other_place;

    insert into public.events (title, date, created_by, place_id, purpose, bring_items)
      values ('probe', now() + interval '1 day', mine, my_place, '  Pray together  ', array['  Bible ', '', 'Water'])
      returning id into ev;
    select bring_items into got from public.events where id = ev;
    res := array_append(res, (case when got = array['Bible', 'Water'] and (select purpose from public.events where id = ev) = 'Pray together'
      then 'PASS' else 'FAIL' end) || ' text is trimmed and blank items are dropped');

    failed := false;
    begin
      update public.events set place_id = other_place where id = ev;
    exception when check_violation then failed := true;
    end;
    res := array_append(res, (case when failed then 'PASS' else 'FAIL' end) || ' a place of another organiser is refused');

    failed := false;
    begin
      update public.events set bring_items = array[repeat('x', 81)] where id = ev;
    exception when check_violation then failed := true;
    end;
    res := array_append(res, (case when failed then 'PASS' else 'FAIL' end) || ' an item over 80 characters is refused');

    failed := false;
    begin
      update public.events set bring_items = array(select 'item ' || g from generate_series(1, 13) g) where id = ev;
    exception when check_violation then failed := true;
    end;
    res := array_append(res, (case when failed then 'PASS' else 'FAIL' end) || ' more than 12 items is refused');

    failed := false;
    begin
      update public.events set purpose = repeat('y', 281) where id = ev;
    exception when check_violation then failed := true;
    end;
    res := array_append(res, (case when failed then 'PASS' else 'FAIL' end) || ' a purpose over 280 characters is refused');

    failed := false;
    begin
      update public.events set purpose = 'a' || chr(8238) || 'b' where id = ev;
    exception when check_violation then failed := true;
    end;
    res := array_append(res, (case when failed then 'PASS' else 'FAIL' end) || ' a bidi control character in the purpose is refused');

    delete from public.places where id = my_place;
    res := array_append(res, (case when (select place_id from public.events where id = ev) is null then 'PASS' else 'FAIL' end) || ' deleting the place clears place_id');
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
