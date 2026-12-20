-- ════════════════════════════════════════════════════════════════════
--  221_service_areas_more_places: more cities, towns and suburbs to choose as serving areas.
--
--  NOT APPLIED YET. Founder asks (2026-12-20):
--   1. Make the coast from East London down to Gqeberha (Port Elizabeth) choosable, so an online Contributor (first: Ginga
--      & All Sorts) can serve it without ticking the whole of Eastern Cape.
--   2. Fill the gaps wherever the picker lacks places. Until now only Gauteng had cities and towns (10), only Pretoria and
--      Centurion had suburbs (7), and the other eight provinces could only be chosen whole (migration 195).
--
--  WHAT THIS ADDS (data only: no table, policy, function or grant changes; nobody is ticked into anything):
--   56 cities and towns ('place' rows): 9 in Eastern Cape (the coast East London to Gqeberha, plus Jeffreys Bay, Komani and
--      Mthatha), 10 more in Gauteng, and the main towns of the other seven provinces.
--   21 suburbs: 11 more in Pretoria, 5 in Centurion, 5 in Johannesburg.
--
--  WHY SOME NAMES ARE SUBURBS AND OTHERS TOWNS: a viewer whose map centre resolves to a suburb matches whoever ticked that
--   suburb, its city or its province (matching walks UP the tree). Sandton, Randburg, Rosebank, Melville and Braamfontein sit
--   inside Johannesburg's rectangle, so they are Johannesburg suburbs: someone serving "all of Johannesburg" is found there.
--   Soweto, Roodepoort and the East Rand towns sit outside or at the edge of that rectangle, so they are towns under Gauteng.
--
--  THE NUMBERS are hand-entered approximations of public geographic facts (a centre point and a rough rectangle per place,
--   suburbs as the centre plus or minus 0.012 degrees), in the same style and under the same note as the 195 seed: good to a
--   few kilometres, taken from no third-party dataset. Each town's rectangle sits inside its province's rectangle and each
--   suburb's centre inside its city's rectangle (checked when this file was written). Where rectangles overlap, the smallest
--   one that contains the map centre wins, as before.
--
--  Check after apply:
--    select level, count(*) from public.service_areas group by level order by level;
--  expects place 66, province 9, suburb 28 (103 in all).
-- ════════════════════════════════════════════════════════════════════

begin;

