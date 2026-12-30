// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor portal's rules, with no React and no words (portal.tsx draws them).
//  ------------------------------------------------------------------
//    · the five sections, and where every /dashboard/<tab> address leads (old addresses keep working)
//    · which buttons and social rows a Contributor chose to show (contributor_display, migration 225)
//    · events sorted into coming up, past and cancelled, and the month grid of the calendar
//    · which picture stands behind each section: always one of the Contributor's own
//    · the numbers: read from what the database counted, never made up. A number that nothing counts yet is null, and the
//      screen says so instead of showing a zero
//
//  Public surface: window.CCPortal. Unit-tested in portalLib.test.ts.
// ════════════════════════════════════════════════════════════════════
const SECTIONS = ['today', 'page', 'social', 'people', 'numbers'];
// Every address under /dashboard: the section it opens, and the pull-up over it (if any). The first seven of the lower block are
// the tabs of the dashboard before this one: links in e-mails, notifications and bookmarks still hold them.
const DESTINATIONS = {
  today: { section: 'today' }, page: { section: 'page' }, social: { section: 'social' }, people: { section: 'people' }, numbers: { section: 'numbers' },
  events: { section: 'page', pull: 'events' },
  news: { section: 'social' },
  suggestions: { section: 'today', pull: 'suggestions' },
  profile: { section: 'page' },
  messages: { section: 'people', pull: 'inbox' },
  tools: { section: 'numbers' },
  calendar: { section: 'today' },
  about: { section: 'page', pull: 'about' },
  accounts: { section: 'social', pull: 'accounts' },
  volunteers: { section: 'people', pull: 'volunteers' },
  team: { section: 'people', pull: 'team' },
  preferences: { section: 'page', pull: 'look' },
  automatic: { section: 'today', pull: 'automatic' },
  settings: { section: 'today', pull: 'gear' },
  'catch-us-here': { section: 'today', pull: 'popup' },
};
function resolve(tab) {
  const to = Object.prototype.hasOwnProperty.call(DESTINATIONS, tab) ? DESTINATIONS[tab] : null;
  return { section: to ? to.section : SECTIONS[0], pull: (to && to.pull) || null };
}

// ── what a Contributor shows (display_groups, display_options and contributor_display, migration 225) ──
//  `display` is the database's answer (display_for): { surface: { part: { show: [keys], most, chosen } } }. Which keys exist, their
//  order, the defaults and the limits all come from there. No answer (the change is not live yet) = everything shows, as before.
export interface Choice { show: string[]; most?: number | null; chosen?: boolean; titles?: Record<string, string> }
export type Choices = Record<string, Record<string, Choice>>;
type Asked = Choices | null | undefined;
const group = (display: Asked, surface: string, part: string) => {
  const g = display && display[surface] && display[surface][part];
  return g && Array.isArray(g.show) ? g : null;
};
function shows(display: Asked, surface: string, part: string, key: string) {
  const g = group(display, surface, part);
  return !g || g.show.indexOf(key) !== -1;
}
/** What a Contributor put in an order of their own, and what they call it: { keys, titles }. null when they never did, so the usual order stands. */
function chosenOrder(display: Asked, surface: string): { keys: string[]; titles: Record<string, string> } | null {
  const g = group(display, surface, 'section');
  return g && g.chosen ? { keys: g.show, titles: g.titles || {} } : null;
}
/** How one place (place_looks, migration 235) or one event (listing_details, 237) is set out itself. null in one of them: as its organisation's are. */
export interface SetOut { sections?: string[] | null; titles?: Record<string, string>; buttons?: string[] | null; rest?: string[] | null }
/** The choices with a listing's own on top of what its organisation chose for all of its kind. */
function withOwn(display: Asked, surface: string, own?: SetOut | null) {
  if (!own || !(own.sections || own.buttons || own.rest)) return display;
  const was: Record<string, Choice> = (display && display[surface]) || {};
  return { ...display, [surface]: {
    ...was,
    ...(own.sections ? { section: { ...was.section, show: own.sections, chosen: true, titles: own.titles || (was.section && was.section.titles) || {} } } : {}),
    ...(own.buttons ? { button: { ...was.button, show: own.buttons, chosen: true } } : {}),
    ...(own.rest ? { rest: { ...was.rest, show: own.rest, chosen: true } } : {}),
  } };
}
/**
 * What an event says about itself always shows: only where it stands is a choice. An order from before that was one has them on top, so what
 * people need to know is never under a row of videos (founder, 2026-12-29).
 */
