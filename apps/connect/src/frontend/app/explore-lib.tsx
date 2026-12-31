// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Explore, the part that decides what is shown (founder's drawing, approved 2026-12-26)
//  ------------------------------------------------------------------
//  Every section, bubble, filter and day in Explore and its pull-up is worked out here, from listings the app already holds.
//  A section with nothing in it is not drawn: nothing is hard coded, and nothing is shown that is not listed.
//
//    rowsOf        every event, place, Contributor and running "Catch us here", in one shape
//    stat          the one short, true line about a listing: open until, on today, or when
//    ROOMS         "What do you need?": six rooms, each with its own reasons; a reason is a test on real fields
//    KINDS         the pull-up's kinds (Now, Eat, Worship…)
//    businesses, artists, fresh, meetsAgain, learning, sites: the page's own sections
//    lookOuts      what somebody asked Explore to look out for, kept on their own device
//
//  No React, so exploreLib.test.ts feeds it plain rows. Drawn by explore-kit, explore-sheets, connect-explore and explore-near.
// ════════════════════════════════════════════════════════════════════

export type Kind = 'event' | 'place' | 'contributor';
export interface Point { lat: number; lng: number }
type Ring = import('./moments-lib').Ring;
type Focus = import('./look').Focus;
interface Listed { words?: import('./tags-lib').Words | null; moment?: Ring; kind?: string | null; id: string; category?: string; status?: string; visibility?: string; coverPhoto?: string; gallery?: string[]; website?: string; createdAt?: string; lat?: number | null; lng?: number | null; organizerId?: string | null; organizerName?: string; volunteeringEnabled?: boolean; description?: string }
export interface EventIn extends Listed { coHostIds?: string[]; title?: string; startsAt?: string; endsAt?: string; location?: string; seriesId?: string; placeId?: string }
/** How something looks (look.tsx): an organisation's page, or a place's own. */
interface Looked { pageColour?: string; pagePlain?: boolean; coverFocus?: Focus | null }
export interface PlaceIn extends Listed, Looked { name?: string; address?: string; openHours?: string; closedOn?: string[]; logo?: string }
export interface PersonIn extends Listed, Looked { name?: string; kind?: string | null; profilePhoto?: string; location?: string; noFixedLocation?: boolean; openToCollaborate?: boolean; slug?: string | null; bio?: string }
export interface PostIn { id: string; contributorId: string; title?: string; body?: string; image?: string; date?: string; createdAt?: string }
export interface PopUpIn { contributorId: string; lat: number; lng: number; spot?: string; endsAt: string }
export interface Sources { events?: EventIn[]; places?: PlaceIn[]; contributors?: PersonIn[] }

/** One listing, whatever it is. `start` and `end` in ms, 0 when there is none. `out`: a Contributor who is out right now. */
export interface Row {
  key: string; id: string; type: Kind; title: string; what: string; kindWord: string; cat: string; group: string; where: string; address: string;
  start: number; end: number; hours: string; closed?: string[]; photo: string; ownerId: string; ownerName: string; site: string; helps: boolean; born: number;
  series: string; placeId: string; online: boolean; roams: boolean; collab: boolean; lat: number; lng: number; pinned: boolean; km: number; out: { until: number } | null; blob: string;
  says: string;                  // its name, what it is and its own words about itself: what search reads beside the blob
  pic: string; whole: boolean;   // the profile picture of whoever runs it, and whether all of it is to be seen (a logo)
  cover: string;                 // the photo its listing opens with: its own, or for a place without one its organisation's. Never a logo
  tone: string;                  // its own colour, or that of the place it is at or whoever runs it (look.tsx); '' for none
  focus: Focus | null;           // what matters in the cover
  moment: Ring;                  // the ring round that picture
  fills: string[];               // the parts of Explore its tags bring it to (tags-lib.tsx, migration 234)
  soon: boolean;                 // something is coming up there: an event at this place, or one this Contributor runs or runs with somebody
}
/** Where distances are measured from. `mine`: the person's own location, so "away" is true. */
export interface From { lat: number; lng: number; mine: boolean }
export interface Stat { text: string; now: boolean; tone: 'today' | 'open' | 'plain'; day?: number }   // `day`: an event's day, and today while it is on

const HOUR = 3600000;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const DAYS_SHOWN = 7;          // days in the strip under "What's on"
const DAYS_AHEAD = 28;         // ...and how far ahead they may be: under a month, so a day's number is never said twice

// The words live in map-v2-strings (`ex`), the one file every new word in Connect lives in.
export const W = window.MapV2Strings.ex;

// ── small helpers ───────────────────────────────────────────────────
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const ms = (v?: string | null) => { const t = v ? Date.parse(v) : NaN; return Number.isFinite(t) ? t : 0; };
const fold = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const byTitle = (a: Row, b: Row) => a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
const kindWord = (k?: string | null) => (k === 'ministry' || k === 'organization' || k === 'business' || k === 'individual' ? W.word[k] : '');
const NOWHERE = /^(?:\d+|south africa|gauteng|limpopo|mpumalanga|north west|free state|kwazulu-natal|western cape|eastern cape|northern cape|.*metropolitan municipality|.*\bward \d+)$/i;