insert into public.service_areas (level, parent_id, name, slug, centroid_lat, centroid_lng, bbox_south, bbox_west, bbox_north, bbox_east)
select 'place', p.id, v.name, v.slug, v.clat, v.clng, v.s, v.w, v.n, v.e
  from (values
    ('eastern-cape', 'East London', 'east-london', -33.0153, 27.9116, -33.10, 27.70, -32.90, 28.05),
    ('eastern-cape', 'Gqeberha', 'gqeberha', -33.9608, 25.6022, -34.06, 25.47, -33.83, 25.72),
    ('eastern-cape', 'Kariega', 'kariega', -33.7660, 25.3970, -33.82, 25.33, -33.72, 25.46),
    ('eastern-cape', 'Kenton-on-Sea', 'kenton-on-sea', -33.6814, 26.6697, -33.72, 26.62, -33.65, 26.72),
    ('eastern-cape', 'Makhanda', 'makhanda', -33.3042, 26.5328, -33.35, 26.47, -33.26, 26.58),
    ('eastern-cape', 'Port Alfred', 'port-alfred', -33.5906, 26.8910, -33.64, 26.83, -33.55, 26.94),
    ('eastern-cape', 'Jeffreys Bay', 'jeffreys-bay', -34.0507, 24.9220, -34.09, 24.87, -34.01, 24.97),
    ('eastern-cape', 'Komani', 'komani', -31.8976, 26.8753, -31.94, 26.83, -31.86, 26.92),
    ('eastern-cape', 'Mthatha', 'mthatha', -31.5889, 28.7844, -31.64, 28.73, -31.54, 28.84),
    ('gauteng', 'Benoni', 'benoni', -26.1885, 28.3208, -26.23, 28.29, -26.14, 28.37),
    ('gauteng', 'Boksburg', 'boksburg', -26.2125, 28.2625, -26.25, 28.22, -26.17, 28.29),
    ('gauteng', 'Germiston', 'germiston', -26.2178, 28.1672, -26.25, 28.13, -26.18, 28.21),
    ('gauteng', 'Kempton Park', 'kempton-park', -26.1000, 28.2333, -26.14, 28.19, -26.06, 28.28),
    ('gauteng', 'Krugersdorp', 'krugersdorp', -26.0857, 27.7750, -26.13, 27.72, -26.04, 27.83),
    ('gauteng', 'Roodepoort', 'roodepoort', -26.1625, 27.8725, -26.20, 27.83, -26.12, 27.91),
    ('gauteng', 'Soweto', 'soweto', -26.2485, 27.8540, -26.30, 27.80, -26.20, 27.94),
    ('gauteng', 'Springs', 'springs', -26.2500, 28.4000, -26.29, 28.37, -26.21, 28.45),
    ('gauteng', 'Vanderbijlpark', 'vanderbijlpark', -26.7110, 27.8380, -26.75, 27.79, -26.67, 27.89),
    ('gauteng', 'Vereeniging', 'vereeniging', -26.6736, 27.9319, -26.71, 27.89, -26.63, 27.98),
    ('western-cape', 'Cape Town', 'cape-town', -33.9249, 18.4241, -34.20, 18.30, -33.70, 18.75),
    ('western-cape', 'George', 'george', -33.9630, 22.4617, -34.01, 22.40, -33.92, 22.52),
    ('western-cape', 'Knysna', 'knysna', -34.0356, 23.0488, -34.08, 23.00, -34.00, 23.10),
    ('western-cape', 'Mossel Bay', 'mossel-bay', -34.1831, 22.1460, -34.23, 22.08, -34.14, 22.20),
    ('western-cape', 'Paarl', 'paarl', -33.7342, 18.9621, -33.78, 18.92, -33.68, 19.02),
    ('western-cape', 'Stellenbosch', 'stellenbosch', -33.9321, 18.8602, -33.98, 18.80, -33.89, 18.92),
    ('western-cape', 'Worcester', 'worcester', -33.6461, 19.4485, -33.69, 19.40, -33.60, 19.50),
    ('kwazulu-natal', 'Ballito', 'ballito', -29.5390, 31.2140, -29.58, 31.17, -29.50, 31.26),
    ('kwazulu-natal', 'Durban', 'durban', -29.8587, 31.0218, -30.05, 30.80, -29.70, 31.10),
    ('kwazulu-natal', 'Newcastle', 'newcastle', -27.7577, 29.9318, -27.81, 29.87, -27.70, 29.99),
    ('kwazulu-natal', 'Pietermaritzburg', 'pietermaritzburg', -29.6006, 30.3794, -29.67, 30.30, -29.53, 30.46),
    ('kwazulu-natal', 'Port Shepstone', 'port-shepstone', -30.7410, 30.4550, -30.79, 30.40, -30.69, 30.51),
    ('kwazulu-natal', 'Richards Bay', 'richards-bay', -28.7807, 32.0383, -28.84, 31.97, -28.72, 32.11),
    ('free-state', 'Bethlehem', 'bethlehem', -28.2308, 28.3071, -28.27, 28.26, -28.19, 28.36),
    ('free-state', 'Bloemfontein', 'bloemfontein', -29.0852, 26.1596, -29.20, 26.05, -28.98, 26.30),
    ('free-state', 'Kroonstad', 'kroonstad', -27.6504, 27.2349, -27.70, 27.18, -27.60, 27.29),
    ('free-state', 'Sasolburg', 'sasolburg', -26.8136, 27.8169, -26.85, 27.77, -26.78, 27.86),
    ('free-state', 'Welkom', 'welkom', -27.9774, 26.7351, -28.03, 26.67, -27.92, 26.80),
    ('limpopo', 'Bela-Bela', 'bela-bela', -24.8850, 28.2933, -24.92, 28.25, -24.85, 28.34),
    ('limpopo', 'Mokopane', 'mokopane', -24.1944, 29.0097, -24.24, 28.96, -24.15, 29.06),
    ('limpopo', 'Polokwane', 'polokwane', -23.9045, 29.4689, -23.98, 29.38, -23.83, 29.56),
    ('limpopo', 'Thohoyandou', 'thohoyandou', -22.9456, 30.4850, -22.99, 30.43, -22.90, 30.54),
    ('limpopo', 'Tzaneen', 'tzaneen', -23.8332, 30.1635, -23.87, 30.12, -23.80, 30.21),
    ('mpumalanga', 'eMalahleni', 'emalahleni', -25.8713, 29.2332, -25.93, 29.16, -25.82, 29.30),
    ('mpumalanga', 'Mbombela', 'mbombela', -25.4753, 30.9694, -25.53, 30.90, -25.42, 31.04),
    ('mpumalanga', 'Middelburg', 'middelburg', -25.7751, 29.4648, -25.82, 29.41, -25.73, 29.52),
    ('mpumalanga', 'Secunda', 'secunda', -26.5504, 29.1781, -26.59, 29.13, -26.51, 29.23),
    ('mpumalanga', 'White River', 'white-river', -25.3313, 31.0115, -25.37, 30.97, -25.30, 31.05),
    ('north-west', 'Brits', 'brits', -25.6345, 27.7802, -25.67, 27.74, -25.60, 27.82),
    ('north-west', 'Klerksdorp', 'klerksdorp', -26.8521, 26.6667, -26.90, 26.61, -26.80, 26.72),
    ('north-west', 'Mahikeng', 'mahikeng', -25.8560, 25.6403, -25.90, 25.59, -25.81, 25.69),
    ('north-west', 'Potchefstroom', 'potchefstroom', -26.7145, 27.0970, -26.76, 27.04, -26.67, 27.15),
    ('north-west', 'Rustenburg', 'rustenburg', -25.6676, 27.2421, -25.72, 27.18, -25.62, 27.30),
    ('northern-cape', 'Kimberley', 'kimberley', -28.7282, 24.7499, -28.79, 24.68, -28.67, 24.82),
    ('northern-cape', 'Kuruman', 'kuruman', -27.4524, 23.4325, -27.49, 23.39, -27.41, 23.48),
    ('northern-cape', 'Springbok', 'springbok', -29.6643, 17.8865, -29.70, 17.85, -29.63, 17.93),
    ('northern-cape', 'Upington', 'upington', -28.4478, 21.2561, -28.49, 21.20, -28.41, 21.31)
  ) as v(province_slug, name, slug, clat, clng, s, w, n, e)
  join public.service_areas p on p.slug = v.province_slug and p.level = 'province'
