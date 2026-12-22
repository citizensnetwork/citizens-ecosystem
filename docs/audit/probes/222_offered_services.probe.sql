-- POST-APPLY probe for 222_offered_services. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue; the trigger is exercised as the connecting role on throw-away rows.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  u uuid;
  s text;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relname in ('service_categories', 'offered_services') and c.relrowsecurity;
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' both tables exist with RLS on');

  select count(*) into n from public.service_categories where parent_id is null;
  res := array_append(res, (case when n = 10 then 'PASS' else 'FAIL' end) || ' 10 top-level categories');
  select count(*) into n from public.service_categories c where c.parent_id is not null
     and not exists (select 1 from public.service_categories p where p.id = c.parent_id and p.parent_id is null);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every niche sits under a top-level category');
  select count(*) into n from public.service_categories where needs_review;
  res := array_append(res, (case when n = 5 then 'PASS' else 'FAIL' end) || ' Kids & care and its 4 niches need review');

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'offered_services';
  res := array_append(res, (case when n = 4 then 'PASS' else 'FAIL' end) || ' one policy per command on offered_services (4)');

  res := array_append(res, (case
    when has_table_privilege('anon', 'public.service_categories', 'select')
     and not has_table_privilege('authenticated', 'public.service_categories', 'insert')
     and not has_table_privilege('authenticated', 'public.service_categories', 'update')
    then 'PASS' else 'FAIL' end) || ' categories are read-only to the app');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.offered_services', 'select')
     and not has_table_privilege('anon', 'public.offered_services', 'insert')
     and not has_table_privilege('anon', 'public.offered_services', 'update')
     and not has_table_privilege('anon', 'public.offered_services', 'delete')
    then 'PASS' else 'FAIL' end) || ' anon can only read services');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.offered_services', 'headline', 'update')
     and not has_column_privilege('authenticated', 'public.offered_services', 'provider_id', 'update')
     and not has_column_privilege('authenticated', 'public.offered_services', 'created_at', 'update')
     and not has_column_privilege('authenticated', 'public.offered_services', 'approved_at', 'insert')
    then 'PASS' else 'FAIL' end) || ' a service never moves to another person, and nobody inserts an approval');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.offered_services_normalise()'::regprocedure, 'execute')
     and not has_function_privilege('authenticated', 'public.offered_services_normalise()'::regprocedure, 'execute')
    then 'PASS' else 'FAIL' end) || ' offered_services_normalise(): no execute for anon or authenticated');

  select id into u from public.profiles where deleted_at is null order by created_at limit 1;
  if u is null then
    res := array_append(res, 'SKIP trigger checks: no profile');
  else
    begin
      insert into public.offered_services (provider_id, category_id, headline) values (u, 'sound-av', 'A whole category');
      res := array_append(res, 'FAIL a top-level category was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a service must be a niche');
    end;
    insert into public.offered_services (provider_id, category_id, headline) values (u, 'pa-hire', '  PA for 300 people  ')
      returning status into s;
    res := array_append(res, (case when s = 'live' then 'PASS' else 'FAIL' end) || ' an ordinary niche goes live');
    select count(*) into n from public.offered_services where provider_id = u and headline = 'PA for 300 people';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the headline is trimmed');
    insert into public.offered_services (provider_id, category_id, headline, status) values (u, 'face-painting', 'Face painting', 'live')
      returning status into s;
    res := array_append(res, (case when s = 'review' then 'PASS' else 'FAIL' end) || ' a Kids & care niche waits for review');
    begin
      insert into public.offered_services (provider_id, category_id, headline) values (u, 'pa-hire', 'Again');
      res := array_append(res, 'FAIL a second row for the same niche was accepted');
    exception when unique_violation then
      res := array_append(res, 'PASS one row per niche per person');
    end;
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
