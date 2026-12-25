-- ════════════════════════════════════════════════════════════════════
--  229_contributors_cutover
--
--  Founder, 2026-12-25: the second half of 228. From here public.contributors is where an organisation lives, and profiles holds
--  people only. The apps read and write it in the release that goes with this file.
--
--  WHAT CHANGES
--    * Every column that means "an organisation" points at contributors. Deleting a login no longer touches one.
--    * events and places: created_by is the person who made it (null when nobody signed in did), contributor_id the organisation it
--      belongs to. Null contributor_id = that person's own event. An organisation's event no longer has its id in created_by.
--    * profiles.role is citizen or admin. Being a Contributor is an active team_memberships row with the role owner. An admin can
--      be one as well, and one person can own several.
--    * profiles.contributor_status is the person's application only: not_applied, pending or rejected.
--    * Applying makes the organisation (contributor_status pending). Approving opens it, declining closes it.
--    * Claiming a listing adds an owner. It writes nothing on the person.
--    * When the last owner goes, the listing stays and every admin is told.
--    * The organisations that shared an id with a login get an id of their own, so "contributor_id = auth.uid()" is never true.
--    * conversations.contributor_id: the organisation a conversation is with. The people in it are the sender and its owners.
--    * follows.followee_id is a person or an organisation. A trigger checks that it is one of them; deleting either cleans up.
--
--  SECURITY (RLS is the only isolation wall): four questions, asked the same way everywhere.
--    owns_contributor(id)              the caller is an active owner of it (hidden or not, never a deleted one)
--    is_active_team_member(id, roles)  the caller is on the team in one of these roles, and the listing is open
--    owns_listing(created_by, id)      an event or place: the organisation's owner, or the maker when it has no organisation
--    live_contributor(id)              everyone may see it: approved, not hidden, not deleted
--    created_by cannot be chosen or changed through the API: a trigger writes the caller.
--
--  NOT DONE HERE: the old organisation columns on profiles stay, unread, until 230 drops them.
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── 1. the mirror of 228 ends ─────────────────────────────────────────

drop trigger if exists trg_mirror_contributor on public.profiles;
drop function if exists public.mirror_contributor_from_profile();
drop trigger if exists trg_stamp_event_contributor on public.events;
drop trigger if exists trg_stamp_place_contributor on public.places;
drop function if exists public.stamp_listing_contributor();
drop trigger if exists trg_ensure_contributor_self_owner on public.profiles;
drop function if exists public.ensure_contributor_self_owner();
drop trigger if exists trg_guard_open_to_collaborate on public.profiles;
drop function if exists public.guard_open_to_collaborate();
drop trigger if exists trg_guard_profile_automation_columns on public.profiles;
drop function if exists public.guard_profile_automation_columns();
drop trigger if exists trg_profiles_reset_automation on public.profiles;
drop function if exists public.reset_automation_on_listing_loss();
drop trigger if exists trg_stamp_billing_trial_on_approval on public.profiles;

-- ── 2. columns ────────────────────────────────────────────────────────

alter table public.contributors add column if not exists timezone text not null default 'Africa/Johannesburg';
grant select (timezone) on public.contributors to anon, authenticated;

alter table public.contributor_applications add column if not exists contributor_id uuid references public.contributors(id) on delete set null on update cascade;
create index if not exists contributor_applications_contributor_idx on public.contributor_applications (contributor_id) where contributor_id is not null;
alter table public.contributor_type_change_requests add column if not exists contributor_id uuid references public.contributors(id) on delete cascade on update cascade;
create index if not exists contributor_type_change_requests_contributor_idx on public.contributor_type_change_requests (contributor_id) where contributor_id is not null;
alter table public.conversations add column if not exists contributor_id uuid references public.contributors(id) on delete set null on update cascade;
create index if not exists conversations_contributor_idx on public.conversations (contributor_id) where contributor_id is not null;

-- A Moment or an update is an organisation's or a person's own. author_id is set only on a person's own.
alter table public.moments add column if not exists author_id uuid references public.profiles(id) on delete cascade;
alter table public.broadcast_messages add column if not exists author_id uuid references public.profiles(id) on delete cascade;
alter table public.moments alter column contributor_id drop not null;
alter table public.broadcast_messages alter column contributor_id drop not null;
create index if not exists moments_author_idx on public.moments (author_id, expires_at) where author_id is not null;
create index if not exists broadcast_messages_author_idx on public.broadcast_messages (author_id) where author_id is not null;
update public.moments m set author_id = m.contributor_id, contributor_id = null where not exists (select 1 from public.contributors c where c.id = m.contributor_id);
update public.broadcast_messages b set author_id = b.contributor_id, contributor_id = null where not exists (select 1 from public.contributors c where c.id = b.contributor_id);
alter table public.moments drop constraint if exists moments_one_voice;
alter table public.moments add constraint moments_one_voice check ((contributor_id is null) <> (author_id is null));
alter table public.broadcast_messages drop constraint if exists broadcast_messages_one_voice;
alter table public.broadcast_messages add constraint broadcast_messages_one_voice check ((contributor_id is null) <> (author_id is null));

alter table public.events alter column created_by drop not null;
alter table public.places alter column created_by drop not null;

-- ── 3. what means an organisation points at one ───────────────────────

-- A row of a Citizen in a table that is about organisations never showed anywhere: there is no organisation it could belong to.
do $fk$
declare
  r record;
begin
  for r in
    select n.nspname as s, c.relname as t, a.attname as col, k.conname as con, k.confdeltype as del
      from pg_constraint k
      join pg_class c on c.oid = k.conrelid
      join pg_namespace n on n.oid = c.relnamespace
      join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
     where k.contype = 'f' and k.confrelid = 'public.profiles'::regclass and cardinality(k.conkey) = 1
       and (a.attname = 'contributor_id'
         or (n.nspname, c.relname, a.attname) in (
           ('public', 'analytics_daily', 'org_id'), ('public', 'contributor_billing', 'profile_id'), ('public', 'contributor_locations', 'profile_id'),
           ('public', 'listing_claims', 'placeholder_id'), ('vision', 'category_space_map', 'org_id'), ('vision', 'vision_period_snapshots', 'org_id')))
  loop
    execute format('alter table %I.%I drop constraint %I', r.s, r.t, r.con);
    execute format('delete from %I.%I x where x.%I is not null and not exists (select 1 from public.contributors c where c.id = x.%I)', r.s, r.t, r.col, r.col);
    execute format('alter table %I.%I add constraint %I foreign key (%I) references public.contributors(id) on update cascade on delete %s',
      r.s, r.t, r.con, r.col, case r.del when 'n' then 'set null' else 'cascade' end);
  end loop;
end;
$fk$;

alter table public.events drop constraint if exists events_contributor_id_fkey;
alter table public.events add constraint events_contributor_id_fkey foreign key (contributor_id) references public.contributors(id) on update cascade on delete cascade;
alter table public.places drop constraint if exists places_contributor_id_fkey;
alter table public.places add constraint places_contributor_id_fkey foreign key (contributor_id) references public.contributors(id) on update cascade on delete cascade;
do $fk$
declare
  r record;
begin
  for r in select c.relname as t, k.conname as con from pg_constraint k join pg_class c on c.oid = k.conrelid join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
            where k.contype = 'f' and k.confrelid = 'public.profiles'::regclass and k.conrelid in ('public.events'::regclass, 'public.places'::regclass) and a.attname = 'created_by'
  loop
    execute format('alter table public.%I drop constraint %I', r.t, r.con);
    execute format('alter table public.%I add constraint %I foreign key (created_by) references public.profiles(id) on delete set null', r.t, r.con);
  end loop;
  for r in select k.conname as con from pg_constraint k join pg_attribute a on a.attrelid = k.conrelid and a.attnum = k.conkey[1]
            where k.contype = 'f' and k.conrelid = 'public.follows'::regclass and a.attname = 'followee_id'
  loop
    execute format('alter table public.follows drop constraint %I', r.con);
  end loop;
end;
$fk$;

-- ── 4. who is asking ──────────────────────────────────────────────────

create or replace function public.owns_contributor(p_contributor_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.team_memberships t join public.contributors c on c.id = t.contributor_id
     where t.contributor_id = p_contributor_id and t.member_id = (select auth.uid()) and t.role = 'owner' and t.status = 'active'
       and c.deleted_at is null
  );
$$;
revoke all on function public.owns_contributor(uuid) from public;
grant execute on function public.owns_contributor(uuid) to anon, authenticated, service_role;

create or replace function public.owns_listing(p_created_by uuid, p_contributor_id uuid)
returns boolean language sql stable set search_path = '' as $$
  select case when p_contributor_id is null then coalesce(p_created_by = (select auth.uid()), false) else public.owns_contributor(p_contributor_id) end;
$$;
revoke all on function public.owns_listing(uuid, uuid) from public;
grant execute on function public.owns_listing(uuid, uuid) to anon, authenticated, service_role;

create or replace function public.live_contributor(p_contributor_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.contributors c
     where c.id = p_contributor_id and c.contributor_status = 'approved' and not c.contributor_hidden and c.deleted_at is null
  );
$$;
revoke all on function public.live_contributor(uuid) from public;
grant execute on function public.live_contributor(uuid) to anon, authenticated, service_role;

create or replace function public.contributor_owner_ids(p_contributor_id uuid)
returns setof uuid language sql stable security definer set search_path = '' as $$
  select t.member_id from public.team_memberships t where t.contributor_id = p_contributor_id and t.role = 'owner' and t.status = 'active';
$$;
revoke all on function public.contributor_owner_ids(uuid) from public, anon, authenticated;
grant execute on function public.contributor_owner_ids(uuid) to service_role;

-- ── 5. rules the database keeps ───────────────────────────────────────

create or replace function public.stamp_listing_maker()
returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    if tg_op = 'INSERT' then
      new.created_by := (select auth.uid());
    else
      new.created_by := old.created_by;
    end if;
  end if;
  if tg_op = 'INSERT' and new.created_by is null and new.contributor_id is null then
    raise exception 'a listing needs a person or an organisation' using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_listing_maker() from public, anon, authenticated;
drop trigger if exists a_stamp_listing_maker on public.events;
create trigger a_stamp_listing_maker before insert or update on public.events for each row execute function public.stamp_listing_maker();
drop trigger if exists a_stamp_listing_maker on public.places;
create trigger a_stamp_listing_maker before insert or update on public.places for each row execute function public.stamp_listing_maker();

create or replace function public.stamp_voice()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.contributor_id is not null then
    new.author_id := null;
  elsif current_user in ('anon', 'authenticated') then
    new.author_id := (select auth.uid());
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_voice() from public, anon, authenticated;
drop trigger if exists a_stamp_voice on public.moments;
create trigger a_stamp_voice before insert on public.moments for each row execute function public.stamp_voice();
drop trigger if exists a_stamp_voice on public.broadcast_messages;
create trigger a_stamp_voice before insert on public.broadcast_messages for each row execute function public.stamp_voice();

-- A person's own events and places go with them. What they made for an organisation stays with it.
create or replace function public.remove_own_listings()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.events where created_by = old.id and contributor_id is null;
  delete from public.places where created_by = old.id and contributor_id is null;
  delete from public.follows where followee_id = old.id;
  return old;
end;
$$;
revoke all on function public.remove_own_listings() from public, anon, authenticated;
drop trigger if exists trg_remove_own_listings on public.profiles;
create trigger trg_remove_own_listings before delete on public.profiles for each row execute function public.remove_own_listings();

create or replace function public.check_followee()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.profiles p where p.id = new.followee_id)
     and not exists (select 1 from public.contributors c where c.id = new.followee_id and c.deleted_at is null) then
    raise exception 'nobody to follow' using errcode = '23503';
  end if;
  return new;
end;
$$;
revoke all on function public.check_followee() from public, anon, authenticated;
drop trigger if exists trg_check_followee on public.follows;
create trigger trg_check_followee before insert or update of followee_id on public.follows for each row execute function public.check_followee();

create or replace function public.forget_contributor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.follows where followee_id = old.id;
  delete from public.content_labels where entity_type = 'profile' and entity_id = old.id;
  return null;
end;
$$;
revoke all on function public.forget_contributor() from public, anon, authenticated;
drop trigger if exists trg_forget_contributor on public.contributors;
create trigger trg_forget_contributor after delete on public.contributors for each row execute function public.forget_contributor();

