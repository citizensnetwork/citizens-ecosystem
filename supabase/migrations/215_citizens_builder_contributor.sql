-- 215 - One "Citizens Builder" Contributor that owns the seeded places and events.
--
-- Why: places.created_by and events.created_by are required, so the seeded rows are owned by the founder's admin account,
-- not by a Contributor. Soon no place or event can exist without a Contributor, so the seeded ones need one too.
--
-- What it does (idempotent, keyed by a fixed id):
--   1. Creates the Contributor "Citizens Builder": an approved, organisation-kind profile on a no-login account
--      (random unknown password, an address that cannot receive mail), so nobody can sign in as it. Its logo/avatar and
--      cover photo are two files shipped with Connect (src/frontend/assets/citizens-builder-avatar.png and
--      citizens-builder-cover.jpg), so apply this AFTER the Connect deploy that carries them or the pictures 404.
--   2. Moves every place and event owned by an admin account to it. Events and places owned by anyone else
--      (ordinary citizens, real Contributors) are NOT touched.
--
-- The reassignment turns the table's user triggers off for its own statement and turns them straight back on:
-- followers must not be notified, and the community rate limit and the team-editor log must not run, for a data fix.
-- Admins keep full control through is_admin(); the rows just stop listing under the admin's own "my events".

create extension if not exists "pgcrypto";

do $$
declare
  builder constant uuid := '5e1f0000-b017-4de2-8c11-000000000001';
begin
  insert into auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, invited_at,
    confirmation_token, recovery_token, email_change_token_new, email_change,
    raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, is_super_admin, last_sign_in_at
  )
  values (
    '00000000-0000-0000-0000-000000000000'::uuid,
    builder,
    'authenticated',
    'authenticated',
    'citizens-builder@citizens.local',
    crypt(gen_random_uuid()::text, gen_salt('bf')),
    now(),
    null,
    '', '', '', '',
    jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
    jsonb_build_object('full_name', 'Citizens Builder', 'role', 'contributor', 'contributor_kind', 'organization'),
    now(), now(), false, null
  )
  on conflict (id) do nothing;
end $$;

-- protect_role_on_update and friends block a direct citizen -> approved Contributor change, so the profile is set with
-- the table's user triggers off, then they are switched back on in the same transaction (the 061 seed does the same).
alter table public.profiles disable trigger user;

update public.profiles set
  role = 'contributor',
  contributor_kind = 'organization',
  contributor_status = 'approved',
  full_name = 'Citizens Builder',
  contributor_slug = 'citizens-builder',
  bio = 'Citizens Builder looks after the starter places and events that fill the map while the community adds its own. Each one is handed over to its real owner as they claim it.',
  bio_setup_required = false,
  logo_url = 'https://www.citizenscentral.co.za/citizens/connect/assets/citizens-builder-avatar.png',
  avatar_url = 'https://www.citizenscentral.co.za/citizens/connect/assets/citizens-builder-avatar.png',
  cover_photo_urls = jsonb_build_array(jsonb_build_object(
    'url', 'https://www.citizenscentral.co.za/citizens/connect/assets/citizens-builder-cover.jpg',
    'caption', 'A city being built together'))
where id = '5e1f0000-b017-4de2-8c11-000000000001';

alter table public.profiles enable trigger user;

alter table public.places disable trigger user;
alter table public.events disable trigger user;

update public.places
   set created_by = '5e1f0000-b017-4de2-8c11-000000000001'
 where created_by in (select id from public.profiles where role = 'admin');

update public.events
   set created_by = '5e1f0000-b017-4de2-8c11-000000000001'
 where created_by in (select id from public.profiles where role = 'admin');

alter table public.places enable trigger user;
alter table public.events enable trigger user;
