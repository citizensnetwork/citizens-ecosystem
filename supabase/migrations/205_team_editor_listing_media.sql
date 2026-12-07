-- ════════════════════════════════════════════════════════════════════
--  205_team_editor_listing_media — Slice C (gallery parity).
--
--  Migration 193 lets active team editors manage events / places whose
--  created_by is the Contributor they edit. event_photos and place_media
--  still required created_by = auth.uid(), so an editor could publish a
--  listing and then fail to save its gallery. Mirror the editor policies.
--
--  SELECT policies unchanged (public read). Owner/admin policies kept.
--  After apply: docs/audit/probes/205_team_editor_listing_media.probe.sql
--  + security advisor (0 ERROR / 0 new findings beyond existing WARNs).
-- ════════════════════════════════════════════════════════════════════

begin;

-- ── event_photos ─────────────────────────────────────────────────────
drop policy if exists "Active editors can upload contributor event photos" on public.event_photos;
create policy "Active editors can upload contributor event photos"
  on public.event_photos
  for insert
  to authenticated
  with check (
    auth.uid() = uploaded_by
    and exists (
      select 1 from public.events e
      where e.id = event_photos.event_id
        and public.is_active_team_member(e.created_by, array['editor']::text[])
    )
  );

drop policy if exists "Active editors can update contributor event photos" on public.event_photos;
create policy "Active editors can update contributor event photos"
  on public.event_photos
  for update
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = event_photos.event_id
        and public.is_active_team_member(e.created_by, array['editor']::text[])
    )
  )
  with check (
    exists (
      select 1 from public.events e
      where e.id = event_photos.event_id
        and public.is_active_team_member(e.created_by, array['editor']::text[])
    )
  );

drop policy if exists "Active editors can delete contributor event photos" on public.event_photos;
create policy "Active editors can delete contributor event photos"
  on public.event_photos
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.events e
      where e.id = event_photos.event_id
        and public.is_active_team_member(e.created_by, array['editor']::text[])
    )
  );

-- ── place_media ──────────────────────────────────────────────────────
drop policy if exists "Active editors can upload contributor place media" on public.place_media;
create policy "Active editors can upload contributor place media"
  on public.place_media
  for insert
  to authenticated
  with check (
    auth.uid() = uploaded_by
    and exists (
      select 1 from public.places p
      where p.id = place_media.place_id
        and public.is_active_team_member(p.created_by, array['editor']::text[])
    )
  );

drop policy if exists "Active editors can update contributor place media" on public.place_media;
create policy "Active editors can update contributor place media"
  on public.place_media
  for update
  to authenticated
  using (
    exists (
      select 1 from public.places p
      where p.id = place_media.place_id
        and public.is_active_team_member(p.created_by, array['editor']::text[])
    )
  )
  with check (
    exists (
      select 1 from public.places p
      where p.id = place_media.place_id
        and public.is_active_team_member(p.created_by, array['editor']::text[])
    )
  );

drop policy if exists "Active editors can delete contributor place media" on public.place_media;
create policy "Active editors can delete contributor place media"
  on public.place_media
  for delete
  to authenticated
  using (
    exists (
      select 1 from public.places p
      where p.id = place_media.place_id
        and public.is_active_team_member(p.created_by, array['editor']::text[])
    )
  );

commit;

-- ── ROLLBACK ──────────────────────────────────────────────────────────
-- begin;
-- drop policy if exists "Active editors can upload contributor event photos" on public.event_photos;
-- drop policy if exists "Active editors can update contributor event photos" on public.event_photos;
-- drop policy if exists "Active editors can delete contributor event photos" on public.event_photos;
-- drop policy if exists "Active editors can upload contributor place media" on public.place_media;
-- drop policy if exists "Active editors can update contributor place media" on public.place_media;
-- drop policy if exists "Active editors can delete contributor place media" on public.place_media;
-- commit;