/** The suburb (or town) of an address: the part before the city. "12 Main Rd, Hatfield, Pretoria, 0083" gives "Hatfield". */
export function areaName(address: string) {
  const street = window.MapV2Explore.looksStreet;
  const parts = String(address || '').split(',').map((p) => p.replace(/^\s*\d{4}\s+/, '').trim()).filter((p) => !!p && !NOWHERE.test(p));
  const areas = parts.filter((p) => !street(p));
  const list = areas.length ? areas : parts;
  return list.length > 1 ? list[list.length - 2] : (list[0] || '');
}
/** A website as { href, host }, or null: https only, never a link with somebody's session in it. */
export function siteOf(url: string) {
  const t = String(url || '').trim();
  if (!t) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(t) ? t.replace(/^http:/i, 'https:') : 'https://' + t);
    return u.protocol === 'https:' && u.hostname.indexOf('.') > 0 ? { href: u.href, host: u.hostname.replace(/^www\./, '') } : null;
  } catch { return null; }
}
/** "1.4", "12", "0.1": a distance for the eye, never finer than a pin is. */
export const kmText = (km: number) => (km < 0.1 ? '0.1' : km < 10 ? String(Number(km.toFixed(1))) : String(Math.round(km)));

const NO_TAGS = { labels: [] as string[], fills: [] as string[] };
const ONLINE = /\b(?:online|zoom|live ?stream|google meet|microsoft teams)\b/i;

/**
 * Every listing the app holds, in one shape. A finished, cancelled or private event is not something to turn up to, and what has no name
 * is not listed; `any` keeps those too (a card of a listing its owner is still making).
 */
export function rowsOf(src: Sources, popUps: PopUpIn[], now: number, from: From | null, any?: boolean): Row[] {
  const D = window.DATA;
  const groupOf = (category?: string): string => window.MapV2Explore.groupOf({ category });
  const safe = (u?: string): string => (u ? window.UI.safeUrl(u) || '' : '');
  const people = src.contributors || [];
  const names = new Map(people.map((c) => [c.id, c.name || '']));
  const who = new Map(people.map((c) => [c.id, c]));
  const spots = new Map((src.places || []).map((p) => [p.id, p]));
  const out: Row[] = [];
  const add = (type: Kind, x: Listed, more: Partial<Row> & { title: string; address: string }) => {
    const pinned = isNum(x.lat) && isNum(x.lng);
    const lat = pinned ? Number(x.lat) : NaN;
    const lng = pinned ? Number(x.lng) : NaN;
    const cat = x.category || '';
    const found = D.getItemCategory({ category: cat, type }) as { name?: string } | null;
    const what = cat && found && found.name ? found.name : '';
    const runs = type === 'contributor' ? x as PersonIn : who.get(x.organizerId || '');
    // one choice for its card and its listing, so the two always match: its own photo, else a place shows its organisation's (founder, 2026-12-28)
    // an event borrows the look of the place it is at when the same people run both, else theirs (founder, 2026-12-29)
    const spot = type === 'place' ? x as PlaceIn : type === 'event' ? spots.get((x as EventIn).placeId || '') : undefined;
    const at = spot && (type === 'place' || spot.organizerId === x.organizerId) ? spot : undefined;
    const styled = [type === 'event' ? undefined : (x as PlaceIn), type === 'contributor' ? undefined : runs].filter((o): o is PlaceIn & PersonIn => !!o);
    const own = !!styled[0] && !!styled[0].pagePlain;
    const cover = own ? '' : safe(x.coverPhoto || (x.gallery || [])[0] || (type === 'place' && runs ? runs.coverPhoto : ''));
    const pictured = cover ? styled.find((o) => safe(o.coverPhoto) === cover) : undefined;
    const has = window.CCTags ? window.CCTags.carry(type, x) : NO_TAGS;
    const row: Row = {
      fills: has.fills,
      pic: safe((at && at.logo) || (runs && runs.profilePhoto)), whole: !!(at && at.logo) || (!!runs && window.UI.logoFit(runs.kind) === 'contain'),
      tone: window.CCLook.toneOf(at, runs), focus: (pictured && pictured.coverFocus) || null, moment: x.moment || '',
      key: type + ':' + x.id, id: x.id, type, what: type === 'event' ? '' : what, kindWord: what, cat, group: groupOf(cat), where: areaName(more.address),
      start: 0, end: 0, hours: '', photo: cover, cover, ownerId: x.organizerId || '', ownerName: names.get(x.organizerId || '') || x.organizerName || '',
      site: x.website || '', helps: !!x.volunteeringEnabled, born: ms(x.createdAt), series: '', placeId: '', online: false, roams: false, collab: false,
      lat, lng, pinned, km: from && pinned ? window.MapV2Nearby.metersBetween(from, { lat, lng }) / 1000 : NaN, out: null, blob: '', says: '', soon: false, ...more,
    };
    row.blob = fold([row.title, what, row.address, row.ownerName, type === 'contributor' ? row.what : W.word[type], row.hours].concat(has.labels).join(' '));
    row.says = fold([row.title, row.what, (type === 'contributor' ? (x as PersonIn).bio : x.description) || ''].join(' '));
    out.push(row);
  };
  (src.events || []).forEach((e) => {
    if (!any && (e.status === 'cancelled' || (e.visibility && e.visibility !== 'public') || D.isPastEvent(e, now))) return;
    const at = e.location || '';
    add('event', e, { title: e.title || '', address: at, start: ms(e.startsAt), end: ms(e.endsAt), series: e.seriesId || '', placeId: e.placeId || '', online: ONLINE.test(at) });
  });
  (src.places || []).forEach((p) => { if (p.name || any) add('place', p, { title: p.name || '', address: p.address || '', hours: p.openHours || '', closed: p.closedOn }); });
  people.forEach((c) => {
    if (!c.name && !any) return;
    const at = popUps.find((p) => p.contributorId === c.id && ms(p.endsAt) > now) || null;
    const seen: Listed = at ? { ...c, lat: at.lat, lng: at.lng } : c;
    add('contributor', { ...seen, coverPhoto: c.coverPhoto || c.profilePhoto }, {
      cover: safe(c.coverPhoto),
      title: c.name || '', address: (at && at.spot) || c.location || '', roams: !!c.noFixedLocation, collab: !!c.openToCollaborate, out: at ? { until: ms(at.endsAt) } : null,
      ...(c.category ? {} : { what: kindWord(c.kind) }), ...(c.kind === 'business' && !groupOf(c.category) ? { group: 'business' } : {}),
    });
  });
  const on = new Set(out.filter((r) => r.type === 'event').map((r) => r.id));
  const hosts = new Set((src.events || []).filter((e) => on.has(e.id)).flatMap((e) => ['place:' + e.placeId].concat([e.organizerId || ''].concat(e.coHostIds || []).map((id) => 'contributor:' + id))));
  out.forEach((r) => { r.soon = hosts.has(r.key); });
  return out;
}

