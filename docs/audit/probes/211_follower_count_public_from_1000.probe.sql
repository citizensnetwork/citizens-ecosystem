-- POST-APPLY probe for 211_follower_count_public_from_1000. RAISE EXCEPTION so nothing persists (rollback-only).
do $probe$
declare
  res text[] := '{}';
  src text;
  who uuid;
  n bigint;
begin
  select pg_get_functiondef('public.follower_count_public(uuid)'::regprocedure) into src;
  res := array_append(res, (case when src ilike '%< 1000%' and src not ilike '%unnest(array[100%' then 'PASS' else 'FAIL' end) || ' body returns the exact count from 1000 and 0 below');

  res := array_append(res, (case
    when has_function_privilege('anon', 'public.follower_count_public(uuid)', 'execute')
     and has_function_privilege('authenticated', 'public.follower_count_public(uuid)', 'execute')
    then 'PASS' else 'FAIL' end) || ' anon and authenticated may still execute it');

  select p.id into who from public.profiles p limit 1;
  n := public.follower_count_public(who);
  res := array_append(res, (case when n = 0 or n >= 1000 then 'PASS' else 'FAIL' end) || ' a live profile reads 0 or at least 1000 (never 1 to 999)');

  select count(*) into n from public.follows where followee_id = who;
  res := array_append(res, (case when public.follower_count_public(who) in (0, n) then 'PASS' else 'FAIL' end) || ' the value is 0 or the true count, never a rounded figure');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
