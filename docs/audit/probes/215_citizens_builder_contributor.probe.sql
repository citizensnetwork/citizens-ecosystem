-- POST-APPLY probe for 215_citizens_builder_contributor. RAISE EXCEPTION so nothing persists (rollback-only).
do $probe$
declare
  res text[] := '{}';
  builder constant uuid := '5e1f0000-b017-4de2-8c11-000000000001';
  n bigint;
begin
  select count(*) into n from public.profiles
   where id = builder and role = 'contributor' and contributor_status = 'approved'
     and contributor_slug = 'citizens-builder' and contributor_kind = 'organization';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' Citizens Builder is one approved organisation Contributor');

  select count(*) into n from public.profiles
   where id = builder and logo_url like 'https://%/assets/citizens-builder-avatar.png' and avatar_url = logo_url
     and cover_photo_urls -> 0 ->> 'url' like 'https://%/assets/citizens-builder-cover.jpg' and jsonb_array_length(cover_photo_urls) = 1;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' it has a logo, an avatar and one cover photo');

  select count(*) into n from auth.users where id = builder and email like '%@citizens.local';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' it is a no-login account on an address that cannot receive mail');

  select count(*) into n from public.places where created_by in (select id from public.profiles where role = 'admin');
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' no place is owned by an admin account (' || n || ' left)');

  select count(*) into n from public.events where created_by in (select id from public.profiles where role = 'admin');
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' no event is owned by an admin account (' || n || ' left)');

  select count(*) into n from public.places where created_by = builder;
  res := array_append(res, (case when n >= 1 then 'PASS' else 'FAIL' end) || ' Citizens Builder owns places (' || n || ')');
  select count(*) into n from public.events where created_by = builder;
  res := array_append(res, (case when n >= 1 then 'PASS' else 'FAIL' end) || ' Citizens Builder owns events (' || n || ')');

  select count(*) into n from pg_trigger t
   where t.tgrelid in ('public.places'::regclass, 'public.events'::regclass, 'public.profiles'::regclass)
     and not t.tgisinternal and t.tgenabled <> 'O';
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every trigger on places, events and profiles is enabled again (' || n || ' not)');

  select count(*) into n from public.events e join public.profiles p on p.id = e.created_by where p.role = 'citizen';
  res := array_append(res, 'INFO events still owned by an ordinary citizen (left alone on purpose): ' || n);

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
