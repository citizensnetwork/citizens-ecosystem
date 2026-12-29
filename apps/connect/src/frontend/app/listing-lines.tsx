// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what only some kinds of listing say, and what a listing offers (founder, 2026-12-29; migration 236)
//  ------------------------------------------------------------------
//  A radio station has a live feed and shows, a church its service times, a café its menu. Which lines there are, what each is called
//  and how it is answered are rows in the database (listing_line_kinds), so there is no list of them here. Beside them stands what a
//  place offers (specialised_services) and the services an organisation shows on its own page (offered_services.contributor_id).
//
//    useExtras(type, item)     { lines, offers } of a listing. An item can carry its own (the Details list's preview); then nothing is read
//    First, Rest, Offers       how they are drawn: what comes before everything else, the other lines, and what is offered
//    readClosed()              every closed day from today on, by place: store.tsx puts them on the places, and "open now" minds them
//
//  Before migration 236 the first read says the table is missing; nothing of it is asked for or drawn again. All of it is drawn as text.
//  Changing them: details.tsx. Words: MapV2Strings.sheet.lp.lines. Styles: assets/map-v2.css. Tests: listingLines.test.tsx.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';

const h = React.createElement;
const { useState, useEffect, useMemo } = React;

export type Listing = 'place' | 'contributor';
export type How = 'link' | 'line' | 'pick' | 'times';
/** One weekly time: its name, its day (0 is Monday) and when it starts. */
export interface Time { n: string; d: number; t: string }
export interface Answer { words: string; picks: string[]; times: Time[] }
export interface Said extends Answer { line: string; label: string; how: How; icon: string; button: string; heading: string; first: boolean; sort: number; categories?: string[] }
export interface Extras { lines: Said[]; offers: string[] }
interface Item { id: string; category?: string; lines?: Said[]; offers?: string[] }

const NOTHING: Extras = { lines: [], offers: [] };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** The table or the column is not there: migration 236 is not live. */
const MISSING = ['42P01', '42703', 'PGRST200', 'PGRST204', 'PGRST205'];
const KIND = 'label,how,icon,button,heading,first,sort,categories';
/** The icons a line can name. A row that names another one gets a plain one (the build ships only icons the app's own files name). */
export const ICONS = ['Radio', 'Mic', 'Music', 'CalendarDays', 'Baby', 'MessageCircle', 'UtensilsCrossed', 'Coffee', 'ShoppingBag', 'Users', 'GraduationCap', 'Footprints', 'Palette', 'HeartHandshake', 'HandHeart', 'Clock', 'Globe', 'Heart', 'BookOpen', 'Ticket'];
const iconOf = (name: string) => (ICONS.indexOf(name) !== -1 ? name : 'Info');

let missing = false;
const kept = new Map<string, Promise<Extras>>();
interface Failed { code?: string }
const gone = (e: Failed | null) => { if (e && MISSING.indexOf(e.code || '') !== -1) missing = true; };

interface Row { line: string; words: string; picks: string[]; times: Time[]; kind: Omit<Said, 'line' | 'words' | 'picks' | 'times'> | null }
/** The rows of a listing in the order of their list; one whose kind is gone is left out. */
export const linesOf = (rows: Row[]): Said[] => rows.filter((r) => !!r.kind).map((r) => ({ ...(r.kind as Said), line: r.line, words: r.words || '', picks: r.picks || [], times: Array.isArray(r.times) ? r.times : [] }))
  .sort((a, b) => a.sort - b.sort);

function load(type: Listing, id: string): Promise<Extras> {
  const key = type + ':' + id;
  const had = kept.get(key);
  if (had) return had;
  const sb = window.CC_SUPABASE;
  if (!sb || !UUID_RE.test(id)) return Promise.resolve(NOTHING);
  const forget = <T, >(v: T) => { kept.delete(key); return v; };
  const lines = missing ? Promise.resolve([]) : Promise.resolve(sb.from('listing_lines').select('line,words,picks,times,kind:listing_line_kinds(' + KIND + ')').eq(type === 'place' ? 'place_id' : 'contributor_id', id))
    .then((r: { data: unknown; error: Failed | null }) => { gone(r.error); return r.error ? (missing ? [] : forget([])) : linesOf((r.data || []) as Row[]); }, () => forget([]));
  const offers = type === 'place'
    ? Promise.resolve(sb.from('specialised_services').select('service').eq('place_id', id).order('created_at', { ascending: true })).then((r: { data: { service: string }[] | null }) => (r.data || []).map((x) => x.service), () => forget([]))
    : lines.then((): string[] | Promise<string[]> => (missing ? [] : Promise.resolve(sb.from('offered_services').select('headline').eq('contributor_id', id).eq('status', 'live').order('created_at', { ascending: true }))
      .then((r: { data: { headline: string }[] | null; error: Failed | null }) => { gone(r.error); return (r.data || []).map((x) => x.headline); }, () => forget([]))));
  const all = Promise.all([lines, offers]).then(([l, o]) => ({ lines: l, offers: o }));
  kept.set(key, all);
  return all;
}
function useExtras(type: Listing, item: Item | null): Extras {
  const own = item && item.lines ? { lines: item.lines, offers: item.offers || [] } : null;
  const id = own || !item ? '' : item.id;
  const [got, setGot] = useState<{ id: string; is: Extras }>({ id: '', is: NOTHING });
  useEffect(() => {
    let on = true;
    if (id) load(type, id).then((is) => { if (on) setGot({ id, is }); });
    return () => { on = false; };
  }, [type, id]);
  const is = got.id === id ? got.is : NOTHING;
  const category = (item && item.category) || '';
  // a listing that became another kind keeps what it said, and shows only what belongs to the kind it is now
  const fits = useMemo(() => ({ ...is, lines: is.lines.filter((l) => !l.categories || l.categories.indexOf(category) !== -1) }), [is, category]);
  return own || fits;
}

