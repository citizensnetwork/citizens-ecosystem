-- 230 — What a person says about themself, who may write to them, and a way out of a team (Me, founder 2026-12-26)
-- STATUS: APPLIED to the live database 2026-12-26 with the founder's go-ahead; every check in docs/audit/probes/230_person_details.probe.sql passed.
--
-- WHY
--   Me asked for a home area, a website, Instagram, WhatsApp and "who can message me", and kept none of it.
--   The columns on profiles are not the place: they were an organisation's (they go in stage 5 of the split, migration 229), and every
--   column a page reads there can be read by anybody, so a person's own phone number would have been public.
--
-- WHAT
--   1. person_details: one row for a person, readable and writable by that person alone.
--   2. person_details_shown(person): what somebody else may see of it. Nothing unless the person can be found by everyone, is a friend
--      (both follow each other), or is the caller. The WhatsApp number: friends only.
--   3. message_from is kept by the two functions that start a conversation. A conversation that already exists goes on. A live service
--      (offered_services) is an invitation to write, whatever the setting; an admin can always write.
--      Nobody has a row yet, and no row means 'everyone', which is how it has always worked.
--   4. leave_team: an editor or a viewer may take themself off a team. An owner hands over first (or closes the organisation).
--   5. list_my_new_followers: the people who follow the caller and are not followed back, so they can be. follows itself stays readable
--      by the follower only (S13).
--   6. user_interests could be read by everybody. Only its own person can now ("Users can view own interests" stays).
--
-- Additive: no table or column is changed or removed. Rollback at the foot. Dropping the old organisation columns on profiles, which
-- 229 called 230, takes the next free number.

begin;

create table public.person_details (
  profile_id       uuid primary key references public.profiles(id) on delete cascade,
  home_area        text check (char_length(home_area) between 1 and 60 and home_area !~ '[[:cntrl:]]'),
  website_url      text check (char_length(website_url) <= 300 and website_url ~* '^https?://[^[:space:]<>"]+$'),
  instagram_handle text check (instagram_handle ~ '^[A-Za-z0-9._]{1,30}$'),
  whatsapp_number  text check (whatsapp_number ~ '^\+?[0-9]{7,15}$'),
  message_from     text not null default 'everyone' check (message_from in ('everyone', 'friends', 'nobody')),
  looking_for      text[] not null default '{}' check (cardinality(looking_for) <= 20 and array_position(looking_for, null) is null),
  updated_at       timestamptz not null default now()
);
comment on table public.person_details is 'What a person says about themself on Me. Own row only; others go through person_details_shown().';

alter table public.person_details enable row level security;
revoke all on table public.person_details from public, anon, authenticated;
grant select, insert, update on table public.person_details to authenticated;
grant all on table public.person_details to service_role;
create policy person_details_own_select on public.person_details for select to authenticated using (profile_id = (select auth.uid()));
create policy person_details_own_insert on public.person_details for insert to authenticated with check (profile_id = (select auth.uid()));
create policy person_details_own_update on public.person_details for update to authenticated
  using (profile_id = (select auth.uid())) with check (profile_id = (select auth.uid()));

-- Friends: both follow each other (as list_my_friends says it). Only the functions below may ask.
create function public.are_friends(p_a uuid, p_b uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.follows f where f.follower_id = p_a and f.followee_id = p_b)
     and exists (select 1 from public.follows f where f.follower_id = p_b and f.followee_id = p_a);
$$;
revoke all on function public.are_friends(uuid, uuid) from public, anon, authenticated;
grant execute on function public.are_friends(uuid, uuid) to service_role;

-- One row when the caller may open this person's page (its fields may all be empty), no row when they may not.
create function public.person_details_shown(p_person uuid)
returns table (home_area text, website_url text, instagram_handle text, whatsapp_number text)
language sql stable security definer set search_path = '' as $$
  select d.home_area, d.website_url, d.instagram_handle, case when v.near then d.whatsapp_number end
    from public.profiles p
    cross join lateral (select coalesce(p.id = (select auth.uid()) or public.are_friends((select auth.uid()), p.id), false) as near) v
    left join public.person_details d on d.profile_id = p.id
   where p.id = p_person and p.deleted_at is null
     and (p.discoverable or v.near)
     -- is_blocked refuses a caller who isn't signed in, so a guest is never asked about
     and case when (select auth.uid()) is null then true else not public.is_blocked((select auth.uid()), p.id) end;
$$;
revoke all on function public.person_details_shown(uuid) from public;
grant execute on function public.person_details_shown(uuid) to anon, authenticated, service_role;

-- May the caller start a conversation with this person? p_as_org: an organisation writes. Its own rule (they have been in touch) is
-- the route's, so 'friends' does not stop it and 'nobody' does.
create function public.takes_messages(p_person uuid, p_as_org boolean)
returns boolean language sql stable security definer set search_path = '' as $$
  select case coalesce((select d.message_from from public.person_details d where d.profile_id = p_person), 'everyone')
           when 'everyone' then true
           when 'friends' then p_as_org or public.are_friends((select auth.uid()), p_person)
           else false end
      or public.is_admin()
      or exists (select 1 from public.offered_services s where s.provider_id = p_person and s.status = 'live');
$$;
revoke all on function public.takes_messages(uuid, boolean) from public, anon, authenticated;
grant execute on function public.takes_messages(uuid, boolean) to service_role;

-- migration 229's body, with the one check before a new conversation is made
create or replace function public.find_or_create_conversation(user_a uuid, user_b uuid, p_status text default 'active')
returns uuid language plpgsql security definer set search_path = 'public' as $$
declare
  conv_id uuid;
