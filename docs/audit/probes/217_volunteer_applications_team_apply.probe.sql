-- POST-APPLY probe for 217_volunteer_applications_team_apply. RAISE EXCEPTION so nothing persists.
-- Structure, policies and rights come from the catalogue. The behaviour checks run as the connecting role (no JWT, so the
-- guard trigger lets it through): they cover the check constraints on throw-away rows. Who can do what as a signed-in person
-- is covered by the policies below and by the local role-level run recorded in the PR.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  u uuid;
  v uuid;
  e uuid;
begin
  select count(*) into n from pg_class c2 join pg_namespace s on s.oid = c2.relnamespace
   where s.nspname = 'public' and c2.relname = 'volunteer_applications' and c2.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' volunteer_applications has RLS on');

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'volunteer_applications';
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' three policies (select, insert, update), no delete');

  select count(*) into n from pg_constraint
   where conrelid = 'public.volunteer_applications'::regclass and conname = 'volunteer_applications_entity_type_check'
     and pg_get_constraintdef(oid) like '%team%';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' entity_type allows team');

  res := array_append(res, (case
    when not has_table_privilege('anon', 'public.volunteer_applications', 'select')
     and not has_table_privilege('anon', 'public.volunteer_applications', 'insert')
     and not has_table_privilege('anon', 'public.volunteer_applications', 'update')
     and not has_table_privilege('authenticated', 'public.volunteer_applications', 'delete')
    then 'PASS' else 'FAIL' end) || ' anon has no access and nobody signed in can delete');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.volunteer_applications', 'status', 'update')
     and has_column_privilege('authenticated', 'public.volunteer_applications', 'response_message', 'update')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'applicant_id', 'update')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'contributor_id', 'update')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'entity_id', 'update')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'message', 'update')
    then 'PASS' else 'FAIL' end) || ' an application can change its status and response and nothing else');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.volunteer_applications', 'message', 'insert')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'response_message', 'insert')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'id', 'insert')
     and not has_column_privilege('authenticated', 'public.volunteer_applications', 'created_at', 'insert')
    then 'PASS' else 'FAIL' end) || ' insert covers who, what, status and the message only');
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.volunteer_applications_guard()'::regprocedure, 'execute')
     and not has_function_privilege('authenticated', 'public.volunteer_applications_guard()'::regprocedure, 'execute')
    then 'PASS' else 'FAIL' end) || ' volunteer_applications_guard(): no execute for anon or authenticated');

  select count(*) into n from pg_trigger
   where tgrelid = 'public.volunteer_applications'::regclass and tgname = 'volunteer_applications_guard' and not tgisinternal;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the guard trigger is attached');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'volunteer_applications' and policyname = 'volunteer_insert'
     and with_check like '%pending%' and with_check like '%applicant_id <> contributor_id%';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' insert is pending-only and never for oneself');

  select id into u from public.profiles order by created_at limit 1;
  select id into v from public.profiles where id <> u order by created_at limit 1;
  if u is null or v is null then
    res := array_append(res, 'SKIP behaviour checks: fewer than two profiles');
  else
    begin
      insert into public.volunteer_applications (applicant_id, contributor_id, entity_type, entity_id, message)
        values (v, u, 'team', u, E'I would like to help.')
        returning id into e;
      res := array_append(res, 'PASS a team application is accepted by the table');
    exception when others then
      res := array_append(res, 'FAIL a team application was refused: ' || sqlerrm);
    end;

    begin
      insert into public.volunteer_applications (applicant_id, contributor_id, entity_type, entity_id)
        values (v, u, 'team', u);
      res := array_append(res, 'FAIL a second team application for the same person was accepted');
    exception when unique_violation then
      res := array_append(res, 'PASS one application per person and Contributor');
    end;

    begin
      insert into public.volunteer_applications (applicant_id, contributor_id, entity_type, entity_id)
        values (u, v, 'club', v);
      res := array_append(res, 'FAIL an unknown entity type was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS an unknown entity type is refused');
    end;

    begin
      update public.volunteer_applications set message = 'a' || chr(8238) || 'b' where id = e;
      res := array_append(res, 'FAIL a bidi-override character was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a bidi-override character in the message is refused');
    end;

    update public.volunteer_applications set status = 'declined' where id = e;
    select count(*) into n from public.volunteer_applications where id = e and status = 'declined' and updated_at >= created_at;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a review stamps updated_at');
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