create or replace function public.stamp_billing_trial_on_approval()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.contributor_status = 'approved' and (tg_op = 'INSERT' or old.contributor_status is distinct from 'approved') and new.billing_trial_started_at is null then
    new.billing_trial_started_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_billing_trial_on_approval() from public, anon, authenticated;
create trigger trg_stamp_billing_trial_on_approval before insert or update of contributor_status on public.contributors
  for each row execute function public.stamp_billing_trial_on_approval();

-- The last owner went. The listing stays, and every admin hears of it once.
create or replace function public.notice_ownerless_contributor()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_c record;
begin
  if old.role <> 'owner' or old.status <> 'active' then return null; end if;
  if tg_op = 'UPDATE' and new.role = 'owner' and new.status = 'active' then return null; end if;
  select c.id, c.full_name, c.contributor_slug into v_c from public.contributors c
   where c.id = old.contributor_id and c.contributor_status = 'approved' and c.deleted_at is null;
  if not found or exists (select 1 from public.contributor_owner_ids(v_c.id)) then return null; end if;
  insert into public.notifications (user_id, type, title, body, data)
  select p.id, 'contributor_ownerless', 'A listing has no owner',
         coalesce(nullif(v_c.full_name, ''), 'A Contributor') || ' stays on the map, but nobody runs it any more.',
         jsonb_build_object('contributor_id', v_c.id, 'contributor_handle', v_c.contributor_slug, 'url', '/admin')
    from public.profiles p
   where p.role = 'admin' and p.deleted_at is null and p.id <> old.member_id;
  return null;
end;
$$;
revoke all on function public.notice_ownerless_contributor() from public, anon, authenticated;
drop trigger if exists trg_notice_ownerless_contributor on public.team_memberships;
-- Deferred to the end of the transaction: handing a listing over changes two rows, and in between it has no owner.
create constraint trigger trg_notice_ownerless_contributor after update or delete on public.team_memberships
  deferrable initially deferred for each row execute function public.notice_ownerless_contributor();

-- Applying makes the organisation. A declined one is used again, so a second try is not a second organisation.
create or replace function public.open_applied_contributor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status <> 'pending' or new.contributor_id is not null then return new; end if;
  select a.contributor_id into new.contributor_id
    from public.contributor_applications a join public.contributors c on c.id = a.contributor_id
   where a.user_id = new.user_id and c.contributor_status in ('pending', 'rejected') and c.deleted_at is null
     and not exists (select 1 from public.contributor_applications o where o.contributor_id = a.contributor_id and o.status = 'pending')
   order by a.submitted_at desc limit 1;
  if new.contributor_id is null then
    insert into public.contributors (full_name, contributor_kind, contributor_category, contributor_status)
    values (left(new.display_name, 120), new.contributor_kind, new.contributor_category, 'pending')
    returning id into new.contributor_id;
  else
    update public.contributors set contributor_status = 'pending', full_name = left(new.display_name, 120) where id = new.contributor_id;
  end if;
  insert into public.team_memberships (contributor_id, member_id, role, status) values (new.contributor_id, new.user_id, 'owner', 'active')
  on conflict (contributor_id, member_id) do update set role = 'owner', status = 'active', updated_at = now();
  return new;
end;
$$;
revoke all on function public.open_applied_contributor() from public, anon, authenticated;
drop trigger if exists trg_open_applied_contributor on public.contributor_applications;
create trigger trg_open_applied_contributor before insert on public.contributor_applications for each row execute function public.open_applied_contributor();

-- one open request for each organisation, as it was for each login
alter table public.contributor_type_change_requests drop constraint if exists contributor_type_change_requests_user_id_key;
create unique index if not exists contributor_type_change_requests_one_each on public.contributor_type_change_requests (contributor_id);


-- ── 6. functions: the same rules, asked of the organisation ───────────

-- Most functions change in a line or two. They are edited as they stand, and a line that is not there exactly once stops everything.
create or replace function pg_temp.edit_function(p_fn text, variadic p_edits text[]) returns void language plpgsql as $edit$
declare
  v text := regexp_replace(replace(pg_get_functiondef(p_fn::regprocedure), chr(13), ''), '[ \t]+\n', chr(10), 'g');
  i int := 1;
begin
  while i < cardinality(p_edits) loop
    if (length(v) - length(replace(v, p_edits[i], ''))) / length(p_edits[i]) <> 1 then
      raise exception '% does not have this exactly once: %', p_fn, p_edits[i];
    end if;
    v := replace(v, p_edits[i], p_edits[i + 1]);
    i := i + 2;
  end loop;
  execute v;
end;
$edit$;

select pg_temp.edit_function('public.is_active_team_member(uuid,text[])',
  $q$       join public.profiles p on p.id = tm.contributor_id$q$, $q$       join public.contributors c on c.id = tm.contributor_id$q$,
  $q$         and p.role = 'contributor'
         and p.contributor_status = 'approved'
         and coalesce(p.contributor_hidden, false) = false
         and p.deleted_at is null$q$, $q$         and c.contributor_status = 'approved'
         and not c.contributor_hidden
         and c.deleted_at is null$q$);

create or replace function public.is_approved_contributor()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select public.is_admin()) or exists (
    select 1 from public.team_memberships t where t.member_id = (select auth.uid()) and t.role = 'owner' and t.status = 'active' and public.live_contributor(t.contributor_id)
  );
$$;
drop function if exists public.is_organiser() cascade;

CREATE OR REPLACE FUNCTION public.may_edit_listing(_event uuid, _place uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $$
  select exists (
    select 1 from (
      select e.created_by as maker, e.contributor_id as org from public.events e where e.id = _event
      union all
      select p.created_by, p.contributor_id from public.places p where p.id = _place
    ) l
    where public.owns_listing(l.maker, l.org) or public.is_active_team_member(l.org, array['editor']) or (select public.is_admin())
  );
$$
;

select pg_temp.edit_function('public.caller_may_read_private_event(uuid)',
  $q$           and e.created_by = (select auth.uid())$q$, $q$           and (public.owns_listing(e.created_by, e.contributor_id) or public.is_active_team_member(e.contributor_id, array['editor', 'viewer']))$q$,
  $q$           and c.contributor_id = (select auth.uid())$q$, $q$           and (public.owns_contributor(c.contributor_id) or public.is_active_team_member(c.contributor_id, array['editor', 'viewer']))$q$);

select pg_temp.edit_function('public.get_active_map_bubbles()',
  $q$          or e.created_by = (select auth.uid())$q$, $q$          or public.owns_listing(e.created_by, e.contributor_id)$q$);

CREATE OR REPLACE FUNCTION public.may_run_pop_up(_contributor uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select (select auth.uid()) is not null and public.live_contributor(_contributor) and (
    public.owns_contributor(_contributor)
    or public.is_active_team_member(_contributor, array['editor'])
    or public.is_admin()
  );
$$
;;

select pg_temp.edit_function('public.start_pop_up(uuid,text,double precision,double precision,timestamp with time zone)',
  $q$  perform 1 from public.profiles p where p.id = _contributor for update;$q$, $q$  perform 1 from public.contributors c where c.id = _contributor for update;$q$);

select pg_temp.edit_function('public.report_pop_up(uuid)',
  $q$  if v_p.contributor_id = v_uid or public.is_active_team_member(v_p.contributor_id, array['editor', 'viewer']) then$q$, $q$  if public.owns_contributor(v_p.contributor_id) or public.is_active_team_member(v_p.contributor_id, array['editor', 'viewer']) then$q$,
  $q$  if not exists (
    select 1 from public.notifications n
    where n.user_id = v_p.contributor_id and n.type = 'pop_up_check' and n.read = false and (n.data->>'pop_up_id') = _id::text
  ) then
    insert into public.notifications (user_id, type, title, body, data)
    values (v_p.contributor_id, 'pop_up_check', 'Are you still there?',
            'Someone says you have left your spot on the map. Open your portal to answer.',
            jsonb_build_object('pop_up_id', _id));
  end if;$q$, $q$  insert into public.notifications (user_id, type, title, body, data)
  select o, 'pop_up_check', 'Are you still there?',
         'Someone says you have left your spot on the map. Open your portal to answer.',
         jsonb_build_object('pop_up_id', _id, 'contributor_id', v_p.contributor_id)
    from public.contributor_owner_ids(v_p.contributor_id) o
   where not exists (
     select 1 from public.notifications n
     where n.user_id = o and n.type = 'pop_up_check' and n.read = false and (n.data->>'pop_up_id') = _id::text
   );$q$);

CREATE OR REPLACE FUNCTION public.place_posts_notify_owner()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_maker uuid;
  v_org   uuid;
  v_place text;
begin
  select pl.created_by, pl.contributor_id, pl.name into v_maker, v_org, v_place from public.places pl where pl.id = new.place_id;
  insert into public.notifications (user_id, type, title, body, data)
  select o, 'place_post_waiting', 'A post is waiting for you',
         new.author_name || ' shared something about ' || v_place || '. It shows once you approve it.',
         jsonb_build_object('place_id', new.place_id)
    from (select public.contributor_owner_ids(v_org) as o union select v_maker where v_org is null and v_maker is not null) w
   where not exists (
     select 1 from public.notifications n
     where n.user_id = w.o and n.type = 'place_post_waiting' and n.read = false and (n.data->>'place_id') = new.place_id::text
   );
  return null;
end;
$$
;;

select pg_temp.edit_function('public.place_posts_before_insert()',
  $q$  v_owner   uuid;$q$, $q$  v_maker uuid;
  v_org   uuid;$q$,
  $q$  select pl.created_by into v_owner from public.places pl where pl.id = new.place_id;$q$, $q$  select pl.created_by, pl.contributor_id into v_maker, v_org from public.places pl where pl.id = new.place_id;$q$,
  $q$    and (v_owner = auth.uid() or public.is_admin() or public.is_active_team_member(v_owner, array['editor'])), false);$q$, $q$    and (public.owns_listing(v_maker, v_org) or public.is_admin() or public.is_active_team_member(v_org, array['editor'])), false);$q$,
  $q$      where (b.blocker_id = v_owner and b.blocked_id = new.author_id)
         or (b.blocker_id = new.author_id and b.blocked_id = v_owner)$q$, $q$      join (select public.contributor_owner_ids(v_org) as o union select v_maker where v_org is null) w
        on (b.blocker_id = w.o and b.blocked_id = new.author_id) or (b.blocker_id = new.author_id and b.blocked_id = w.o)$q$);

select pg_temp.edit_function('public.decide_place_post(uuid,text)',
  $q$  select pp.id, pp.status, pp.author_id, pp.place_id, pl.created_by as owner_id, pl.name as place_name$q$, $q$  select pp.id, pp.status, pp.author_id, pp.place_id, pl.created_by, pl.contributor_id as owner_id, pl.name as place_name$q$,
  $q$  if v_p.owner_id is not distinct from v_uid then$q$, $q$  if public.owns_listing(v_p.created_by, v_p.owner_id) then$q$);

select pg_temp.edit_function('public.decide_listing_suggestion(uuid,text,uuid)',
  $q$  if v_owner = v_uid then$q$, $q$  if public.owns_contributor(v_owner) then$q$,
  $q$      if _ref is null or not exists (select 1 from public.events where id = _ref and created_by = v_owner) then$q$, $q$      if _ref is null or not exists (select 1 from public.events where id = _ref and contributor_id = v_owner) then$q$,
  $q$     where id = v_s.published_ref and created_by = v_owner and status = 'published';$q$, $q$     where id = v_s.published_ref and contributor_id = v_owner and status = 'published';$q$);

select pg_temp.edit_function('public.edit_listing_suggestion(uuid,jsonb)',
  $q$  if v_s.contributor_id = v_uid then$q$, $q$  if public.owns_contributor(v_s.contributor_id) then$q$);

select pg_temp.edit_function('public.volunteer_applications_guard()',
  $q$  reviewer := me = old.contributor_id or (select public.is_active_team_member(old.contributor_id, array['editor']));$q$, $q$  reviewer := public.owns_contributor(old.contributor_id) or (select public.is_active_team_member(old.contributor_id, array['editor']));$q$);

