-- POST-APPLY probe for 213_social_post_show_in_explore. RAISE EXCEPTION so nothing persists.
-- Rights are checked with has_table_privilege / has_column_privilege (never by calling anything as a switched role).
do $probe$
declare
  res text[] := '{}';
  n bigint;
  t text := 'public.contributor_social_posts';
  col record;
begin
  select * into col from information_schema.columns
   where table_schema = 'public' and table_name = 'contributor_social_posts' and column_name = 'show_in_explore';
  res := array_append(res, (case
    when col.data_type = 'boolean' and col.is_nullable = 'NO' and col.column_default = 'true'
    then 'PASS' else 'FAIL' end) || ' show_in_explore is boolean not null default true');

  select count(*) into n from public.contributor_social_posts where show_in_explore is distinct from true;
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' every existing item shows in Explore');

  res := array_append(res, (case
    when has_column_privilege('anon', t, 'show_in_explore', 'select')
     and has_column_privilege('authenticated', t, 'show_in_explore', 'select')
    then 'PASS' else 'FAIL' end) || ' anon+authenticated may read the flag');

  res := array_append(res, (case
    when not has_column_privilege('anon', t, 'show_in_explore', 'update')
     and not has_column_privilege('authenticated', t, 'show_in_explore', 'update')
     and not has_table_privilege('anon', t, 'insert') and not has_table_privilege('authenticated', t, 'insert')
     and not has_table_privilege('anon', t, 'delete') and not has_table_privilege('authenticated', t, 'delete')
    then 'PASS' else 'FAIL' end) || ' no client write of the flag, no client insert or delete');

  res := array_append(res, (case
    when has_column_privilege('service_role', t, 'show_in_explore', 'update')
    then 'PASS' else 'FAIL' end) || ' service_role may write the flag');

  select count(*) into n from pg_policies where schemaname || '.' || tablename = t;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' still exactly one policy (select)');

  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname || '.' || c.relname = t and c.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' RLS still on');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