const ALWAYS: Record<string, string[]> = { event: ['details', 'updates'] };
const always = (surface: string) => ALWAYS[surface] || [];
const withAlways = (surface: string, keys: string[]) => always(surface).filter((k) => keys.indexOf(k) === -1).concat(keys);
/** Everything an event's pull-up is made of, in order: what was chosen, or all there is with no choice to go by. `waiting`: only what is its own until that is read. */
const ROWS = ['gallery', 'events', 'posts', 'socials'];
const eventParts = (display: Asked, waiting?: boolean) => withAlways('event', waiting ? ROWS.slice(0, 1) : (group(display, 'event', 'section') || { show: ROWS }).show);
const showsButton = (display: Asked, button: string) => shows(display, 'profile', 'button', button);
/** What to draw of `available` (keys with something behind them): the chosen ones, in the chosen order, up to the limit. */
function pick(display: Asked, surface: string, part: string, available: string[]) {
  const g = group(display, surface, part);
  if (!g) return available;
  const list = g.show.filter((k) => available.indexOf(k) !== -1);
  return g.most ? list.slice(0, g.most) : list;
}
/**
 * The buttons of a listing: `first`, the main ones, stand beside Connect; `rest` follow after them (under More on a full page). The Contributor's
 * choice decides, up to the database's limit; with no answer to go by (the read failed, or nobody runs the listing) the first UNSET_MOST there are.
 * Once they put the rest in an order of their own (migration 237), one that is not in it does not show.
 */
const UNSET_MOST = 2;
function buttons(display: Asked, surface: string, available: string[]) {
  const main = group(display, surface, 'button');
  const own = group(display, surface, 'rest');
  const on = own && own.chosen ? own.show.filter((k) => available.indexOf(k) !== -1) : available;
  const first = main ? pick(display, surface, 'button', main.chosen ? available : available.filter((k) => on.indexOf(k) !== -1)) : on.slice(0, UNSET_MOST);
  return { first, rest: on.filter((k) => first.indexOf(k) === -1) };
}
/** The connected accounts to draw on a surface: { platform: account } with only the picked platforms. */
function shownSocials(social, display: Asked, surface: string) {
  if (!social || typeof social !== 'object') return null;
  const out = {};
  pick(display, surface, 'social', Object.keys(social).filter((k) => social[k])).forEach((k) => { out[k] = social[k]; });
  return out;
}
/** Add or take away one choice. With a limit, a choice over it is refused (the list comes back as it was). */
function toggled(list, value, limit?: any) {
  const now = Array.isArray(list) ? list : [];
  if (now.indexOf(value) !== -1) return now.filter((v) => v !== value);
  return limit && now.length >= limit ? now : now.concat(value);
}
/** The three tables as the portal edits them: [{ surface, part, most, chosen, options: [keys in order], show: [keys] }]. */
function displayGroups(groups, options, choices) {
  return (groups || []).map((g) => {
    const same = (r) => r.surface === g.surface && r.part === g.part;
    const all = (options || []).filter(same).sort((a, b) => a.sort - b.sort || String(a.key).localeCompare(String(b.key)));
    const own = (choices || []).find(same);
    const usual = all.filter((o) => o.is_default).map((o) => o.key);
    return {
      surface: g.surface, part: g.part, most: g.most || null, chosen: !!own, titles: (own && own.titles) || {}, options: all.map((o) => o.key),
      show: own ? own.keys : (g.most ? usual.slice(0, g.most) : usual),
    };
  });
}
/** The same list in the shape of `display`. */
function displayOf(list) {
  const out = {};
  list.forEach((g) => { (out[g.surface] = out[g.surface] || {})[g.part] = { show: g.show, most: g.most, chosen: g.chosen, titles: g.titles }; });
  return out;
}

// ── events ────────────────────────────────────────────────────────
const at = (e) => Date.parse((e && (e.startsAt || e.date)) || '') || 0;
const isPast = (e, now) => !!(window.DATA && window.DATA.isPastEvent && window.DATA.isPastEvent(e, now));
/** 'cancelled' | 'live' | 'past' | 'upcoming' */
function eventState(e, now: number) {
  if (e.status === 'cancelled') return 'cancelled';
  if (isPast(e, now)) return 'past';
  return e.isLive ? 'live' : 'upcoming';
}
function splitEvents(events, now: number) {
  const out = { upcoming: [], past: [], cancelled: [] };
  (events || []).forEach((e) => {
    const state = eventState(e, now);
    out[state === 'live' ? 'upcoming' : state].push(e);
  });
  out.upcoming.sort((a, b) => at(a) - at(b));
  out.past.sort((a, b) => at(b) - at(a));
  out.cancelled.sort((a, b) => at(b) - at(a));
  return out;
}

