-- POST-APPLY probe for 216_listing_about. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue; the trigger and checks are exercised as the connecting role on throw-away rows.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  u uuid;
  pl uuid;
  c text;
begin
  select count(*) into n from pg_class c2 join pg_namespace s on s.oid = c2.relnamespace
   where s.nspname = 'public' and c2.relname = 'listing_about' and c2.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' listing_about exists with RLS on');

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'listing_about';
  res := array_append(res, (case when n = 4 then 'PASS' else 'FAIL' end) || ' one policy per command (4)');

  res := array_append(res, (case
    when has_table_privilege('anon', 'public.listing_about', 'select')
     and not has_table_privilege('anon', 'public.listing_about', 'insert')
     and not has_table_privilege('anon', 'public.listing_about', 'update')
     and not has_table_privilege('anon', 'public.listing_about', 'delete')
    then 'PASS' else 'FAIL' end) || ' anon can only read');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.listing_about', 'history', 'update')
     and has_column_privilege('authenticated', 'public.listing_about', 'schedules', 'update')
     and not has_column_privilege('authenticated', 'public.listing_about', 'contributor_id', 'update')
     and not has_column_privilege('authenticated', 'public.listing_about', 'place_id', 'update')
     and not has_column_privilege('authenticated', 'public.listing_about', 'updated_at', 'update')
    then 'PASS' else 'FAIL' end) || ' a row can change its five texts and nothing else');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.listing_about', 'contributor_id', 'insert')
     and not has_column_privilege('authenticated', 'public.listing_about', 'updated_at', 'insert')
     and not has_column_privilege('authenticated', 'public.listing_about', 'id', 'insert')
    then 'PASS' else 'FAIL' end) || ' only the listing and the five texts are insertable');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.listing_about_normalise()'::regprocedure, 'execute')
     and not has_function_privilege('authenticated', 'public.listing_about_normalise()'::regprocedure, 'execute')
    then 'PASS' else 'FAIL' end) || ' listing_about_normalise(): no execute for anon or authenticated');

  select id into u from public.profiles order by created_at limit 1;
  if u is null then
    res := array_append(res, 'SKIP behaviour checks: no profile');
  else
    insert into public.listing_about (contributor_id, history, beliefs) values (u, E'  We began in 1990.\n ', '   ');
    select count(*) into n from public.listing_about where contributor_id = u and place_id is null and history = 'We began in 1990.' and beliefs is null;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' sections are trimmed and a blank one becomes null');

    begin
      insert into public.listing_about (contributor_id, vision) values (u, 'again');
      res := array_append(res, 'FAIL a second Contributor row was accepted');
    exception when unique_violation then
      res := array_append(res, 'PASS one About row per Contributor');
    end;

    begin
      update public.listing_about set vision = repeat('x', 2001) where contributor_id = u;
      res := array_append(res, 'FAIL a 2001-character section was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a 2001-character section is refused');
    end;
    begin
      update public.listing_about set schedules = 'a' || chr(8238) || 'b' where contributor_id = u;
      res := array_append(res, 'FAIL a bidi-override character was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a bidi-override character is refused');
    end;
    begin
      update public.listing_about set schedules = 'Sun 9:00' || E'\n' || 'Wed 19:00' where contributor_id = u;
      res := array_append(res, 'PASS line breaks are allowed');
    exception when check_violation then
      res := array_append(res, 'FAIL line breaks were refused');
    end;

    select id into pl from public.places where created_by = u limit 1;
    if pl is not null then
      insert into public.listing_about (contributor_id, place_id, involved) values (u, pl, 'Join a team');
      begin
        insert into public.listing_about (contributor_id, place_id, involved) values (u, pl, 'again');
        res := array_append(res, 'FAIL a second row for the place was accepted');
      exception when unique_violation then
        res := array_append(res, 'PASS one About row per place');
      end;
      delete from public.places where id = pl;
      select count(*) into n from public.listing_about where place_id = pl;
      res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' deleting a place deletes its About');
    else
      res := array_append(res, 'SKIP place checks: the first profile owns no place');
    end if;
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
