-- POST-APPLY probe for 229_contributors_cutover. RAISE EXCEPTION so nothing persists.
-- It makes its own people and organisations. No organisation here shares an id with a person, which is the point.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  j jsonb;
  v uuid;
  jane uuid := gen_random_uuid();   -- a person with two listings
  bob uuid := gen_random_uuid();    -- a stranger
  eve uuid := gen_random_uuid();    -- an editor of one
  boss uuid := gen_random_uuid();   -- an admin
  a uuid; b uuid; app uuid; e_org uuid; e_own uuid; pl uuid; conv uuid;
begin
  select count(*) into n from public.contributors c join auth.users u on u.id = c.id where u.last_sign_in_at is not null;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' no organisation shares an id with somebody who signs in');
  select count(*) into n from public.profiles where role = 'contributor' or contributor_status = 'approved';
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' profiles holds people only');

  insert into auth.users (id, email, email_confirmed_at, last_sign_in_at) values
    (jane, 'probe-229-jane@example.invalid', now(), now()), (bob, 'probe-229-bob@example.invalid', now(), now()),
    (eve, 'probe-229-eve@example.invalid', now(), now()), (boss, 'probe-229-boss@example.invalid', now(), now());
  update public.profiles set full_name = 'Jane Person', bio = 'I am Jane' where id = jane;
  update public.profiles set full_name = 'Bob Person' where id = bob;
  update public.profiles set full_name = 'Eve Person' where id = eve;
  update public.profiles set role = 'admin' where id = boss;

  -- ── two listings made for one address, claimed one after the other ──
  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.admin_create_contributor('Probe Church', 'Probe-229-Jane@example.invalid', 'ministry', null, 'The church', null, null, null, null, null, false, 'Here', -25.7, 28.2, null, '[]');
  a := (j->>'contributor_id')::uuid;
  j := public.admin_create_contributor('Probe Cafe', 'probe-229-jane@example.invalid', 'business', null, null, null, null, null, null, null, false, 'There', -25.8, 28.3, null, '[]');
  b := (j->>'contributor_id')::uuid;
  reset role;
  res := array_append(res, (case when a is not null and b is not null and not exists (select 1 from auth.users where id in (a, b)) then 'PASS' else 'FAIL' end) || ' a listing is made without a login');
  insert into public.listing_claims (placeholder_id, slug, claim_email, source) select c.id, c.contributor_slug, c.contributor_claim_email, 'admin_create' from public.contributors c where c.id in (a, b);

  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.claim_admin_created_contributor();
  res := array_append(res, (case when j->>'reason' = 'nothing_to_claim' then 'PASS' else 'FAIL' end) || ' somebody else cannot claim them');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', jane, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.claim_admin_created_contributor();
  res := array_append(res, (case when (j->>'success')::boolean then 'PASS' else 'FAIL' end) || ' Jane claims the first');
  j := public.claim_admin_created_contributor();
  res := array_append(res, (case when (j->>'success')::boolean and public.owns_contributor(a) and public.owns_contributor(b) then 'PASS' else 'FAIL' end) || ' and the second: one person, two organisations');
  select count(*) into n from public.profiles where id = jane and full_name = 'Jane Person' and bio = 'I am Jane';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' and she is still Jane');

  -- ── making and changing listings ──
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status)
  values ('Org event', 'x', 'social-gatherings', 'x', -25.7, 28.2, now() + interval '30 days', bob, a, 'draft') returning id, created_by into e_org, v;
  res := array_append(res, (case when v = jane then 'PASS' else 'FAIL' end) || ' the maker is the caller, whatever was sent');
  insert into public.places (name, description, address, latitude, longitude, created_by, contributor_id) values ('Org place', 'x', 'x', -25.7, 28.2, jane, a) returning id into pl;
  update public.events set place_id = pl where id = e_org;
  insert into public.news_posts (contributor_id, title, body) values (a, 'Hello', 'News');
  insert into public.moments (contributor_id, body) values (a, 'Open today');
  insert into public.broadcast_messages (contributor_id, entity_type, entity_id, body) values (a, 'event', e_org, 'Bring a chair');
  update public.events set contributor_id = b, place_id = null where id = e_org;
  select contributor_id into v from public.events where id = e_org;
  res := array_append(res, (case when v = b then 'PASS' else 'FAIL' end) || ' an owner may move an event between her own two');
  update public.events set contributor_id = a where id = e_org;
  insert into public.team_memberships (contributor_id, member_id, role, status, invited_by) values (a, eve, 'editor', 'active', jane);
  reset role;
  res := array_append(res, (case when (select community_contributor from public.events where id = e_org) is not true then 'PASS' else 'FAIL' end) || ' it is not marked as a community event');

  -- ── a stranger ──
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status)
    values ('Fake', 'x', 'social-gatherings', 'x', -25.7, 28.2, now() + interval '30 days', jane, a, 'draft');
    res := array_append(res, 'FAIL a stranger posts in its name');
  exception when insufficient_privilege then res := array_append(res, 'PASS a stranger cannot post in its name'); end;
  begin
    insert into public.places (name, description, address, latitude, longitude, created_by) values ('Loose', 'x', 'x', -25.7, 28.2, bob);
    res := array_append(res, 'FAIL a Citizen adds a place');
  exception when insufficient_privilege then res := array_append(res, 'PASS a Citizen adds no place'); end;
  select count(*) into n from public.events where id = e_org;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger does not see its draft');
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, status)
  values ('Own', 'x', 'social-gatherings', 'x', -25.7, 28.2, now() + interval '30 days', bob, 'published') returning id into e_own;
  insert into public.moments (body) values ('Bob''s own note');
  insert into public.broadcast_messages (entity_type, entity_id, body) values ('event', e_own, 'Bob''s own update');
  select count(*) into n from public.moments where author_id = bob and contributor_id is null;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' he shares a Moment and an update on his own event, as himself');
  begin
    insert into public.moments (body, contributor_id) values ('Fake', a);
    res := array_append(res, 'FAIL a Moment in its name');
  exception when insufficient_privilege then res := array_append(res, 'PASS but no Moment in its name'); end;
  begin
    insert into public.broadcast_messages (entity_type, entity_id, body) values ('place', pl, 'Fake');
    res := array_append(res, 'FAIL an update on its place');
  exception when insufficient_privilege then res := array_append(res, 'PASS and no update on its place'); end;
  begin
    update public.events set contributor_id = a where id = e_own;
    res := array_append(res, 'FAIL a stranger moves his event under its name');
  exception when insufficient_privilege then res := array_append(res, 'PASS a stranger cannot move his event under its name'); end;
  begin
    insert into public.team_memberships (contributor_id, member_id, role, status) values (a, bob, 'owner', 'active');
    res := array_append(res, 'FAIL a stranger makes himself owner');
  exception when insufficient_privilege then res := array_append(res, 'PASS a stranger cannot make himself owner'); end;
  begin
    update public.contributors set full_name = 'Taken' where id = a;
    res := array_append(res, 'FAIL a direct write');
  exception when insufficient_privilege then res := array_append(res, 'PASS nobody writes to contributors directly'); end;
  begin
    perform public.update_contributor_public_profile(a, '{"bio":"Taken"}');
    res := array_append(res, 'FAIL a stranger edits it');
  exception when insufficient_privilege then res := array_append(res, 'PASS a stranger cannot edit it'); end;
  begin
    perform public.get_org_event_stats(a);
    res := array_append(res, 'FAIL a stranger reads its numbers');
  exception when insufficient_privilege then res := array_append(res, 'PASS a stranger cannot read its numbers'); end;
  j := public.set_contributor_automation_level(a, 'suggest');
  res := array_append(res, (case when j->>'reason' = 'not_a_contributor' then 'PASS' else 'FAIL' end) || ' nor its automation');
  delete from public.news_posts where contributor_id = a; get diagnostics n = row_count;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' nor delete its news');
  insert into public.follows (follower_id, followee_id) values (bob, a);
  begin
    insert into public.follows (follower_id, followee_id) values (bob, gen_random_uuid());
    res := array_append(res, 'FAIL following nobody');
  exception when foreign_key_violation then res := array_append(res, 'PASS he follows it, and cannot follow nobody'); end;
  conv := public.open_contributor_conversation(a);
  insert into public.messages (conversation_id, sender_id, body) values (conv, bob, 'Hello');
  res := array_append(res, (case when conv = public.open_contributor_conversation(a) then 'PASS' else 'FAIL' end) || ' he writes to it, in one conversation');
  begin
    perform public.open_contributor_conversation(a, jane);
    res := array_append(res, 'FAIL he writes in its name');
  exception when insufficient_privilege then res := array_append(res, 'PASS he cannot write in its name'); end;
  reset role;

  -- ── the editor ──
  perform set_config('request.jwt.claims', json_build_object('sub', eve, 'role', 'authenticated')::text, true);
  set local role authenticated;
  update public.events set title = 'Org event, edited' where id = e_org; get diagnostics n = row_count;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' an editor edits its event');
  begin
    update public.events set contributor_id = null where id = e_org;
    res := array_append(res, 'FAIL an editor takes the event out');
  exception when insufficient_privilege then res := array_append(res, 'PASS an editor cannot take the event out'); end;
  update public.team_memberships set role = 'owner' where contributor_id = a and member_id = eve; get diagnostics n = row_count;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' an editor cannot make herself owner');
  reset role;
  select count(*) into n from public.activity_log where contributor_id = a and actor_id = eve and actor_role = 'team_editor';
  res := array_append(res, (case when n > 0 then 'PASS' else 'FAIL' end) || ' what she changed is on record');

  -- ── the owner reads the message; a guest sees what is open ──
  perform set_config('request.jwt.claims', json_build_object('sub', jane, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into n from public.messages where conversation_id = conv;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' the owner reads what he wrote');
  j := public.get_org_event_stats(a);
  res := array_append(res, (case when j is not null then 'PASS' else 'FAIL' end) || ' the owner reads its numbers');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  select count(*) into n from public.directory_contributors where id in (a, b);
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' a guest finds both in the directory');
  select count(*) into n from public.search_contributors('Probe Church') s where s.id = a;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' and by searching');
  reset role;

  -- ── applying ──
  insert into public.contributor_applications (user_id, display_name, contributor_kind) values (bob, 'Bob Runs', 'organization') returning id, contributor_id into app, v;
  update public.profiles set contributor_status = 'pending' where id = bob;
  set local role anon;
  select count(*) into n from public.contributors where id = v;
  reset role;
  res := array_append(res, (case when n = 0 and v is not null then 'PASS' else 'FAIL' end) || ' an application makes an organisation nobody else sees');
  perform set_config('request.jwt.claims', json_build_object('sub', bob, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    insert into public.events (title, description, category, location, latitude, longitude, date, contributor_id, status)
    values ('Early', 'x', 'social-gatherings', 'x', -25.7, 28.2, now() + interval '30 days', v, 'published');
    res := array_append(res, 'FAIL it posts before it is approved');
  exception when insufficient_privilege then res := array_append(res, 'PASS it posts nothing before it is approved'); end;
  j := public.approve_contributor_application(app);
  res := array_append(res, (case when j->>'reason' = 'not_admin' then 'PASS' else 'FAIL' end) || ' he cannot approve himself');
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', boss, 'role', 'authenticated')::text, true);
  set local role authenticated;
  j := public.approve_contributor_application(app);
  reset role;
  res := array_append(res, (case when (j->>'success')::boolean and public.live_contributor(v) and (select full_name = 'Bob Person' and role = 'citizen' from public.profiles where id = bob) then 'PASS' else 'FAIL' end) || ' an approval opens it and leaves the person alone');

  -- ── the owner's login goes ──
  delete from auth.users where id = jane;
  set constraints all immediate;
  res := array_append(res, (case when exists (select 1 from public.contributors where id = a and deleted_at is null) and exists (select 1 from public.events where id = e_org and created_by is null)
    and exists (select 1 from public.places where id = pl) and exists (select 1 from public.news_posts where contributor_id = a) then 'PASS' else 'FAIL' end) || ' her login goes: the organisation, its event, place and news stay');
  select count(*) into n from public.notifications where user_id = boss and type = 'contributor_ownerless';
  res := array_append(res, (case when n = 2 then 'PASS' else 'FAIL' end) || ' and the admins are told, once for each');
  delete from auth.users where id = bob;
  res := array_append(res, (case when not exists (select 1 from public.events where id = e_own) then 'PASS' else 'FAIL' end) || ' a person''s own event goes with them');

  raise exception E'229 probe, nothing kept:\n%', array_to_string(res, E'\n');
end;
$probe$;