// ── the calendar ──────────────────────────────────────────────────
const pad = (n: number) => String(n).padStart(2, '0');
const monthKey = (dayKey) => String(dayKey).slice(0, 7);
function shiftMonth(key: string, by) {
  const total = Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7)) - 1 + by;
  return Math.floor(total / 12) + '-' + pad((total % 12) + 1);
}
/** The month as whole weeks from Monday: [{ key, day }], with { key: '', day: 0 } for the blanks round it. */
function monthCells(key: string) {
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7)) - 1;
  const lead = (new Date(Date.UTC(y, m, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  const cells = [];
  for (let i = 0; i < lead; i++) cells.push({ key: '', day: 0 });
  for (let d = 1; d <= count; d++) cells.push({ key: key + '-' + pad(d), day: d });
  while (cells.length % 7) cells.push({ key: '', day: 0 });
  return cells;
}
/** How many different events the days of this month hold. */
function eventsInMonth(byDay, key: string) {
  const seen = new Set();
  byDay.forEach((list, day) => { if (monthKey(day) === key) list.forEach((e) => seen.add(e.id)); });
  return seen.size;
}

// ── the picture behind each section ───────────────────────────────
/**
 * One picture for each section, from the Contributor's own: the cover, an event's, a place's, a post's, the gallery. Each section
 * takes the first picture of its own kind that no earlier section has; with too few pictures they share the cover, and with none
 * at all SmartImage paints the category's colour.
 */
function backdrops({ contributor, events, places, posts }: { contributor: any; events: any; places: any; posts: any }) {
  const url = (v) => (typeof v === 'string' ? v : (v && v.url) || '');
  const c = contributor || {};
  const covers = (c.coverPhotos || []).map(url).concat(url(c.coverPhoto)).filter(Boolean);
  const gallery = (c.gallery || []).map(url).filter(Boolean);
  const evs = (events || []).map((e) => url(e.coverPhoto)).filter(Boolean);
  const pls = (places || []).map((p) => url(p.coverPhoto)).filter(Boolean);
  const news = (posts || []).map((p) => url(p.image) || url((p.media || [])[0])).filter(Boolean);
  const own = {
    today: covers.concat(evs, gallery), page: pls.concat(covers, gallery), social: news.concat(gallery, evs),
    people: evs.concat(gallery, covers), numbers: gallery.concat(evs, pls),
  };
  const used = new Set();
  return SECTIONS.map((id) => {
    const src = own[id].find((u) => !used.has(u)) || covers[0] || own[id][0] || '';
    used.add(src);
    return { id, src };
  });
}

// ── the numbers ───────────────────────────────────────────────────
const PERIODS = [7, 30, 90];
const SPLITS = ['all', 'event', 'place', 'contributor', 'social'];
// Counted by the daily job (contributor_analytics, migrations 110 and 116), and by taps (listing_taps, migrations 225 and 226).
const DAILY = {
  event: ['rsvps', 'cancellations', 'joins', 'convinces', 'comments', 'shares', 'broadcasts', 'reports'],
  place: ['follows', 'shares', 'broadcasts', 'reports'],
  contributor: ['follows', 'shares', 'reports'],
};
const TAPS = {
  event: ['open', 'updates', 'directions', 'website'],
  place: ['open', 'directions', 'website'],
  contributor: ['open', 'website', 'email'],
};
const sum = (list) => list.reduce((n, v) => n + v, 0);

/**
 * The rows of one split: [{ id, metric, value }] with the biggest first and the ones nothing counts yet (value null) last.
 *   daily  { event: { totals }, place: { totals }, contributor: { totals } }  a missing one is a read that failed: its rows are null
 *   taps   [{ entity_type, kind, taps }] or null when the counter is not live yet
 *   events the Contributor's events, for "considering now"
 */
function rowsFor(split: string, { daily, taps, events }) {
  const kinds = split === 'all' ? ['event', 'place', 'contributor'] : (DAILY[split] ? [split] : []);
  const values = new Map();
  const add = (metric: string, value: number) => {
    const had = values.get(metric);
    values.set(metric, value === null ? (had === undefined ? null : had) : (had || 0) + value);
  };
  kinds.forEach((kind) => {
    const totals = daily && daily[kind] ? daily[kind].totals || {} : null;
    DAILY[kind].forEach((metric) => add(metric, totals ? Number(totals[metric]) || 0 : null));
    TAPS[kind].forEach((metric) => add(metric, taps ? sum(taps.filter((t) => t.entity_type === kind && t.kind === metric).map((t) => t.taps)) : null));
    if (kind === 'event') {
      const live = (events || []).filter((e) => (e.status || 'published') === 'published').map((e) => e.considerCount);
      add('considering', live.every((n) => Number.isFinite(n)) ? sum(live) : null);
    }
  });
  const rows = [];
  values.forEach((value, metric) => rows.push({ id: metric, metric, value }));
  return rows.sort((a, b) => Number(a.value === null) - Number(b.value === null) || b.value - a.value);
}
/** Social taps by platform, biggest first; null while the counter is not live. */
function socialRows(taps) {
  if (!taps) return null;
  const by = new Map();
  taps.filter((t) => t.kind === 'social' && t.platform).forEach((t) => by.set(t.platform, (by.get(t.platform) || 0) + t.taps));
  return [...by.entries()].map(([platform, value]) => ({ id: platform, platform, value })).sort((a, b) => b.value - a.value);
}
/** A period of days cut into at most `max` equal bars, oldest first: [{ from, to, value }]. Days with no row count 0. */
function bars(series, period: number, now: number, max: number) {
  const DAY = 86400000;
  const n = Math.min(max, period);
  const size = Math.ceil(period / n);
  const dayOf = (t: number) => new Date(t).toISOString().slice(0, 10);
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const from = dayOf(now - ((i + 1) * size - 1) * DAY);
    const to = dayOf(now - i * size * DAY);
    out.push({ from, to, value: sum((series || []).filter((r) => r.date >= from && r.date <= to).map((r) => r.value)) });
  }
  return out;
}

/** Every tap row of one Contributor (or one listing) since a day, in pages; null when the counter is not live yet. */
const PAGE = 1000;
async function readTaps(sb, contributorId, sinceDay: string, entityId) {
  if (!sb) return null;
  const out = [];
  for (let page = 0; page < 10; page++) {
    let q = sb.from('listing_taps').select('entity_type,entity_id,kind,platform,day,taps').eq('contributor_id', contributorId).gte('day', sinceDay);
    if (entityId) q = q.eq('entity_id', entityId);
    const { data, error } = await q.order('day', { ascending: true }).range(page * PAGE, (page + 1) * PAGE - 1);
    if (error) return null;
    out.push(...(data || []));
    if (!data || data.length < PAGE) break;
  }
  return out;
}
const sinceDay = (period, now: number) => new Date(now - period * 86400000).toISOString().slice(0, 10);

/**
 * How a sign-in at Facebook or TikTok went (?social=…, lib/social/metaFlow.ts and tiktokFlow.ts): read as the app opens and taken out of the
 * address bar, so a refresh or a shared link never repeats it. connected-accounts.tsx, which says it, takes it from here once.
 */
const SOCIAL_RETURN = /^(pick|none|cancelled|error|tiktok(-(scopes|cancelled|error))?)$/;
let socialReturn: string | null = null;
try {
  const q = new URLSearchParams(window.location.search);
  const social = q.get('social') || '';
  if (SOCIAL_RETURN.test(social)) {
    socialReturn = social;
    q.delete('social');
    const rest = q.toString();
    window.history.replaceState(window.history.state, '', window.location.pathname + (rest ? '?' + rest : '') + window.location.hash);
  }
} catch (e) { /* no history API: the note just stays in the address */ }
function takeSocialReturn(): string | null { const said = socialReturn; socialReturn = null; return said; }

export const CCPortal = {
  takeSocialReturn,
  SECTIONS, DESTINATIONS, resolve, shows, chosenOrder, withOwn, always, withAlways, eventParts, showsButton, pick, buttons, shownSocials, toggled, displayGroups, displayOf,
  eventState, splitEvents, monthKey, shiftMonth, monthCells, eventsInMonth, backdrops,
  PERIODS, SPLITS, rowsFor, socialRows, bars, readTaps, sinceDay,
};
window.CCPortal = CCPortal;
