-- ════════════════════════════════════════════════════════════════════
--  POST-APPLY probe for migration 205_team_editor_listing_media.
--  Checks policy names exist; does not invent team memberships.
--  Ends with RAISE EXCEPTION so NOTHING persists.
-- ════════════════════════════════════════════════════════════════════
do $probe$
declare
  res text[] := '{}';
  n bigint;
begin
  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'event_photos'
     and policyname = 'Active editors can upload contributor event photos';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' event_photos editor INSERT policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'event_photos'
     and policyname = 'Active editors can update contributor event photos';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' event_photos editor UPDATE policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'event_photos'
     and policyname = 'Active editors can delete contributor event photos';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' event_photos editor DELETE policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'place_media'
     and policyname = 'Active editors can upload contributor place media';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' place_media editor INSERT policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'place_media'
     and policyname = 'Active editors can update contributor place media';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' place_media editor UPDATE policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'place_media'
     and policyname = 'Active editors can delete contributor place media';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' place_media editor DELETE policy');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'event_photos'
     and policyname = 'Event owners or admins can upload event photos';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' owner upload policy still present on event_photos');

  select count(*) into n from pg_policies
   where schemaname = 'public' and tablename = 'place_media'
     and policyname = 'Place owners or admins can upload place media';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end)
    || ' owner upload policy still present on place_media');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
