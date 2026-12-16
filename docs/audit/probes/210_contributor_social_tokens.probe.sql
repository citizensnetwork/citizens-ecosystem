-- POST-APPLY probe for 210_contributor_social_tokens. RAISE EXCEPTION so nothing persists.
-- Rights are checked with has_table_privilege (never by calling anything as a switched role).
do $probe$
declare
  res text[] := '{}';
  n bigint;
  t text;
  def text;
begin
  foreach t in array array['public.contributor_social_tokens', 'public.contributor_social_pending'] loop
    select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
     where s.nspname || '.' || c.relname = t and c.relrowsecurity;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' ' || t || ' exists with RLS on');

    res := array_append(res, (case
      when not has_table_privilege('anon', t, 'select') and not has_table_privilege('authenticated', t, 'select')
       and not has_table_privilege('anon', t, 'insert') and not has_table_privilege('authenticated', t, 'insert')
       and not has_table_privilege('anon', t, 'update') and not has_table_privilege('authenticated', t, 'update')
       and not has_table_privilege('anon', t, 'delete') and not has_table_privilege('authenticated', t, 'delete')
      then 'PASS' else 'FAIL' end) || ' ' || t || ': no anon/authenticated privilege at all');

    res := array_append(res, (case when has_table_privilege('service_role', t, 'select')
      and has_table_privilege('service_role', t, 'insert') and has_table_privilege('service_role', t, 'delete')
      then 'PASS' else 'FAIL' end) || ' ' || t || ': service_role reads and writes');

    select count(*) into n from pg_policies where schemaname || '.' || tablename = t and qual = 'false';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' ' || t || ': one deny-all policy');
  end loop;

  select count(*) into n from pg_constraint where conname = 'contributor_social_tokens_account_fk' and contype = 'f';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' token -> account composite foreign key');

  select count(*) into n from pg_constraint where conname = 'contributor_social_pending_short' and contype = 'c';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' pending lives at most 15 minutes');

  select pg_get_constraintdef(oid) into def from pg_constraint
   where conname = 'contributor_social_posts_thumbnail_url_check' and contype = 'c';
  res := array_append(res, (case when def like '%cdninstagram%' and def like '%fbcdn%' and def like '%ytimg%' and def like '%2000%'
    then 'PASS' else 'FAIL' end) || ' post pictures: YouTube + Meta image hosts, up to 2000 characters');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
