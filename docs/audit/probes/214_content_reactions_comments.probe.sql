-- POST-APPLY probe for 214_content_reactions_comments. RAISE EXCEPTION so nothing persists.
-- Structure and rights are read from the catalogue (has_table_privilege / has_column_privilege / pg_policies); the trigger
-- behaviour is exercised as the connecting role inside this one rolled-back statement, with throw-away rows.
do $probe$
declare
  res text[] := '{}';
  n bigint;
  t text;
  u1 uuid;
  u2 uuid;
  ev uuid := gen_random_uuid();
  post uuid;
  c bigint;
begin
  -- tables, RLS, and the policy set
  foreach t in array array['public.content_reactions', 'public.content_reaction_counts', 'public.content_comments'] loop
    select count(*) into n from pg_class c2 join pg_namespace s on s.oid = c2.relnamespace
     where s.nspname || '.' || c2.relname = t and c2.relrowsecurity;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' ' || t || ' exists with RLS on');
    res := array_append(res, (case
      when not has_table_privilege('anon', t, 'insert') and not has_table_privilege('anon', t, 'update')
       and not has_table_privilege('anon', t, 'delete')
      then 'PASS' else 'FAIL' end) || ' ' || t || ': anon cannot write');
  end loop;

  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'content_reactions';
  res := array_append(res, (case when n = 4 then 'PASS' else 'FAIL' end) || ' content_reactions: one policy per command (4)');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'content_reaction_counts';
  res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' content_reaction_counts: select policy only');
  select count(*) into n from pg_policies where schemaname = 'public' and tablename = 'content_comments';
  res := array_append(res, (case when n = 3 then 'PASS' else 'FAIL' end) || ' content_comments: select, insert, delete (no update)');

  res := array_append(res, (case
    when not has_table_privilege('anon', 'public.content_reactions', 'select')
     and has_table_privilege('authenticated', 'public.content_reactions', 'select')
    then 'PASS' else 'FAIL' end) || ' reactions are readable only when signed in (and then only your own row)');
  res := array_append(res, (case
    when has_table_privilege('anon', 'public.content_reaction_counts', 'select')
     and not has_table_privilege('authenticated', 'public.content_reaction_counts', 'insert')
     and not has_table_privilege('authenticated', 'public.content_reaction_counts', 'update')
     and not has_table_privilege('authenticated', 'public.content_reaction_counts', 'delete')
    then 'PASS' else 'FAIL' end) || ' counts: public read, no client write');
  res := array_append(res, (case
    when has_column_privilege('authenticated', 'public.content_reactions', 'emoji', 'update')
     and not has_column_privilege('authenticated', 'public.content_reactions', 'target_id', 'update')
     and not has_column_privilege('authenticated', 'public.content_reactions', 'user_id', 'update')
    then 'PASS' else 'FAIL' end) || ' a reaction can change its emoji and nothing else');
  res := array_append(res, (case
    when not has_table_privilege('authenticated', 'public.content_comments', 'update')
     and not has_column_privilege('authenticated', 'public.content_comments', 'body', 'update')
     and has_column_privilege('authenticated', 'public.content_comments', 'body', 'insert')
     and not has_column_privilege('authenticated', 'public.content_comments', 'created_at', 'insert')
    then 'PASS' else 'FAIL' end) || ' a comment cannot be edited, and only its own columns are insertable');

  -- the trigger functions: definer ones carry no execute grant for any API role
  foreach t in array array['content_reactions_count', 'content_engagement_purge', 'content_comments_before_insert'] loop
    res := array_append(res, (case
      when not has_function_privilege('anon', ('public.' || t || '()')::regprocedure, 'execute')
       and not has_function_privilege('authenticated', ('public.' || t || '()')::regprocedure, 'execute')
      then 'PASS' else 'FAIL' end) || ' ' || t || '(): no execute for anon or authenticated');
  end loop;

  -- behaviour, with throw-away rows
  select id into u1 from public.profiles order by created_at limit 1;
  select id into u2 from public.profiles where id <> u1 order by created_at limit 1;
  if u1 is null or u2 is null then
    res := array_append(res, 'SKIP behaviour checks: fewer than two profiles');
  else
    insert into public.news_posts (contributor_id, title, body) values (u1, 'probe', 'probe') returning id into post;

    insert into public.content_reactions (target_type, target_id, user_id, emoji) values ('news_post', post, u1, '🙏'), ('news_post', post, u2, '🙏');
    select count into c from public.content_reaction_counts where target_type = 'news_post' and target_id = post and emoji = '🙏';
    res := array_append(res, (case when c = 2 then 'PASS' else 'FAIL' end) || ' two reactions count 2');

    update public.content_reactions set emoji = '🔥' where target_type = 'news_post' and target_id = post and user_id = u2;
    select count into c from public.content_reaction_counts where target_type = 'news_post' and target_id = post and emoji = '🙏';
    select count(*) into n from public.content_reaction_counts where target_type = 'news_post' and target_id = post and emoji = '🔥' and count = 1;
    res := array_append(res, (case when c = 1 and n = 1 then 'PASS' else 'FAIL' end) || ' changing an emoji moves the count');

    begin
      insert into public.content_reactions (target_type, target_id, user_id, emoji) values ('news_post', post, u1, '🔥');
      res := array_append(res, 'FAIL a second reaction by the same person was accepted');
    exception when unique_violation then
      res := array_append(res, 'PASS one reaction per person per target');
    end;

    delete from public.content_reactions where target_type = 'news_post' and target_id = post;
    select count(*) into n from public.content_reaction_counts where target_type = 'news_post' and target_id = post;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' removing reactions removes the counts');

    insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, E'  Amen \n ');
    select count(*) into n from public.content_comments where target_type = 'news_post' and target_id = post and body = 'Amen';
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a comment is trimmed');

    select count(*) into n from public.content_comments where target_id = post and char_length(author_name) between 1 and 40 and position(' ' in author_name) = 0;
    res := array_append(res, (case when n = 1 then 'PASS' else 'FAIL' end) || ' a comment carries a one-word author name');
    res := array_append(res, (case when not has_column_privilege('authenticated', 'public.content_comments', 'author_name', 'insert') then 'PASS' else 'FAIL' end) || ' a client cannot choose the author name');

    begin
      insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, '   ');
      res := array_append(res, 'FAIL an empty comment was accepted');
    exception when others then
      res := array_append(res, 'PASS an empty comment is refused');
    end;
    begin
      insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, 'x' || chr(8238) || 'y');
      res := array_append(res, 'FAIL a bidi-override character was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a bidi-override character is refused');
    end;
    begin
      insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, repeat('x', 501));
      res := array_append(res, 'FAIL a 501-character comment was accepted');
    exception when check_violation then
      res := array_append(res, 'PASS a 501-character comment is refused');
    end;

    for c in 1..19 loop
      insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, 'c' || c);
    end loop;
    begin
      insert into public.content_comments (target_type, target_id, user_id, body) values ('news_post', post, u2, 'one too many');
      res := array_append(res, 'FAIL the 21st comment in an hour was accepted');
    exception when sqlstate '54000' then
      res := array_append(res, 'PASS the 21st comment in an hour is refused');
    end;

    insert into public.content_reactions (target_type, target_id, user_id, emoji) values ('news_post', post, u1, '❤️');
    delete from public.news_posts where id = post;
    select count(*) into n from (
      select 1 from public.content_comments where target_id = post
      union all select 1 from public.content_reactions where target_id = post
      union all select 1 from public.content_reaction_counts where target_id = post) x;
    res := array_append(res, (case when n = 0 then 'PASS' else 'FAIL' end) || ' deleting a post deletes its comments, reactions and counts');
  end if;

  raise exception '%', array_to_string(res, E'\n');
end;
$probe$;