on conflict (slug) do nothing;

insert into public.service_areas (level, parent_id, name, slug, centroid_lat, centroid_lng, bbox_south, bbox_west, bbox_north, bbox_east)
select 'suburb', p.id, v.name, v.slug, v.clat, v.clng, v.clat - 0.012, v.clng - 0.012, v.clat + 0.012, v.clng + 0.012
  from (values
    ('pretoria', 'Faerie Glen', 'faerie-glen', -25.7840, 28.3150),
    ('pretoria', 'Garsfontein', 'garsfontein', -25.7930, 28.3010),
    ('pretoria', 'Lynnwood', 'lynnwood', -25.7650, 28.2920),
    ('pretoria', 'Montana', 'montana', -25.6810, 28.2560),
    ('pretoria', 'Mooikloof', 'mooikloof', -25.8240, 28.3400),
    ('pretoria', 'Moreleta Park', 'moreleta-park', -25.8250, 28.2950),
    ('pretoria', 'Pretoria Central', 'pretoria-central', -25.7460, 28.1880),
    ('pretoria', 'Pretoria North', 'pretoria-north', -25.6730, 28.1730),
    ('pretoria', 'Queenswood', 'queenswood', -25.7220, 28.2400),
    ('pretoria', 'Silverton', 'silverton', -25.7290, 28.3080),
    ('pretoria', 'Wonderboom', 'wonderboom', -25.6870, 28.1950),
    ('centurion', 'Highveld', 'highveld', -25.8550, 28.1850),
    ('centurion', 'Irene', 'irene', -25.8750, 28.2230),
    ('centurion', 'Lyttelton', 'lyttelton', -25.8400, 28.2000),
    ('centurion', 'Rooihuiskraal', 'rooihuiskraal', -25.8960, 28.1550),
    ('centurion', 'Wierdapark', 'wierdapark', -25.8650, 28.1450),
    ('johannesburg', 'Braamfontein', 'braamfontein', -26.1930, 28.0350),
    ('johannesburg', 'Melville', 'melville', -26.1760, 28.0080),
    ('johannesburg', 'Randburg', 'randburg', -26.0936, 28.0064),
    ('johannesburg', 'Rosebank', 'rosebank', -26.1452, 28.0436),
    ('johannesburg', 'Sandton', 'sandton', -26.1076, 28.0567)
  ) as v(parent_slug, name, slug, clat, clng)
  join public.service_areas p on p.slug = v.parent_slug and p.level = 'place'
on conflict (slug) do nothing;

commit;

-- Rollback (deleting these rows also removes any Contributor's choice of them: contributor_service_areas cascades).
-- Suburbs first, because a place cannot be deleted while it has suburbs:
--   delete from public.service_areas where level = 'suburb' and slug in (
--     'faerie-glen', 'garsfontein', 'lynnwood', 'montana', 'mooikloof', 'moreleta-park', 'pretoria-central',
--     'pretoria-north', 'queenswood', 'silverton', 'wonderboom', 'highveld', 'irene', 'lyttelton', 'rooihuiskraal',
--     'wierdapark', 'braamfontein', 'melville', 'randburg', 'rosebank', 'sandton');
--   delete from public.service_areas where level = 'place' and slug in (
--     'east-london', 'gqeberha', 'kariega', 'kenton-on-sea', 'makhanda', 'port-alfred', 'jeffreys-bay', 'komani',
--     'mthatha', 'benoni', 'boksburg', 'germiston', 'kempton-park', 'krugersdorp', 'roodepoort', 'soweto',
--     'springs', 'vanderbijlpark', 'vereeniging', 'cape-town', 'george', 'knysna', 'mossel-bay', 'paarl',
--     'stellenbosch', 'worcester', 'ballito', 'durban', 'newcastle', 'pietermaritzburg', 'port-shepstone',
--     'richards-bay', 'bethlehem', 'bloemfontein', 'kroonstad', 'sasolburg', 'welkom', 'bela-bela', 'mokopane',
--     'polokwane', 'thohoyandou', 'tzaneen', 'emalahleni', 'mbombela', 'middelburg', 'secunda', 'white-river',
--     'brits', 'klerksdorp', 'mahikeng', 'potchefstroom', 'rustenburg', 'kimberley', 'kuruman', 'springbok',
--     'upington');
