// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Details list's rules: what a place or an organisation still has to say (founder, 2026-12-29), with no screen words.
//  ------------------------------------------------------------------
//  "A check list and responsive object more than another wizard." Every detail that is not about looks is one line: hours, how to be
//  reached, what is offered, what is good to know, who may join in, the words people look for, the longer story, and the lines only its
//  kind of listing has. How it looks belongs to the page editor.
//
//    loadBook, useBook          the lines a kind has, the words to pick from, holidays, and after how long a line is asked again (rows of
//                               migration 236). Without it `live` is false, and the lines everybody has still work
//    linesFor, groupOf, iconOf  which lines a listing has, in order; lineOf: the line a part of the page belongs to
//    filled, valueOf, changed   what a line holds, and which lines differ between two drafts
//    stale                      a line nobody has looked at for its number of months
//    itemOf, worksOf            the listing a draft makes, in the shape the pages read, and the buttons that work with it
//    dayless, fits             what a weekly time still lacks, and how many there can be
//    setsOf, weekFrom           opening hours as sets of days that share a time, and back
//
//  A draft is everything the list can change, in one object, so one Undo and one button hold for all of it. Drawn by details.tsx.
//  Tests: detailsLib.test.ts. Public surface: window.CCDetailsList.
// ════════════════════════════════════════════════════════════════════
import type { Answer, How, Listing, Said, Time, TimeRow } from './listing-lines';
import type { Words } from './tags-lib';

const { useState, useEffect } = React;

export type Kind = Listing;
export interface LineKind { key: string; label: string; how: How; icon: string; kinds: Kind[]; categories: string[]; button: string; heading: string; hint: string; first: boolean; months: number; sort: number; ends: boolean }
export interface Choice { line: string; category: string; label: string; look: string[] }
export interface Holiday { day: string; name: string }
export interface Book { live: boolean; kinds: LineKind[]; choices: Choice[]; holidays: Holiday[]; months: Record<string, number> }
/** The part of studio-lib's form this list changes. The rest of the form goes along untouched. */
export interface Form {
  name?: string; category: string; website: string; socials: Record<string, string>; words: Words | null; openHours?: string; phone?: string; address?: string; location?: string; contactEmail?: string;
  noFixedLocation?: boolean; openToCollaborate?: boolean; volunteeringEnabled?: boolean; lat?: number | null; lng?: number | null; needsConfirm?: boolean;
  details?: { cost: string; costWords: string; booking: string; know: string[] } | null;
}
/** A service of its owner (offered_services). page: it shows on the organisation's own page too. No id: not saved yet. */
export interface Service { id: string; nicheId: string; headline: string; status: string; page: boolean }
/** null: not read yet, or not theirs to change. It is never saved as empty. */
export interface Draft {
  form: Form; story: Record<string, string> | null; offers: string[] | null; services: Service[] | null; buttons: string[] | null;
  lines: Record<string, Answer>; closed: string[]; skip: string[]; right: string[];
}
export interface Item { id: string; name?: string; category?: string; createdAt?: string; organizerId?: string | null; [field: string]: unknown }

const NO_BOOK: Book = { live: false, kinds: [], choices: [], holidays: [], months: {} };
const EMPTY: Answer = { words: '', picks: [], times: [] };
const HOLIDAYS_AHEAD = 30;                 // rows read: more than are ever offered at once
export const OFFERS_MAX = 10;              // the most a place keeps (api/contributor/[handle]/places/[placeId]/services)
export const PICKS_MAX = 12;               // the most listing_lines keeps
export const TIMES_MAX = 40;               // shows of a station, on any days
const ROWS = { now: 280, before: 20 };     // rows listing_lines keeps for them, one a day: since migration 238, and before it
export const OWN_MAX = 40;
/** Begins the id of a service that is not saved yet. */
export const NEW = 'new:';
export const LINE_MAX = 80;

