-- POST-APPLY probe for 239_social_post_words_and_video. RAISE EXCEPTION so nothing persists.
-- Rights are checked with has_table_privilege / has_column_privilege (never by calling anything as a switched role).
-- The checks are tried on one real row, if there is one, inside this block, which always rolls back.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  t text := 'public.contributor_social_posts';
  col text;
  pic text := 'https://scontent.xx.fbcdn.net/a.jpg?x=1';
  one uuid;
  bad text;
  held boolean;
begin
  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'contributor_social_posts' and is_nullable = 'YES'
     and (column_name, data_type) in (('body', 'text'), ('pictures', 'ARRAY'), ('video_url', 'text'));
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' the three columns are there and may be empty');

  foreach col in array array['body', 'pictures', 'video_url'] loop
    res := array_append(res, (case
      when has_column_privilege('anon', t, col, 'select') and has_column_privilege('authenticated', t, col, 'select')
       and not has_column_privilege('anon', t, col, 'update') and not has_column_privilege('authenticated', t, col, 'update')
       and not has_column_privilege('anon', t, col, 'insert') and not has_column_privilege('authenticated', t, col, 'insert')
       and has_column_privilege('service_role', t, col, 'update')
      then 'PASS' else 'FAIL' end) || ' ' || col || ': anyone may read it, only the server may write it');
  end loop;

  select id into one from public.contributor_social_posts limit 1;
  if one is null then
    res := array_append(res, 'SKIP the checks: no post to try them on');
  else
    begin
      update public.contributor_social_posts set body = E'Words\n\nMore', pictures = array[pic, pic], video_url = 'https://video.xx.fbcdn.net/v.mp4?a=1' where id = one;
      res := array_append(res, 'PASS good words, pictures and a video are taken');
    exception when check_violation then
      res := array_append(res, 'FAIL good words, pictures and a video are taken');
    end;
    foreach bad in array array[
      'body = ''''', 'body = repeat(''a'', 3001)',
      'pictures = array[''' || pic || ''']', 'pictures = array[''' || pic || ''', null]', 'pictures = array[''' || pic || ''', ''https://elsewhere.example/a.jpg'']',
      'pictures = array[''' || pic || ''', ''https://fbcdn.net.elsewhere.example/a.jpg'']', 'pictures = array_fill(''' || pic || '''::text, array[11])',
      'video_url = ''http://video.xx.fbcdn.net/v.mp4''', 'video_url = ''https://elsewhere.example/v.mp4''', 'video_url = ''javascript:alert(1)'''
    ] loop
      held := false;
      begin
        execute 'update public.contributor_social_posts set ' || bad || ' where id = $1' using one;
      exception when check_violation then held := true;
      end;
      res := array_append(res, (case when held then 'PASS' else 'FAIL' end) || ' refused: ' || left(bad, 70));
    end loop;
  end if;

  select count(*) into n from pg_policies where schemaname || '.' || tablename = t;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' still exactly one policy (select)');

  select count(*) into n from pg_class c join pg_namespace s on s.oid = c.relnamespace
   where s.nspname || '.' || c.relname = t and c.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' RLS still on');

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