/** One listing as a row, whatever state it is in: what its owner is making or has put away is drawn like any other. */
export function rowFor(type: Kind, item: EventIn & PlaceIn & PersonIn, now: number, people?: PersonIn[], spots?: PlaceIn[]): Row | null {
  const contributors = (people || []).filter((c) => c.id === item.organizerId);
  return rowsOf(type === 'event' ? { events: [item], places: (spots || []).filter((p) => p.id === item.placeId), contributors } : type === 'place' ? { places: [item], contributors } : { contributors: [item] }, [], now, null, true).find((x) => x.type === type) || null;
}

/** Nearest first, then by name. What has no spot comes last. */
export const nearest = (rows: Row[]) => rows.slice().sort((a, b) => ((isNum(a.km) ? a.km : Infinity) - (isNum(b.km) ? b.km : Infinity)) || byTitle(a, b));
export const soonest = (rows: Row[]) => rows.slice().sort((a, b) => a.start - b.start || byTitle(a, b));

/**
 * One listing said once: a Contributor whose own place carries the same name is that place (it has the address and the hours), and a
 * run of dates made together is its next date.
 */
export function once(rows: Row[]) {
  const spots = new Set(rows.filter((r) => r.type === 'place').map((r) => fold(r.title)));
  const runs = new Map<string, Row>();
  rows.forEach((r) => { const was = r.series ? runs.get(r.series) : undefined; if (r.series && (!was || r.start < was.start)) runs.set(r.series, r); });
  return rows.filter((r) => !(r.type === 'contributor' && !r.out && spots.has(fold(r.title))) && (!r.series || runs.get(r.series) === r));
}