// ── the rows ────────────────────────────────────────────────────────
interface KindRow { key: string; label: string; how: How; icon: string; kinds: Kind[]; categories: string[]; button: string; heading: string; hint: string; first: boolean; recheck_months: number | null; sort: number; ends?: boolean }
export function bookOf(kinds: KindRow[], choices: { line: string; category: string; label: string; look_for: string[] }[], months: { line: string; months: number }[], holidays: Holiday[]): Book {
  const every: Record<string, number> = {};
  months.forEach((m) => { every[m.line] = m.months; });
  return {
    live: kinds.length > 0, holidays, months: every,
    kinds: kinds.map(({ recheck_months, ...k }) => ({ ...k, ends: !!k.ends, months: recheck_months || 0 })).sort((a, b) => a.sort - b.sort),
    choices: choices.map((c) => ({ line: c.line, category: c.category, label: c.label, look: c.look_for || [] })),
  };
}
const KIND = 'key,label,how,icon,kinds,categories,button,heading,hint,first,recheck_months,sort';
let asked: Promise<Book> | null = null;
/** Read once. A database without migration 236 answers with an empty book; a read that failed is tried again by the next screen. */
function loadBook(now = Date.now()): Promise<Book> {
  const sb = window.CC_SUPABASE;
  if (!sb) return Promise.resolve(NO_BOOK);
  if (!asked) {
    const kinds = (more: string) => sb.from('listing_line_kinds').select<string, KindRow>(KIND + more).order('sort');
    asked = Promise.all([
      // before migration 238 no time has an end
      kinds(',ends').then((r) => (r.error && r.error.code === '42703' ? kinds('') : r)),
      sb.from('listing_line_choices').select('line,category,label,look_for,sort').order('sort'),
      sb.from('listing_rechecks').select('line,months'),
      sb.from('public_holidays').select('day,name').gte('day', dayOf(now)).order('day').limit(HOLIDAYS_AHEAD),
    ]).then(([k, c, m, d]) => {
      if (k.error || c.error || m.error || d.error) { if (!k.error || ['42P01', 'PGRST205'].indexOf(k.error.code) === -1) asked = null; return NO_BOOK; }
      return bookOf(k.data || [], c.data || [], m.data || [], d.data || []);
    }).catch(() => { asked = null; return NO_BOOK; });
  }
  return asked;
}
/** null while it is being read. */
function useBook(): Book | null {
  const [b, setB] = useState<Book | null>(null);
  useEffect(() => { let on = true; loadBook().then((x) => { if (on) setB(x); }); return () => { on = false; }; }, []);
  return b;
}
/** The day it is where Connect is, "2026-12-25". */
export const dayOf = (now: number) => new Intl.DateTimeFormat('en-CA', { timeZone: window.MapV2Time.TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(now));

// ── the lines ───────────────────────────────────────────────────────
const BASE: Record<Kind, string[]> = {
  place: ['name', 'kind', 'where', 'hours', 'contact', 'web', 'book', 'know', 'offers', 'helps', 'tags', 'story'],
  contributor: ['kind', 'where', 'contact', 'web', 'offers', 'helps', 'team', 'collab', 'tags', 'story'],
};
const GROUP: Record<string, string> = { name: 'is', kind: 'is', where: 'there', hours: 'there', contact: 'reach', web: 'reach', book: 'reach', know: 'inside', offers: 'inside', helps: 'join', team: 'join', collab: 'join', tags: 'found', story: 'story' };
const ICON: Record<string, string> = { name: 'Type', kind: 'LayoutGrid', where: 'MapPin', hours: 'Clock', contact: 'Phone', web: 'Globe', book: 'Ticket', know: 'Info', offers: 'ShoppingBag', helps: 'HandHeart', team: 'UserPlus', collab: 'Handshake', tags: 'Tag', story: 'BookOpen' };
/** The line that a part of the page belongs to (the parts are studio-lib.tsx's). A part that has none is looks, and stays in the page editor;
 *  an organisation's name is not theirs to change here. */
const LINE_OF: Record<string, string> = { name: 'name', kind: 'kind', where: 'where', hours: 'hours', booking: 'book', know: 'know', guests: 'helps', about: 'story', services: 'offers', reach: 'web', tags: 'tags' };
const lineOf = (type: string, part?: string): string => (type === 'event' || !part || (type === 'contributor' && part === 'name') ? '' : LINE_OF[part] || '');
/** Answered with one press, so they never count as empty. */
const SWITCHES = ['helps', 'team', 'collab'];
/** Without these there is no listing, so they cannot be set aside. */
const MUST = ['name', 'kind', 'where'];
const own = (line: string) => (line.indexOf('x-') === 0 ? line.slice(2) : '');
const kindOf = (book: Book, line: string) => book.kinds.find((k) => k.key === own(line)) || null;
const kindsFor = (book: Book, type: Kind, category: string) => book.kinds.filter((k) => k.kinds.indexOf(type) !== -1 && k.categories.indexOf(category) !== -1);
const choicesFor = (book: Book, line: string, category = '') => book.choices.filter((c) => c.line === line && (c.category === '' || c.category === category));

/** Only what this person can change here now: a part that is not read, or that the database does not have, has no line. */
function linesFor(type: Kind, d: Draft, book: Book, role: { kind: boolean }): string[] {
  const has: Record<string, boolean> = {
    kind: type === 'place' || role.kind, book: !!d.form.details, know: !!d.form.details, offers: type === 'place' ? !!d.offers : !!d.services,
    helps: type === 'place' || !!d.buttons, team: !!d.buttons, tags: !!d.form.words, story: !!d.story,
  };
  const base = BASE[type].filter((l) => has[l] !== false);
  const at = base.indexOf('kind') + 1;
  return base.slice(0, at).concat(kindsFor(book, type, d.form.category).map((k) => 'x-' + k.key), base.slice(at));
}
const groupOf = (line: string) => (own(line) ? 'yours' : GROUP[line]);
const iconOf = (book: Book, line: string) => { const k = kindOf(book, line); return k ? window.ListingLines.iconOf(k.icon) : ICON[line] || 'Info'; };
const isSwitch = (line: string) => SWITCHES.indexOf(line) !== -1;
const isMust = (line: string) => MUST.indexOf(line) !== -1;

// ── what a line holds ───────────────────────────────────────────────
const text = (v: unknown) => String(v == null ? '' : v).trim();
/** The social accounts, without WhatsApp: that is a way to reach somebody. */
const accounts = (f: Form) => Object.keys(f.socials || {}).filter((k) => k !== 'whatsapp' && text(f.socials[k])).sort();
/** It has a name and a day: enough to turn up. */
const told = (x: Time) => !!text(x.n) && x.d.length > 0 && !!x.t;
const answered = (a: Answer | undefined) => !!a && (text(a.words) !== '' || a.picks.length > 0 || a.times.some(told));

function filled(line: string, type: Kind, d: Draft): boolean {
  const f = d.form;
  if (own(line)) return answered(d.lines[own(line)]);
  switch (line) {
    case 'name': return !!text(f.name);
    case 'kind': return !!f.category;
    case 'where': return type === 'place' ? !!text(f.address) : !!f.noFixedLocation || !!text(f.location);
    case 'hours': return !!text(f.openHours);
    case 'contact': return !!text(type === 'place' ? f.phone : f.contactEmail) || !!text((f.socials || {}).whatsapp);
    case 'web': return !!text(f.website) || accounts(f).length > 0;
    case 'book': return !!f.details && !!text(f.details.booking);
    case 'know': return (!!f.details && f.details.know.length > 0) || (!!f.words && f.words.know.length > 0);
    case 'offers': return type === 'place' ? (d.offers || []).length > 0 : (d.services || []).length > 0;
    case 'helps': return type === 'place' ? !!f.volunteeringEnabled : (d.buttons || []).indexOf('volunteer') !== -1;
    case 'team': return (d.buttons || []).indexOf('apply') !== -1;
    case 'collab': return !!f.openToCollaborate;
    case 'tags': return !!f.words && f.words.find.length > 0;
    case 'story': return !!d.story && Object.keys(d.story).some((k) => text((d.story || {})[k]));
    default: return false;
  }
}
/** What a line holds, as plain data: two drafts whose lines hold the same are the same to everybody. */
function valueOf(line: string, type: Kind, d: Draft): unknown {
  const f = d.form;
  if (own(line)) { const a = d.lines[own(line)]; return answered(a) || (a && a.times.some((x) => !!text(x.n))) ? { w: text(a.words), p: a.picks, t: a.times.filter((x) => !!text(x.n)) } : null; }
  switch (line) {
    case 'name': return text(f.name);
    case 'kind': return f.category;
    case 'where': return type === 'place' ? [text(f.address), f.lat, f.lng] : [f.noFixedLocation ? '' : text(f.location), !!f.noFixedLocation];
    case 'hours': return [text(f.openHours), d.closed.slice().sort()];
    case 'contact': return [text(type === 'place' ? f.phone : f.contactEmail), text((f.socials || {}).whatsapp)];
    case 'web': return [text(f.website), accounts(f).map((k) => [k, text(f.socials[k])])];
    case 'book': return f.details ? text(f.details.booking) : '';
    case 'know': return [f.details ? f.details.know.slice().sort() : [], f.words ? f.words.know : []];
    case 'offers': return type === 'place' ? d.offers : (d.services || []).map((s) => [s.id, s.nicheId, s.headline, s.page, s.status]);
    case 'tags': return f.words ? f.words.find : [];
    case 'story': return d.story ? Object.keys(d.story).sort().map((k) => [k, text((d.story || {})[k])]) : [];
    default: return filled(line, type, d);
  }
}
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
/** The lines that differ, in the order of the list; one that was only set aside, or said to be right, counts too. */
function changed(type: Kind, a: Draft, b: Draft, lines: string[]): string[] {
  return lines.filter((l) => !same(valueOf(l, type, a), valueOf(l, type, b)) || (a.skip.indexOf(l) !== -1) !== (b.skip.indexOf(l) !== -1) || (a.right.indexOf(l) !== -1) !== (b.right.indexOf(l) !== -1));
}

/** The day a line was last looked at, '' when nobody knows. */
const seenOn = (line: string, checked: Record<string, string>, since: string) => checked[line] || since.slice(0, 10);
/** Nobody has looked at it for as many months as its row says. One that nobody knows the age of is left alone. */
function stale(line: string, type: Kind, d: Draft, book: Book, checked: Record<string, string>, since: string, now: number): boolean {
  const k = kindOf(book, line);
  const months = k ? k.months : book.months[line] || 0;
  const seen = seenOn(line, checked, since);
  if (!months || !seen || d.right.indexOf(line) !== -1 || !filled(line, type, d)) return false;
  const due = new Date(seen + 'T00:00:00Z');
  due.setUTCMonth(due.getUTCMonth() + months);
  return due.getTime() < now;
}

// ── the listing it makes ────────────────────────────────────────────
function saidOf(d: Draft, book: Book, type: Kind): Said[] {
  return kindsFor(book, type, d.form.category).filter((k) => answered(d.lines[k.key])).map((k) => ({
    ...(d.lines[k.key] || EMPTY), times: d.lines[k.key].times.filter(told), line: k.key, label: k.label, how: k.how, icon: k.icon, button: k.button, heading: k.heading, first: k.first, sort: k.sort,
    words: k.how === 'link' ? window.CCDetails.bookingUrl(d.lines[k.key].words) : text(d.lines[k.key].words),
  }));
}
function itemOf(type: Kind, d: Draft, base: Item, book: Book): Item {
  return Object.assign(window.CCStudio.itemOf(type, d.form, base), {
    closedOn: d.closed, about: d.story || {}, lines: saidOf(d, book, type),
    offers: type === 'place' ? d.offers || [] : (d.services || []).filter((s) => s.page && s.status === 'live').map((s) => s.headline),
  });
}
/** The buttons that have something behind them: said once when a line switches one on. */
function worksOf(type: Kind, d: Draft): string[] {
  const f = d.form;
  const out: string[] = [];
  const add = (key: string, on: boolean) => { if (on) out.push(key); };
  add('directions', type === 'place' && !!text(f.address) && !f.needsConfirm);
  add('contact', type === 'place' && filled('contact', type, d));
  add('email', type === 'contributor' && !!text(f.contactEmail));
  add('website', !!text(f.website));
  add('book', filled('book', type, d));
  add('volunteer', type === 'place' && filled('helps', type, d));
  add('apply', type === 'contributor' && filled('team', type, d));
  return out;
}

/** What a place offers, as the services route keeps it: plain letters, digits, spaces, dots, dashes and underscores. '' when nothing is left. */
function offerOf(words: string) {
  const t = words.normalize('NFD').replace(/[\u0300-\u036f'\u2018\u2019]/g, '').replace(/&/g, ' and ').replace(/[^A-Za-z0-9 ._-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, OWN_MAX).trim();
  return t.length > 1 ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}
/** A line as it is saved: a safe address, no unnamed times, nothing twice; null when it says nothing. */
function lineToSave(a: Answer | undefined, how: How): { words: string } | { picks: string[] } | { times: TimeRow[] } | null {
  if (!a || !answered(a)) return null;
  if (how === 'times') return { times: window.ListingLines.rowsFrom(a.times.filter(told).map((x) => ({ ...x, n: text(x.n).slice(0, 60), e: x.e === x.t ? '' : x.e }))) };
  if (how === 'pick') return { picks: a.picks };
  return { words: how === 'link' ? window.CCDetails.bookingUrl(a.words) : text(a.words).slice(0, LINE_MAX) };
}
/** Whether these weekly times still fit where they are kept. */
const fits = (times: Time[], k: LineKind) => times.length <= TIMES_MAX && times.reduce((n, x) => n + x.d.length, 0) <= (k.ends ? ROWS.now : ROWS.before);
/** The first thing with a name that is on no day, by its line: it would be lost without a word. */
function dayless(d: Draft, book: Book, lines: string[]): { line: string; name: string } | null {
  for (const line of lines) {
    const x = own(line) && kindOf(book, line) ? (d.lines[own(line)] || EMPTY).times.find((y) => !!text(y.n) && !y.d.length) : null;
    if (x) return { line, name: text(x.n) };
  }
  return null;
}
/** The lines with a link in them that is no web address yet. */
function wrongLinks(d: Draft, book: Book, lines: string[]): string[] {
  const bad = (v: string) => !!text(v) && !window.CCDetails.bookingUrl(v);
  return lines.filter((l) => { const k = kindOf(book, l); return k ? k.how === 'link' && bad((d.lines[k.key] || EMPTY).words) : l === 'book' && !!d.form.details && bad(d.form.details.booking); });
}

// ── opening hours, as sets of days that share a time ────────────────
export interface HourSet { days: number[]; from: string; to: string }
type Week = ([string, string] | null)[];
/** null: hours in the owner's own words, or with a break in the day; those stay theirs to write. */
function setsOf(hours: string): HourSet[] | null {
  const week = window.CCStudio.weekOf(hours) as Week | null;
  if (!week) return null;
  const out: HourSet[] = [];
  week.forEach((d, i) => { if (!d) return; const s = out.find((x) => x.from === d[0] && x.to === d[1]); if (s) s.days.push(i); else out.push({ days: [i], from: d[0], to: d[1] }); });
  return out;
}
const weekFrom = (sets: HourSet[]): Week => [0, 1, 2, 3, 4, 5, 6].map((i) => { const s = sets.find((x) => x.days.indexOf(i) !== -1); return s && s.from && s.to ? [s.from, s.to] : null; });
const hoursFrom = (sets: HourSet[]) => window.CCStudio.hoursOf(weekFrom(sets));

export const CCDetailsList = {
  NO_BOOK, EMPTY, NEW, OFFERS_MAX, PICKS_MAX, TIMES_MAX, OWN_MAX, LINE_MAX, bookOf, loadBook, useBook, dayOf, own, kindOf, kindsFor, choicesFor, linesFor, groupOf, iconOf, lineOf, isSwitch, isMust,
  filled, valueOf, same, changed, seenOn, stale, saidOf, itemOf, worksOf, offerOf, lineToSave, wrongLinks, dayless, fits, setsOf, weekFrom, hoursFrom, forget: () => { asked = null; },
};
window.CCDetailsList = CCDetailsList;
