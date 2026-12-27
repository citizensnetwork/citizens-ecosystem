// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — "Let's…" gatherings (issue #313, stages 1 and 2)
//  ------------------------------------------------------------------
//  Eight starters. Each one presets an existing event category and marks
//  the row lets_starter. A citizen may create 4 of those per rolling
//  window (migration 202). Ordinary community events keep their own cap
//  (migration 037, default 1 per 30 days) and Let's rows are not counted
//  in it. The weekly rooms are lets-room.tsx (migration 231). Labels are
//  data, the same way category names are data.
//
//  communityInsertBlocked and letsUpdateBlocked mirror
//  events_enforce_community_rate_limit after migration 202.
//  recentNonLets is ordinary community events in the window.
//  recentLets is Let's rows in the window. A non-admin cannot change
//  the marker or the category of a Let's row.
// ════════════════════════════════════════════════════════════════════
const STARTERS = [
  { id: 'evangelise', label: "Let's Evangelise", category: 'outreach-missions', icon: 'Megaphone' },
  { id: 'run', label: "Let's Run", category: 'sport-recreation', icon: 'Footprints' },
  { id: 'pray', label: "Let's Pray", category: 'worship-prayer', icon: 'HeartHandshake' },
  { id: 'worship', label: "Let's Worship", category: 'worship-prayer', icon: 'Music' },
  { id: 'social', label: "Let's Social", category: 'social-gatherings', icon: 'Users' },
  { id: 'clean-up', label: "Let's Clean-Up", category: 'community-upliftment', icon: 'Sparkles' },
  { id: 'coffee', label: "Let's Coffee", category: 'social-gatherings', icon: 'Coffee' },
  { id: 'flashmob', label: "Let's FlashMob", category: 'arts-culture', icon: 'Flame' },
];

/** Icons an activity can have. Named here so the build ships them (scripts/frontend-vendor.js); the activities themselves are rows. */
const ICONS = ['PartyPopper', 'HeartHandshake', 'Users', 'Soup', 'Footprints', 'Megaphone', 'Coffee', 'HandHeart', 'Music', 'Flame', 'Sparkles', 'House', 'Mail', 'Hammer', 'BookOpen', 'Bike'];

/** Activities the database told us about (lets_activities, migration 231), by slug: they start a gathering as the eight do. */
const learned = new Map<string, { id: string; label: string; category: string; icon: string }>();
function learn(rows: { slug: string; words: string; category: string; icon: string }[]) {
  rows.forEach((a) => { if (!STARTERS.some((s) => s.id === a.slug)) learned.set(a.slug, { id: a.slug, label: "Let's " + a.words, category: a.category, icon: a.icon }); });
}
/** The Let's a gathering belongs to: any activity's slug. The database only keeps ones that exist (events_lets_starter_known). */
const markOf = (v: unknown): string => (typeof v === 'string' && v.length <= 60 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(v) ? v : '');

function starterById(id) {
  if (typeof id !== 'string' || !id) return null;
  if (learned.has(id)) return learned.get(id);
  for (let i = 0; i < STARTERS.length; i++) {
    if (STARTERS[i].id === id) return STARTERS[i];
  }
  return null;
}

const LETS_CAP = 4;

/**
 * True when this insert must be refused.
 * A citizen with a starter is refused once recentLets is at 4.
 * A citizen without one is refused once recentNonLets is at the ordinary cap (default 1).
 * Contributors and admins are never refused. A marker is any activity's slug (migration 231).
 */
function communityInsertBlocked(input) {
  const row = input || {};
  if (row.role !== 'citizen') return false;
  if (markOf(row.letsStarter)) {
    const letsLimit = Number.isFinite(row.letsLimit) && row.letsLimit >= 1 ? row.letsLimit : LETS_CAP;
    const recentLets = Number.isFinite(row.recentLets) && row.recentLets > 0 ? row.recentLets : 0;
    return recentLets >= letsLimit;
  }
  const limit = Number.isFinite(row.limit) && row.limit >= 1 ? row.limit : 1;
  const recent = Number.isFinite(row.recentNonLets) && row.recentNonLets > 0 ? row.recentNonLets : 0;
  return recent >= limit;
}

/**
 * True when a non-admin update must be refused. The marker cannot change.
 * On a Let's row the category cannot change either. Title and description are not looked at.
 */
