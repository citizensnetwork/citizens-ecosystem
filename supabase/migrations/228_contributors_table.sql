-- ════════════════════════════════════════════════════════════════════
--  228_contributors_table
--
--  APPLIED to production 2026-12-25, on the founder's yes in chat. The security advisor showed 0 ERROR and nothing new. The probe
--  (docs/audit/probes/228_contributors_table.probe.sql) passed 19 of 19 on a copy of the live structure; it still has to run on
--  production.
--
--  Founder, 2026-12-25: organisations get their own table, apart from people. This is the first step and it only adds: nothing
--  in any app reads the new table yet, and nothing that works today changes.
--
--  WHY
--    A Contributor is a public.profiles row today, and a profiles row is a login. So deleting a login deletes the organisation,
--    one login can hold one organisation, claiming a listing overwrites the person, and an unclaimed listing needs a made-up login.
--
--  WHAT THIS ADDS
--    contributors               one row per organisation. No link to a login: people act for it through team_memberships.
--    events.contributor_id,     the organisation a listing belongs to. Null = a Citizen's own event. created_by stays as it is.
--    places.contributor_id
--    three triggers             keep all of that equal to profiles until the apps write to contributors themselves.
--
--  UNTIL THEN, profiles IS THE SOURCE. A Contributor's row here has the same id as its profile, so every contributor_id already in
--  the database points at the right organisation. A later organisation will have an id that is no person's: never write
--  "contributor_id = auth.uid()" in new code, ask team_memberships.
--
--  SECURITY (RLS is the only isolation wall):
--    * contributors has no insert, update or delete grant for anyone but service_role.
--    * Everyone reads an approved, visible, undeleted organisation; its active team and admins also read a hidden one.
--    * The columns that are private on profiles are private here: the claim address, billing, automation consent, review flags.
--      They have no column grant, so select=* is refused, as it is on profiles.
--    * contributor_id on events and places is always worked out by the trigger from created_by. What a caller sends is ignored, so
--      nobody can put their own event under another organisation's name.
--
--  UNDO: drop the three triggers and their functions, the two columns, then the table.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the organisation ───────────────────────────────────────────────

create table if not exists public.contributors (
  id                            uuid primary key default gen_random_uuid(),
  full_name                     text not null default '',
  contributor_slug              text,
  contributor_kind              text,
  contributor_category          text,
  contributor_status            text not null default 'approved',
  contributor_hidden            boolean not null default false,
  contributor_no_fixed_location boolean not null default false,
  contributor_contact_email     text,
  bio                           text,
  avatar_url                    text,
  logo_url                      text,
  cover_photo_urls              jsonb not null default '[]'::jsonb,
  gallery_urls                  jsonb not null default '[]'::jsonb,
  profile_video_url             text,
  website_url                   text,
  instagram_handle              text,
  facebook_url                  text,
  tiktok_handle                 text,
  youtube_url                   text,
  x_handle                      text,
  linkedin_url                  text,
  whatsapp_number               text,
  physical_address              text,
  physical_latitude             double precision,
  physical_longitude            double precision,
  open_to_collaborate           boolean not null default false,
  handle_changed_at             timestamptz,
  created_at                    timestamptz not null default now(),
  deleted_at                    timestamptz,
  -- private from here down: no column grant
  contributor_claim_email       text,
  contributor_claimed_at        timestamptz,
  contributor_created_by_admin  uuid references public.profiles(id) on delete set null,
  needs_re_review               boolean not null default false,
  billing_tier                  text not null default 'individual',
  billing_trial_started_at      timestamptz,
  auto_update_level             text not null default 'off',
  auto_update_consent_at        timestamptz,
  auto_update_consent_source    text,
  auto_update_nudged_at         timestamptz,
  constraint contributors_status_check check (contributor_status in ('pending', 'approved', 'rejected')),
  constraint contributors_kind_check check (contributor_kind is null or contributor_kind in ('ministry', 'organization', 'business', 'individual')),
  constraint contributors_billing_tier_check check (billing_tier in ('individual', 'medium', 'large')),
  constraint contributors_contact_email_length check (contributor_contact_email is null or char_length(contributor_contact_email) <= 254),
  constraint contributors_x_handle_length check (x_handle is null or char_length(x_handle) <= 500),
  constraint contributors_linkedin_url_length check (linkedin_url is null or char_length(linkedin_url) <= 500),
  constraint contributors_whatsapp_number_length check (whatsapp_number is null or char_length(whatsapp_number) <= 500),
  constraint contributors_profile_video_url_length check (profile_video_url is null or char_length(profile_video_url) between 1 and 500),
  constraint contributors_auto_update_level_check check (auto_update_level in ('off', 'suggest', 'events_auto')),
  constraint contributors_auto_update_source_check check (auto_update_consent_source is null or auto_update_consent_source in ('google_form', 'dashboard', 'admin')),
  constraint contributors_auto_update_consent_recorded check (auto_update_level = 'off' or (auto_update_consent_at is not null and auto_update_consent_source is not null))
);

