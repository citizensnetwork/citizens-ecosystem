-- POST-APPLY probe for 227_listing_details. RAISE EXCEPTION so nothing persists.
-- Rights come from the catalogue; the policies, the checks and the guest limit are exercised on throw-away rows, with the signed-in
-- person set through request.jwt.claims and the role switched to authenticated or anon.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  j jsonb;
  v_owner uuid;
  v_one uuid;
  v_two uuid;
  v_event uuid;
  v_draft uuid;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relrowsecurity and c.relname in ('listing_details', 'listing_detail_options');
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' two tables with RLS on');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.listing_details', 'select')
     and not has_any_column_privilege('anon', 'public.listing_details', 'insert')
     and not has_any_column_privilege('anon', 'public.listing_details', 'update')
     and not has_table_privilege('anon', 'public.listing_details', 'delete')
     and not has_any_column_privilege('authenticated', 'public.listing_detail_options', 'insert')
     and not has_any_column_privilege('authenticated', 'public.listing_detail_options', 'update')
     and not has_column_privilege('authenticated', 'public.listing_details', 'event_id', 'update')
     and not has_column_privilege('authenticated', 'public.listing_details', 'place_id', 'update')
    then 'PASS' else 'FAIL' end) || ' guests only read, the choices are closed, a row stays with its listing');
  res := array_append(res, (case
    when not has_function_privilege('authenticated', 'public.keep_guest_limit()', 'execute')
     and not has_function_privilege('authenticated', 'public.check_listing_details()', 'execute')
     and not has_function_privilege('authenticated', 'public.check_contributor_display_titles()', 'execute')
     and not has_function_privilege('anon', 'public.may_edit_listing(uuid, uuid)', 'execute')
     and not has_function_privilege('anon', 'public.safe_rsvp(uuid, uuid)', 'execute')
     and has_function_privilege('authenticated', 'public.safe_rsvp(uuid, uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' the helpers are closed');
  select count(*) into n from public.listing_detail_options;
  res := array_append(res, (case when n = 19 then 'PASS' else 'FAIL' end) || ' 19 choices');

  select p.id into v_owner from public.profiles p
   where p.role = 'contributor' and p.contributor_status = 'approved' and coalesce(p.contributor_hidden, false) = false and p.deleted_at is null limit 1;
  select p.id into v_one from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id <> v_owner
    and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) order by p.id limit 1;
  select p.id into v_two from public.profiles p where p.deleted_at is null and p.role <> 'admin' and p.id not in (v_owner, v_one)
    and not exists (select 1 from public.team_memberships t where t.member_id = p.id and t.contributor_id = v_owner) order by p.id limit 1;

  if v_owner is null or v_one is null or v_two is null then
    res := array_append(res, 'SKIP behaviour checks: not enough people');
  else
    -- drafts first: a published insert would tell followers, and this one is taken back anyway
    insert into public.events (title, description, category, location, latitude, longitude, date, created_by, status, visibility, max_attendees)
    values ('Probe event', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', v_owner, 'draft', 'public', 1)
    returning id into v_draft;
    insert into public.events (title, description, category, location, latitude, longitude, date, created_by, status, visibility, max_attendees)
    values ('Probe event two', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', v_owner, 'published', 'public', 1)
    returning id into v_event;

    perform set_config('request.jwt.claims', json_build_object('sub', v_owner, 'role', 'authenticated')::text, true);
    set local role authenticated;
    begin
      insert into public.listing_details (event_id, cost, cost_words, booking_url, know)
      values (v_event, 'paid', 'R50 at the door', 'https://tickets.example/one', '{parking,kids}'), (v_draft, 'free', '', '', '{}');
      res := array_append(res, 'PASS the owner says what it costs');
    exception when others then res := array_append(res, 'FAIL the owner says what it costs: ' || sqlerrm); end;
    begin
      update public.listing_details set know = '{parking,no_such}' where event_id = v_event;
      res := array_append(res, 'FAIL a choice that is not offered is refused');
    exception when check_violation then res := array_append(res, 'PASS a choice that is not offered is refused'); end;
    begin
      update public.listing_details set booking_url = 'javascript:alert(1)' where event_id = v_event;
      res := array_append(res, 'FAIL only an https booking page');
    exception when check_violation then res := array_append(res, 'PASS only an https booking page'); end;
    begin
      insert into public.contributor_display (contributor_id, surface, part, keys, titles)
      values (v_owner, 'event', 'section', '{gallery,events}', '{"events":"Our suppers"}')
      on conflict (contributor_id, surface, part) do update set titles = excluded.titles;
      j := public.display_for(v_owner);
      res := array_append(res, (case when j #>> '{event,section,titles,events}' = 'Our suppers' and j #> '{place,section,titles}' is not null
        and j #> '{event,section,show}' is not null and j #> '{event,button,most}' = '2'::jsonb then 'PASS' else 'FAIL' end) || ' own words above a row, read back');
    exception when others then res := array_append(res, 'FAIL own words above a row: ' || sqlerrm); end;
    begin
      update public.contributor_display set titles = '{"no_such":"x"}' where contributor_id = v_owner and surface = 'event' and part = 'section';
      res := array_append(res, 'FAIL a title for a row that is not there is refused');
    exception when check_violation then res := array_append(res, 'PASS a title for a row that is not there is refused'); end;
    reset role;

    perform set_config('request.jwt.claims', json_build_object('sub', v_one, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.listing_details d where d.event_id in (v_event, v_draft);
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a stranger reads the public event''s details, not the draft''s');
    update public.listing_details set cost_words = 'Hacked' where event_id = v_event;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger changes nothing');
    delete from public.listing_details where event_id = v_event;
    get diagnostics n = row_count;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger deletes nothing');
    -- one seat: considering takes none, the first who connects takes it
    insert into public.rsvps (user_id, event_id, status) values (v_one, v_event, 'considering');
    reset role;

    perform set_config('request.jwt.claims', json_build_object('sub', v_two, 'role', 'authenticated')::text, true);
    set local role authenticated;
    j := public.safe_rsvp(v_two, v_event);
    res := array_append(res, (case when (j->>'success')::boolean and j->>'remaining' = '0' then 'PASS' else 'FAIL' end) || ' someone considering takes no seat');
    reset role;

    perform set_config('request.jwt.claims', json_build_object('sub', v_one, 'role', 'authenticated')::text, true);
    delete from public.rsvps where user_id = v_one and event_id = v_event;
    set local role authenticated;
    j := public.safe_rsvp(v_one, v_event);
    res := array_append(res, (case when j->>'error' = 'Event is full' and j->>'status' = '409' then 'PASS' else 'FAIL' end) || ' a full event says so');
    begin
      insert into public.rsvps (user_id, event_id) values (v_one, v_event);
      res := array_append(res, 'FAIL a direct insert cannot go around the limit');
    exception when check_violation then res := array_append(res, 'PASS a direct insert cannot go around the limit'); end;
    reset role;

    perform set_config('request.jwt.claims', '', true);
    set local role anon;
    select count(*) into n from public.listing_details d where d.event_id in (v_event, v_draft);
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a guest reads the public event''s details only');
    reset role;
  end if;

  raise exception E'227 probe, nothing kept:\n%', array_to_string(res, E'\n');
end;
$probe$;
