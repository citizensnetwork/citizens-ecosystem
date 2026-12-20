-- ════════════════════════════════════════════════════════════════════
--  221_service_areas_eastern_cape_coast: six cities and towns under Eastern Cape, from East London down to Gqeberha.
--
--  NOT APPLIED YET. Founder asked on 2026-12-20 for the coastal stretch from East London to Gqeberha (Port Elizabeth) to be
--  choosable as serving areas, so an online Contributor (first: Ginga & All Sorts) can serve it without ticking the whole
--  province. Until now Eastern Cape had no city or town rows, only the province (migration 195).
--
--  WHAT THIS ADDS: six 'place' rows under the existing 'eastern-cape' province. Data only: no table, policy, function or
--  grant changes. Nobody is ticked into them; a Contributor chooses them on the Dashboard as with any other area.
--
--  THE NUMBERS are hand-entered approximations of public geographic facts (a centre point and a rough rectangle per town,
--  good to a few kilometres), in the same style and under the same note as the 195 seed. The rectangles do not overlap.
--  A map centre that falls between towns resolves to Eastern Cape itself, which matches only those who ticked the province.
--
--  Check after apply:
--    select name, slug from public.service_areas where parent_id = (select id from public.service_areas where slug = 'eastern-cape') order by name;
--  expects 6 rows.
-- ════════════════════════════════════════════════════════════════════

begin;

insert into public.service_areas (level, parent_id, name, slug, centroid_lat, centroid_lng, bbox_south, bbox_west, bbox_north, bbox_east)
select 'place', p.id, v.name, v.slug, v.clat, v.clng, v.s, v.w, v.n, v.e
  from (values
    ('East London',    'east-london',    -33.0153, 27.9116, -33.10, 27.70, -32.90, 28.05),
    ('Gqeberha',       'gqeberha',       -33.9608, 25.6022, -34.06, 25.47, -33.83, 25.72),
    ('Kariega',        'kariega',        -33.7660, 25.3970, -33.82, 25.33, -33.72, 25.46),
    ('Kenton-on-Sea',  'kenton-on-sea',  -33.6814, 26.6697, -33.72, 26.62, -33.65, 26.72),
    ('Makhanda',       'makhanda',       -33.3042, 26.5328, -33.35, 26.47, -33.26, 26.58),
    ('Port Alfred',    'port-alfred',    -33.5906, 26.8910, -33.64, 26.83, -33.55, 26.94)
  ) as v(name, slug, clat, clng, s, w, n, e)
  join public.service_areas p on p.slug = 'eastern-cape' and p.level = 'province'
on conflict (slug) do nothing;

commit;

-- Rollback (deleting these rows also removes any Contributor's choice of them: contributor_service_areas cascades):
--   delete from public.service_areas where slug in ('east-london','gqeberha','kariega','kenton-on-sea','makhanda','port-alfred');