CREATE OR REPLACE FUNCTION public.set_service_areas(p_contributor_id uuid, p_area_ids uuid[], p_radius_km integer DEFAULT NULL::integer, p_radius_centre_area_id uuid DEFAULT NULL::uuid, p_presence text DEFAULT 'online'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_uid     uuid := (select auth.uid());
  v_status  text;
  v_deleted timestamptz;
  v_has_pin boolean;
  v_ids     uuid[];
  v_known   integer;
  v_centre  uuid;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'reason', 'not_authenticated');
  end if;
  if p_contributor_id is null then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  if not (
    public.owns_contributor(p_contributor_id)
    or public.is_active_team_member(p_contributor_id, array['editor'])
    or (select public.is_admin())
  ) then
    return jsonb_build_object('success', false, 'reason', 'not_allowed');
  end if;

  select p.contributor_status, p.deleted_at,
         (coalesce(p.contributor_no_fixed_location, false) = false
            and p.physical_latitude is not null and p.physical_longitude is not null)
    into v_status, v_deleted, v_has_pin
    from public.contributors p where p.id = p_contributor_id;
  if not found or v_deleted is not null then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  if not (v_status in ('approved', 'pending')) then
    return jsonb_build_object('success', false, 'reason', 'not_a_contributor');
  end if;
  if v_status = 'pending' then
    select (coalesce(a.no_fixed_location, false) = false
              and a.physical_latitude is not null and a.physical_longitude is not null)
      into v_has_pin
      from public.contributor_applications a
     where a.contributor_id = p_contributor_id and a.status = 'pending'
     order by a.submitted_at desc limit 1;
    v_has_pin := coalesce(v_has_pin, false);
  end if;

  if p_presence is null or p_presence not in ('online', 'no_fixed_place') then
    return jsonb_build_object('success', false, 'reason', 'invalid_presence');
  end if;

  select coalesce(array_agg(distinct x), '{}'::uuid[]) into v_ids from unnest(coalesce(p_area_ids, '{}'::uuid[])) as x where x is not null;
  if cardinality(v_ids) > 20 then
    return jsonb_build_object('success', false, 'reason', 'too_many_areas');
  end if;
  select count(*) into v_known from public.service_areas a where a.id = any (v_ids);
  if v_known <> cardinality(v_ids) then
    return jsonb_build_object('success', false, 'reason', 'unknown_area');
  end if;

  if p_radius_km is not null then
    if p_radius_km < 1 or p_radius_km > 100 then
      return jsonb_build_object('success', false, 'reason', 'radius_out_of_range');
    end if;
    v_centre := p_radius_centre_area_id;
    if v_centre is not null then
      if not (v_centre = any (v_ids)) then
        return jsonb_build_object('success', false, 'reason', 'centre_not_ticked');
      end if;
    elsif cardinality(v_ids) > 0 and not v_has_pin then
      select a.id into v_centre
        from public.service_areas a
       where a.id = any (v_ids)
       order by (case a.level when 'suburb' then 3 when 'place' then 2 else 1 end) desc, a.name, a.id
       limit 1;
    elsif not v_has_pin then
      return jsonb_build_object('success', false, 'reason', 'radius_needs_centre');
    end if;
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_contributor_id::text, 195));

  delete from public.contributor_service_areas c
   where c.contributor_id = p_contributor_id and not (c.area_id = any (v_ids));
  insert into public.contributor_service_areas (contributor_id, area_id)
    select p_contributor_id, x from unnest(v_ids) as x
    on conflict (contributor_id, area_id) do nothing;

  if p_radius_km is null then
    delete from public.contributor_service_radius r where r.contributor_id = p_contributor_id;
  else
    insert into public.contributor_service_radius (contributor_id, radius_km, centre_area_id)
      values (p_contributor_id, p_radius_km, v_centre)
      on conflict (contributor_id) do update
        set radius_km = excluded.radius_km, centre_area_id = excluded.centre_area_id, updated_at = now();
  end if;

  if cardinality(v_ids) = 0 and p_radius_km is null then
    delete from public.contributor_service_presence pr where pr.contributor_id = p_contributor_id;
  else
    insert into public.contributor_service_presence (contributor_id, presence)
      values (p_contributor_id, p_presence)
      on conflict (contributor_id) do update set presence = excluded.presence, updated_at = now();
  end if;

  return jsonb_build_object(
    'success', true,
    'area_ids', to_jsonb(v_ids),
    'radius_km', p_radius_km,
    'radius_centre_area_id', case when p_radius_km is null then null else v_centre end,
    'presence', p_presence
  );
end;
$$
;

select pg_temp.edit_function('public.count_listing_tap(text,uuid,text,text)',
  $q$    select e.created_by into v_owner from public.events e where e.id = _entity_id;$q$, $q$    select e.contributor_id into v_owner from public.events e where e.id = _entity_id;$q$,
  $q$    select pl.created_by into v_owner from public.places pl where pl.id = _entity_id;$q$, $q$    select pl.contributor_id into v_owner from public.places pl where pl.id = _entity_id;$q$,
  $q$    select 1 from public.profiles p where p.id = v_owner and p.role = 'contributor' and p.contributor_status = 'approved' and p.deleted_at is null$q$, $q$    select 1 from public.contributors c where c.id = v_owner and c.contributor_status = 'approved' and c.deleted_at is null$q$);

select pg_temp.edit_function('public.events_validate_place_purpose_bring()',
  $q$     and (tg_op = 'INSERT' or new.place_id is distinct from old.place_id or new.created_by is distinct from old.created_by) then
    if not exists (select 1 from public.places p where p.id = new.place_id and p.created_by = new.created_by) then$q$, $q$     and (tg_op = 'INSERT' or new.place_id is distinct from old.place_id or new.contributor_id is distinct from old.contributor_id) then
    if not exists (select 1 from public.places p where p.id = new.place_id and p.contributor_id is not distinct from new.contributor_id and (new.contributor_id is not null or p.created_by = new.created_by)) then$q$);

drop trigger if exists events_validate_place_purpose_bring_trg on public.events;
create trigger events_validate_place_purpose_bring_trg before insert or update of place_id, purpose, bring_items, created_by, contributor_id on public.events
  for each row execute function public.events_validate_place_purpose_bring();

select pg_temp.edit_function('public.events_set_community_flag()',
  $q$  if _role = 'citizen' then$q$, $q$  if new.contributor_id is null and _role = 'citizen' then$q$);

select pg_temp.edit_function('public.events_enforce_community_rate_limit()',
  $q$    new.lets_starter := null;$q$, $q$    new.lets_starter := null;
  end if;

  -- An organisation's event has no cap. What a person makes for themselves has one, also when they run an organisation.
  if new.contributor_id is not null then
    return new;$q$);

select pg_temp.edit_function('public.moments_about_owner_check()',
  $q$        and p.created_by = new.contributor_id$q$, $q$        and (p.contributor_id = new.contributor_id or (p.contributor_id is null and p.created_by = new.author_id))$q$,
  $q$          e.created_by = new.contributor_id$q$, $q$          e.contributor_id = new.contributor_id
        or (e.contributor_id is null and e.created_by = new.author_id)$q$);

select pg_temp.edit_function('public.moments_cap()',
  $q$  if (select count(*) from public.moments where contributor_id = new.contributor_id and expires_at > now()) >= 5 then$q$, $q$  if (select count(*) from public.moments where (contributor_id = new.contributor_id or author_id = new.author_id) and expires_at > now()) >= 5 then$q$);

select pg_temp.edit_function('public.recipient_follows_me(uuid)',
  $q$    exists (select 1 from public.follows f where f.follower_id = p_recipient and f.followee_id = auth.uid())$q$, $q$    exists (select 1 from public.follows f where f.follower_id = p_recipient and (f.followee_id = auth.uid() or public.owns_contributor(f.followee_id)))$q$,
  $q$      where pf.user_id = p_recipient and pl.created_by = auth.uid()$q$, $q$      where pf.user_id = p_recipient and public.owns_listing(pl.created_by, pl.contributor_id)$q$);

select pg_temp.edit_function('public.content_comments_before_insert()',
  $q$    select exists (select 1 from public.broadcast_messages b where b.id = new.target_id and b.contributor_id = new.user_id) into v_whole;$q$, $q$    select exists (select 1 from public.broadcast_messages b where b.id = new.target_id and public.owns_contributor(b.contributor_id)) into v_whole;$q$,
  $q$  select coalesce(nullif(btrim(left(case when v_whole then btrim(p.full_name) else split_part(btrim(p.full_name), ' ', 1) end, 40)), ''), 'Someone')
    into new.author_name
    from public.profiles p
   where p.id = new.user_id;$q$, $q$  -- The organisation answers under its own name, a person under their first name.
  if v_whole then
    select nullif(btrim(left(btrim(c.full_name), 40)), '') into new.author_name
      from public.broadcast_messages b join public.contributors c on c.id = b.contributor_id where b.id = new.target_id;
  else
    select nullif(btrim(left(split_part(btrim(p.full_name), ' ', 1), 40)), '') into new.author_name
      from public.profiles p where p.id = new.user_id;
  end if;$q$);

CREATE OR REPLACE FUNCTION public.log_team_editor_write()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_uid uuid := auth.uid();
  v_owner uuid;
  v_id uuid;
begin
  if v_uid is null then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  -- Every table this runs on names its organisation in contributor_id. A listing without one is a person's own.
  if tg_op = 'DELETE' then
    v_owner := old.contributor_id;
    v_id := old.id;
  else
    -- An editor must not move a row to another organisation, nor out of theirs. An owner may only move it to one they own.
    if tg_op = 'UPDATE' then
      if new.contributor_id is distinct from old.contributor_id and not public.is_admin()
         and not (public.owns_listing(v_uid, old.contributor_id) and public.owns_listing(v_uid, new.contributor_id)) then
        raise exception 'owner_change_forbidden' using errcode = '42501';
      end if;
    end if;
    v_owner := new.contributor_id;
    v_id := new.id;
  end if;

  -- The owner writing their own row is the existing path. Do not add a log.
  if v_owner is null or public.owns_contributor(v_owner) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;
  if not public.is_active_team_member(v_owner, array['editor']) then
    if tg_op = 'DELETE' then
      return old;
    end if;
    return new;
  end if;

  insert into public.activity_log (
    contributor_id, actor_id, actor_role, action, entity_type, entity_id, metadata
  ) values (
    v_owner,
    v_uid,
    'team_editor',
    lower(tg_op) || '_' || tg_table_name,
    tg_table_name,
    v_id::text,
    jsonb_build_object('op', tg_op)
  );

  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$
;;

select pg_temp.edit_function('public.notify_followers_of_event()',
  $q$  from public.profiles p
  where p.id = new.created_by and p.role = 'contributor' and p.contributor_status = 'approved'
    and coalesce(p.contributor_hidden, false) = false;$q$, $q$  from public.contributors p
  where p.id = new.contributor_id and public.live_contributor(p.id);$q$,
  $q$         jsonb_build_object('event_id', new.id, 'post_id', new.id, 'contributor_id', new.created_by)
  from public.followed_post_audience(new.created_by, 'followed_new_event', new.id) a;$q$, $q$         jsonb_build_object('event_id', new.id, 'post_id', new.id, 'contributor_id', new.contributor_id)
  from public.followed_post_audience(new.contributor_id, 'followed_new_event', new.id) a;$q$);

select pg_temp.edit_function('public.notify_followers_of_news()',
  $q$  from public.profiles p
  where p.id = new.contributor_id and p.role = 'contributor' and p.contributor_status = 'approved'
    and coalesce(p.contributor_hidden, false) = false;$q$, $q$  from public.contributors p
  where p.id = new.contributor_id and public.live_contributor(p.id);$q$);

select pg_temp.edit_function('public.followed_post_audience(uuid,text,uuid)',
  $q$    and f.follower_id <> p_contributor$q$, $q$    and f.follower_id not in (select public.contributor_owner_ids(p_contributor))$q$,
  $q$      where (b.blocker_id = f.follower_id and b.blocked_id = p_contributor)
         or (b.blocker_id = p_contributor and b.blocked_id = f.follower_id)$q$, $q$      join public.contributor_owner_ids(p_contributor) o
        on (b.blocker_id = f.follower_id and b.blocked_id = o) or (b.blocker_id = o and b.blocked_id = f.follower_id)$q$);

select pg_temp.edit_function('public.notify_event_field_changes()',
  $q$
  insert into public.event_updates (event_id, author_id, body, is_system, is_material)$q$, $q$
  -- Nobody signed in made it: there is no author to write as.
  if new.created_by is null then
    return new;
  end if;

  insert into public.event_updates (event_id, author_id, body, is_system, is_material)$q$);

