// ════════════════════════════════════════════════════════════════════
//  Quiet discovery cards (INNOV-03 and INNOV-04, founder's yes of 2026-11-28). One card at a time, never loud:
//   · Explore's slot: one thing under the intro, chosen fairly (new listings first, else a place or contributor's turn;
//     this week's events are already listed right below it), rotating daily with the same hash Explore uses, so a small
//     contributor gets the same turn as a big one. × hides it until tomorrow.
//   · The weekly card on the map (Settings, ON by default): "This week near you", at most once a week (Monday to Sunday,
//     Johannesburg), top right under the Search button; it folds itself away after 12 s if left alone.
//   · Starting soon (Settings, OFF by default): a published event with a trusted pin that starts in 5 to 30 minutes and
//     can be reached in time (straight line at 30 km/h). It uses only a location already shared on the map, else the
//     city the map is looking at; it never asks for a location and never runs in the background. × = never again for
//     that event; it is gone at the start time. It wins over the weekly card.
//   Never during a drag, a sheet, a search or a dialog, and never within 5 s of the last touch. Nothing is tracked.
// ════════════════════════════════════════════════════════════════════
(function () {
  const { useState, useEffect, useRef } = React;
  const h = React.createElement;
  const Icon = window.Icon;
  const I = (name, size) => (Icon ? h(Icon, { name, size: size || 16 }) : null);

  const PREF_KEY = 'cc_quiet';
  const SEEN_KEY = 'cc_quiet_seen';
  const GONE_KEY = 'cc_soon_gone';
  const EVENT = 'cc-quiet';
  const DAY = 86400000;
  const MIN = 60000;
  const JHB = 2 * 3600000;        // Johannesburg is UTC+2 all year (South Africa has no daylight saving)
  const NEW_DAYS = 7;
  const NEAR_KM = 35;             // the city scope radius (founder, 2026-11-25)
  const SOON_FROM = 5 * MIN;
  const SOON_TO = 30 * MIN;
  const TRAVEL_KMH = 30;
  const QUIET_MS = 5000;          // no card within this long of the last touch
  const SETTLE_MS = 2000;         // and not until the map has been still this long
  const FOLD_MS = 12000;          // the weekly card leaves by itself after this
  const GONE_CAP = 50;
  const S = {
    slotNew: 'New this week',
    slotTurn: 'Worth knowing',
    hide: 'Hide until tomorrow',
    weekTitle: 'This week near you',
    weekLine: (n) => [
      n.events ? n.events + (n.events === 1 ? ' event' : ' events') : '',
      n.contributors ? n.contributors + ' new ' + (n.contributors === 1 ? 'contributor' : 'contributors') : '',
      n.places ? n.places + ' new ' + (n.places === 1 ? 'place' : 'places') : '',
    ].filter(Boolean).join(' · '),
    see: 'See them',
    close: 'Close',
    soonAt: (hhmm) => 'Starting at ' + hhmm,
    away: (km) => (km < 1 ? 'Under 1 km away' : Math.round(km) + ' km away'),
    directions: 'Directions',
    notAgain: 'Not this one',
  };

  // ── storage (this device; every read survives private mode and foreign values) ─────────────────────
  const ls = () => { try { return window.localStorage || null; } catch (e) { return null; } };
  function readJson(key, fallback) {
    try { const s = ls(); const raw = s && s.getItem(key); return raw ? JSON.parse(raw) : fallback; } catch (e) { return fallback; }
  }
  function writeJson(key, v) { try { const s = ls(); if (s) s.setItem(key, JSON.stringify(v)); } catch (e) { /* private mode */ } }
  function readPref() {
    const p = readJson(PREF_KEY, {}) || {};
    return { weekly: p.weekly !== false, soon: p.soon === true };   // weekly ON, soon OFF by default (founder)
  }
  let memo = null;
  function setPref(next) {
    const p = Object.assign(readPref(), next);
    const clean = { weekly: p.weekly !== false, soon: p.soon === true };
    writeJson(PREF_KEY, clean);
    memo = clean;
    window.dispatchEvent(new Event(EVENT));
    return clean;
  }
  function usePref() {
    const [p, setP] = useState(() => memo || (memo = readPref()));
    useEffect(() => {
      const sync = () => setP(memo || readPref());
      window.addEventListener(EVENT, sync);
      return () => window.removeEventListener(EVENT, sync);
    }, []);
    return p;
  }
  const seen = () => readJson(SEEN_KEY, {}) || {};
  function markSeen(patch) { writeJson(SEEN_KEY, Object.assign(seen(), patch)); }
  function gone() { const g = readJson(GONE_KEY, []); return Array.isArray(g) ? g.map(String) : []; }
  function markGone(id) { writeJson(GONE_KEY, gone().filter((x) => x !== String(id)).concat(String(id)).slice(-GONE_CAP)); }

  // ── time (Johannesburg) ─────────────────────
  /** Whole days since the epoch, Johannesburg time: a "today" that turns over at local midnight. */
  const dayKey = (ms) => Math.floor((ms + JHB) / DAY);
  /** The ISO week, Johannesburg time, e.g. "2026-W48": the weekly card's once-a-week. */
  function weekKey(ms) {
    const d = new Date(ms + JHB);
    const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
    const dow = t.getUTCDay() || 7;
    t.setUTCDate(t.getUTCDate() + 4 - dow);
    const y = t.getUTCFullYear();
    const wk = Math.ceil(((t - Date.UTC(y, 0, 1)) / DAY + 1) / 7);
    return y + '-W' + (wk < 10 ? '0' : '') + wk;
  }
  /** The end of this week (Sunday 24:00, Johannesburg), as an instant. */
  function weekEnd(ms) {
    const d = new Date(ms + JHB);
    const dow = d.getUTCDay() || 7;
    const midnight = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - JHB;
    return midnight + (8 - dow) * DAY;
  }
  const hhmm = (ms) => { const d = new Date(ms + JHB); const p = (n) => (n < 10 ? '0' : '') + n; return p(d.getUTCHours()) + ':' + p(d.getUTCMinutes()); };

  // ── choosing (pure; unit-tested in src/__tests__/frontend/connectQuiet.test.ts) ─────────────────────
  const LISTING = { event: 1, place: 1, contributor: 1 };
  const at = (s) => { const t = Date.parse(s || ''); return Number.isFinite(t) ? t : NaN; };
  const isNew = (i, now) => { const t = at(i.createdAt); return t <= now && now - t <= NEW_DAYS * DAY; };
  const startsIn = (i, from, to) => { const t = at(i.startsAt); return i.type === 'event' && t >= from && t <= to; };
  function fairFirst(list, day, turn) { return list.slice().sort((a, b) => turn(a.id, day) - turn(b.id, day))[0] || null; }

  /**
   * Explore's slot: one listing and why. New first (any kind), else a place or contributor's fair turn. This week's events
   * are left out of the turn: the This week view already lists every one of them right under the slot, so picking one
   * only repeated it (found in review, 2026-11-28).
   */
  function slotPick(items, now, turn) {
    const pool = (items || []).filter((i) => i && LISTING[i.type]);
    const day = dayKey(now);
    const fresh = pool.filter((i) => isNew(i, now));
    if (fresh.length) return { item: fairFirst(fresh, day, turn), why: 'new' };
    const rest = pool.filter((i) => i.type !== 'event');
    return rest.length ? { item: fairFirst(rest, day, turn), why: 'turn' } : null;
  }
  /** The weekly card's counts near `origin`: this week's events, and listings new in the last week. */
  function weekSummary(items, now, origin, km) {
    const n = { events: 0, contributors: 0, places: 0 };
    if (!origin || !km) return n;
    const end = weekEnd(now);
    (items || []).forEach((i) => {
      if (!i || !Number.isFinite(i.lat) || !Number.isFinite(i.lng) || km(i, origin) > NEAR_KM) return;
      if (startsIn(i, now, end)) n.events += 1;
      else if (i.type === 'contributor' && isNew(i, now)) n.contributors += 1;
      else if (i.type === 'place' && isNew(i, now)) n.places += 1;
    });
    return n;
  }
  /** Starting soon: the soonest reachable event 5 to 30 minutes away, or null. */
  function soonPick(items, now, origin, km, trusted, skip) {
    if (!origin || !km) return null;
    const out = (skip || []).map(String);
    const hits = (items || []).filter((i) => {
      if (!startsIn(i, now + SOON_FROM, now + SOON_TO)) return false;
      if (i.status && i.status !== 'published') return false;
      if (out.indexOf(String(i.id)) !== -1) return false;
      if (!Number.isFinite(i.lat) || !Number.isFinite(i.lng) || (trusted && !trusted(i))) return false;
      const minutes = (at(i.startsAt) - now) / MIN;
      return (km(i, origin) / TRAVEL_KMH) * 60 <= minutes;
    }).sort((a, b) => at(a.startsAt) - at(b.startsAt));
    if (!hits.length) return null;
    return { item: hits[0], km: km(hits[0], origin) };
  }

  // ── shared ─────────────────────
  const L = () => window.CCLocation || {};
  const kmFn = () => (L().haversineKm ? (a, b) => L().haversineKm(a, b) : null);
  const trustFn = () => (L().pinTrust ? (i) => L().pinTrust(i).level === 'ok' : null);
  const turnFn = () => (window.ConnectExplore && window.ConnectExplore.fairTurn) || ((id) => String(id).length);
  function nearestCity(p) {
    const cities = (window.ConnectChrome && window.ConnectChrome.CITIES) || [];
    let best = null; let bestD = 0.45 * 0.45;
    cities.forEach((c) => { const d = (c.lat - p.lat) * (c.lat - p.lat) + (c.lng - p.lng) * (c.lng - p.lng); if (d < bestD) { bestD = d; best = c; } });
    return best;
  }

  // ── Explore's slot ─────────────────────
  function ExploreSlot({ items, onOpen, metaLine }) {
    const now = Date.now();
    const [hidden, setHidden] = useState(() => seen().slotDay === dayKey(now));
    if (hidden) return null;
    const pick = slotPick(items, now, turnFn());
    if (!pick || !pick.item) return null;
    const it = pick.item;
    const label = pick.why === 'new' ? S.slotNew : S.slotTurn;
    return h('aside', { 'data-mv2': 'quiet', 'data-where': 'explore', 'data-why': pick.why, 'aria-label': label },
      h('button', { type: 'button', 'data-mv2': 'quiet-main', onClick: (e) => onOpen(it, e.currentTarget) },
        h('span', { 'data-mv2': 'quiet-label' }, I('Sparkles', 14), label),
        h('span', { 'data-mv2': 'quiet-title' }, it.title),
        metaLine ? h('span', { 'data-mv2': 'quiet-line' }, metaLine(it)) : null),
      h('button', {
        type: 'button', 'data-mv2': 'quiet-x', 'aria-label': S.hide,
        onClick: () => { markSeen({ slotDay: dayKey(Date.now()) }); setHidden(true); },
      }, I('X', 16)));
  }

  // ── the map's card (weekly, or starting soon) ─────────────────────
  /**
   * items: the listings (as Explore builds them); view(): { centre, user } from the map; busy: a sheet, the pin carousel,
   * the search or a dialog is up; go(page): navigation.
   */
  function MapCard({ items, view, busy, go }) {
    const pref = usePref();
    const [card, setCard] = useState(null);
    const lastTouch = useRef(0);
    const settledAt = useRef(Date.now());
    const itemsRef = useRef(items);
    itemsRef.current = items;
    const busyRef = useRef(busy);
    busyRef.current = busy;
    const cardRef = useRef(null);
    cardRef.current = card;

    useEffect(() => {
      const touch = () => { lastTouch.current = Date.now(); };
      const settle = () => { settledAt.current = Date.now(); };
      const move = () => { settledAt.current = Infinity; };
      window.addEventListener('pointerdown', touch, true);
      window.addEventListener('keydown', touch, true);
      // the map may be made after this card (map.jsx fires 'cc-map-ready' when it creates one)
      let map = null;
      const attach = () => {
        const m = window.__ccMap;
        if (!m || m === map || !m.on) return;
        if (map && map.off) { map.off('movestart', move); map.off('moveend', settle); }
        map = m;
        map.on('movestart', move);
        map.on('moveend', settle);
      };
      attach();
      window.addEventListener('cc-map-ready', attach);
      return () => {
        window.removeEventListener('pointerdown', touch, true);
        window.removeEventListener('keydown', touch, true);
        window.removeEventListener('cc-map-ready', attach);
        if (map && map.off) { map.off('movestart', move); map.off('moveend', settle); }
      };
    }, []);

    // decide once a second: cheap (a filter over at most a few hundred rows), and it stops when nothing could show
    useEffect(() => {
      if (!pref.weekly && !pref.soon) { setCard(null); return undefined; }
      const tick = () => {
        const now = Date.now();
        const cur = cardRef.current;
        if (busyRef.current) { if (cur) setCard(null); return; }
        if (cur && cur.kind === 'soon') {
          if (now >= at(cur.item.startsAt)) setCard(null);   // gone at the start
          return;
        }
        if (cur) return;
        if (now - lastTouch.current < QUIET_MS || now - settledAt.current < SETTLE_MS) return;
        const v = view ? view() : null;
        const km = kmFn();
        if (!v || !km) return;
        const list = itemsRef.current || [];
        if (pref.soon) {
          const city = v.centre ? nearestCity(v.centre) : null;
          const origin = v.user || (city ? { lat: city.lat, lng: city.lng } : null);
          const soon = soonPick(list, now, origin, km, trustFn(), gone());
          if (soon) { setCard({ kind: 'soon', item: soon.item, km: soon.km }); return; }
        }
        if (pref.weekly && seen().week !== weekKey(now)) {
          const origin = v.user || v.centre;
          const n = weekSummary(list, now, origin, km);
          if (n.events + n.contributors + n.places > 0) {
            markSeen({ week: weekKey(now) });   // shown counts as seen: at most once a week
            setCard({ kind: 'week', n, until: now + FOLD_MS });
          }
        }
      };
      const t = setInterval(tick, 1000);
      return () => clearInterval(t);
    }, [pref.weekly, pref.soon]);   // eslint-disable-line react-hooks/exhaustive-deps

    // the weekly card folds away by itself
    useEffect(() => {
      if (!card || card.kind !== 'week') return undefined;
      const t = setTimeout(() => setCard(null), Math.max(0, card.until - Date.now()));
      return () => clearTimeout(t);
    }, [card]);

    let body = null;
    if (card && card.kind === 'week') {
      body = h('aside', { 'data-mv2': 'quiet', 'data-where': 'map', 'data-kind': 'week', 'aria-label': S.weekTitle },
        h('span', { 'data-mv2': 'quiet-main' },
          h('span', { 'data-mv2': 'quiet-label' }, I('CalendarDays', 14), S.weekTitle),
          h('span', { 'data-mv2': 'quiet-foot' },
            h('span', { 'data-mv2': 'quiet-line' }, S.weekLine(card.n)),
            h('button', {
              type: 'button', 'data-mv2': 'quiet-act',
              onClick: () => {
                try { window.sessionStorage.setItem('cc_xs_view', 'week'); } catch (e) { /* private mode */ }
                setCard(null);
                go('explore');
              },
            }, S.see, I('ChevronRight', 14)))),
        h('button', { type: 'button', 'data-mv2': 'quiet-x', 'aria-label': S.close, onClick: () => setCard(null) }, I('X', 16)));
    } else if (card && card.kind === 'soon') {
      const it = card.item;
      const dir = L().directionsFor ? L().directionsFor(it) : { url: '' };
      body = h('aside', { 'data-mv2': 'quiet', 'data-where': 'map', 'data-kind': 'soon', 'aria-label': S.soonAt(hhmm(at(it.startsAt))) },
        h('span', { 'data-mv2': 'quiet-main' },
          h('span', { 'data-mv2': 'quiet-label' }, I('Clock', 14), S.soonAt(hhmm(at(it.startsAt)))),
          h('span', { 'data-mv2': 'quiet-title' }, it.title),
          h('span', { 'data-mv2': 'quiet-foot' },
            h('span', { 'data-mv2': 'quiet-line' }, S.away(card.km)),
            dir && dir.url ? h('a', { 'data-mv2': 'quiet-act', href: dir.url, target: '_blank', rel: 'noopener noreferrer' }, S.directions, I('ChevronRight', 14)) : null)),
        h('button', {
          type: 'button', 'data-mv2': 'quiet-x', 'aria-label': S.notAgain,
          onClick: () => { markGone(it.id); setCard(null); },
        }, I('X', 16)));
    }
    // one polite live region that is always there, so the card is read once when it arrives
    return h('div', { 'data-mv2': 'quiet-host', role: 'status', 'aria-live': 'polite' }, body);
  }

  window.ConnectQuiet = {
    ExploreSlot, MapCard, usePref, readPref, setPref,
    slotPick, weekSummary, soonPick, dayKey, weekKey, weekEnd, hhmm,
    NEAR_KM, SOON_FROM, SOON_TO, TRAVEL_KMH, FOLD_MS,
  };
})();
