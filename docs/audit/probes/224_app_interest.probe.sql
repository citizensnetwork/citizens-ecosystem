-- POST-APPLY probe for 224_app_interest. RAISE EXCEPTION so nothing persists.
-- Structure and rights come from the catalogue: only service_role writes, only an admin reads, nobody updates or deletes.
do $probe$
declare
  res text[] := '{}';
  n bigint;
begin
  select count(*) into n from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
   where ns.nspname = 'public' and c.relname = 'app_interest' and c.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' app_interest exists with RLS on');

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'app_interest';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' one policy: admins read');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'app_interest' and cmd <> 'SELECT';
  res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' no insert, update or delete policy');

  res := array_append(res, (case
    when not has_table_privilege('anon', 'public.app_interest', 'select')
     and not has_table_privilege('anon', 'public.app_interest', 'insert')
     and not has_table_privilege('authenticated', 'public.app_interest', 'insert')
     and not has_table_privilege('authenticated', 'public.app_interest', 'update')
     and not has_table_privilege('authenticated', 'public.app_interest', 'delete')
     and has_table_privilege('service_role', 'public.app_interest', 'insert')
    then 'PASS' else 'FAIL' end) || ' only service_role writes; guests read nothing');

  begin
    insert into public.app_interest (app, kind) values ('jobs', 'tab');
    res := array_append(res, 'FAIL an unknown app is refused');
  exception when check_violation then
    res := array_append(res, 'PASS an unknown app is refused');
  end;
  begin
    insert into public.app_interest (app, kind) values ('learn', 'like');
    res := array_append(res, 'FAIL an unknown kind is refused');
  exception when check_violation then
    res := array_append(res, 'PASS an unknown kind is refused');
  end;
  insert into public.app_interest (app, kind) values ('learn', 'want');
  select count(*) into n from public.app_interest where app = 'learn' and kind = 'want';
  res := array_append(res, (case when n >= 1 then 'PASS' else 'FAIL' end) || ' a known app and kind are kept');

  raise exception E'224 probe (rolled back):\n%', array_to_string(res, E'\n');
end
$probe$;
