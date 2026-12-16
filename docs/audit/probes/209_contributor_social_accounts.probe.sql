-- POST-APPLY probe for 209_contributor_social_accounts. RAISE EXCEPTION so nothing persists.
-- Rights are checked with has_table_privilege (never by calling anything as a switched role).
do $probe$
declare
  res text[] := '{}';
  n bigint;
  t text;
begin
  foreach t in array array['public.contributor_social_accounts', 'public.contributor_social_posts'] loop
    select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname || '.' || c.relname = t and c.relrowsecurity;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' ' || t || ' exists with RLS on');

    res := array_append(res, (case
      when has_table_privilege('anon', t, 'select') and has_table_privilege('authenticated', t, 'select')
      then 'PASS' else 'FAIL' end) || ' ' || t || ': anon+authenticated may select');

    res := array_append(res, (case
      when not has_table_privilege('anon', t, 'insert') and not has_table_privilege('anon', t, 'update')
       and not has_table_privilege('anon', t, 'delete')
       and not has_table_privilege('authenticated', t, 'insert') and not has_table_privilege('authenticated', t, 'update')
       and not has_table_privilege('authenticated', t, 'delete')
      then 'PASS' else 'FAIL' end) || ' ' || t || ': no client insert/update/delete');

    select count(*) into n from pg_policies where schemaname || '.' || tablename = t;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' ' || t || ': exactly one policy (select)');
  end loop;

  select count(*) into n from pg_constraint
   where conname = 'contributor_social_posts_account_fk' and contype = 'f';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' posts -> account composite foreign key');

  select count(*) into n from pg_constraint
   where conname = 'contributor_social_accounts_verified_needs_oauth' and contype = 'c';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' verified requires oauth');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
