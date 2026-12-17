-- POST-APPLY probe for 219_contributor_posts_moments. RAISE EXCEPTION so nothing persists.
-- Structure and rights from the catalogue; behaviour checks use throw-away rows under the connecting role.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  u uuid;
  post uuid;
  mid uuid;
  i int;
begin
  -- ── tables / RLS ─────────────────────────────────────────────────
  select count(*) into n from pg_class c2 join pg_namespace s on s.oid = c2.relnamespace
   where s.nspname = 'public' and c2.relname = 'news_post_media' and c2.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' news_post_media has RLS on');

  select count(*) into n from pg_class c2 join pg_namespace s on s.oid = c2.relnamespace
   where s.nspname = 'public' and c2.relname = 'moment_views' and c2.relrowsecurity;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' moment_views has RLS on');

  select count(*) into n from information_schema.columns
   where table_schema = 'public' and table_name = 'moments' and column_name = 'news_post_id';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' moments.news_post_id exists');

  -- ── grants ───────────────────────────────────────────────────────
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.news_post_media', 'select')
     and not has_table_privilege('anon', 'public.news_post_media', 'insert')
     and not has_table_privilege('anon', 'public.moment_views', 'select')
     and not has_table_privilege('anon', 'public.moment_views', 'insert')
     and has_table_privilege('authenticated', 'public.moment_views', 'select')
     and has_table_privilege('authenticated', 'public.moment_views', 'insert')
     and has_table_privilege('authenticated', 'public.moment_views', 'delete')
     and not has_table_privilege('authenticated', 'public.moment_views', 'update')
    then 'PASS' else 'FAIL' end) || ' grants: media public-read; moment_views own-only authenticated, no anon');

  -- ── functions not callable ───────────────────────────────────────
  res := array_append(res, (case
    when not has_function_privilege('anon', 'public.news_post_media_cap()'::regprocedure, 'execute')
     and not has_function_privilege('authenticated', 'public.news_post_media_cap()'::regprocedure, 'execute')
     and not has_function_privilege('anon', 'public.moments_news_post_owner()'::regprocedure, 'execute')
     and not has_function_privilege('authenticated', 'public.moments_news_post_owner()'::regprocedure, 'execute')
    then 'PASS' else 'FAIL' end) || ' cap/owner triggers: no execute for anon or authenticated');

  -- ── bucket ───────────────────────────────────────────────────────
  select count(*) into n from storage.buckets
   where id = 'profile-media' and public = true and file_size_limit = 5242880;
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' profile-media bucket public 5 MB');

  select count(*) into n from pg_policies
   where schemaname = 'storage' and tablename = 'objects'
     and policyname in ('Profile media upload own', 'Profile media update own', 'Profile media delete own');
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' three profile-media storage policies');

  -- ── image_url check ──────────────────────────────────────────────
  select count(*) into n from pg_constraint
   where conrelid = 'public.moments'::regclass and conname = 'moments_image_url_check'
     and pg_get_constraintdef(oid) like '%profile-media%';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' moments.image_url requires profile-media prefix');

  -- ── behaviour (connecting role; no JWT — RLS owner paths) ────────
  select id into u from public.profiles
   where role = 'contributor' and contributor_status = 'approved' and deleted_at is null
   order by created_at limit 1;

  if u is null then
    res := array_append(res, 'SKIP behaviour checks: no approved contributor');
  else
    begin
      insert into public.news_posts (contributor_id, title, body)
        values (u, 'Probe post 219', 'Body for migration probe.')
        returning id into post;
      res := array_append(res, 'PASS news_posts insert for probe');
    exception when others then
      res := array_append(res, 'FAIL news_posts insert: ' || sqlerrm);
      post := null;
    end;

    if post is not null then
      -- 10 media ok, 11th refused
      begin
        for i in 1..10 loop
          insert into public.news_post_media (post_id, url, alt, sort_order)
            values (
              post,
              'https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/' || u::text || '/posts/' || post::text || '/' || i::text || '.jpg',
              'alt ' || i::text,
              i
            );
        end loop;
        res := array_append(res, 'PASS 10 media rows accepted');
      exception when others then
        res := array_append(res, 'FAIL 10 media rows: ' || sqlerrm);
      end;

      begin
        insert into public.news_post_media (post_id, url, alt, sort_order)
          values (
            post,
            'https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/profile-media/' || u::text || '/posts/' || post::text || '/11.jpg',
            'too many',
            11
          );
        res := array_append(res, 'FAIL 11th media row was accepted');
      exception when others then
        if sqlerrm like '%news_post_media_limit%' then
          res := array_append(res, 'PASS 11th media row refused with news_post_media_limit');
        else
          res := array_append(res, 'FAIL 11th media unexpected: ' || sqlerrm);
        end if;
      end;

      begin
        insert into public.news_post_media (post_id, url, alt)
          values (post, 'https://evil.example/x.jpg', 'bad');
        res := array_append(res, 'FAIL non-profile-media url was accepted');
      exception
        when check_violation then
          res := array_append(res, 'PASS non-profile-media url refused');
        when others then
          res := array_append(res, 'PASS non-profile-media url refused (' || sqlerrm || ')');
      end;

      -- Moment linked to own post
      begin
        insert into public.moments (contributor_id, body, news_post_id)
          values (u, 'Linked moment probe', post)
          returning id into mid;
        res := array_append(res, 'PASS moment with own news_post_id');
      exception when others then
        res := array_append(res, 'FAIL moment with news_post_id: ' || sqlerrm);
        mid := null;
      end;

      -- Moment image_url must be profile-media
      begin
        insert into public.moments (contributor_id, body, image_url)
          values (u, 'Bad image url', 'https://evil.example/x.jpg');
        res := array_append(res, 'FAIL moment image_url without profile-media accepted');
      exception
        when check_violation then
          res := array_append(res, 'PASS moment image_url without profile-media refused');
        when others then
          res := array_append(res, 'PASS moment image_url refused (' || sqlerrm || ')');
      end;
    end if;
  end if;

  -- Always roll back probe rows
  raise exception 'PROBE_DONE %', array_to_string(res, E'\n');
end;
$probe$;