function letsUpdateBlocked(input) {
  const row = input || {};
  if (row.actor === 'admin' || row.actor === 'service_role') return false;
  const nextMarker = Object.prototype.hasOwnProperty.call(row, 'nextLetsStarter') ? row.nextLetsStarter : row.letsStarter;
  if ((nextMarker || '') !== (row.letsStarter || '')) return true;
  if (markOf(row.letsStarter) && row.nextCategory != null && row.nextCategory !== row.category) return true;
  return false;
}

function upcomingLets(events, now?: any) {
  const data = window.DATA || ({} as typeof window.DATA);
  const listed = data.publicRows ? data.publicRows(events) : (events || []).filter(Boolean);
  const past = data.isPastEvent || function () { return false; };
  const when = now == null ? Date.now() : now;
  const out = [];
  for (let i = 0; i < listed.length; i++) {
    const e = listed[i];
    if (e && markOf(e.letsStarter) && !past(e, when)) out.push(e);
  }
  return out;
}

function fromApiRow(r) {
  if (!r || !markOf(r.lets_starter)) return null;
  const start = r.date ? new Date(r.date) : null;
  const valid = start && !isNaN(start.getTime());
  return {
    id: r.id,
    title: r.title || 'Untitled event',
    category: r.category || '',
    letsStarter: r.lets_starter,
    location: r.location || '',
    startsAt: valid ? start.toISOString() : '',
    endsAt: r.end_time || '',
    date: valid ? start.toISOString().slice(0, 10) : '',
    status: 'published',
    visibility: 'public',
    coverPhoto: r.image_url || '',
    lat: typeof r.latitude === 'number' ? r.latitude : null,
    lng: typeof r.longitude === 'number' ? r.longitude : null,
    seriesId: seriesOf(r),
    weekly: !!seriesOf(r) && r.recurring_pattern.frequency === 'weekly',
    contributorId: r.contributor_id || '',
    community: r.community_contributor === true,
  };
}
/** The dates of one gathering made together carry the same id (events.recurring_pattern, migration 098). */
const seriesOf = (r): string => (r.is_recurring && r.recurring_pattern && typeof r.recurring_pattern.series === 'string' ? r.recurring_pattern.series : '');
/** One row for all the dates of a gathering: its next one. `rows` come soonest first. */
function oncePerSeries<T extends { seriesId?: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((e) => {
    if (!e.seriesId) return true;
    if (seen.has(e.seriesId)) return false;
    seen.add(e.seriesId);
    return true;
  });
}

function bySoonest(a, b) {
  const ta = Date.parse((a && (a.startsAt || a.date)) || '') || 0;
  const tb = Date.parse((b && (b.startsAt || b.date)) || '') || 0;
  if (ta !== tb) return ta - tb;
  return String((a && a.title) || '').localeCompare(String((b && b.title) || ''));
}

/** Remote rows (the lets=1 feed) win on id. Local rows the feed has not returned yet stay. */
function mergeActivities(local, remote) {
  const map = new Map();
  (local || []).forEach((e) => { if (e && e.id) map.set(e.id, e); });
  (remote || []).forEach((e) => { if (e && e.id) map.set(e.id, e); });
  return Array.from(map.values()).sort(bySoonest);
}

function letsFeedPath(now?: any) {
  const data = window.DATA;
  const base = data && data.eventsFeedPath ? data.eventsFeedPath(now) : '/api/v1/events?limit=100';
  if (base.indexOf('lets=1') !== -1) return base;
  return base + (base.indexOf('?') === -1 ? '?' : '&') + 'lets=1';
}

// ── Do's sentence: "Let's pray / this Saturday / in Hatfield" (lets.tsx) ──────────────
//  Every choice is something the new gathering really starts from: a day of the calendar, or an area Connect lists.

export interface WhenChoice { id: string; date: string; every: '' | 'week' }
export interface Area { id: string; name: string; parent_id: string | null; level: string; centroid_lat: number | null; centroid_lng: number | null }
export interface Spot { lat: number; lng: number }
export interface WhereChoice { id: string; area: Area | null }

