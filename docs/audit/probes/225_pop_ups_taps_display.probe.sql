-- POST-APPLY probe for 225_pop_ups_taps_display. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue; the four functions and the counter are exercised on throw-away rows, with the
-- signed-in person set through request.jwt.claims.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  r jsonb;
  j jsonb;
  b boolean;
  v_owner uuid;
  v_one uuid;
  v_two uuid;
  v_id uuid;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relrowsecurity
     and c.relname in ('contributor_pop_ups', 'pop_up_reports', 'listing_taps', 'contributor_display', 'display_groups', 'display_options');
  res := array_append(res, (case when n = 6 then 'PASS' else 'FAIL' end) || ' six tables with RLS on');

  res := array_append(res, (case
    when not has_any_column_privilege('authenticated', 'public.contributor_pop_ups', 'insert')
     and not has_any_column_privilege('authenticated', 'public.contributor_pop_ups', 'update')
     and not has_table_privilege('authenticated', 'public.contributor_pop_ups', 'delete')
     and has_table_privilege('anon', 'public.contributor_pop_ups', 'select')
    then 'PASS' else 'FAIL' end) || ' a pop-up changes only through its functions');
  res := array_append(res, (case
    when not has_table_privilege('authenticated', 'public.pop_up_reports', 'select')
     and not has_any_column_privilege('authenticated', 'public.pop_up_reports', 'insert')
    then 'PASS' else 'FAIL' end) || ' who reported is private');
  res := array_append(res, (case
    when not has_table_privilege('anon', 'public.listing_taps', 'select')
     and not has_any_column_privilege('authenticated', 'public.listing_taps', 'insert')
     and not has_function_privilege('authenticated', 'public.count_listing_tap(text, uuid, text, text)', 'execute')
     and not has_function_privilege('anon', 'public.count_listing_tap(text, uuid, text, text)', 'execute')
     and has_function_privilege('service_role', 'public.count_listing_tap(text, uuid, text, text)', 'execute')
    then 'PASS' else 'FAIL' end) || ' only the server counts a tap');
  res := array_append(res, (case
    when has_function_privilege('authenticated', 'public.report_pop_up(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.report_pop_up(uuid)', 'execute')
     and not has_function_privilege('anon', 'public.start_pop_up(uuid, text, double precision, double precision, timestamptz)', 'execute')
     and not has_function_privilege('authenticated', 'public.may_run_pop_up(uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' guests call none of the four; the helper is closed');
  select count(*) into n from cron.job where jobname = 'pop-ups-cleanup';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the daily clean-up is registered');

  select p.id into v_owner from public.profiles p
   where p.role = 'contributor' and p.contributor_status = 'approved' and coalesce(p.contributor_hidden, false) = false and p.deleted_at is null limit 1;
  select p.id into v_one from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> v_owner
    and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) order by p.id limit 1;
  select p.id into v_two from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id not in (v_owner, v_one)
    and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) order by p.id limit 1;

  if v_owner is null or v_one is null or v_two is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
  else
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    r := public.start_pop_up(v_owner, 'North gate', -25.75, 28.19, now() + interval '13 hours');
    res := array_append(res, (case when r->>'reason' = 'bad_time' then 'PASS' else 'FAIL' end) || ' more than 12 hours is refused');
    r := public.start_pop_up(v_owner, '  North   gate ', -25.75, 28.19, now() + interval '4 hours');
    v_id := (r->>'id')::uuid;
    res := array_append(res, (case when v_id is not null then 'PASS' else 'FAIL' end) || ' a Contributor switches it on');
    r := public.start_pop_up(v_owner, 'South gate', -25.76, 28.19, now() + interval '2 hours');
    select count(*) into n from public.contributor_pop_ups where contributor_id = v_owner and ended_at is null and spot = 'South gate';
    res := array_append(res, (case when n = 1 and (r->>'id')::uuid = v_id then 'PASS' else 'FAIL' end) || ' moving keeps one pop-up');
    r := public.report_pop_up(v_id);
    res := array_append(res, (case when r->>'reason' = 'own' then 'PASS' else 'FAIL' end) || ' nobody reports their own');
    -- moving set confirmed_at to this transaction's own now(): step it back so the reports below come after it
    update public.contributor_pop_ups set confirmed_at = now() - interval '1 minute' where id = v_id;

    perform set_config('request.jwt.claims', json_build_object('sub', v_one, 'role', 'authenticated')::text, true);
    r := public.start_pop_up(v_owner, 'x', -25, 28, now() + interval '1 hour');
    res := array_append(res, (case when r->>'reason' = 'not_allowed' then 'PASS' else 'FAIL' end) || ' a stranger cannot start one for them');
    r := public.end_pop_up(v_id);
    res := array_append(res, (case when r->>'reason' = 'not_found' then 'PASS' else 'FAIL' end) || ' a stranger cannot end it');
    execute 'set local role anon';
    select count(*) into n from public.contributor_pop_ups where id = v_id;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest sees a running one');
    r := public.report_pop_up(v_id);
    r := public.report_pop_up(v_id);
    select count(*) into n from public.contributor_pop_ups where id = v_id and hidden_at is null and asked_at is not null;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' one person, even twice, only asks');
    perform set_config('request.jwt.claims', json_build_object('sub', v_two, 'role', 'authenticated')::text, true);
    r := public.report_pop_up(v_id);
    execute 'set local role anon';
    select count(*) into n from public.contributor_pop_ups where id = v_id;
    execute 'reset role';
    res := array_append(res, (case when n = 0 and (r->>'hidden')::boolean then 'PASS' else 'FAIL' end) || ' a second person hides it');
    select count(*) into n from public.notifications where user_id = v_owner and type = 'pop_up_check' and data->>'pop_up_id' = v_id::text;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' two reports, one question to the Contributor');

    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.contributor_pop_ups where id = v_id;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the Contributor still sees their hidden one');
    r := public.confirm_pop_up(v_id);
    execute 'set local role anon';
    select count(*) into n from public.contributor_pop_ups where id = v_id;
    execute 'reset role';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' "still here" brings it back');
    r := public.end_pop_up(v_id);
    execute 'set local role authenticated';
    select count(*) into n from public.contributor_pop_ups where id = v_id;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' an ended one is read by nobody');

    b := public.count_listing_tap('contributor', v_owner, 'social', 'youtube');
    b := public.count_listing_tap('contributor', v_owner, 'social', 'youtube');
    select max(taps) into n from public.listing_taps where entity_id = v_owner and kind = 'social' and platform = 'youtube'
       and day = (now() at time zone 'Africa/Johannesburg')::date;
    res := array_append(res, (case when b and n >= 2 then 'PASS' else 'FAIL' end) || ' two taps, one row that counts them');
    perform public.count_listing_tap('contributor', v_owner, 'social', repeat('x', g)) from generate_series(1, 20) g;
    select count(distinct platform) into n from public.listing_taps where entity_id = v_owner and kind = 'social' and platform like 'x%';
    res := array_append(res, (case when n between 1 and 12 then 'PASS' else 'FAIL' end) || ' made-up platforms cannot pile up');
    b := public.count_listing_tap('event', gen_random_uuid(), 'open', '');
    res := array_append(res, (case when b = false then 'PASS' else 'FAIL' end) || ' an unknown listing counts nothing');
    perform set_config('request.jwt.claims', json_build_object('sub', v_one, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    select count(*) into n from public.listing_taps where contributor_id = v_owner;
    execute 'reset role';
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger reads no counts');

    execute 'set local role authenticated';
    begin
      insert into public.contributor_display (contributor_id, surface, part, keys) values (v_owner, 'event', 'section', array['gallery']);
      execute 'reset role';
      res := array_append(res, 'FAIL a stranger wrote what they show');
    exception when insufficient_privilege then
      execute 'reset role';
      res := array_append(res, 'PASS a stranger cannot change what they show');
    end;
    begin
      insert into public.contributor_display (contributor_id, surface, part, keys)
        values (v_owner, 'pull_up', 'social', array['youtube', 'instagram', 'facebook']);
      res := array_append(res, 'FAIL three social rows were accepted');
    exception when check_violation then
      res := array_append(res, 'PASS at most two social rows in the pull-up');
    end;
    begin
      insert into public.contributor_display (contributor_id, surface, part, keys) values (v_owner, 'place', 'button', array['launch']);
      res := array_append(res, 'FAIL a button nobody offers was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS only choices the group offers');
    end;
    delete from public.contributor_display where contributor_id = v_owner;
    j := public.display_for(v_owner);
    res := array_append(res, (case when j #> '{event,section,show}' = '["gallery"]'::jsonb
      and jsonb_array_length(j #> '{place,section,show}') = (select count(*) from public.display_options where surface = 'place' and part = 'section')
      then 'PASS' else 'FAIL' end) || ' until they choose: places show everything, events their gallery');
    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';
    begin
      insert into public.contributor_display (contributor_id, surface, part, keys) values (v_owner, 'event', 'section', array['gallery', 'socials']);
      j := public.display_for(v_owner);
      execute 'reset role';
      res := array_append(res, (case when j #> '{event,section,show}' = '["gallery", "socials"]'::jsonb and (j #>> '{event,section,chosen}')::boolean
        then 'PASS' else 'FAIL' end) || ' the owner chooses what their events show');
    exception when others then
      execute 'reset role';
      res := array_append(res, 'FAIL the owner could not choose: ' || sqlerrm);
    end;
  end if;

  raise exception E'225 probe (rolled back):\n%', array_to_string(res, E'\n');
end
$probe$;
