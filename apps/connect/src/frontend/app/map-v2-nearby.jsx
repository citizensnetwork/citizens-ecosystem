// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2 "Nearby" list (tracker P2-01, founder D2: the sheet sits BESIDE the profile page)
//  ------------------------------------------------------------------
//  At the bottom of the sheet's content (so it shows when the sheet is pulled to full), the listings that are
//  closest to the one you are looking at: a Contributor, a Place or an Event, with no kind put above another.
//  They come from the markers the map itself is drawing, so "nearby" never offers something the map cannot show.
//
//  Order is distance and then name. Never popularity, followers or activity: a small ministry two streets away
//  is as near as a large one (VISION, "the small are honoured"). At most MAX_ROWS rows within MAX_METERS.
//  Nothing at all is drawn when nothing is near (no empty box).
//
//  NEARBY RADIUS (founder, 2026-12-21): one distance, on this device, says what "nearby" means wherever a list is
//  measured from the person's own location (the Explore rows). 50 km by default; Settings > Map can change it.
//  A row measured from the middle of the map (before we know where the person is) is not limited by it.
//
//  Pure helpers (metersBetween, rank, nearbyPeople, distanceText, readRadiusKm, setRadiusKm) are unit-tested in
//  src/__tests__/frontend/mapV2Nearby.test.ts.
//  The rows live inside the sheet's scroller, which already carries the touch rule for everything in it
//  (assets/map-v2.css, --mv2-ta). Text: MapV2Strings.sheet.nearby.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;

  const EARTH_M = 6371008.8;      // mean earth radius, metres
  const MAX_ROWS = 8;
  const MAX_METERS = 10000;
  const RADIUS_KM = 50;                         // "nearby" from where the person is, by default (founder, 2026-12-21)
  const RADIUS_CHOICES = [10, 25, 50, 100, 200];  // what Settings offers; anything else stored reads as the default
  const RADIUS_KEY = 'cc_nearby_km';
  const RADIUS_EVENT = 'cc-nearby-km';
  const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
  const rad = (d) => (d * Math.PI) / 180;

  /** Great-circle distance in metres between two { lat, lng } points (haversine). */
  function metersBetween(a, b) {
    const dLat = rad(b.lat - a.lat);
    const dLng = rad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * EARTH_M * Math.asin(Math.min(1, Math.sqrt(s)));
  }

  /**
   * The listings nearest to `origin`, closest first. `pool` is the map's marker list ({ id, type, title, lat, lng, ... });
   * Impact ideas and anything without both coordinates are left out. `skip(marker)` drops what is already on the sheet.
   * Returns [{ marker, meters }].
   */
  function rank(origin, pool, opts) {
    const o = opts || {};
    const max = o.max || MAX_ROWS;
    const limit = o.maxMeters || MAX_METERS;
    const skip = o.skip || (() => false);
    if (!origin || !isNum(origin.lat) || !isNum(origin.lng)) return [];
    const out = [];
    (Array.isArray(pool) ? pool : []).forEach((m) => {
      if (!m || m.type === 'idea' || !isNum(m.lat) || !isNum(m.lng) || skip(m)) return;
      const meters = metersBetween(origin, m);
      if (meters <= limit) out.push({ marker: m, meters });
    });
    // distance, then name, then id: the same list every time, and never a popularity signal
    out.sort((a, b) => a.meters - b.meters
      || String(a.marker.title || '').localeCompare(String(b.marker.title || ''))
      || String(a.marker.id).localeCompare(String(b.marker.id)));
    return out.slice(0, max);
  }

  /**
   * Contributors nearby (Me > Friends, founder 2026-12-22): the people within `km` of where the person is, nearest first,
   * then name, then id, at most `max`. Same rule as the Explore rows: the radius applies only when it is measured from the
   * person's own location. With no `origin` nothing is measured, so the list keeps its own order and only `max` applies.
   * Once a location is known, someone with no pin (online, no fixed address) cannot be called near, so they are left out.
   * Never ordered by followers or activity (VISION: the small are honoured).
   */
  function nearbyPeople(origin, people, km, max) {
    const cap = isNum(max) && max > 0 ? Math.floor(max) : MAX_ROWS;
    const list = (Array.isArray(people) ? people : []).filter(Boolean);
    if (!origin || !isNum(origin.lat) || !isNum(origin.lng)) return list.slice(0, cap);
    const limit = (isNum(km) && km > 0 ? km : RADIUS_KM) * 1000;
    return list
      .filter((p) => isNum(p.lat) && isNum(p.lng))
      .map((p) => ({ p, meters: metersBetween(origin, p) }))
      .filter((r) => r.meters <= limit)
      .sort((a, b) => a.meters - b.meters
        || String(a.p.name || '').localeCompare(String(b.p.name || ''))
        || String(a.p.id).localeCompare(String(b.p.id)))
      .slice(0, cap)
      .map((r) => r.p);
  }

  /** "Under 100 m", "350 m", "1.2 km", "12 km": rounded so it never claims more precision than a pin has. */
  function distanceText(meters, S) {
    if (!isNum(meters) || meters < 100) return S.under;
    const r = Math.round(meters / 50) * 50;
    if (r < 1000) return S.metres(r);
    if (meters < 10000) return S.km(Number((meters / 1000).toFixed(1)));
    return S.km(Math.round(meters / 1000));
  }

  // ── the nearby radius (this device; survives private mode and foreign values) ─────────────────────
  const store = () => { try { return window.localStorage || null; } catch (e) { return null; } };
  /** A stored value as one of RADIUS_CHOICES, else the default. */
  function cleanKm(v) {
    const n = Number(v);
    return RADIUS_CHOICES.indexOf(n) >= 0 ? n : RADIUS_KM;
  }
  /** The nearby radius in km. */
  function readRadiusKm() {
    try { const s = store(); return cleanKm(s ? s.getItem(RADIUS_KEY) : null); } catch (e) { return RADIUS_KM; }
  }
  /** Keep a new radius on this device and tell every open list. Returns what was kept. */
  function setRadiusKm(km) {
    const v = cleanKm(km);
    try { const s = store(); if (s) s.setItem(RADIUS_KEY, String(v)); } catch (e) { /* private mode: it holds for this visit */ }
    memoKm = v;
    try { window.dispatchEvent(new Event(RADIUS_EVENT)); } catch (e) { /* no window events */ }
    return v;
  }
  let memoKm = null;
  /** The radius in km, kept current when Settings changes it. */
  function useRadiusKm() {
    const [km, setKm] = React.useState(() => (memoKm == null ? (memoKm = readRadiusKm()) : memoKm));
    React.useEffect(() => {
      const sync = () => setKm(memoKm == null ? readRadiusKm() : memoKm);
      window.addEventListener(RADIUS_EVENT, sync);
      return () => window.removeEventListener(RADIUS_EVENT, sync);
    }, []);
    return km;
  }

  /**
   * The list. `rows` come from the sheet already described:
   * [{ id, type, name, meta, photo, item, kind, openState }]. Each row is a listing card, laid out as one
   * sideways row (map-v2-row.jsx). There are never more than MAX_ROWS, so nothing is hidden and there is no "See all".
   * The sheet gives this component a key per listing, so a new listing starts again at the first card.
   */
  function List({ rows, strings, onPick }) {
    const Card = window.MapV2Card;
    const Row = window.MapV2Row;
    if (!rows || !rows.length || !Card || !Row) return null;
    return h('section', { 'data-mv2': 'nearby', 'aria-labelledby': 'mv2-nearby-title' },
      h('h3', { id: 'mv2-nearby-title', 'data-mv2': 'near-title' }, strings.title),
      h('p', { 'data-mv2': 'near-hint' }, strings.hint),
      h(Row.Row, {
        items: rows,
        idPrefix: 'mv2-near',
        strings: strings.row,
        keyOf: (r) => r.type + ':' + r.id,
        render: (r) => h(Card, {
          variant: 'listing',
          item: r.item,
          kind: r.kind,
          title: r.name,
          meta: r.meta ? [r.meta] : [],
          media: r.photo ? { src: r.photo } : null,
          openState: r.openState,
          idPrefix: 'mv2-near-' + r.type + '-' + r.id,
          onClick: () => onPick(r.id, r.type),
          'data-near': '',
        }),
      }));
  }

  window.MapV2Nearby = {
    MAX_ROWS, MAX_METERS, RADIUS_KM, RADIUS_CHOICES, RADIUS_KEY,
    metersBetween, rank, nearbyPeople, distanceText, readRadiusKm, setRadiusKm, useRadiusKm, List,
  };
})();