/** Days that have a name of their own, always on the same date. Offered while they are at most two weeks away. */
const NAMED_DAYS = [
  { id: 'christmasEve', month: 12, day: 24 }, { id: 'christmas', month: 12, day: 25 },
  { id: 'newYearsEve', month: 12, day: 31 }, { id: 'newYear', month: 1, day: 1 },
];
const NAMED_WITHIN = 14;
const SATURDAY = 6;
const dayKey = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
const daysOn = (from: Date, n: number) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + n);

/** On a Saturday the day offered is the next one ('nextSaturday'): today may be over. A weekly one has no day yet: it is asked next. */
function whenChoices(now: Date): WhenChoice[] {
  const wait = (SATURDAY - now.getDay() + 7) % 7;
  const out: WhenChoice[] = [
    { id: wait ? 'saturday' : 'nextSaturday', date: dayKey(daysOn(now, wait || 7)), every: '' },
  ];
  if (wait !== 1) out.push({ id: 'tomorrow', date: dayKey(daysOn(now, 1)), every: '' });   // on a Friday tomorrow is this Saturday
  for (let n = 2; n <= NAMED_WITHIN; n++) {
    const d = daysOn(now, n);
    const named = NAMED_DAYS.find((x) => x.month === d.getMonth() + 1 && x.day === d.getDate());
    if (named) out.push({ id: named.id, date: dayKey(d), every: '' });
  }
  return out.concat({ id: 'weekly', date: '', every: 'week' });
}

const PHRASES = ['church', 'park', 'home'];
const centreOf = (a: Area): Spot | null => (typeof a.centroid_lat === 'number' && typeof a.centroid_lng === 'number' ? { lat: a.centroid_lat, lng: a.centroid_lng } : null);
/** The suburb a person stands in, as near as its middle can tell; null when nothing is close. */
function areaAt(areas: Area[], here: Spot | null, within: number): Area | null {
  const km = window.CCLocation && window.CCLocation.haversineKm;
  if (!here || !km) return null;
  let best: Area | null = null;
  let least = within;
  areas.forEach((a) => {
    const c = centreOf(a);
    const far = c ? km(here, c) : Infinity;
    if (far <= least) { best = a; least = far; }
  });
  return best;
}
/** First the area they are in (or the city the map last showed), then the drawing's three, then the city and its other suburbs. */
function whereChoices(city: Area | null, suburbs: Area[], near: Area | null): WhereChoice[] {
  const of = (a: Area): WhereChoice => ({ id: a.id, area: a });
  const first = near || city;
  const rest = (near && city ? [city] : []).concat(suburbs.filter((a) => a !== near));
  return (first ? [of(first)] : []).concat(PHRASES.map((id) => ({ id, area: null })), rest.map(of));
}

/** What the new event starts from (openCreate's preset): the sentence is its name, and an area is where its pin starts, still to be put right. */
function presetOf(starterId: string, title: string, when: WhenChoice, where: WhereChoice) {
  const at = where.area ? centreOf(where.area) : null;
  return Object.assign({ letsStarter: starterId, title, date: when.date, every: when.every }, at ? { near: at } : null);
}

// ── A need: how many people it takes decides which goal it is (WORLD configuration ideas.tiers) ──
export interface Tier { id: string; label: string; min: number; max: number; fixed?: boolean }
const tierFor = (tiers: Tier[], people: number): Tier | null => (Number.isInteger(people) && tiers.find((t) => people >= t.min && people <= t.max)) || null;
/** The numbers a goal can be, joined where they meet: [[1, 1000], [5000, 5000], [10000, 10000]]. */
function goalRanges(tiers: Tier[]): [number, number][] {
  const out: [number, number][] = [];
  tiers.slice().sort((a, b) => a.min - b.min).forEach((t) => {
    const last = out[out.length - 1];
    if (last && t.min <= last[1] + 1) last[1] = Math.max(last[1], t.max); else out.push([t.min, t.max]);
  });
  return out;
}

export const LETS = {
  STARTERS: STARTERS,
  ICONS, learn, markOf,
  starterById: starterById,
  LETS_CAP: LETS_CAP,
  communityInsertBlocked: communityInsertBlocked,
  letsUpdateBlocked: letsUpdateBlocked,
  upcomingLets: upcomingLets,
  fromApiRow: fromApiRow,
  mergeActivities: mergeActivities,
  letsFeedPath: letsFeedPath,
  oncePerSeries, whenChoices, whereChoices, areaAt, presetOf, tierFor, goalRanges,
};
window.LETS = LETS;