create unique index if not exists contributors_slug_key on public.contributors (contributor_slug) where contributor_slug is not null;
create index if not exists contributors_created_by_admin_idx on public.contributors (contributor_created_by_admin) where contributor_created_by_admin is not null;

comment on table public.contributors is
  'An organisation (Contributor). Not a login: people act for it through team_memberships. Kept equal to profiles by trigger until the apps write here (migration 228).';

alter table public.contributors enable row level security;
revoke all on table public.contributors from public, anon, authenticated;
grant select (
  id, full_name, contributor_slug, contributor_kind, contributor_category, contributor_status, contributor_hidden,
  contributor_no_fixed_location, contributor_contact_email, bio, avatar_url, logo_url, cover_photo_urls, gallery_urls,
  profile_video_url, website_url, instagram_handle, facebook_url, tiktok_handle, youtube_url, x_handle, linkedin_url,
  whatsapp_number, physical_address, physical_latitude, physical_longitude, open_to_collaborate, handle_changed_at,
  created_at, deleted_at
) on public.contributors to anon, authenticated;
grant select, insert, update, delete on public.contributors to service_role;

drop policy if exists contributors_select_public on public.contributors;
create policy contributors_select_public on public.contributors for select to anon, authenticated
  using (contributor_status = 'approved' and not contributor_hidden and deleted_at is null);

drop policy if exists contributors_select_team on public.contributors;
create policy contributors_select_team on public.contributors for select to authenticated
  using (
    (select public.is_admin())
    or exists (
      select 1 from public.team_memberships t
      where t.contributor_id = contributors.id and t.member_id = (select auth.uid()) and t.status = 'active'
    )
  );

-- ── 2. which organisation a listing belongs to ────────────────────────

alter table public.events add column if not exists contributor_id uuid references public.contributors(id) on delete cascade;
alter table public.places add column if not exists contributor_id uuid references public.contributors(id) on delete cascade;
create index if not exists events_contributor_id_idx on public.events (contributor_id) where contributor_id is not null;
create index if not exists places_contributor_id_idx on public.places (contributor_id) where contributor_id is not null;

-- ── 3. equal to profiles until the apps write here ────────────────────

