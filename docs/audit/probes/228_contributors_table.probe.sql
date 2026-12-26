-- POST-APPLY probe for 228_contributors_table. RAISE EXCEPTION so nothing persists.
-- It makes its own people, so it needs none of the live ones, and nothing it writes is kept.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  m bigint;
  v_org uuid := gen_random_uuid();
  v_other uuid := gen_random_uuid();
  v_citizen uuid := gen_random_uuid();
  v_loose uuid := gen_random_uuid();
  v_event uuid;
  v_draft_status text;
  v_got uuid;
  v_name text;
begin
  -- ── what is there ──
  select count(*) into n from public.profiles where role = 'contributor' and contributor_status = 'approved';
  select count(*) into m from public.contributors c join public.profiles p on p.id = c.id
   where p.role = 'contributor' and p.contributor_status = 'approved'
     and (to_jsonb(c) - 'contributor_status') = (select jsonb_object_agg(k.key, k.value) from jsonb_each(to_jsonb(p)) k
           where k.key in (select a.attname from pg_attribute a where a.attrelid = 'public.contributors'::regclass and a.attnum > 0 and not a.attisdropped)
             and k.key <> 'contributor_status');
  res := array_append(res, (case when n = m then 'PASS' else 'FAIL' end) || format(' %s of %s organisations equal their profile, column by column', m, n));
  select count(*) into n from public.contributors c where c.deleted_at is null
    and not exists (select 1 from public.team_memberships t where t.contributor_id = c.id and t.role = 'owner' and t.status = 'active');
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every organisation has an active owner');
  select (select count(*) from public.events e where e.contributor_id is distinct from (select c.id from public.contributors c where c.id = e.created_by))
       + (select count(*) from public.places p where p.contributor_id is distinct from (select c.id from public.contributors c where c.id = p.created_by)) into n;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every event and place names its organisation, or nobody');

  -- ── rights ──
  res := array_append(res, (case
    when (select relrowsecurity from pg_class where oid = 'public.contributors'::regclass)
     and not has_any_column_privilege('anon', 'public.contributors', 'insert') and not has_any_column_privilege('anon', 'public.contributors', 'update')
     and not has_any_column_privilege('authenticated', 'public.contributors', 'insert') and not has_any_column_privilege('authenticated', 'public.contributors', 'update')
     and not has_table_privilege('anon', 'public.contributors', 'delete') and not has_table_privilege('authenticated', 'public.contributors', 'delete')
     and not has_table_privilege('authenticated', 'public.contributors', 'truncate')
    then 'PASS' else 'FAIL' end) || ' nobody writes to it through the API');
  select count(*) into n from unnest(array['contributor_claim_email', 'contributor_claimed_at', 'contributor_created_by_admin', 'needs_re_review', 'billing_tier',
    'billing_trial_started_at', 'auto_update_level', 'auto_update_consent_at', 'auto_update_consent_source', 'auto_update_nudged_at']) c, unnest(array['anon', 'authenticated']) r
   where has_column_privilege(r, 'public.contributors', c, 'select');
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' the private columns are private');
  res := array_append(res, (case when not has_function_privilege('authenticated', 'public.mirror_contributor_from_profile()', 'execute')
    and not has_function_privilege('authenticated', 'public.stamp_listing_contributor()', 'execute') then 'PASS' else 'FAIL' end) || ' the trigger functions are closed');

  -- ── behaviour, on made-up people ──
  insert into auth.users (id, email) values
    (v_org, 'probe-228-org@example.invalid'), (v_other, 'probe-228-other@example.invalid'), (v_citizen, 'probe-228-citizen@example.invalid');
  select count(*) into n from public.contributors where id in (v_org, v_other, v_citizen);
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a new person is not an organisation');

  update public.profiles set role = 'contributor', contributor_status = 'approved', full_name = 'Probe Org', contributor_slug = 'probe-228-org', contributor_kind = 'ministry' where id = v_org;
  update public.profiles set role = 'contributor', contributor_status = 'approved', full_name = 'Probe Other', contributor_slug = 'probe-228-other' where id = v_other;
  select full_name into v_name from public.contributors where id = v_org and contributor_slug = 'probe-228-org' and deleted_at is null;
  res := array_append(res, (case when v_name = 'Probe Org' then 'PASS' else 'FAIL' end) || ' an approval makes the organisation');
  update public.profiles set bio = 'Changed' where id = v_org;
  res := array_append(res, (case when (select bio from public.contributors where id = v_org) = 'Changed' then 'PASS' else 'FAIL' end) || ' an edit follows');

  insert into public.contributors (id, full_name, contributor_slug, contributor_hidden) values (v_loose, 'No login', 'probe-228-loose', true);
  insert into public.team_memberships (contributor_id, member_id, role, status) values (v_other, v_citizen, 'viewer', 'active');

  perform set_config('request.jwt.claims', json_build_object('sub', v_citizen, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, contributor_id, status, visibility)
  values ('Probe', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', v_citizen, v_org, 'draft', 'public')
  returning id, contributor_id into v_event, v_got;
  res := array_append(res, (case when v_got is null then 'PASS' else 'FAIL' end) || ' a Citizen cannot put an event under an organisation''s name');
  update public.events set contributor_id = v_org where id = v_event returning contributor_id into v_got;
  res := array_append(res, (case when v_got is null then 'PASS' else 'FAIL' end) || ' nor move one there afterwards');
  select count(*) into n from public.contributors where id = v_loose;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' a stranger does not see a hidden organisation');
  begin
    perform contributor_claim_email from public.contributors limit 1;
    res := array_append(res, 'FAIL the claim address is refused');
  exception when insufficient_privilege then res := array_append(res, 'PASS the claim address is refused'); end;
  reset role;

  update public.profiles set contributor_hidden = true where id = v_other;
  set local role authenticated;
  select count(*) into n from public.contributors where id = v_other;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' its team still sees a hidden one');
  reset role;
  perform set_config('request.jwt.claims', '', true);
  set local role anon;
  select count(*) into n from public.contributors where id in (v_other, v_loose);
  select count(*) into m from public.contributors where id = v_org;
  res := array_append(res, (case when n = 0 and m = 1 then 'PASS' else 'FAIL' end) || ' a guest sees the visible one only');
  reset role;

  insert into public.events (title, description, category, location, latitude, longitude, date, created_by, status, visibility)
  values ('Probe', 'Probe', 'social-gatherings', 'Probe', -25.75, 28.19, now() + interval '30 days', v_org, 'draft', 'public')
  returning id, contributor_id into v_event, v_got;
  res := array_append(res, (case when v_got = v_org then 'PASS' else 'FAIL' end) || ' an organisation''s event names it');

  update public.profiles set role = 'citizen', contributor_status = 'not_applied', contributor_slug = null, contributor_hidden = true, full_name = 'A person' where id = v_org;
  res := array_append(res, (case when exists (select 1 from public.contributors where id = v_org and deleted_at is not null and contributor_slug is null and full_name = 'Probe Org')
    then 'PASS' else 'FAIL' end) || ' a removed listing is marked as gone and keeps its own name');
  update public.events set title = 'Probe again' where id = v_event returning contributor_id into v_got;
  res := array_append(res, (case when v_got = v_org then 'PASS' else 'FAIL' end) || ' its old event still names it');
  delete from auth.users where id = v_org;
  res := array_append(res, (case when not exists (select 1 from public.contributors where id = v_org) and exists (select 1 from public.contributors where id = v_loose)
    then 'PASS' else 'FAIL' end) || ' a deleted login takes its own organisation, as it does today, and no other');

  raise exception E'228 probe, nothing kept:\n%', array_to_string(res, E'\n');
end;
$probe$;
