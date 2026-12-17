-- ════════════════════════════════════════════════════════════════════
--  218_contributor_posts_moments
--
--  NOT APPLIED. Needs the founder's yes in chat first (database change). After applying,
--  run docs/audit/probes/218_contributor_posts_moments.probe.sql and the security advisor
--  (0 ERROR, 0 unexpected new findings).
--
--  Founder decision 2026-12-17 (amends tracker D19):
--    * Multi-image posts via news_post_media (cap 10), linked Moments via moments.news_post_id.
--    * Public bucket profile-media for post images; moments.image_url / media urls must use that bucket.
--    * Private moment_views (viewer_id + moment_id) for signed-in unread→read; guests stay device-local
--      (no IP view logging). Ring = unread live Moment on Contributor avatar only — not map pins.
--    * No countdown, no public view counts, no urgency ranking.
--
--  news_posts INSERT is already approved-Contributor-only (mig 192); unchanged here.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. news_post_media ───────────────────────────────────────────────

create table if not exists public.news_post_media (
  id         uuid primary key default gen_random_uuid(),
  post_id    uuid not null references public.news_posts(id) on delete cascade,
  url        text not null check (
    char_length(url) between 1 and 500
    and url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/'
  ),
  kind       text not null default 'image' check (kind = 'image'),
  alt        text not null default '' check (char_length(alt) <= 300),
  sort_order integer not null default 0 check (sort_order >= 0 and sort_order < 100),
  created_at timestamptz not null default now()
);
create index if not exists news_post_media_post_idx
  on public.news_post_media (post_id, sort_order, created_at);

comment on table public.news_post_media is
  'Images for a news_posts row (mig 218). Cap 10 per post; urls must be profile-media public storage. Public with the parent post.';

alter table public.news_post_media enable row level security;

revoke all on table public.news_post_media from public, anon, authenticated;
grant select on table public.news_post_media to anon, authenticated;
grant insert, delete on table public.news_post_media to authenticated;
grant update (alt, sort_order) on table public.news_post_media to authenticated;
grant all on table public.news_post_media to service_role;

-- Read when the parent post is readable (same visibility as news_posts select, mig 192).
drop policy if exists news_post_media_select on public.news_post_media;
create policy news_post_media_select on public.news_post_media
  for select
  using (
    exists (
      select 1
      from public.news_posts np
      where np.id = news_post_media.post_id
        and (
          np.contributor_id = (select auth.uid())
          or (select public.is_admin())
          or exists (
            select 1
            from public.profiles p
            where p.id = np.contributor_id
              and p.role = 'contributor'
              and p.contributor_status = 'approved'
              and coalesce(p.contributor_hidden, false) = false
              and p.deleted_at is null
          )
        )
    )
  );

drop policy if exists news_post_media_insert on public.news_post_media;
create policy news_post_media_insert on public.news_post_media
  for insert to authenticated
  with check (
    exists (
      select 1
      from public.news_posts np
      where np.id = news_post_media.post_id
        and np.contributor_id = (select auth.uid())
    )
  );