/** { place id: days } for every closed day from today on; {} when there are none and before migration 236. */
async function readClosed(now: number): Promise<Record<string, string[]>> {
  const sb = window.CC_SUPABASE;
  const out: Record<string, string[]> = {};
  if (!sb || missing) return out;
  try {
    const { data, error } = await sb.from('place_closed_days').select('place_id,day').gte('day', new Date(now - 86400000).toISOString().slice(0, 10)).order('day', { ascending: true }).limit(5000);
    gone(error);
    ((data || []) as { place_id: string; day: string }[]).forEach((r) => { (out[r.place_id] = out[r.place_id] || []).push(r.day); });
  } catch (e) { /* the hours still show */ }
  return out;
}

type Gap = (at: string) => ReactNode;
const none: Gap = () => null;
/** The empty spots the Details list puts on the page it shows (details.tsx); nobody else has any. */
const useGap = (): Gap => { const app: { gap?: Gap } = window.useApp(); return app.gap || none; };

// ── how they are drawn ──────────────────────────────────────────────
const S = () => window.MapV2Strings.sheet.lp.lines;
const Glyph = (p: { name: string; size: number }) => h(window.Icon, { ...p, 'aria-hidden': true });
/** The address as saved, or '' when it is not one that can be opened safely. */
const linkOf = (v: string) => window.CCDetails.bookingUrl(v);
const today = (now: number) => (new Date(window.MapV2Time.todayRange(now).start + 12 * 3600000).getUTCDay() + 6) % 7;
/** Weekly times from today on, so what comes next stands first. */
export const inOrder = (times: Time[], day: number) => times.slice().sort((a, b) => ((a.d - day + 7) % 7) - ((b.d - day + 7) % 7) || a.t.localeCompare(b.t));
const says = (l: Said) => (l.how === 'link' ? !!linkOf(l.words) : l.how === 'line' ? !!l.words : l.how === 'pick' ? l.picks.length > 0 : l.times.length > 0);

const Way = ({ l }: { l: Said }) => h('a', { 'data-mv2': 'line-link', 'data-first': l.first ? '' : undefined, 'data-line-of': l.line, href: linkOf(l.words), target: '_blank', rel: 'noopener noreferrer' },
  h('span', { 'aria-hidden': 'true' }, Glyph({ name: iconOf(l.icon), size: 18 })), l.button || l.label);
function One({ l }: { l: Said }) {
  if (l.how === 'link') return h(Way, { l });
  if (l.how === 'line') return h('p', { 'data-mv2': 'line-words', 'data-line-of': l.line }, h('span', { 'aria-hidden': 'true' }, Glyph({ name: iconOf(l.icon), size: 18 })), h('span', null, h('b', null, l.words), h('small', null, l.label)));
  return h('div', { 'data-mv2': 'line-group', 'data-line-of': l.line }, h('h3', null, l.heading || l.label),
    l.how === 'pick' ? h(Chips, { list: l.picks })
      : h('ul', { 'data-mv2': 'line-times', role: 'list' }, inOrder(l.times, today(Date.now())).map((t, i) => h('li', { key: i }, h('b', null, t.n), h('span', null, S().at(S().days[t.d], t.t))))));
}
const Chips = ({ list }: { list: string[] }) => h('ul', { 'data-mv2': 'cp-chips', role: 'list' }, list.map((x) => h('li', { key: x }, x)));

/** The links that matter most to this kind of listing: "Listen live". */
const First = ({ x }: { x: Extras }) => { const list = x.lines.filter((l) => l.first && says(l)); return list.length ? h('div', { 'data-mv2': 'lines' }, list.map((l) => h(One, { key: l.line, l }))) : null; };
/** children: what the Details list puts under them (its empty spots). */
const Rest = ({ x, children }: { x: Extras; children?: ReactNode }) => { const list = x.lines.filter((l) => !l.first && says(l)); return list.length || children ? h('div', { 'data-mv2': 'lines' }, list.map((l) => h(One, { key: l.line, l })), children) : null; };
const Offers = Chips;

export const ListingLines = { ICONS, iconOf, linesOf, inOrder, says, useExtras, useGap, readClosed, First, Rest, Offers, forget: () => { missing = false; kept.clear(); }, forgetOne: (type: Listing, id: string) => { kept.delete(type + ':' + id); } };
window.ListingLines = ListingLines;
