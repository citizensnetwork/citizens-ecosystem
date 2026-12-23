// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — "Catch us here", the data side (migration 225, founder 2026-12-23): a food truck, a coffee stand or a market
//  stall shows where it is right now, unscheduled, until it is switched off, its time is up, or people say it has left.
//  ------------------------------------------------------------------
//  No React, so a test can feed it a stand-in for the Supabase client. Row-level security is the wall: anyone reads a spot that is
//  running and not hidden; its Contributor and their team also read a hidden one. Four database functions change it and each checks
//  who is asking: start_pop_up, end_pop_up, confirm_pop_up, report_pop_up. Before migration 225 is applied the table is missing:
//  the live list stays empty, nothing shows on the map, and the switch says it opens later.
//
//  The spot is what the Contributor chose on the map. The app never follows a phone: nothing is sent until they press the button.
//
//  Public surface: window.CCPopUps = { MAX_HOURS, DEFAULT_HOURS, SPOT_MAX, live, forContributor, withSpot, marker, clock, choices,
//    endFrom, listLive, readMine, start, end, confirm, report, refresh, current, onChange, missingTable }.
// ════════════════════════════════════════════════════════════════════
(function () {
  const TABLE = 'contributor_pop_ups';
  const COLS = 'id,contributor_id,spot,latitude,longitude,started_at,moved_at,ends_at';
  const OWN_COLS = COLS + ',asked_at,hidden_at';
  const MAX_HOURS = 12;        // the database check on the window
  const DEFAULT_HOURS = 4;
  const CHOICE_HOURS = [2, DEFAULT_HOURS, 6, 8];
  const SPOT_MAX = 120;        // the database check on the words
  const LIST_CAP = 500;
  const HOUR = 3600000;
  const HALF_HOUR = HOUR / 2;

  const num = (v) => (typeof v === 'number' ? v : Number(v));
  const fromRow = (r) => ({
    id: r.id, contributorId: r.contributor_id, spot: r.spot || '', lat: num(r.latitude), lng: num(r.longitude),
    startedAt: r.started_at, movedAt: r.moved_at, endsAt: r.ends_at, asked: !!r.asked_at, hidden: !!r.hidden_at,
  });
  const usable = (p) => !!(p && p.id && p.contributorId && Number.isFinite(p.lat) && Number.isFinite(p.lng));

  /** PostgREST / Postgres say the table or function is not there (yet): the migration is not applied. */
  function missingTable(error) {
    const code = error && error.code;
    return code === '42P01' || code === 'PGRST205' || code === 'PGRST202' || code === '42883';
  }

  /** The ones still running at this moment. */
  function live(list, now) {
    const t = typeof now === 'number' ? now : Date.now();
    return (Array.isArray(list) ? list : []).filter((p) => usable(p) && !p.hidden && Date.parse(p.endsAt) > t);
  }
  const forContributor = (list, id, now) => live(list, now).find((p) => p.contributorId === id) || null;

  /** The Contributor as they are right now: standing at their pop-up's spot, so directions and distance lead there. */
  function withSpot(contributor, popUp) {
    if (!contributor || !popUp) return contributor;
    return Object.assign({}, contributor, { lat: popUp.lat, lng: popUp.lng, noFixedLocation: false, location: popUp.spot || contributor.location, address: '', popUp });
  }

  /** The map's marker for one running pop-up. The id is the Contributor's, so a tap opens them. */
  function marker(contributor, popUp) {
    return {
      id: contributor.id, type: 'contributor', title: contributor.name, category: contributor.category, kind: contributor.kind,
      profilePhoto: contributor.profilePhoto || '', coverPhoto: contributor.coverPhoto || '', lat: popUp.lat, lng: popUp.lng,
      ownerId: contributor.id, ownerName: '', createdAt: contributor.createdAt, location: popUp.spot, popUp,
    };
  }

  /** "3:00 PM", South African time. */
  let clockFormat = null;
  function clock(time) {
    const t = typeof time === 'number' ? time : Date.parse(time || '');
    if (!Number.isFinite(t)) return '';
    if (!clockFormat) {
      const zone = window.MapV2Time ? window.MapV2Time.TZ : undefined;
      clockFormat = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', minute: '2-digit', hour12: true });
    }
    return clockFormat.format(new Date(t)).replace(/\u202f/g, ' ');
  }
  /** Finishing times to offer, on the half hour: [{ at, isDefault }]. */
  function choices(now) {
    return CHOICE_HOURS.map((hours) => ({ at: Math.floor((now + hours * HOUR) / HALF_HOUR) * HALF_HOUR, isDefault: hours === DEFAULT_HOURS }));
  }
  /** A typed "18:30" as the next moment the clock says that; null when it is empty or more than MAX_HOURS away. */
  function endFrom(text, now) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || ''));
    if (!m) return null;
    const d = new Date(now);
    d.setHours(Number(m[1]), Number(m[2]), 0, 0);
    let at = d.getTime();
    if (at <= now) at += 24 * HOUR;
    return at - now <= MAX_HOURS * HOUR ? at : null;
  }

  async function listLive(sb) {
    const { data, error } = await sb.from(TABLE).select(COLS).is('ended_at', null).is('hidden_at', null)
      .gt('ends_at', new Date().toISOString()).order('moved_at', { ascending: false }).limit(LIST_CAP);
    if (error) throw error;
    return (data || []).map(fromRow).filter(usable);
  }
  /** The Contributor's own running one, hidden or not: { status: 'ok' | 'missing', popUp }. Throws on any other failure. */
  async function readMine(sb, contributorId) {
    const { data, error } = await sb.from(TABLE).select(OWN_COLS).eq('contributor_id', contributorId).is('ended_at', null)
      .gt('ends_at', new Date().toISOString()).limit(1);
    if (error) {
      if (missingTable(error)) return { status: 'missing', popUp: null };
      throw error;
    }
    return { status: 'ok', popUp: data && data[0] ? fromRow(data[0]) : null };
  }

  /** Every change answers { ok, reason, hidden }; `reason` is a key of the strings' popUp.reasons. */
  async function call(sb, fn, args) {
    try {
      const { data, error } = await sb.rpc(fn, args);
      if (error) return { ok: false, reason: missingTable(error) ? 'soon' : 'other' };
      return data && data.success ? { ok: true, hidden: !!data.hidden } : { ok: false, reason: (data && data.reason) || 'other' };
    } catch (e) { return { ok: false, reason: 'other' }; }
  }
  const start = (sb, contributorId, f) => call(sb, 'start_pop_up', {
    _contributor: contributorId, _spot: String(f.spot || '').trim().slice(0, SPOT_MAX), _lat: f.lat, _lng: f.lng, _ends_at: new Date(f.endsAt).toISOString(),
  });
  const end = (sb, id) => call(sb, 'end_pop_up', { _id: id });
  const confirm = (sb, id) => call(sb, 'confirm_pop_up', { _id: id });
  const report = (sb, id) => call(sb, 'report_pop_up', { _id: id });

  // ── the live list the whole app reads (map, Explore, pull-up, profile) ──
  let list = [];
  const listeners = new Set();
  const current = () => list;
  function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
  function put(next) { list = next; listeners.forEach((fn) => { try { fn(); } catch (e) { /* one listener never stops another */ } }); }
  async function refresh(sb) {
    if (!sb) { if (list.length) put([]); return list; }
    try { put(await listLive(sb)); } catch (e) { if (list.length && missingTable(e)) put([]); /* a failed read keeps the last list; times still run out */ }
    return list;
  }

  window.CCPopUps = {
    MAX_HOURS, DEFAULT_HOURS, SPOT_MAX, live, forContributor, withSpot, marker, clock, choices, endFrom,
    listLive, readMine, start, end, confirm, report, refresh, current, onChange, missingTable,
  };
})();
