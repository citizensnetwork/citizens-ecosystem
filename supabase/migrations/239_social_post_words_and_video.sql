-- ════════════════════════════════════════════════════════════════════
--  239_social_post_words_and_video
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying, run
--  docs/audit/probes/239_social_post_words_and_video.probe.sql and the security advisor (0 ERROR, 0 new findings: no new
--  function, table or policy).
--
--  Founder, 2027-01-01: videos play inside Connect, and a Facebook post is shown in Connect's own form, "especially when
--  tapped". Until now only the first line of a post was kept, and one picture.
--
--  Three columns on public.contributor_social_posts, all nullable and all public already on the platform they come from:
--    body       all the words of a post, with their line breaks (at most 3,000 characters)
--    pictures   the pictures of a post that has more than one (2 to 10), on Meta's image hosts only
--    video_url  the file of a Page's own video or an Instagram video, on Meta's hosts only. Such a link works for a few
--               days; the daily refresh replaces it. Empty: the platform's own player is used.
--
--  SECURITY (RLS is the only isolation wall):
--    * No policy or grant changes. The table stays read-only for anon and authenticated (migration 209) and is written only
--      by Connect's server with the service role, from the platform's own API.
--    * The hosts are checked here as well as in the server (the same rule as migration 210), so no other site's address can
--      ever reach an <img> or a <video>.
-- ════════════════════════════════════════════════════════════════════

begin;

alter table public.contributor_social_posts
  add column if not exists body text,
  add column if not exists pictures text[],
  add column if not exists video_url text;

alter table public.contributor_social_posts
  drop constraint if exists contributor_social_posts_body_check,
  drop constraint if exists contributor_social_posts_pictures_check,
  drop constraint if exists contributor_social_posts_video_url_check;
alter table public.contributor_social_posts
  add constraint contributor_social_posts_body_check check (body is null or char_length(body) between 1 and 3000),
  add constraint contributor_social_posts_pictures_check check (
    pictures is null
    or (
      cardinality(pictures) between 2 and 10
      and array_position(pictures, null) is null
      and char_length(array_to_string(pictures, ' ')) <= 20010
      and array_to_string(pictures, ' ') ~ '^https://([a-z0-9-]+\.)+(cdninstagram\.com|fbcdn\.net)/[^ ]*( https://([a-z0-9-]+\.)+(cdninstagram\.com|fbcdn\.net)/[^ ]*)*$'
    )
  ),
  add constraint contributor_social_posts_video_url_check check (
    video_url is null
    or (char_length(video_url) <= 3000 and video_url ~ '^https://([a-z0-9-]+\.)+(cdninstagram\.com|fbcdn\.net)/[^ ]*$')
  );

comment on column public.contributor_social_posts.body is
  'All the public words of the post (mig 239); title keeps its first line. Written only by Connect''s server.';
comment on column public.contributor_social_posts.pictures is
  'The pictures of a post that has more than one (mig 239), on Meta''s image hosts. thumbnail_url keeps the first.';
comment on column public.contributor_social_posts.video_url is
  'The video''s own file on Meta''s hosts (mig 239): works for a few days and is replaced by the daily refresh. Null: the platform''s player is used.';

notify pgrst, 'reload schema';

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- alter table public.contributor_social_posts drop column if exists body, drop column if exists pictures, drop column if exists video_url;
-- notify pgrst, 'reload schema';
-- commit;