// ── when ────────────────────────────────────────────────────────────
const T = () => window.MapV2Time;
/** "Sat 26 Dec, 17:30" */
export const whenLine = (at: number) => T().dateLine(at).replace(' \u00b7 ', ', ');
const clock = (at: number): string => T().clockTime(at) || '';
const isoDay = (at: number) => new Intl.DateTimeFormat('en-CA', { timeZone: T().TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(at));
const dayStart = (at: number) => T().todayRange(at).start;

/** One short, true line for a listing: open until, on today, or when it is. null when there is nothing true to say. */
export function stat(r: Row, now: number): Stat | null {
  const S = W.time;
  if (r.out) return { text: S.out(clock(r.out.until)), now: true, tone: 'open' };
  if (r.type === 'event') {
    if (!r.start) return null;
    const days = Math.round((dayStart(r.start) - dayStart(now)) / DAY);
    const day = Math.max(r.start, now);
    if (r.start <= now) return { text: r.end ? S.onNow(clock(r.end)) : S.today(clock(r.start)), now: true, tone: 'today', day };
    if (days === 0) return { text: S.today(clock(r.start)), now: true, tone: 'today', day };
    return { text: days === 1 ? S.tomorrow(clock(r.start)) : whenLine(r.start), now: false, tone: 'plain', day };
  }
  if (r.hours) {
    const o = T().openState(r.hours, now, S, r.closed);
    if (o.status !== 'unknown') return { text: o.text, now: o.status === 'open', tone: o.status === 'open' ? 'open' : 'plain' };
    if (r.hours.length <= 40) return { text: r.hours, now: false, tone: 'plain' };
  }
  return r.helps ? { text: W.helpers, now: false, tone: 'plain' } : null;
}

/** The line under a listing's name in a list: when, where and how far. `timed`: its time already stands beside it. */
export function under(r: Row, now: number, timed?: boolean) {
  const s = timed ? null : r.type === 'event' ? (r.start ? { text: whenLine(r.start) } : null) : stat(r, now);
  return [s ? s.text : '', r.where, isNum(r.km) ? W.km(kmText(r.km)) : ''].filter(Boolean).join(', ');
}
/** The line under its name on its own sheet: what it is, where, and how far, said the way it was measured. Measured from nowhere a person would know, it is not said. */
export function about(r: Row, from: From | null, city: string) {
  const far = !isNum(r.km) || !from ? '' : from.mine ? W.away(kmText(r.km)) : city ? W.centre(kmText(r.km), city) : '';
  return [r.what, r.where, far].filter(Boolean).join(', ');
}

/** The next days with something on, soonest first: { at, day, wd, rows }. A day with nothing on it is not there. */
export function daysOf(rows: Row[], now: number) {
  const evs = soonest(rows.filter((r) => r.type === 'event' && r.start));
  const first = dayStart(now);
  const out: { at: number; day: string; wd: string; rows: Row[] }[] = [];
  for (let i = 0; i < DAYS_AHEAD && out.length < DAYS_SHOWN; i++) {
    const at = first + i * DAY;
    const list = evs.filter((r) => (i === 0 ? r.start < at + DAY : r.start < at + DAY && Math.max(r.start, r.end) >= at && (r.start >= at || r.end - r.start > DAY)));
    if (list.length) out.push({ at, day: T().dateParts(at + 12 * HOUR)?.day || '', wd: T().dateLine(at + 12 * HOUR).slice(0, 3), rows: list });
  }
  return out;
}

// ── the sections ────────────────────────────────────────────────────
/** A fair order that changes with `turn` (a day, a week) and never with size, age or name. */
export const fair = (rows: Row[], turn: number) => { const f = window.ConnectExplore.fairTurn; return rows.slice().sort((a, b) => f(a.id, turn) - f(b.id, turn)); };
/** A part of Explore takes what is that kind of listing, and what wears a tag for it (founder, 2026-12-27: "no section is found withheld"). */
const tagged = (r: Row, part: string) => r.fills.indexOf(part) !== -1;
const or = <A extends unknown[]>(part: string, fits: (r: Row, ...more: A) => boolean) => (r: Row, ...more: A) => tagged(r, part) || fits(r, ...more);
export const isBusiness = (r: Row) => r.type !== 'event' && (r.group === 'business' || tagged(r, 'biz'));
const ARTS = ['arts-creative', 'arts-culture'];
export const isArtist = (r: Row) => r.type !== 'event' && (ARTS.indexOf(r.cat) !== -1 || tagged(r, 'artists'));
/**
 * Where to (founder, 2026-12-26: "include coffee and other where-to items"): the places and things people go out for, beside the
 * businesses and among the pull-up's kinds. Worship, serve, learn and meet have their own names there.
 */
const inCats = (...cats: string[]) => (r: Row) => cats.indexOf(r.cat) !== -1;
export type WhereId = 'coffee' | 'shop' | 'market' | 'run' | 'create' | 'heal';
export const WHERE_TO: { id: WhereId; icon: string; fits: (r: Row) => boolean }[] = [
  { id: 'coffee', icon: 'coffee', fits: or('coffee', inCats('hospitality-cafes')) },
  { id: 'shop', icon: 'bag', fits: or('shop', inCats('retail-shopping', 'christian-businesses')) },
  { id: 'market', icon: 'tent', fits: or('market', inCats('markets-expos')) },
  { id: 'run', icon: 'run', fits: or('run', inCats('sport-recreation', 'recreation-sport')) },
  { id: 'create', icon: 'palette', fits: or('create', inCats('arts-culture', 'arts-creative')) },
  { id: 'heal', icon: 'pulse', fits: or('heal', inCats('care-recovery', 'health-wellness', 'safe-spaces', 'retreat-healing', 'clinic', 'rehab-development')) },
];
/** Only the ones with something behind them, each nearest first. */
export const whereTo = (rows: Row[]) => { const list = nearest(once(rows)); return WHERE_TO.map((w) => ({ id: w.id, rows: list.filter(w.fits) })).filter((w) => w.rows.length); };
/** Businesses that answer the words somebody typed; all of them while nothing is typed. */
export const findIn = (rows: Row[], q: string) => { const words = fold(q).split(/[^a-z0-9]+/).filter(Boolean).map(starts); return rows.filter((r) => words.every((w) => w.test(r.blob))); };
export const newHere = (rows: Row[], now: number) => rows.filter((r) => r.type !== 'event' && r.born > 0 && now - r.born >= 0 && now - r.born <= WEEK).sort((a, b) => b.born - a.born);
/** Events that meet again and again: a run of dates somebody made together, said once, with its next date. */
export function meetsAgain(all: Row[]) {
  const dates = new Map<string, number>();
  all.forEach((r) => { if (r.series) dates.set(r.series, (dates.get(r.series) || 0) + 1); });
  return soonest(once(all).filter((r) => r.type === 'event' && ((dates.get(r.series) || 0) > 1 || tagged(r, 'joining'))));
}
const LEARN = ['education-equipping', 'education-training'];
const teaches = or('lessons', inCats(...LEARN));
export const learning = (rows: Row[]) => soonest(rows.filter((r) => r.type === 'event' && teaches(r))).concat(nearest(rows.filter((r) => r.type !== 'event' && teaches(r))));
export function sites(rows: Row[], day: number) {
  const seen = new Set<string>();
  return fair(rows.filter((r) => r.type !== 'event' && r.site), day).map((r) => ({ row: r, site: siteOf(r.site) }))
    .filter((x): x is { row: Row; site: { href: string; host: string } } => !!x.site && !seen.has(x.site.host) && !!seen.add(x.site.host)).slice(0, 6);
}

/** News by an artist, newest first (a month at most), then the artists themselves. `post`: what they wrote. */
export function artistItems(rows: Row[], posts: PostIn[], now: number) {
  const artists = rows.filter(isArtist);
  const by = new Map(artists.filter((r) => r.type === 'contributor').map((r) => [r.id, r]));
  const said = posts.filter((p) => by.has(p.contributorId) && !!p.title && now - ms(p.createdAt || p.date) < 30 * DAY)
    .map((p) => ({ row: by.get(p.contributorId), post: p })).filter((x): x is { row: Row; post: PostIn } => !!x.row);
  const seen = new Set(said.map((x) => x.row.key));
  return said.map((x): { row: Row; post: PostIn | null } => x).concat(nearest(artists.filter((r) => !seen.has(r.key))).map((row) => ({ row, post: null })));
}
/** The month on the calendar: its days, how many empty cells come before the 1st (Monday first), and today. */
export function monthOf(now: number) {
  const at = T().dateParts(now);
  const [y, m] = isoDay(now).split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1)).getUTCDay();
  return { name: new Intl.DateTimeFormat('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, 1))), lead: (first + 6) % 7, days: new Date(Date.UTC(y, m, 0)).getUTCDate(), today: Number(at ? at.day : 1), key: y + '-' + m };
}
export const dayIn = (at: number, key: string) => { const [y, m, d] = isoDay(at).split('-').map(Number); return y + '-' + m === key ? d : 0; };

// ── What do you need? ───────────────────────────────────────────────
export type RoomId = 'belong' | 'grow' | 'express' | 'rest' | 'build' | 'wander';
export type TopicId = 'artists' | 'biz' | 'fresh';
export interface Reason { id: string; title: string; note: string; fits?: (r: Row) => boolean; services?: 'kinds' | 'people'; wide?: 'week' }
export interface Room { id: RoomId; title: string; sub: string; icon: string; reasons: Reason[] }
/** Each reason is a test on what a listing really says about itself: its category, whether it asks for helpers, whether it is online. */
export const ROOMS: Room[] = [
  { id: 'belong', ...W.room.belong, icon: 'users', reasons: [
    { id: 'friends', ...W.reason.friends, fits: or('friends', inCats('social-gatherings', 'sport-recreation', 'mens-community', 'womens-community', 'youth-students')) },
    { id: 'community', ...W.reason.community, fits: or('community', inCats('churches-ministries', 'church-services', 'mens-community', 'womens-community', 'youth-students')) }] },
  { id: 'grow', ...W.room.grow, icon: 'book', reasons: [
    { id: 'learn', ...W.reason.learn, fits: or('learn', inCats('education-equipping', 'education-training', 'conferences-summits')) },
    { id: 'faith', ...W.reason.faith, fits: or('faith', inCats('worship-prayer', 'church-services', 'conferences-summits', 'churches-ministries')) }] },
  { id: 'express', ...W.room.express, icon: 'music', reasons: [
    { id: 'express', ...W.reason.express, fits: or('express', inCats('worship-prayer', 'arts-culture', 'arts-creative', 'outreach-missions')) },
    { id: 'serve', ...W.reason.serve, fits: (r) => r.helps }] },
  { id: 'rest', ...W.room.rest, icon: 'heart', reasons: [
    { id: 'quiet', ...W.reason.quiet, fits: or('quiet', inCats('retreat-healing', 'safe-spaces')) },
    { id: 'unwind', ...W.reason.unwind, fits: or('unwind', inCats('hospitality-cafes', 'recreation-sport', 'sport-recreation')) }] },
  { id: 'build', ...W.room.build, icon: 'store', reasons: [
    { id: 'service', ...W.reason.service, services: 'kinds' },
    { id: 'network', ...W.reason.network, fits: (r) => r.collab },
    { id: 'team', ...W.reason.team, services: 'people' }] },
  { id: 'wander', ...W.room.wander, icon: 'globe', reasons: [
    { id: 'wider', ...W.reason.wider, fits: or('wider', inCats('churches-ministries', 'media-broadcasting', 'outreach-missions')), wide: 'week' },
    { id: 'online', ...W.reason.online, fits: or('online', (r) => r.online) }] },
];
export const reasonOf = (id: string) => { for (const room of ROOMS) { const r = room.reasons.find((x) => x.id === id); if (r) return { room, reason: r }; } return null; };
export const REASONS = ROOMS.flatMap((room) => room.reasons.map((reason) => ({ room, reason })));
const WEEKLY = 3;
/** What a reason brings up. `all`: every listing in the country, which only "See more of it" reads, three a week in a fair turn. */
export function reasonRows(reason: Reason, rows: Row[], all: Row[], now: number) {
  if (!reason.fits) return [];
  if (reason.wide === 'week') return fair(all.filter((r) => r.type !== 'event' && reason.fits?.(r)), Math.floor(now / WEEK)).slice(0, WEEKLY);
  return rows.filter(reason.fits);
}

// ── where a listing is found ────────────────────────────────────────
/** The parts of Explore that tags can fill, for the admin's Listings and the wizard. An event is never a business or an artist. */
export const TAG_PARTS: string[] = ['friends', 'community', 'learn', 'faith', 'express', 'quiet', 'unwind', 'wider', 'online', 'artists', 'biz', 'joining', 'lessons',
  ...WHERE_TO.map((w) => w.id), 'near-eat', 'near-worship', 'near-serve', 'near-meet'];
/** ...and the ones only their owner can: helpers, services and working together, and a connected channel. */
export const OWN_PARTS: string[] = ['serve', 'service', 'network', 'team'];
/** What a part is called, the way Explore itself names it. */
export function partName(id: string): string {
  const reason = reasonOf(id);
  if (reason) return reason.reason.title;
  if (id === 'artists' || id === 'biz' || id === 'fresh') return W.topics[id];
  const kind = id.indexOf('near-') === 0 ? id.slice(5) : '';
  if (kind) return W.partNear(W.kinds[kind as keyof typeof W.kinds] || kind);
  const own: Record<string, string> = { search: W.partSearch, map: W.partMap, days: W.on, joining: W.join, lessons: W.learn, sites: W.visit, watch: W.watch };
  return own[id] || window.MapV2Strings.explore.tiles[id as WhereId] || id;
}
/** Every part of Explore that one listing is in, each once, by the very rules that fill them. `again`: it is one of several dates. */
export function partsOf(r: Row, now: number, again?: boolean): string[] {
  const out = ['search'];
  const add = (id: string, on: boolean) => { if (on && out.indexOf(id) === -1) out.push(id); };
  add('map', r.pinned);
  add('days', r.type === 'event' && r.start > 0);
  REASONS.forEach(({ reason }) => add(reason.id, !!reason.fits && !(reason.wide && r.type === 'event') && reason.fits(r)));
  add('artists', isArtist(r));
  add('biz', isBusiness(r));
  WHERE_TO.forEach((w) => add(w.id, w.fits(r)));
  add('joining', r.type === 'event' && (!!again || tagged(r, 'joining')));
  add('lessons', teaches(r));
  add('fresh', r.type !== 'event' && (!r.born || newHere([r], now).length > 0));
  add('sites', r.type !== 'event' && !!siteOf(r.site));
  // the pull-up's own kinds; the ones that carry the same listings under the same name are said once
  KINDS.forEach((k) => add('near-' + k.id, r.pinned && ['worship', 'serve', 'meet'].indexOf(k.id) !== -1 && k.fits(r, now)));
  return out;
}

/** A picture for each room: the first of its listings that has one, and not the same one twice while there is a choice. */
export function roomPics(rows: Row[], all: Row[], now: number) {
  const used = new Set<string>();
  const out: Partial<Record<RoomId, string>> = {};
  ROOMS.forEach((room) => {
    const pics = room.reasons.flatMap((o) => nearest(reasonRows(o, rows, all, now))).map((r) => r.photo).filter(Boolean);
    const pic = pics.find((p) => !used.has(p)) || pics[0] || '';
    if (pic) used.add(pic);
    out[room.id] = pic;
  });
  return out;
}

// ── the pull-up ─────────────────────────────────────────────────────
export const NEAR_CARDS = 8;
export const KINDS: { id: string; icon: string; fits: (r: Row, now: number) => boolean }[] = [
  { id: 'now', icon: 'clock', fits: (r, now) => { const s = stat(r, now); return !!s && s.now; } },
  { id: 'eat', icon: 'food', fits: or('near-eat', inCats('hospitality-cafes')) },
  { id: 'worship', icon: 'music', fits: or('near-worship', (r) => r.group === 'worship') },
  { id: 'serve', icon: 'help', fits: or('near-serve', (r) => r.group === 'serve' || r.helps) },
  { id: 'learn', icon: 'book', fits: teaches },
  { id: 'meet', icon: 'users', fits: or('near-meet', (r) => r.group === 'culture' || r.group === 'audiences') },
  { id: 'biz', icon: 'store', fits: isBusiness },
  ...WHERE_TO.filter((w) => w.id !== 'coffee'),      // coffee is the first kind, with everything to eat
];
/** Only the kinds with something in them, each nearest first. `km`: how far "near" goes (Infinity: as far as there is anything). */
export function nearKinds(rows: Row[], now: number, km: number) {
  const list = nearest(once(rows.filter((r) => r.pinned && !(r.km > km))));
  return KINDS.map((k) => ({ id: k.id, icon: k.icon, rows: list.filter((r) => k.fits(r, now)) })).filter((k) => k.rows.length);
}
export const laterThisWeek = (rows: Row[], now: number, km: number) => {
  const next = dayStart(now) + DAY;
  return soonest(once(rows.filter((r) => r.type === 'event' && r.start >= next && r.start < next + 6 * DAY && !(r.km > km))));
};

// ── below a listing (founder, 2026-12-27) ───────────────────────────
export const BELOW = 8;                // cards in one of its sideways rows
const NEWS_DAYS = 30;                  // what an organisation posted counts as news this long
/** Listings around a spot, as far as a city goes. One without a spot of its own is not left out: it says nothing about where it is. */
export const around = (rows: Row[], spot: Point | null, km: number) => (spot ? rows.filter((r) => !r.pinned || window.MapV2Nearby.metersBetween(spot, r) <= km * 1000) : rows);
/** More of the same kind: its own category first, then the rest of that group, each nearest first. Its other dates, its own events and whoever runs it are not "more". */
export function like(r: Row, rows: Row[]) {
  const own = (o: Row) => o.key === r.key || (!!r.series && o.series === r.series) || o.key === 'contributor:' + r.ownerId || (r.type !== 'event' && (o.placeId === r.id || o.ownerId === r.id));
  const list = nearest(once(rows).filter((o) => !own(o)));
  const same = r.cat ? list.filter((o) => o.cat === r.cat) : [];
  return same.concat(r.group ? list.filter((o) => o.group === r.group && same.indexOf(o) === -1) : []);
}
/** What is on next, soonest first. What is on at the listing itself is said above it. */
export const comingUp = (r: Row, rows: Row[]) => soonest(once(rows).filter((o) => o.type === 'event' && o.start > 0 && o.key !== r.key && !(r.series && o.series === r.series) && !(r.type !== 'event' && (o.placeId === r.id || o.ownerId === r.id))));
/** What the organisations among `rows` posted this month, newest first. A Contributor's own posts are already on their pull-up. */
export function newsFrom(r: Row, rows: Row[], posts: PostIn[], now: number) {
  const here = new Set(rows.filter((o) => o.type === 'contributor' && o.key !== r.key).map((o) => o.id));
  const at = (p: PostIn) => ms(p.createdAt || p.date);
  return posts.filter((p) => here.has(p.contributorId) && !!p.title && now - at(p) < NEWS_DAYS * DAY).sort((a, b) => at(b) - at(a));
}

// ── search ──────────────────────────────────────────────────────────
// Words that say nothing about what is looked for. A name can be two characters ("3C", "DJ"), so the short ones are named too.
const SMALL = ['the', 'for', 'and', 'with', 'near', 'place', 'somewhere', 'something', 'am', 'an', 'as', 'at', 'be', 'by', 'do', 'go', 'if', 'in', 'is', 'it', 'me', 'my', 'no', 'of', 'on', 'or', 'so', 'to', 'up', 'us', 'we'];
export const wordsOf = (q: string) => fold(q).split(/[^a-z0-9]+/).filter((w) => w.length > 1 && SMALL.indexOf(w) === -1).map((w) => (w.length > 3 ? w.replace(/s$/, '') : w));
/** "tutoring", "tutors" and "tutor" are one word to a search, as long as enough of it is left to mean something. */
const rootOf = (w: string) => { const r = w.replace(/(?:ing|er|or)$/, ''); return r.length >= 5 ? r : w; };
const LONG = 5;                // a word this long is found at the start of another ("teach" in "teacher"); a shorter one only as itself ("rest", never "restaurant")
const plain = (w: string) => w.replace(/[^a-z0-9 -]/g, '');
const finder = (words: string[]) => (words.length ? new RegExp('(?:^|[^a-z0-9])(?:' + words.map((w) => (w.length >= LONG ? plain(w) : plain(w) + '(?:s|es|ing)?(?![a-z0-9])')).join('|') + ')') : null);
/** A word as far as it is typed: found where a word starts, never inside one ("hall" is not in "challenge"). */
const starts = (w: string) => new RegExp('(?:^|[^a-z0-9])' + plain(w));
/** Whether a text says one of the words, in any of its forms. */
export const hits = (words: string[], text: string) => { const t = fold(text); return words.some((w) => starts(w).test(t)) || !!finder(words.map(rootOf))?.test(t); };
/**
 * Listings that say the words, best answer first: those in its name, kind or address before those in its description, then nearer. When
 * some say every word, only they are answers: "church in Pretoria" is not everything in Pretoria. The map and Explore both ask this.
 */
export function searchRows(rows: Row[], q: string) {
  const words = wordsOf(q).map((w) => ({ typed: starts(w), own: finder([rootOf(w)]) }));
  const found = nearest(rows).map((r) => {
    const said = words.map(({ typed, own }) => (typed.test(r.blob) || own?.test(r.blob) ? 3 : own?.test(r.says) ? 2 : 0)).filter(Boolean);
    return { r, words: said.length, n: said.reduce((a: number, b) => a + b, 0) };
  });
  const most = Math.max(0, ...found.map((x) => x.words));
  return most ? found.filter((x) => x.words === most).sort((a, b) => b.n - a.n).map((x) => x.r) : [];
}
/** Words that belong together (search_words, migration 233): rows an admin keeps, none of them here. */
export interface Family { id: string; icon: string; words: string[] }
/** The families somebody's words belong to: "tutoring" belongs to teaching. */
export function familiesOf(families: Family[], q: string) {
  return wordsOf(q).length ? families.filter((f) => !!finder(f.words)?.test(fold(q))) : [];
}
/** What says another word of the same family. It is close to what was asked, not the answer, so it is shown as that. */
export function closeRows(rows: Row[], q: string, families: Family[]) {
  const near = finder(familiesOf(families, q).flatMap((f) => f.words));
  if (!near) return [];
  const answers = new Set(searchRows(rows, q));
  return nearest(rows.filter((r) => !answers.has(r) && near.test(r.says)));
}
/** The rooms a search leads to: the ones that say the words, and the ones that are close. */
export function reasonsFor(q: string, families: Family[]) {
  const words = wordsOf(q);
  const near = finder(familiesOf(families, q).flatMap((f) => f.words));
  const says = (r: { reason: Reason }) => r.reason.title + ' ' + r.reason.note;
  const own = words.length ? REASONS.filter((r) => hits(words, says(r))) : [];
  return { own, close: near ? REASONS.filter((r) => own.indexOf(r) === -1 && near.test(fold(says(r)))) : [] };
}

// ── what somebody asked Explore to look out for ─────────────────────
export type When = 'any' | 'weekend' | 'evening' | 'month';
export type Far = '5' | '10' | '50' | 'online';
export const WHENS: When[] = ['any', 'weekend', 'evening', 'month'];
export const FARS: Far[] = ['5', '10', '50', 'online'];
/** `what`: a reason's id, or '' when only words are looked for. */
export interface Eye { what: string; words: string[]; when: When; far: Far }
export const NO_EYE: Eye = { what: '', words: [], when: 'any', far: '50' };
const EVENING = 17 * 60;
const FARTHEST = 50;
function fitsWhen(r: Row, when: When, now: number) {
  if (when === 'any') return true;
  if (r.type === 'event') {
    if (!r.start) return false;
    if (when === 'month') return whenLine(r.start).split(' ')[2] === whenLine(now).split(' ')[2] && r.start - now < 31 * DAY;
    if (when === 'evening') return (r.start - dayStart(r.start)) / 60000 >= EVENING;
    return /^(?:Sat|Sun)/.test(T().dateLine(r.start));
  }
  if (when === 'month') return true;
  const open = r.hours ? T().parseHours(r.hours) : null;
  if (!open) return false;
  const days: number[][][] = open.days;
  return when === 'weekend' ? days[0].length > 0 || days[6].length > 0 : days.some((d) => d.some((span) => span[1] > EVENING));
}
/** The listings that fit what was asked for, soonest and nearest first. Nothing asked, nothing found. */
export function lookOuts(eye: Eye, rows: Row[], now: number) {
  const hit = reasonOf(eye.what);
  const reason = hit && hit.reason.fits ? hit.reason.fits : null;
  if (!reason && !eye.words.length) return [];
  const km = eye.far === 'online' ? FARTHEST : Number(eye.far);
  return nearest(rows.filter((r) => ((reason && reason(r)) || (eye.words.length > 0 && eye.words.some((w) => searchRows([r], w).length > 0)))
    && fitsWhen(r, eye.when, now) && (isNum(r.km) ? r.km <= km : eye.far === 'online' && (r.online || r.roams))));
}

/** What this device remembers about somebody's Explore. It never leaves the device. */
export interface Kept { look: string[]; eye: Eye; off: string[] }
const KEY = 'cc_explore';
const words = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 60).slice(0, max) : []);
export function readKept(): Kept {
  let raw: { look?: unknown; off?: unknown; eye?: { what?: unknown; words?: unknown; when?: unknown; far?: unknown } } = {};
  try { raw = JSON.parse(window.localStorage.getItem(KEY) || '{}') || {}; } catch { raw = {}; }
  const e = raw.eye || {};
  return {
    look: words(raw.look, REASONS.length).filter((id) => !!reasonOf(id)), off: words(raw.off, 20),
    eye: {
      what: typeof e.what === 'string' && reasonOf(e.what) ? e.what : '', words: words(e.words, 5),
      when: WHENS.find((x) => x === e.when) || 'any', far: FARS.find((x) => x === e.far) || '50',
    },
  };
}
export function writeKept(k: Kept) { try { window.localStorage.setItem(KEY, JSON.stringify(k)); } catch { /* private mode: it holds for this visit */ } }

export const ExploreLib = {
  W, TAG_PARTS, OWN_PARTS, partName, partsOf, areaName, siteOf, kmText, rowsOf, rowFor, BELOW, around, like, comingUp, newsFrom, nearest, soonest, once, whenLine, stat, under, about, daysOf, fair, artistItems, monthOf, dayIn, isBusiness, isArtist, findIn, WHERE_TO, whereTo, newHere, meetsAgain, learning, sites,
  ROOMS, REASONS, reasonOf, reasonRows, roomPics, KINDS, NEAR_CARDS, nearKinds, laterThisWeek, wordsOf, hits, searchRows, familiesOf, closeRows, reasonsFor, WHENS, FARS, NO_EYE, lookOuts, readKept, writeKept,
};
window.ExploreLib = ExploreLib;