drop policy if exists news_post_media_update on public.news_post_media;
create policy news_post_media_update on public.news_post_media
  for update to authenticated
  using (
    exists (
      select 1
      from public.news_posts np
      where np.id = news_post_media.post_id
        and (np.contributor_id = (select auth.uid()) or (select public.is_admin()))
    )
  )
  with check (
    exists (
      select 1
      from public.news_posts np
      where np.id = news_post_media.post_id
        and (np.contributor_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

drop policy if exists news_post_media_delete on public.news_post_media;
create policy news_post_media_delete on public.news_post_media
  for delete to authenticated
  using (
    exists (
      select 1
      from public.news_posts np
      where np.id = news_post_media.post_id
        and (np.contributor_id = (select auth.uid()) or (select public.is_admin()))
    )
  );

-- Cap 10 images per post.
create or replace function public.news_post_media_cap()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- EXECUTE revoked; only this trigger calls it (same shape as moments_cap, mig 188).
  if (select count(*) from public.news_post_media where post_id = new.post_id) >= 10 then
    raise exception 'news_post_media_limit' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.news_post_media_cap() from public, anon, authenticated;

drop trigger if exists news_post_media_cap_before_insert on public.news_post_media;
create trigger news_post_media_cap_before_insert
  before insert on public.news_post_media
  for each row execute function public.news_post_media_cap();

-- ── 2. moments.news_post_id + image_url prefix ───────────────────────

alter table public.moments
  add column if not exists news_post_id uuid references public.news_posts(id) on delete cascade;

create index if not exists moments_news_post_idx on public.moments (news_post_id)
  where news_post_id is not null;

comment on column public.moments.news_post_id is
  'Optional link to the news_posts row this Moment was published from (mig 218). Same author required (trigger).';

-- A Moment may only point at the author's own post.
create or replace function public.moments_news_post_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- EXECUTE revoked; only this trigger calls it. Insert RLS already requires contributor_id = auth.uid().
  if new.news_post_id is null then
    return new;
  end if;
  if not exists (
    select 1
    from public.news_posts np
    where np.id = new.news_post_id
      and np.contributor_id = new.contributor_id
  ) then
    raise exception 'moments_news_post_mismatch' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function public.moments_news_post_owner() from public, anon, authenticated;

drop trigger if exists moments_news_post_owner_before_insert on public.moments;
create trigger moments_news_post_owner_before_insert
  before insert on public.moments
  for each row execute function public.moments_news_post_owner();

-- Clear legacy non-profile-media image urls so the new check can validate.
update public.moments
set image_url = null
where image_url is not null
  and image_url !~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/';

alter table public.moments drop constraint if exists moments_image_url_check;
alter table public.moments
  add constraint moments_image_url_check check (
    image_url is null
    or (
      char_length(image_url) <= 500
      and image_url ~ '^https://[a-z0-9-]+\.supabase\.co/storage/v1/object/public/profile-media/'
    )
  ) not valid;
alter table public.moments validate constraint moments_image_url_check;

comment on table public.moments is
  'Short note (≤280 chars, optional profile-media image) that clears after a day. Any signed-in person posts as themselves (mig 207); at most 5 live; public while live; no UPDATE. Unread gold ring on an approved Contributor avatar only (private moment_views / guest device-local); no countdown; no public view counts (D19 superseded 2026-12-17, mig 218).';

-- ── 3. moment_views (signed-in private seen state) ───────────────────

create table if not exists public.moment_views (
  viewer_id  uuid not null references public.profiles(id) on delete cascade,
  moment_id  uuid not null references public.moments(id) on delete cascade,
  viewed_at  timestamptz not null default now(),
  primary key (viewer_id, moment_id)
);
create index if not exists moment_views_moment_idx on public.moment_views (moment_id);

comment on table public.moment_views is
  'Private per-viewer Moment seen state (mig 218). Own rows only under RLS. Never aggregated publicly. Guests use device-local storage instead.';

alter table public.moment_views enable row level security;

revoke all on table public.moment_views from public, anon, authenticated;
grant select, insert, delete on table public.moment_views to authenticated;
grant all on table public.moment_views to service_role;

drop policy if exists moment_views_select_own on public.moment_views;
create policy moment_views_select_own on public.moment_views
  for select to authenticated
  using (viewer_id = (select auth.uid()));

drop policy if exists moment_views_insert_own on public.moment_views;
create policy moment_views_insert_own on public.moment_views
  for insert to authenticated
  with check (
    viewer_id = (select auth.uid())
    and exists (
      select 1 from public.moments m
      where m.id = moment_views.moment_id
        and m.expires_at > now()
    )
  );

drop policy if exists moment_views_delete_own on public.moment_views;
create policy moment_views_delete_own on public.moment_views
  for delete to authenticated
  using (viewer_id = (select auth.uid()));

-- ── 4. profile-media bucket ──────────────────────────────────────────

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'profile-media',
  'profile-media',
  true,
  5242880,  -- 5 MB
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update set
  public             = excluded.public,
  file_size_limit    = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Profile media upload own" on storage.objects;
create policy "Profile media upload own" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'profile-media'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Profile media update own" on storage.objects;
create policy "Profile media update own" on storage.objects
  for update to authenticated
  using (
    bucket_id = 'profile-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  )
  with check (
    bucket_id = 'profile-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

drop policy if exists "Profile media delete own" on storage.objects;
create policy "Profile media delete own" on storage.objects
  for delete to authenticated
  using (
    bucket_id = 'profile-media'
    and (
      (storage.foldername(name))[1] = (select auth.uid())::text
      or (select public.is_admin())
    )
  );

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- drop policy if exists "Profile media upload own" on storage.objects;
-- drop policy if exists "Profile media update own" on storage.objects;
-- drop policy if exists "Profile media delete own" on storage.objects;
-- delete from storage.buckets where id = 'profile-media';
-- drop table if exists public.moment_views;
-- drop trigger if exists moments_news_post_owner_before_insert on public.moments;
-- drop function if exists public.moments_news_post_owner();
-- alter table public.moments drop constraint if exists moments_image_url_check;
-- alter table public.moments drop column if exists news_post_id;
-- alter table public.moments
--   add constraint moments_image_url_check check (image_url is null or char_length(image_url) <= 500);
-- drop trigger if exists news_post_media_cap_before_insert on public.news_post_media;
-- drop function if exists public.news_post_media_cap();
-- drop table if exists public.news_post_media;
-- comment on table public.moments is
--   'Short note (≤280 chars, optional image) that clears after a day. Any signed-in person posts as themselves; at most 5 live; public while live; no UPDATE; no unseen ring / countdown / view count.';
-- commit;