select pg_temp.edit_function('public.get_org_audience(uuid)',
  $q$  if auth.uid() <> p_org_id and not public.is_admin() then$q$, $q$  if not public.owns_contributor(p_org_id) and not public.is_active_team_member(p_org_id, array['editor', 'viewer']) and not public.is_admin() then$q$,
  $q$    where e.created_by = p_org_id and r.created_at >= current_date - interval '30 days' group by 1$q$, $q$    where e.contributor_id = p_org_id and r.created_at >= current_date - interval '30 days' group by 1$q$);

select pg_temp.edit_function('public.get_org_event_stats(uuid)',
  $q$  if auth.uid() <> p_org_id and not public.is_admin() then$q$, $q$  if not public.owns_contributor(p_org_id) and not public.is_active_team_member(p_org_id, array['editor', 'viewer']) and not public.is_admin() then$q$,
  $q$  select count(*) into v_total_events from public.events where created_by = p_org_id and status = 'published';
  select count(*) into v_upcoming from public.events where created_by = p_org_id and status = 'published' and date >= now();
  select count(*) into v_past from public.events where created_by = p_org_id and status = 'published' and date < now();
  select count(*) into v_total_rsvps from public.rsvps r join public.events e on e.id = r.event_id where e.created_by = p_org_id;
  select count(*) into v_views_total from public.event_views v join public.events e on e.id = v.event_id where e.created_by = p_org_id;$q$, $q$  select count(*) into v_total_events from public.events where contributor_id = p_org_id and status = 'published';
  select count(*) into v_upcoming from public.events where contributor_id = p_org_id and status = 'published' and date >= now();
  select count(*) into v_past from public.events where contributor_id = p_org_id and status = 'published' and date < now();
  select count(*) into v_total_rsvps from public.rsvps r join public.events e on e.id = r.event_id where e.contributor_id = p_org_id;
  select count(*) into v_views_total from public.event_views v join public.events e on e.id = v.event_id where e.contributor_id = p_org_id;$q$);

CREATE OR REPLACE FUNCTION public.get_contributor_public_stats(p_org_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if p_org_id is null or not public.live_contributor(p_org_id) then
    return null;
  end if;

  return jsonb_build_object(
    'total_events', (
      select count(*) from public.events
      where contributor_id = p_org_id
        and status = 'published' and visibility = 'public'
    ),
    'upcoming_events', (
      select count(*) from public.events
      where contributor_id = p_org_id
        and status = 'published' and visibility = 'public'
        and date >= now()
    ),
    'total_rsvps', (
      select count(*) from public.rsvps r
      join public.events e on e.id = r.event_id
      where e.contributor_id = p_org_id
        and e.status = 'published' and e.visibility = 'public'
    ),
    'followers', public.follower_count_public(p_org_id)
  );
end;
$$
;;

CREATE OR REPLACE FUNCTION public.tally_contributor_event()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $$
declare
  v_tier  text;
  v_rate  numeric;
  v_month text;
begin
  if new.contributor_id is null then
    return new;
  end if;

  select billing_tier into v_tier from public.contributors where id = new.contributor_id;

  v_rate  := public.contributor_event_rate(v_tier);
  v_month := to_char(coalesce(new.created_at, now()), 'YYYY-MM');

  insert into public.contributor_billing as cb
    (profile_id, month, event_count, place_count, calculated_total, updated_at)
  values
    (new.contributor_id, v_month, 1, 0, v_rate, now())
  on conflict (profile_id, month) do update
    set event_count       = cb.event_count + 1,
        calculated_total  = cb.calculated_total + v_rate,
        updated_at        = now();

  return new;
end;
$$
;

CREATE OR REPLACE FUNCTION public.tally_contributor_place()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $$
declare
  v_month text;
begin
  if new.contributor_id is null then
    return new;
  end if;

  v_month := to_char(coalesce(new.created_at, now()), 'YYYY-MM');

  insert into public.contributor_billing as cb
    (profile_id, month, event_count, place_count, calculated_total, updated_at)
  values
    (new.contributor_id, v_month, 0, 1, 0, now())
  on conflict (profile_id, month) do update
    set place_count = cb.place_count + 1,
        updated_at  = now();

  return new;
end;
$$
;;

select pg_temp.edit_function('public.search_contributors(text,text[],text,text,text,integer)',
  $q$    FROM public.profiles p
    WHERE p.role = 'contributor'
      AND p.contributor_status = 'approved'$q$, $q$    FROM public.contributors p
    WHERE public.live_contributor(p.id)$q$,
  $q$           WHERE e.created_by = p.id$q$, $q$           WHERE e.contributor_id = p.id$q$);

select pg_temp.edit_function('public.serving_area_listings(uuid,integer)',
  $q$      from public.profiles p$q$, $q$      from public.contributors p$q$,
  $q$     where p.role = 'contributor' and p.contributor_status = 'approved'
       and coalesce(p.contributor_hidden, false) = false and p.deleted_at is null$q$, $q$     where public.live_contributor(p.id)$q$);

select pg_temp.edit_function('public.generate_contributor_slug(text)',
  $q$  while exists (select 1 from public.profiles where contributor_slug = candidate) loop$q$, $q$  while exists (select 1 from public.contributors where contributor_slug = candidate) loop$q$);

select pg_temp.edit_function('public.get_community_health()',
  $q$    'active_contributors', (select count(*) from public.profiles where role = 'contributor' and contributor_status = 'approved'),
    'new_contributors_30d', (select count(*) from public.profiles where role = 'contributor' and contributor_status = 'approved' and created_at >= now() - interval '30 days'),$q$, $q$    'active_contributors', (select count(*) from public.contributors where contributor_status = 'approved' and deleted_at is null),
    'new_contributors_30d', (select count(*) from public.contributors where contributor_status = 'approved' and deleted_at is null and created_at >= now() - interval '30 days'),$q$);

CREATE OR REPLACE FUNCTION public.list_my_friends(p_limit integer DEFAULT 100)
 RETURNS TABLE(id uuid, display_name text, avatar_url text, handle text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select p.id,
         coalesce(
           nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''),
           'Citizen'
         ) as display_name,
         p.avatar_url,
         p.handle
    from public.follows f1
    join public.follows f2
      on f2.follower_id = f1.followee_id
     and f2.followee_id = f1.follower_id
    join public.profiles p on p.id = f1.followee_id
   where (select auth.uid()) is not null
     and f1.follower_id = (select auth.uid())
     and p.deleted_at is null
   order by lower(
     coalesce(
       nullif(btrim(split_part(coalesce(p.full_name, ''), ' ', 1)), ''),
       'Citizen'
     )
   ), p.id
   limit greatest(least(coalesce(p_limit, 100), 200), 1);
$$
;;

select pg_temp.edit_function('public.propose_team_owner_transfer(uuid,uuid)',
  $q$
  IF p_proposed_owner_id = p_contributor_id THEN$q$, $q$  IF p_proposed_owner_id = v_caller THEN$q$,
  $q$  SELECT contributor_slug INTO v_contributor_slug FROM profiles WHERE id = p_contributor_id;$q$, $q$  SELECT contributor_slug INTO v_contributor_slug FROM contributors WHERE id = p_contributor_id;$q$);

select pg_temp.edit_function('public.respond_team_invite(uuid,text)',
  $q$  FROM profiles WHERE id = v_contributor_id;$q$, $q$  FROM contributors WHERE id = v_contributor_id;$q$,
  $q$  INSERT INTO notifications (user_id, type, title, body, data)
  VALUES (
    v_contributor_id,$q$, $q$  INSERT INTO notifications (user_id, type, title, body, data)
  SELECT o,$q$,
  $q$    )
  );$q$, $q$    )
    FROM contributor_owner_ids(v_contributor_id) o WHERE o <> v_member_id;$q$);

select pg_temp.edit_function('public.respond_team_owner_transfer(uuid,text)',
  $q$    AND status         = 'active'
  ORDER BY created_at ASC$q$, $q$    AND status         = 'active'
    AND member_id = v_proposer_id
  ORDER BY created_at ASC$q$,
  $q$  SELECT contributor_slug INTO v_contributor_slug FROM profiles WHERE id = v_contributor_id;$q$, $q$  SELECT contributor_slug INTO v_contributor_slug FROM contributors WHERE id = v_contributor_id;$q$);

select pg_temp.edit_function('public.admin_change_contributor_slug(uuid,text,text)',
  $q$  SELECT contributor_slug INTO v_old_slug
  FROM public.profiles$q$, $q$  SELECT contributor_slug INTO v_old_slug
  FROM public.contributors$q$,
  $q$  UPDATE public.profiles$q$, $q$  UPDATE public.contributors$q$,
  $q$    v_admin_id,
    'contributor_slug_override',
    'profiles',
    p_contributor_id::text,$q$, $q$    v_admin_id,
    'contributor_slug_override',
    'contributors',
    p_contributor_id::text,$q$,
  $q$    'admin',
    'contributor_slug_override',
    'profiles',
    p_contributor_id::text,$q$, $q$    'admin',
    'contributor_slug_override',
    'contributors',
    p_contributor_id::text,$q$);

select pg_temp.edit_function('public.update_contributor_public_profile(uuid,jsonb)',
  $q$  if v_uid is null or not public.is_active_team_member(p_contributor_id, array['editor']) then$q$, $q$  if v_uid is null or not (public.owns_contributor(p_contributor_id) or public.is_active_team_member(p_contributor_id, array['editor'])) then$q$,
  $q$  update public.profiles set$q$, $q$  update public.contributors set$q$);

select pg_temp.edit_function('public.admin_delete_citizen_account(uuid,boolean,text)',
  $q$  select count(*) into v_moments from public.moments where contributor_id = _user_id;$q$, $q$  select count(*) into v_moments from public.moments where author_id = _user_id;$q$);

select pg_temp.edit_function('public.create_api_key(uuid,text,integer,text[])',
  $q$    perform 1 from public.profiles where id = v_caller and role = 'contributor' and contributor_status = 'approved';
    if not found then raise exception 'Only approved contributors can mint API keys' using errcode = 'P0001'; end if;$q$, $q$    if not public.is_approved_contributor() then raise exception 'Only approved contributors can mint API keys' using errcode = 'P0001'; end if;$q$);

select pg_temp.edit_function('public.resolve_api_key(text)',
  $q$         k.last_used_at, p.role, p.contributor_status$q$, $q$         k.last_used_at, p.role$q$,
  $q$       or (v_row.role = 'contributor' and v_row.contributor_status = 'approved')$q$, $q$       or exists (select 1 from public.team_memberships t where t.member_id = v_row.owner_id and t.role = 'owner' and t.status = 'active' and public.live_contributor(t.contributor_id))$q$);