create or replace function public.mirror_contributor_from_profile()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_live boolean;
begin
  if tg_op = 'DELETE' then
    delete from public.contributors c where c.id = old.id;
    return null;
  end if;

  v_live := new.role = 'contributor' and new.contributor_status = 'approved';

  -- A listing that was removed leaves its person behind, so the organisation is marked as gone, not renamed after them. Its address
  -- is freed, because profiles frees it too. Someone who never had one (every Citizen) has no row here, and none is made.
  if not v_live then
    update public.contributors c
       set deleted_at = coalesce(c.deleted_at, now()), contributor_slug = null, contributor_hidden = true
     where c.id = new.id and (c.deleted_at is null or c.contributor_slug is not null or not c.contributor_hidden);
    return null;
  end if;

  insert into public.contributors as c (
    id, full_name, contributor_slug, contributor_kind, contributor_category, contributor_status, contributor_hidden,
    contributor_no_fixed_location, contributor_contact_email, bio, avatar_url, logo_url, cover_photo_urls, gallery_urls,
    profile_video_url, website_url, instagram_handle, facebook_url, tiktok_handle, youtube_url, x_handle, linkedin_url,
    whatsapp_number, physical_address, physical_latitude, physical_longitude, open_to_collaborate, handle_changed_at,
    created_at, deleted_at, contributor_claim_email, contributor_claimed_at, contributor_created_by_admin, needs_re_review,
    billing_tier, billing_trial_started_at, auto_update_level, auto_update_consent_at, auto_update_consent_source,
    auto_update_nudged_at
  ) values (
    new.id, new.full_name, new.contributor_slug, new.contributor_kind, new.contributor_category, new.contributor_status,
    new.contributor_hidden, new.contributor_no_fixed_location, new.contributor_contact_email, new.bio, new.avatar_url,
    new.logo_url, new.cover_photo_urls, new.gallery_urls, new.profile_video_url, new.website_url, new.instagram_handle,
    new.facebook_url, new.tiktok_handle, new.youtube_url, new.x_handle, new.linkedin_url, new.whatsapp_number,
    new.physical_address, new.physical_latitude, new.physical_longitude, new.open_to_collaborate, new.handle_changed_at,
    new.created_at, new.deleted_at, new.contributor_claim_email, new.contributor_claimed_at, new.contributor_created_by_admin,
    new.needs_re_review, new.billing_tier, new.billing_trial_started_at, new.auto_update_level, new.auto_update_consent_at,
    new.auto_update_consent_source, new.auto_update_nudged_at
  )
  on conflict (id) do update set
    full_name = excluded.full_name,
    contributor_slug = excluded.contributor_slug,
    contributor_kind = excluded.contributor_kind,
    contributor_category = excluded.contributor_category,
    contributor_status = excluded.contributor_status,
    contributor_hidden = excluded.contributor_hidden,
    contributor_no_fixed_location = excluded.contributor_no_fixed_location,
    contributor_contact_email = excluded.contributor_contact_email,
    bio = excluded.bio,
    avatar_url = excluded.avatar_url,
    logo_url = excluded.logo_url,
    cover_photo_urls = excluded.cover_photo_urls,
    gallery_urls = excluded.gallery_urls,
    profile_video_url = excluded.profile_video_url,
    website_url = excluded.website_url,
    instagram_handle = excluded.instagram_handle,
    facebook_url = excluded.facebook_url,
    tiktok_handle = excluded.tiktok_handle,
    youtube_url = excluded.youtube_url,
    x_handle = excluded.x_handle,
    linkedin_url = excluded.linkedin_url,
    whatsapp_number = excluded.whatsapp_number,
    physical_address = excluded.physical_address,
    physical_latitude = excluded.physical_latitude,
    physical_longitude = excluded.physical_longitude,
    open_to_collaborate = excluded.open_to_collaborate,
    handle_changed_at = excluded.handle_changed_at,
    created_at = excluded.created_at,
    deleted_at = excluded.deleted_at,
    contributor_claim_email = excluded.contributor_claim_email,
    contributor_claimed_at = excluded.contributor_claimed_at,
    contributor_created_by_admin = excluded.contributor_created_by_admin,
    needs_re_review = excluded.needs_re_review,
    billing_tier = excluded.billing_tier,
    billing_trial_started_at = excluded.billing_trial_started_at,
    auto_update_level = excluded.auto_update_level,
    auto_update_consent_at = excluded.auto_update_consent_at,
    auto_update_consent_source = excluded.auto_update_consent_source,
    auto_update_nudged_at = excluded.auto_update_nudged_at;
  return null;
end;
$$;
revoke all on function public.mirror_contributor_from_profile() from public, anon, authenticated;

create or replace function public.stamp_listing_contributor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- An organisation that was removed keeps its old listings (they are cancelled with it), so an edit does not lose the link.
  select c.id into new.contributor_id from public.contributors c where c.id = new.created_by;
  return new;
end;
$$;
revoke all on function public.stamp_listing_contributor() from public, anon, authenticated;

drop trigger if exists trg_mirror_contributor on public.profiles;
create trigger trg_mirror_contributor after insert or update or delete on public.profiles
  for each row execute function public.mirror_contributor_from_profile();

drop trigger if exists trg_stamp_event_contributor on public.events;
create trigger trg_stamp_event_contributor before insert or update of created_by, contributor_id on public.events
  for each row execute function public.stamp_listing_contributor();

drop trigger if exists trg_stamp_place_contributor on public.places;
create trigger trg_stamp_place_contributor before insert or update of created_by, contributor_id on public.places
  for each row execute function public.stamp_listing_contributor();

-- ── 4. what is there already ──────────────────────────────────────────

-- The mirror is the one place that says how a profile becomes an organisation, so the first copy goes through it as well.
update public.profiles set full_name = full_name where role = 'contributor' and contributor_status = 'approved';

-- One organisation has no owner on record. Before the approval trigger of migration 111 the login itself was the owner.
insert into public.team_memberships (contributor_id, member_id, role, status)
select c.id, c.id, 'owner', 'active'
  from public.contributors c
 where c.deleted_at is null
   and exists (select 1 from public.profiles p where p.id = c.id)
   and not exists (select 1 from public.team_memberships t where t.contributor_id = c.id and t.role = 'owner' and t.status = 'active')
on conflict (contributor_id, member_id) do update set role = 'owner', status = 'active', updated_at = now();

update public.events e set contributor_id = e.created_by where exists (select 1 from public.contributors c where c.id = e.created_by);
update public.places p set contributor_id = p.created_by where exists (select 1 from public.contributors c where c.id = p.created_by);

commit;
