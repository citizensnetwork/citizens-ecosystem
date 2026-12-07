-- POST-APPLY probe for 208_profile_video. RAISE EXCEPTION so nothing persists.
do $probe$
declare
  res text[] := '{}';
  n bigint;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'profiles' and column_name = 'profile_video_url';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' profile_video_url column exists');

  res := array_append(res, (case
    when has_column_privilege('anon', 'public.profiles', 'profile_video_url', 'select')
     and has_column_privilege('authenticated', 'public.profiles', 'profile_video_url', 'select')
    then 'PASS' else 'FAIL' end) || ' anon+authenticated may select profile_video_url');

  select count(*) into n from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
   where c.conrelid = 'public.profiles'::regclass
     and a.attname = 'profile_video_url'
     and c.contype = 'c';
  res := array_append(res, (case when n >= 1 then 'PASS' else 'FAIL' end) || ' length check constraint present');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