begin
  if auth.uid() is null or (auth.uid() <> user_a and auth.uid() <> user_b) then
    raise exception 'unauthorized' using errcode = '42501';
  end if;

  if user_a = user_b then
    raise exception 'Cannot create conversation with yourself';
  end if;

  if p_status not in ('pending', 'active') then
    raise exception 'Invalid status: %', p_status;
  end if;

  select cp1.conversation_id into conv_id
  from public.conversation_participants cp1
  join public.conversation_participants cp2
    on cp1.conversation_id = cp2.conversation_id
  join public.conversations c on c.id = cp1.conversation_id and c.contributor_id is null
  where cp1.user_id = user_a and cp2.user_id = user_b
  limit 1;

  if conv_id is not null then
    return conv_id;
  end if;

  if not public.takes_messages(case when auth.uid() = user_a then user_b else user_a end, false) then
    raise exception 'not_taking_messages' using errcode = '42501';
  end if;

  insert into public.conversations (status) values (p_status) returning id into conv_id;
  insert into public.conversation_participants (conversation_id, user_id)
  values (conv_id, user_a), (conv_id, user_b);

  return conv_id;
end;
$$;

-- migration 229's body, with the same check where an organisation writes to a person first
create or replace function public.open_contributor_conversation(p_contributor_id uuid, p_person uuid default null, p_status text default 'active')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_uid    uuid := (select auth.uid());
  v_person uuid := coalesce(p_person, (select auth.uid()));
  v_id     uuid;
begin
  if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  if p_status not in ('active', 'pending') then raise exception 'invalid_status' using errcode = '22023'; end if;
  if p_person is not null and p_person <> v_uid then
    if not public.owns_contributor(p_contributor_id) then raise exception 'not_allowed' using errcode = '42501'; end if;
  elsif not public.live_contributor(p_contributor_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.contributor_owner_ids(p_contributor_id) o where o = v_person) then raise exception 'own_listing' using errcode = '22023'; end if;
  if not exists (select 1 from public.contributor_owner_ids(p_contributor_id)) then raise exception 'nobody_there' using errcode = 'P0002'; end if;
  if exists (select 1 from public.contributor_owner_ids(p_contributor_id) o where public.is_blocked(v_person, o)) then raise exception 'blocked' using errcode = '42501'; end if;

  perform pg_advisory_xact_lock(hashtextextended(p_contributor_id::text || v_person::text, 229));
  select c.id into v_id from public.conversations c join public.conversation_participants p on p.conversation_id = c.id and p.user_id = v_person
   where c.contributor_id = p_contributor_id limit 1;
  if v_id is null then
    if v_person <> v_uid and not public.takes_messages(v_person, true) then raise exception 'not_taking_messages' using errcode = '42501'; end if;
    insert into public.conversations (contributor_id, status) values (p_contributor_id, p_status) returning id into v_id;
    insert into public.conversation_participants (conversation_id, user_id) values (v_id, v_person);
  end if;
  -- whoever owns it now can read and answer
  insert into public.conversation_participants (conversation_id, user_id)
  select v_id, o from public.contributor_owner_ids(p_contributor_id) o on conflict do nothing;
  return v_id;
end;
$$;

-- true: they are off the team. false: they were not on it, or they own it.
create function public.leave_team(p_contributor_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
  delete from public.team_memberships t
   where t.contributor_id = p_contributor_id and t.member_id = (select auth.uid()) and t.role <> 'owner';
  return found;
end;
$$;
revoke all on function public.leave_team(uuid) from public, anon;
grant execute on function public.leave_team(uuid) to authenticated, service_role;

-- The same four columns as list_my_friends, newest first.
create function public.list_my_new_followers(p_limit integer default 20)
returns table (id uuid, display_name text, avatar_url text, handle text)
language sql stable security definer set search_path = '' as $$
  select p.id, coalesce(nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''), 'Citizen'), p.avatar_url, p.handle
    from public.follows f
    join public.profiles p on p.id = f.follower_id and p.deleted_at is null
   where (select auth.uid()) is not null and f.followee_id = (select auth.uid())
     and not exists (select 1 from public.follows b where b.follower_id = (select auth.uid()) and b.followee_id = f.follower_id)
     and not exists (select 1 from public.user_blocks x where (x.blocker_id = (select auth.uid()) and x.blocked_id = f.follower_id)
                                                           or (x.blocked_id = (select auth.uid()) and x.blocker_id = f.follower_id))
   order by f.created_at desc, p.id
   limit greatest(least(coalesce(p_limit, 20), 100), 1);
$$;
revoke all on function public.list_my_new_followers(integer) from public, anon;
grant execute on function public.list_my_new_followers(integer) to authenticated, service_role;

drop policy if exists "User interests are viewable by everyone" on public.user_interests;

commit;

-- ── ROLLBACK (manual) ────────────────────────────────────────────────
-- begin;
-- create policy "User interests are viewable by everyone" on public.user_interests for select using (true);
-- drop function if exists public.list_my_new_followers(integer);
-- drop function if exists public.leave_team(uuid);
-- -- find_or_create_conversation and open_contributor_conversation: run migration 229's bodies again (without takes_messages)
-- drop function if exists public.takes_messages(uuid, boolean);
-- drop function if exists public.person_details_shown(uuid);
-- drop function if exists public.are_friends(uuid, uuid);
-- drop table if exists public.person_details;
-- commit;