CREATE OR REPLACE FUNCTION public.confirm_intake_upgrade(_token_hash text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_uid uuid := auth.uid();
  v_row public.intake_upgrade_requests%rowtype;
  v_email text;
  v_slug text;
  v_org uuid;
  v_notify boolean := false;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'reason', 'not_authenticated');
  end if;

  if _token_hash is null or _token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;

  select * into v_row
    from public.intake_upgrade_requests
   where token_hash = _token_hash
   for update;

  if v_row.id is null then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;

  if v_row.profile_id is distinct from v_uid then
    return jsonb_build_object('success', false, 'reason', 'wrong_account');
  end if;

  if v_row.status = 'pending' and v_row.expires_at <= pg_catalog.now() then
    update public.intake_upgrade_requests
       set status = 'expired', token_hash = null, updated_at = pg_catalog.now()
     where id = v_row.id;
    v_notify := public.intake_upgrade_flag_admin(v_row.id, 'intake_upgrade_expired');
    return jsonb_build_object(
      'success', false, 'reason', 'expired', 'request_id', v_row.id, 'notify_admin', v_notify,
      'display_name', v_row.display_name,
      'logo_storage_path', v_row.logo_storage_path, 'cover_storage_path', v_row.cover_storage_path
    );
  end if;

  if v_row.status <> 'pending' then
    return jsonb_build_object(
      'success', false, 'reason', v_row.status, 'request_id', v_row.id, 'listing_slug', v_row.listing_slug
    );
  end if;

  if not exists (select 1 from public.profiles where id = v_uid and deleted_at is null) then
    return jsonb_build_object('success', false, 'reason', 'not_eligible');
  end if;

  select email into v_email from auth.users where id = v_uid;
  v_slug := public.generate_contributor_slug(v_row.display_name);
  -- a new organisation of theirs; nothing on the person changes
  insert into public.contributors (
    contributor_status, contributor_kind, contributor_category, full_name, bio, website_url, contributor_contact_email, instagram_handle, facebook_url,
    tiktok_handle, youtube_url, x_handle, linkedin_url, whatsapp_number, contributor_no_fixed_location, physical_address, physical_latitude,
    physical_longitude, logo_url, cover_photo_urls, contributor_slug, contributor_claimed_at, auto_update_level, auto_update_consent_at, auto_update_consent_source
  ) values (
    'approved', v_row.contributor_kind, v_row.contributor_category, v_row.display_name, v_row.bio, v_row.website_url, v_row.contact_email, v_row.instagram_handle,
    v_row.facebook_url, v_row.tiktok_handle, v_row.youtube_url, v_row.x_handle, v_row.linkedin_url, v_row.whatsapp_number, v_row.no_fixed_location,
    case when v_row.no_fixed_location then null else v_row.physical_address end,
    case when v_row.no_fixed_location then null else v_row.physical_latitude end,
    case when v_row.no_fixed_location then null else v_row.physical_longitude end,
    v_row.logo_url, case when jsonb_typeof(v_row.cover_photo_urls) = 'array' then v_row.cover_photo_urls else '[]'::jsonb end,
    v_slug, pg_catalog.now(),
    case when v_row.auto_update_level in ('suggest', 'events_auto') then v_row.auto_update_level else 'off' end,
    case when v_row.auto_update_level in ('suggest', 'events_auto') then pg_catalog.now() end,
    case when v_row.auto_update_level in ('suggest', 'events_auto') then 'google_form' end
  ) returning id into v_org;
  insert into public.team_memberships (contributor_id, member_id, role, status) values (v_org, v_uid, 'owner', 'active');

  insert into public.listing_sources (contributor_id, kind, url, enabled)
  select v_org, s.kind, s.url, coalesce(s.enabled, false)
    from jsonb_to_recordset(coalesce(v_row.sources, '[]'::jsonb))
      as s(kind text, url text, enabled boolean)
   where s.kind in ('website', 'youtube', 'calendar', 'facebook', 'instagram', 'tiktok')
     and s.url ~ '^https://'
     and char_length(s.url) <= 500
     and (s.kind in ('website', 'youtube', 'calendar') or coalesce(s.enabled, false) = false)
  on conflict (contributor_id, kind, url) do update
    set enabled = excluded.enabled;

  update public.intake_upgrade_requests
     set status = 'confirmed',
         token_hash = null,
         listing_slug = v_slug,
         updated_at = pg_catalog.now()
   where id = v_row.id;

  insert into public.admin_actions (actor_id, action, target_type, target_id, metadata)
  values (
    v_uid,
    'intake_upgrade_confirmed',
    'intake_upgrade',
    v_row.id::text,
    jsonb_build_object('request_id', v_row.id)
  );

  return jsonb_build_object(
    'success', true,
    'status', 'confirmed',
    'request_id', v_row.id,
    'slug', v_slug,
    'display_name', v_row.display_name,
    'no_fixed_location', v_row.no_fixed_location,
    'physical_latitude', v_row.physical_latitude,
    'physical_longitude', v_row.physical_longitude
  );
end;
$$
;;

CREATE OR REPLACE FUNCTION public.create_intake_upgrade_request(_profile_id uuid, _token_hash text, _expires_at timestamp with time zone, _display_name text, _contributor_kind text, _contributor_category text, _bio text, _website_url text, _contact_email text, _instagram_handle text, _facebook_url text, _tiktok_handle text, _youtube_url text, _x_handle text, _linkedin_url text, _whatsapp_number text, _no_fixed_location boolean, _physical_address text, _physical_latitude double precision, _physical_longitude double precision, _logo_url text, _logo_storage_path text, _cover_photo_urls jsonb, _cover_storage_path text, _auto_update_level text, _sources jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_existing public.intake_upgrade_requests%rowtype;
  v_id uuid;
  v_expires timestamptz;
  v_notify boolean := false;
begin
  if auth.uid() is not null or coalesce(auth.role(), '') <> 'service_role' then
    return jsonb_build_object('success', false, 'reason', 'forbidden');
  end if;

  if _profile_id is null or _token_hash is null or _token_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('success', false, 'reason', 'invalid_input');
  end if;

  if coalesce(pg_catalog.btrim(_display_name), '') = '' or coalesce(pg_catalog.btrim(_contributor_category), '') = '' then
    return jsonb_build_object('success', false, 'reason', 'invalid_input');
  end if;

  perform 1
    from public.profiles
   where id = _profile_id
     and deleted_at is null
   for update;

  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_eligible');
  end if;

  select * into v_existing
    from public.intake_upgrade_requests
   where profile_id = _profile_id
     and status = 'pending'
   for update;

  if v_existing.id is not null and v_existing.expires_at > pg_catalog.now() then
    return jsonb_build_object('success', true, 'reused', true, 'request_id', v_existing.id, 'expires_at', v_existing.expires_at);
  end if;

  if v_existing.id is not null then
    update public.intake_upgrade_requests
       set status = 'expired', token_hash = null, updated_at = pg_catalog.now()
     where id = v_existing.id;
    v_notify := public.intake_upgrade_flag_admin(v_existing.id, 'intake_upgrade_expired');
  end if;

  -- The route asks for 7 days. Never store longer than 8, never a past stamp.
  v_expires := least(
    greatest(coalesce(_expires_at, pg_catalog.now() + interval '7 days'), pg_catalog.now() + interval '1 hour'),
    pg_catalog.now() + interval '8 days'
  );

  insert into public.intake_upgrade_requests (
    profile_id, token_hash, expires_at, display_name, contributor_kind, contributor_category,
    bio, website_url, contact_email, instagram_handle, facebook_url, tiktok_handle, youtube_url,
    x_handle, linkedin_url, whatsapp_number, no_fixed_location, physical_address,
    physical_latitude, physical_longitude, logo_url, logo_storage_path, cover_photo_urls,
    cover_storage_path, auto_update_level, sources, last_sent_at
  ) values (
    _profile_id, _token_hash, v_expires, pg_catalog.left(pg_catalog.btrim(_display_name), 120), _contributor_kind, _contributor_category,
    _bio, _website_url, _contact_email, _instagram_handle, _facebook_url, _tiktok_handle, _youtube_url,
    _x_handle, _linkedin_url, _whatsapp_number, coalesce(_no_fixed_location, false), _physical_address,
    _physical_latitude, _physical_longitude, _logo_url, _logo_storage_path,
    case when jsonb_typeof(_cover_photo_urls) = 'array' then _cover_photo_urls else '[]'::jsonb end,
    _cover_storage_path,
    case when _auto_update_level in ('off', 'suggest', 'events_auto') then _auto_update_level else 'off' end,
    case when jsonb_typeof(_sources) = 'array' then _sources else '[]'::jsonb end,
    pg_catalog.now()
  )
  returning id into v_id;

  return jsonb_build_object(
    'success', true,
    'reused', false,
    'request_id', v_id,
    'expires_at', v_expires,
    'notify_admin', v_notify,
    'expired_request_id', v_existing.id,
    'logo_storage_path', v_existing.logo_storage_path,
    'cover_storage_path', v_existing.cover_storage_path
  );
end;
$$
;;

select pg_temp.edit_function('public.find_conversation(uuid,uuid)',
  $q$  JOIN public.conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id$q$, $q$  JOIN public.conversation_participants cp2 ON cp1.conversation_id = cp2.conversation_id
  JOIN public.conversations c ON c.id = cp1.conversation_id AND c.contributor_id IS NULL$q$);

select pg_temp.edit_function('public.find_or_create_conversation(uuid,uuid,text)',
  $q$    on cp1.conversation_id = cp2.conversation_id$q$, $q$    on cp1.conversation_id = cp2.conversation_id
  join public.conversations c on c.id = cp1.conversation_id and c.contributor_id is null$q$);

-- Vision and the nightly count ask for the organisation, never for who made the event.
do $re$
declare
  f text;
  v_old text;
  v text;
begin
  foreach f in array array[
    'public.aggregate_contributor_analytics_daily(date)',
    'vision.run_daily_snapshots()',
    'vision.activity_funnel(uuid,date,date)',
    'vision.evaluate_advisory_rules(uuid)',
    'vision.broadcast_effectiveness(uuid,integer)',
    'vision.org_active_persons(uuid,text,date,date,uuid)',
    'vision.cross_pollination(uuid,date,date)',
    'vision.reach_per_org(uuid,date,date)',
    'vision.engagement_per_org(uuid,date,date)',
    'vision.calendar_growth(uuid,text,uuid)',
    'vision.retention_rate(uuid,text,uuid)',
    'vision.reach_per_space(uuid,date,date)',
    'vision.engagement_per_space(uuid,date,date)',
    'vision.dormancy_watch(uuid,integer,integer)',
    'vision.shared_audience(uuid,date,date,integer)']
  loop
    v_old := pg_get_functiondef(f::regprocedure);
    v := regexp_replace(v_old, '\m(e|ev|e2|ev2|p)\.created_by\M', '\1.contributor_id', 'g');
    v := regexp_replace(v, 'join public\.profiles (po?|pf)(\s+on) \1\.id = (o\.connect_contributor_id|ev\.contributor_id|f\.followee_id|tp\.org)( and \1\.role = ''contributor'')?', 'join public.contributors \1\2 \1.id = \3', 'g');
    v := regexp_replace(v, 'join public\.profiles po\s', 'join public.contributors po ', 'g');
    v := regexp_replace(v, '\n\s*and po\.role = ''contributor''', '', 'g');
    if v = v_old or v ~ 'created_by|(po|pf)\.role' then
      raise exception '% did not change as expected', f;
    end if;
    execute v;
  end loop;
end;
$re$;

-- ── 7. applying, approving, declining ─────────────────────────────────

create or replace function public.approve_contributor_application(_application_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  app record;
  new_slug text;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  select * into app from public.contributor_applications where id = _application_id and status = 'pending' for update;
  if not found or app.contributor_id is null then
    return jsonb_build_object('success', false, 'reason', 'not_found_or_not_pending');
  end if;

  new_slug := public.generate_contributor_slug(app.display_name);
  update public.contributors set
    contributor_status = 'approved',
    contributor_hidden = false,
    full_name = coalesce(nullif(app.display_name, ''), full_name),
    contributor_kind = app.contributor_kind,
    contributor_category = app.contributor_category,
    bio = app.bio,
    website_url = app.website_url,
    contributor_contact_email = app.contributor_contact_email,
    instagram_handle = app.instagram_handle,
    facebook_url = app.facebook_url,
    tiktok_handle = app.tiktok_handle,
    youtube_url = app.youtube_url,
    x_handle = app.x_handle,
    linkedin_url = app.linkedin_url,
    whatsapp_number = app.whatsapp_number,
    contributor_no_fixed_location = app.no_fixed_location,
    physical_address = case when app.no_fixed_location then null else app.physical_address end,
    physical_latitude = case when app.no_fixed_location then null else app.physical_latitude end,
    physical_longitude = case when app.no_fixed_location then null else app.physical_longitude end,
    logo_url = app.logo_url,
    gallery_urls = coalesce(app.gallery_urls, '[]'::jsonb),
    cover_photo_urls = coalesce(app.cover_photo_urls, '[]'::jsonb),
    contributor_slug = new_slug,
    contributor_claimed_at = now(),
    needs_re_review = false
  where id = app.contributor_id and contributor_status = 'pending' and deleted_at is null;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found_or_not_pending');
  end if;

  update public.contributor_applications set status = 'approved', reviewed_at = now(), reviewer_id = auth.uid() where id = _application_id;
  -- the application is settled, so this person can apply for another organisation
  update public.profiles set contributor_status = 'not_applied' where id = app.user_id;

  insert into public.notifications (user_id, type, title, body, data)
  values (app.user_id, 'contributor_approved', 'You''re live on Citizens Connect!',
          'Your Contributor listing was approved. It is now on the map and in Kingdom Discovery.', jsonb_build_object('url', '/dashboard'));

  return jsonb_build_object('success', true, 'action', 'approved', 'slug', new_slug, 'user_id', app.user_id, 'contributor_id', app.contributor_id);
end;
$$;

create or replace function public.reject_contributor_application(_application_id uuid, _reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  app record;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  if _reason is null or length(trim(_reason)) = 0 then
    return jsonb_build_object('success', false, 'reason', 'reason_required');
  end if;
  if length(_reason) > 1000 then
    return jsonb_build_object('success', false, 'reason', 'reason_too_long');
  end if;
  select * into app from public.contributor_applications where id = _application_id and status = 'pending' for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found_or_not_pending');
  end if;
  update public.contributor_applications set status = 'rejected', reviewed_at = now(), reviewer_id = auth.uid(), rejection_reason = trim(_reason) where id = _application_id;
  update public.contributors set contributor_status = 'rejected' where id = app.contributor_id and contributor_status = 'pending';
  update public.profiles set contributor_status = 'rejected' where id = app.user_id;
  insert into public.notifications (user_id, type, title, body, data)
  values (app.user_id, 'contributor_rejected', 'About your Contributor application', trim(_reason), jsonb_build_object('url', '/'));
  return jsonb_build_object('success', true, 'action', 'rejected', 'user_id', app.user_id);
end;
$$;

create or replace function public.delete_contributor_application(_application_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  app record;
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  select id, user_id, status, contributor_id into app from public.contributor_applications where id = _application_id for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  if app.status = 'pending' then
    update public.profiles set contributor_status = 'not_applied' where id = app.user_id and contributor_status = 'pending';
  end if;
  delete from public.contributor_applications where id = _application_id;
  -- an organisation that never opened has nothing to keep once no application speaks for it
  delete from public.contributors c where c.id = app.contributor_id and c.contributor_status in ('pending', 'rejected')
    and not exists (select 1 from public.contributor_applications a where a.contributor_id = c.id);
  return jsonb_build_object('success', true, 'action', 'deleted', 'user_id', app.user_id);
end;
$$;

-- ── 8. listings made for somebody, and claiming them ──────────────────

drop function if exists public.admin_create_contributor_profile(uuid, text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb);
create or replace function public.admin_create_contributor(
  _display_name text, _claim_email text, _contributor_kind text, _contributor_category text, _bio text, _website_url text, _instagram_handle text,
  _facebook_url text, _tiktok_handle text, _youtube_url text, _no_fixed_location boolean, _physical_address text, _physical_latitude double precision,
  _physical_longitude double precision, _logo_url text, _gallery_urls jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  new_slug text;
  new_id uuid;
begin
  if auth.uid() is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  if coalesce(btrim(_display_name), '') = '' then
    return jsonb_build_object('success', false, 'reason', 'invalid_input');
  end if;
  -- the same approval pressed twice is one listing
  select lc.slug into new_slug from public.listing_claims lc join public.contributors c on c.id = lc.placeholder_id
   where lc.status = 'awaiting' and lc.claim_email = lower(btrim(_claim_email)) and lower(btrim(c.full_name)) = lower(btrim(_display_name)) limit 1;
  if found then
    return jsonb_build_object('success', false, 'reason', 'listing_pending', 'slug', new_slug);
  end if;
  new_slug := public.generate_contributor_slug(_display_name);
  insert into public.contributors (
    full_name, contributor_slug, contributor_kind, contributor_category, contributor_status, contributor_claim_email, contributor_created_by_admin, bio,
    website_url, instagram_handle, facebook_url, tiktok_handle, youtube_url, contributor_no_fixed_location, physical_address, physical_latitude,
    physical_longitude, logo_url, gallery_urls
  ) values (
    btrim(_display_name), new_slug, _contributor_kind, _contributor_category, 'approved', nullif(lower(btrim(_claim_email)), ''), auth.uid(), _bio,
    _website_url, _instagram_handle, _facebook_url, _tiktok_handle, _youtube_url, coalesce(_no_fixed_location, false), _physical_address, _physical_latitude,
    _physical_longitude, _logo_url, case when jsonb_typeof(_gallery_urls) = 'array' then _gallery_urls else '[]'::jsonb end
  ) returning id into new_id;
  return jsonb_build_object('success', true, 'slug', new_slug, 'contributor_id', new_id);
end;
$$;
revoke all on function public.admin_create_contributor(text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb) from public, anon;
grant execute on function public.admin_create_contributor(text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb) to authenticated, service_role;

drop function if exists public.intake_create_contributor_profile(uuid, text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb);
create or replace function public.intake_create_contributor(
  _display_name text, _claim_email text, _contributor_kind text, _contributor_category text, _bio text, _website_url text, _contact_email text,
  _instagram_handle text, _facebook_url text, _tiktok_handle text, _youtube_url text, _x_handle text, _linkedin_url text, _whatsapp_number text,
  _no_fixed_location boolean, _physical_address text, _physical_latitude double precision, _physical_longitude double precision, _logo_url text,
  _cover_photo_urls jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  new_slug text;
  new_id uuid;
begin
  if coalesce(auth.role(), '') <> 'service_role' then
    return jsonb_build_object('success', false, 'reason', 'forbidden');
  end if;
  if coalesce(btrim(_display_name), '') = '' or coalesce(btrim(_claim_email), '') = '' then
    return jsonb_build_object('success', false, 'reason', 'invalid_input');
  end if;
  -- the same approval pressed twice is one listing
  select lc.slug into new_slug from public.listing_claims lc join public.contributors c on c.id = lc.placeholder_id
   where lc.status = 'awaiting' and lc.claim_email = lower(btrim(_claim_email)) and lower(btrim(c.full_name)) = lower(btrim(_display_name)) limit 1;
  if found then
    return jsonb_build_object('success', false, 'reason', 'listing_pending', 'slug', new_slug);
  end if;
  new_slug := public.generate_contributor_slug(_display_name);
  insert into public.contributors (
    full_name, contributor_slug, contributor_kind, contributor_category, contributor_status, contributor_claim_email, bio, website_url,
    contributor_contact_email, instagram_handle, facebook_url, tiktok_handle, youtube_url, x_handle, linkedin_url, whatsapp_number,
    contributor_no_fixed_location, physical_address, physical_latitude, physical_longitude, logo_url, cover_photo_urls
  ) values (
    btrim(_display_name), new_slug, _contributor_kind, _contributor_category, 'approved', lower(btrim(_claim_email)), _bio, _website_url,
    _contact_email, _instagram_handle, _facebook_url, _tiktok_handle, _youtube_url, _x_handle, _linkedin_url, _whatsapp_number,
    coalesce(_no_fixed_location, false), _physical_address, _physical_latitude, _physical_longitude, _logo_url,
    case when jsonb_typeof(_cover_photo_urls) = 'array' then _cover_photo_urls else '[]'::jsonb end
  ) returning id into new_id;
  return jsonb_build_object('success', true, 'slug', new_slug, 'contributor_id', new_id);
end;
$$;
revoke all on function public.intake_create_contributor(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb) from public, anon, authenticated;
grant execute on function public.intake_create_contributor(text, text, text, text, text, text, text, text, text, text, text, text, text, text, boolean, text, double precision, double precision, text, jsonb) to service_role;

-- One address can have several listings waiting: a volunteer who looks after two. The oldest is asked about first.
create or replace function public.peek_claimable_listing()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  caller_email text;
  caller_confirmed timestamptz;
  listing record;
begin
  if auth.uid() is null then
    return jsonb_build_object('found', false, 'reason', 'not_authenticated');
  end if;
  select email, email_confirmed_at into caller_email, caller_confirmed from auth.users where id = auth.uid();
  if caller_email is null or caller_email = '' or caller_confirmed is null then
    return jsonb_build_object('found', false, 'reason', 'email_not_verified');
  end if;
  select c.id, c.full_name, c.contributor_kind, c.contributor_category, c.logo_url, lc.slug, lc.created_at into listing
    from public.listing_claims lc join public.contributors c on c.id = lc.placeholder_id
   where lc.status = 'awaiting' and lc.claim_email = lower(btrim(caller_email)) and public.live_contributor(c.id)
   order by lc.created_at, lc.id limit 1;
  if not found then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object('found', true, 'mode', 'attach', 'eligible', true, 'contributor_id', listing.id, 'name', listing.full_name, 'slug', listing.slug,
    'kind', listing.contributor_kind, 'category', listing.contributor_category, 'logo_url', listing.logo_url, 'created_at', listing.created_at);
end;
$$;

create or replace function public.claim_admin_created_contributor()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller_email text;
  caller_confirmed timestamptz;
  ledger record;
  own_slug text;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'reason', 'not_authenticated');
  end if;
  select email, email_confirmed_at into caller_email, caller_confirmed from auth.users where id = auth.uid();
  if caller_email is null or caller_email = '' then
    return jsonb_build_object('success', false, 'reason', 'no_email');
  end if;
  if caller_confirmed is null then
    return jsonb_build_object('success', false, 'reason', 'email_not_verified');
  end if;
  select lc.id, lc.placeholder_id into ledger
    from public.listing_claims lc
   where lc.status = 'awaiting' and lc.claim_email = lower(btrim(caller_email)) and public.live_contributor(lc.placeholder_id)
   order by lc.created_at, lc.id limit 1 for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'nothing_to_claim');
  end if;

  update public.contributors set contributor_claim_email = null, contributor_claimed_at = now(), needs_re_review = false
   where id = ledger.placeholder_id returning contributor_slug into own_slug;
  insert into public.team_memberships (contributor_id, member_id, role, status) values (ledger.placeholder_id, auth.uid(), 'owner', 'active')
  on conflict (contributor_id, member_id) do update set role = 'owner', status = 'active', updated_at = now();
  update public.listing_claims set status = 'confirmed', claimant_id = auth.uid(), decided_at = now() where id = ledger.id;
  return jsonb_build_object('success', true, 'slug', own_slug, 'contributor_id', ledger.placeholder_id);
end;
$$;

create or replace function public.decline_listing_claim()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  caller_email text;
  caller_confirmed timestamptz;
  ledger record;
  listing_name text;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'reason', 'not_authenticated');
  end if;
  select email, email_confirmed_at into caller_email, caller_confirmed from auth.users where id = auth.uid();
  if caller_email is null or caller_email = '' or caller_confirmed is null then
    return jsonb_build_object('success', false, 'reason', 'email_not_verified');
  end if;
  select lc.id, lc.placeholder_id, lc.slug into ledger
    from public.listing_claims lc
   where lc.status = 'awaiting' and lc.claim_email = lower(btrim(caller_email)) and public.live_contributor(lc.placeholder_id)
   order by lc.created_at, lc.id limit 1 for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'nothing_to_decline');
  end if;
  update public.contributors set contributor_hidden = true where id = ledger.placeholder_id returning full_name into listing_name;
  update public.listing_claims set status = 'declined', decided_at = now() where id = ledger.id;
  return jsonb_build_object('success', true, 'name', listing_name, 'slug', ledger.slug);
end;
$$;

-- There is no listing that is its own login any more, so there is nothing to mark.
drop function if exists public.mark_own_listing_claimed();

-- ── 9. taking a listing off ───────────────────────────────────────────

create or replace function public.set_contributor_hidden(_user_id uuid, _hidden boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  update public.contributors set contributor_hidden = _hidden where id = _user_id and contributor_status = 'approved' and deleted_at is null;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  return jsonb_build_object('success', true, 'user_id', _user_id, 'hidden', _hidden);
end;
$$;

-- _user_id is the organisation's id. The name of the parameter is the one the app already sends.
create or replace function public.admin_remove_contributor_listing(_user_id uuid, _apply boolean default false, _confirm_name text default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_caller   uuid := auth.uid();
  v_row      record;
  v_case     text;
  v_events   int;
  v_places   int;
  v_news     int;
  v_team     int;
  v_blockers text[] := '{}';
  v_expected text;
begin
  if v_caller is null or not public.is_admin() then
    return jsonb_build_object('success', false, 'reason', 'not_admin');
  end if;
  select id, full_name, contributor_slug, contributor_status into v_row from public.contributors where id = _user_id and deleted_at is null for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  -- Nobody ever ran it => nothing of anybody's is lost, so it goes completely.
  v_case := case when exists (select 1 from public.team_memberships t where t.contributor_id = _user_id) then 'account' else 'placeholder' end;

  select count(*) into v_events from public.events where contributor_id = _user_id and status = 'published';
  select count(*) into v_places from public.places where contributor_id = _user_id and status = 'published';
  select count(*) into v_news from public.news_posts where contributor_id = _user_id;
  select count(*) into v_team from public.team_memberships where contributor_id = _user_id and status in ('active', 'pending');

  if exists (select 1 from wear.brands where connect_contributor_id = _user_id) then
    v_blockers := array_append(v_blockers, 'owns_wear_brand'::text);
  end if;
  if exists (select 1 from vision.organisations where connect_contributor_id = _user_id) then
    v_blockers := array_append(v_blockers, 'created_vision_organisation'::text);
  end if;

  if not _apply then
    return jsonb_build_object('success', true, 'case', v_case, 'name', v_row.full_name, 'slug', v_row.contributor_slug, 'events', v_events,
      'places', v_places, 'news_posts', v_news, 'team_members', v_team, 'moved_placeholder', false, 'blockers', to_jsonb(v_blockers));
  end if;

  if cardinality(v_blockers) > 0 then
    return jsonb_build_object('success', false, 'reason', 'blocked', 'blockers', to_jsonb(v_blockers));
  end if;
  v_expected := lower(btrim(regexp_replace(coalesce(nullif(btrim(v_row.full_name), ''), 'delete'), '\s+', ' ', 'g')));
  if lower(btrim(regexp_replace(coalesce(_confirm_name, ''), '\s+', ' ', 'g'))) is distinct from v_expected then
    return jsonb_build_object('success', false, 'reason', 'name_mismatch');
  end if;

  if v_case = 'placeholder' then
    begin
      delete from public.contributors where id = _user_id;
    exception when others then
      -- a place with people's own posts on it is protected by its own rule: such a listing is closed, not deleted
      v_case := 'account';
    end;
  end if;
  if v_case = 'account' then
    update public.events set status = 'cancelled' where contributor_id = _user_id and status = 'published';
    update public.places set status = 'cancelled' where contributor_id = _user_id and status = 'published';
    delete from public.news_posts where contributor_id = _user_id;
    update public.listing_sources set enabled = false where contributor_id = _user_id;
    delete from public.listing_suggestions where contributor_id = _user_id and status = 'pending';
    update public.contributors set deleted_at = now(), contributor_hidden = true, contributor_slug = null, contributor_claim_email = null,
      auto_update_level = 'off' where id = _user_id;
    delete from public.team_memberships where contributor_id = _user_id;
  end if;

  insert into public.admin_actions (actor_id, action, target_type, target_id, metadata)
  values (v_caller, case v_case when 'placeholder' then 'contributor_listing_deleted' else 'contributor_listing_removed' end, 'contributor', _user_id::text,
    jsonb_build_object('case', v_case, 'name', v_row.full_name, 'slug', v_row.contributor_slug, 'events', v_events, 'places', v_places,
      'news_posts', v_news, 'team_members_removed', v_team));
  return jsonb_build_object('success', true, 'outcome', case v_case when 'placeholder' then 'deleted' else 'removed' end, 'case', v_case,
    'events', v_events, 'places', v_places, 'moved_placeholder', false);
end;
$$;

-- ── 10. automation, billing, co-hosting ───────────────────────────────

drop function if exists public.set_my_automation_level(text);
create or replace function public.set_contributor_automation_level(_contributor_id uuid, _level text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid     uuid := auth.uid();
  v_level   text;
  v_cleared int := 0;
  v_enabled int := 0;
begin
  if v_uid is null then
    return jsonb_build_object('success', false, 'reason', 'not_signed_in');
  end if;
  if _level is null or _level not in ('off', 'suggest', 'events_auto') then
    return jsonb_build_object('success', false, 'reason', 'invalid_level');
  end if;
  if not public.owns_contributor(_contributor_id) then
    return jsonb_build_object('success', false, 'reason', 'not_a_contributor');
  end if;
  select auto_update_level into v_level from public.contributors where id = _contributor_id and contributor_status = 'approved' for update;
  if not found then
    return jsonb_build_object('success', false, 'reason', 'not_a_contributor');
  end if;
  if v_level = _level then
    return jsonb_build_object('success', true, 'level', _level, 'unchanged', true);
  end if;
  update public.contributors set auto_update_level = _level, auto_update_consent_at = now(), auto_update_consent_source = 'dashboard' where id = _contributor_id;
  if _level = 'off' then
    update public.listing_sources set enabled = false where contributor_id = _contributor_id and enabled;
    update public.listing_suggestions set status = 'dismissed', decided_at = now(), decided_by = v_uid where contributor_id = _contributor_id and status = 'pending';
    get diagnostics v_cleared = row_count;
  elsif v_level = 'off' then
    update public.listing_sources set enabled = true where contributor_id = _contributor_id and not enabled and kind in ('website', 'youtube', 'calendar');
    get diagnostics v_enabled = row_count;
  end if;
  return jsonb_build_object('success', true, 'level', _level, 'cleared', v_cleared, 'sources_enabled', v_enabled);
end;
$$;
revoke all on function public.set_contributor_automation_level(uuid, text) from public, anon;
grant execute on function public.set_contributor_automation_level(uuid, text) to authenticated, service_role;

drop function if exists public.get_my_automation_settings();
create or replace function public.get_contributor_automation_settings(_contributor_id uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_row record;
begin
  if auth.uid() is null then
    return jsonb_build_object('success', false, 'reason', 'not_signed_in');
  end if;
  if not (public.owns_contributor(_contributor_id) or public.is_active_team_member(_contributor_id, array['editor'])) then
    return jsonb_build_object('success', false, 'reason', 'not_found');
  end if;
  select auto_update_level, auto_update_consent_at, auto_update_consent_source into v_row from public.contributors where id = _contributor_id;
  return jsonb_build_object('success', true, 'level', v_row.auto_update_level, 'consent_at', v_row.auto_update_consent_at, 'consent_source', v_row.auto_update_consent_source);
end;
$$;
revoke all on function public.get_contributor_automation_settings(uuid) from public, anon;
grant execute on function public.get_contributor_automation_settings(uuid) to authenticated, service_role;

drop function if exists public.get_my_billing_context();
create or replace function public.get_contributor_billing_context(_contributor_id uuid)
returns table (billing_tier text, billing_trial_started_at timestamptz, created_at timestamptz) language sql stable security definer set search_path = '' as $$
  select c.billing_tier, c.billing_trial_started_at, c.created_at from public.contributors c
   where c.id = _contributor_id and public.owns_contributor(c.id);
$$;
revoke all on function public.get_contributor_billing_context(uuid) from public, anon;
grant execute on function public.get_contributor_billing_context(uuid) to authenticated, service_role;

create or replace function public.invite_event_cohost(p_event_id uuid, p_contributor_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_e   record;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'reason', 'not_authenticated'); end if;
  select e.title, e.created_by, e.contributor_id into v_e from public.events e where e.id = p_event_id;
  if not found or not public.owns_listing(v_e.created_by, v_e.contributor_id) then return jsonb_build_object('success', false, 'reason', 'not_event_owner'); end if;
  if p_contributor_id is not distinct from v_e.contributor_id then return jsonb_build_object('success', false, 'reason', 'cannot_cohost_self'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_event_id::text, 0));
  if not public.live_contributor(p_contributor_id) then return jsonb_build_object('success', false, 'reason', 'not_a_contributor'); end if;
  if exists (select 1 from public.contributor_owner_ids(p_contributor_id) o where o <> v_uid and public.is_blocked(v_uid, o)) then
    return jsonb_build_object('success', false, 'reason', 'not_allowed');
  end if;
  if (select count(*) from public.event_cohosts where event_id = p_event_id and status in ('invited', 'accepted')) >= 3 then
    return jsonb_build_object('success', false, 'reason', 'too_many_cohosts');
  end if;
  insert into public.event_cohosts (event_id, contributor_id, invited_by) values (p_event_id, p_contributor_id, v_uid)
  on conflict (event_id, contributor_id) do nothing;
  if not found then return jsonb_build_object('success', false, 'reason', 'already_invited'); end if;
  insert into public.notifications (user_id, type, title, body, data)
  select o, 'cohost_invite', 'Co-host invitation', 'You are invited to co-host: ' || coalesce(v_e.title, 'an event'),
         jsonb_build_object('event_id', p_event_id, 'invited_by', v_uid, 'contributor_id', p_contributor_id)
    from public.contributor_owner_ids(p_contributor_id) o;
  return jsonb_build_object('success', true);
end;
$$;

drop function if exists public.respond_event_cohost(uuid, boolean);
create or replace function public.respond_event_cohost(p_event_id uuid, p_accept boolean, p_contributor_id uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := (select auth.uid());
  v_c   uuid;
  v_inviter uuid;
begin
  if v_uid is null then return jsonb_build_object('success', false, 'reason', 'not_authenticated'); end if;
  -- without a name it is the organisation of theirs that was invited
  select c.contributor_id into v_c from public.event_cohosts c
   where c.event_id = p_event_id and c.status = 'invited' and (p_contributor_id is null or c.contributor_id = p_contributor_id) and public.owns_contributor(c.contributor_id)
   order by c.contributor_id limit 1 for update;
  if not found then return jsonb_build_object('success', false, 'reason', 'no_open_invitation'); end if;
  update public.event_cohosts set status = case when p_accept then 'accepted' else 'declined' end, responded_at = now()
   where event_id = p_event_id and contributor_id = v_c returning invited_by into v_inviter;
  insert into public.notifications (user_id, type, title, body, data)
  values (v_inviter, 'cohost_invite_response',
          case when p_accept then 'Co-host invitation accepted' else 'Co-host invitation declined' end,
          'Your co-host invitation was ' || case when p_accept then 'accepted.' else 'declined.' end,
          jsonb_build_object('event_id', p_event_id, 'contributor_id', v_c, 'accepted', p_accept));
  return jsonb_build_object('success', true, 'status', case when p_accept then 'accepted' else 'declined' end);
end;
$$;
revoke all on function public.respond_event_cohost(uuid, boolean, uuid) from public, anon;
grant execute on function public.respond_event_cohost(uuid, boolean, uuid) to authenticated, service_role;

create or replace function public.remove_event_cohost(p_event_id uuid, p_contributor_id uuid)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then return jsonb_build_object('success', false, 'reason', 'not_authenticated'); end if;
  delete from public.event_cohosts c
   where c.event_id = p_event_id and c.contributor_id = p_contributor_id
     and (public.owns_contributor(c.contributor_id) or public.is_admin()
       or exists (select 1 from public.events e where e.id = c.event_id and public.owns_listing(e.created_by, e.contributor_id)));
  if not found then return jsonb_build_object('success', false, 'reason', 'not_found'); end if;
  return jsonb_build_object('success', true);
end;
$$;

-- ── 11. a conversation with an organisation ───────────────────────────

-- p_person null: the caller writes to the organisation. p_person given: an owner writes to that person in its name. The rules on
-- who may write first are the route's, as they are for two people; blocking is checked here as well.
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
    insert into public.conversations (contributor_id, status) values (p_contributor_id, p_status) returning id into v_id;
    insert into public.conversation_participants (conversation_id, user_id) values (v_id, v_person);
  end if;
  -- whoever owns it now can read and answer
  insert into public.conversation_participants (conversation_id, user_id)
  select v_id, o from public.contributor_owner_ids(p_contributor_id) o on conflict do nothing;
  return v_id;
end;
$$;
revoke all on function public.open_contributor_conversation(uuid, uuid, text) from public, anon;
grant execute on function public.open_contributor_conversation(uuid, uuid, text) to authenticated, service_role;

-- ── 12. row policies ──────────────────────────────────────────────────

-- The same few conditions stand in about a hundred policies. They are rewritten where they stand, by the same rules everywhere, so
-- that nothing else in a policy can change: "is it this login" becomes "do they own it".
do $policies$
declare
  p record;
  c_uid constant text := '(?:\( SELECT auth\.uid\(\) AS uid\)|auth\.uid\(\))';
  v_part text[];
  v_new text[];
  v_col text;
  v text;
  i int;
  n int := 0;
begin
  for p in
    select * from pg_policies
     where schemaname = 'public' and tablename not in ('events', 'places', 'contributors')
     order by schemaname, tablename, policyname
  loop
    v_part := array[p.qual, p.with_check];
    v_new := v_part;
    v_col := case when p.tablename = 'analytics_daily' then 'org_id' when p.tablename in ('contributor_billing', 'contributor_locations') then 'profile_id'
      else '(?:\w+\.)?contributor_id' end;
    for i in 1 .. 2 loop
      v := v_part[i];
      continue when v is null;
      -- the organisation is open to everyone
      v := regexp_replace(v, 'EXISTS \( SELECT 1\s+FROM profiles p\s+WHERE \(\(p\.id = (\w+\.\w+)\) AND \(p\.role = ''contributor''::text\) AND \(p\.contributor_status = ''approved''::text\) AND \((?:COALESCE\(p\.contributor_hidden, false\)|p\.contributor_hidden) = false\) AND \(p\.deleted_at IS NULL\)\)\)', 'public.live_contributor(\1)', 'g');
      -- the caller's own organisation is open
      v := regexp_replace(v, 'EXISTS \( SELECT 1\s+FROM profiles p\s+WHERE \(\(p\.id = ' || c_uid || '\) AND \(p\.deleted_at IS NULL\) AND \(\(p\.role = ''admin''::text\) OR \(\(p\.role = ''contributor''::text\) AND \(p\.contributor_status = ''approved''::text\)\)\)\)\)', 'public.live_contributor(' || p.tablename || '.contributor_id)', 'g');
      v := regexp_replace(v, 'EXISTS \( SELECT 1\s+FROM profiles p\s+WHERE \(\(p\.id = ' || c_uid || '\) AND \(p\.role = ''contributor''::text\) AND \(p\.contributor_status = ''approved''::text\)\)\)', 'public.live_contributor(' || p.tablename || '.contributor_id)', 'g');
      -- a Moment or an update can be a person's own
      if p.tablename in ('moments', 'broadcast_messages') then
        v := regexp_replace(v, '\(contributor_id = ' || c_uid || '\)', 'public.owns_listing(author_id, contributor_id)', 'g');
      end if;
      v := regexp_replace(v, '\(b\.contributor_id = ' || c_uid || '\)', 'public.owns_listing(b.author_id, b.contributor_id)', 'g');
      v := replace(v, '(e.created_by = broadcast_messages.contributor_id)', '((e.contributor_id = broadcast_messages.contributor_id) OR ((e.contributor_id IS NULL) AND (e.created_by = broadcast_messages.author_id)))');
      -- "this login", and "the login that made it"
      v := regexp_replace(v, '\((' || v_col || ') = ' || c_uid || '\)', 'public.owns_contributor(\1)', 'g');
      v := regexp_replace(v, '\(' || c_uid || ' = (' || v_col || ')\)', 'public.owns_contributor(\1)', 'g');
      v := regexp_replace(v, '\((e|p|pl|events)\.created_by = ' || c_uid || '\)', 'public.owns_listing(\1.created_by, \1.contributor_id)', 'g');
      v := regexp_replace(v, 'is_active_team_member\((e|p|pl)\.created_by', 'is_active_team_member(\1.contributor_id', 'g');
      v := regexp_replace(v, '\((e|p|pl)\.created_by = (\w+)\.contributor_id\)', '(\1.contributor_id = \2.contributor_id)', 'g');
      -- what people shared about a place shows while its organisation does
      v := regexp_replace(v, '\(places pl\s+LEFT JOIN profiles o ON \(\(o\.id = pl\.created_by\)\)\)', 'places pl', 'g');
      v := replace(v, '(o.deleted_at IS NULL) AND (COALESCE(o.contributor_hidden, false) = false)', '((pl.contributor_id IS NULL) OR public.live_contributor(pl.contributor_id))');
      v_new[i] := v;
    end loop;
    continue when v_new is not distinct from v_part;
    if array_to_string(v_new, ' ') ~ 'contributor_status|contributor_hidden|FROM profiles o|\((e|p|pl)\.created_by = (\w+\.contributor_id|auth|\( SELECT auth)' then
      raise exception 'policy % on %.% still asks the old question: %', p.policyname, p.schemaname, p.tablename, v_new;
    end if;
    execute format('alter policy %I on %I.%I', p.policyname, p.schemaname, p.tablename)
      || coalesce(' using (' || v_new[1] || ')', '') || coalesce(' with check (' || v_new[2] || ')', '');
    n := n + 1;
  end loop;
  if n <> 97 then raise exception 'expected 97 policies to change, not %', n; end if;
end;
$policies$;
alter policy csm_own_write on vision.category_space_map using (public.owns_contributor(org_id) or public.is_admin());
alter policy vps_own_read on vision.vision_period_snapshots using (public.owns_contributor(org_id) or public.is_admin());

drop policy if exists "Active editors can create contributor events" on public.events;
drop policy if exists "Active editors can delete contributor events" on public.events;
drop policy if exists "Active editors can read contributor events" on public.events;
drop policy if exists "Active editors can update contributor events" on public.events;
drop policy if exists "Authenticated users can create events" on public.events;
drop policy if exists "Owners or admins can delete events" on public.events;
drop policy if exists "Owners or admins can update events" on public.events;
drop policy if exists "Published events visible to all, drafts to creator only" on public.events;
drop policy if exists "Active editors can create contributor places" on public.places;
drop policy if exists "Active editors can delete contributor places" on public.places;
drop policy if exists "Active editors can update contributor places" on public.places;
drop policy if exists "Creators can delete own places" on public.places;
drop policy if exists "Creators can update own places" on public.places;
drop policy if exists "Organiser roles can create places" on public.places;

-- A listing is its organisation's, or its maker's when it has none.
create policy events_select_public on public.events for select to anon, authenticated
  using (visibility = 'public' and status in ('published', 'cancelled'));
create policy events_select_member on public.events for select to authenticated using (
  (contributor_id is null and created_by = (select auth.uid()))
  or (select public.is_admin())
  or (contributor_id is not null and (public.owns_contributor(contributor_id) or public.is_active_team_member(contributor_id, array['editor', 'viewer'])))
  or (visibility = 'private' and status in ('published', 'cancelled') and public.caller_may_read_private_event(id))
);
create policy events_insert on public.events for insert to authenticated with check (
  created_by = (select auth.uid()) and (
    contributor_id is null
    or (public.live_contributor(contributor_id) and public.owns_contributor(contributor_id))
    or public.is_active_team_member(contributor_id, array['editor'])
    or (select public.is_admin()))
);
create policy events_update on public.events for update to authenticated
  using (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()))
  with check (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));
create policy events_delete on public.events for delete to authenticated
  using (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));

create policy places_insert on public.places for insert to authenticated with check (
  created_by = (select auth.uid()) and (
    (contributor_id is not null and ((public.live_contributor(contributor_id) and public.owns_contributor(contributor_id)) or public.is_active_team_member(contributor_id, array['editor'])))
    or (select public.is_admin()))
);
create policy places_update on public.places for update to authenticated
  using (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()))
  with check (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));
create policy places_delete on public.places for delete to authenticated
  using (public.owns_listing(created_by, contributor_id) or public.is_active_team_member(contributor_id, array['editor']) or (select public.is_admin()));

-- ── 13. notices and the directory ─────────────────────────────────────

alter table public.notifications drop constraint if exists notifications_type_check;
alter table public.notifications add constraint notifications_type_check CHECK ((type = ANY (ARRAY['event_reminder'::text, 'new_event_match'::text, 'event_cancelled'::text, 'new_follower'::text, 'event_update'::text, 'new_message'::text, 'review_prompt'::text, 'admin_elevation_request'::text, 'friend_convince'::text, 'friend_attending'::text, 'contributor_approved'::text, 'contributor_rejected'::text, 'contributor_type_change_request'::text, 'admin_on_behalf_action'::text, 'broadcast_sent'::text, 'spam_flag'::text, 'broadcast_flood'::text, 'dm_received'::text, 'dm_response'::text, 'team_invite'::text, 'team_invite_response'::text, 'team_owner_transfer'::text, 'volunteer_application'::text, 'volunteer_application_response'::text, 'suggestion_response'::text, 'cohost_invite'::text, 'cohost_invite_response'::text, 'followed_new_event'::text, 'followed_new_news'::text, 'place_post_waiting'::text, 'place_post_approved'::text, 'pop_up_check'::text, 'contributor_ownerless'::text])));
create or replace view public.directory_contributors with (security_invoker=on) as  SELECT id,
    contributor_slug AS slug,
    full_name AS name,
    contributor_kind AS kind,
    bio,
    website_url,
    instagram_handle,
    facebook_url,
    tiktok_handle,
    youtube_url,
    physical_address,
    physical_latitude,
    physical_longitude,
    avatar_url,
    logo_url,
    gallery_urls,
    created_at,
    contributor_category AS category,
    contributor_no_fixed_location AS no_fixed_location
   FROM contributors
  WHERE ((deleted_at IS NULL) AND (contributor_status = 'approved'::text) AND (contributor_slug IS NOT NULL) AND (COALESCE(contributor_hidden, false) = false));
-- an address may have several listings waiting
drop index if exists public.listing_claims_one_awaiting_per_email;
create index if not exists listing_claims_awaiting_email_idx on public.listing_claims (claim_email, created_at) where status = 'awaiting';

-- ── 14. what is there already ─────────────────────────────────────────

-- Whoever made it stays its maker; the organisation is in contributor_id since 228. A row whose maker never signed in has no maker.
update public.events e set created_by = null where e.contributor_id is not null and exists (select 1 from auth.users u where u.id = e.created_by and u.last_sign_in_at is null);
update public.places p set created_by = null where p.contributor_id is not null and exists (select 1 from auth.users u where u.id = p.created_by and u.last_sign_in_at is null);
-- applications still waiting get their organisation
do $open$
declare
  r record;
  v_id uuid;
begin
  for r in select * from public.contributor_applications where status = 'pending' and contributor_id is null loop
    insert into public.contributors (full_name, contributor_kind, contributor_category, contributor_status) values (left(r.display_name, 120), r.contributor_kind, r.contributor_category, 'pending') returning id into v_id;
    insert into public.team_memberships (contributor_id, member_id, role, status) values (v_id, r.user_id, 'owner', 'active');
    update public.contributor_applications set contributor_id = v_id where id = r.id;
  end loop;
end;
$open$;
update public.contributor_applications a set contributor_id = a.user_id where a.contributor_id is null and a.status = 'approved' and exists (select 1 from public.contributors c where c.id = a.user_id);
update public.contributor_type_change_requests r set contributor_id = r.user_id where r.contributor_id is null and exists (select 1 from public.contributors c where c.id = r.user_id);
-- a conversation someone had with an organisation's login was with the organisation
update public.conversations v set contributor_id = p.user_id
  from public.conversation_participants p
 where p.conversation_id = v.id and v.contributor_id is null and exists (select 1 from public.contributors c where c.id = p.user_id)
   and not exists (select 1 from public.conversation_participants q where q.conversation_id = v.id and q.user_id <> p.user_id and exists (select 1 from public.contributors c where c.id = q.user_id));
-- people are people
update public.profiles set role = 'citizen', contributor_status = 'not_applied', contributor_slug = null where role = 'contributor';
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('citizen', 'admin'));
alter table public.profiles drop constraint if exists profiles_contributor_status_check;
alter table public.profiles add constraint profiles_contributor_status_check check (contributor_status in ('not_applied', 'pending', 'rejected'));
-- an organisation nobody signed in for has no owner: its login was only ever a holder for it
delete from public.team_memberships t where t.member_id = t.contributor_id and exists (select 1 from auth.users u where u.id = t.member_id and u.last_sign_in_at is null);
-- no organisation shares an id with somebody who can sign in
do $ids$
declare
  r record;
  v_new uuid;
begin
  for r in select c.id from public.contributors c join auth.users u on u.id = c.id where u.last_sign_in_at is not null loop
    v_new := gen_random_uuid();
    update public.contributors set id = v_new where id = r.id;
    update public.follows set followee_id = v_new where followee_id = r.id;
    update public.volunteer_applications set entity_id = v_new where entity_type = 'team' and entity_id = r.id;
    update public.listing_taps set entity_id = v_new where entity_type = 'contributor' and entity_id = r.id;
    update public.content_labels set entity_id = v_new where entity_type = 'profile' and entity_id = r.id;
    update wear.brands set connect_contributor_id = v_new where connect_contributor_id = r.id;
    update vision.organisations set connect_contributor_id = v_new where connect_contributor_id = r.id;
  end loop;
end;
$ids$;

commit;
