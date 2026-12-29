// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the words a listing carries (founder, 2026-12-27 and 2026-12-29; migration 234)
//  ------------------------------------------------------------------
//  "Tags ... asking with suggestions, as well as controllable/editable by contributors at any point in time."
//
//  Which words there are, what each one is found by and which parts of Explore it fills are rows in the database (tags), so there is no
//  list of them here. That same read says whether migration 234 is live: without it nothing is asked for, drawn, searched or saved.
//
//    loadBook, useBook       the words, their groups, how many a listing may carry, and the wizard's hints
//    useWords                every listing's words, read in one go and again when one changes
//    carry(type, item)       what one listing carries: the labels search reads, and the parts of Explore it fills
//    saidIn, find, own       what somebody's text says, what answers a search for a word, and a word of their own
//    useStored, save         the words of one listing, for the editor
//    reload                  the list itself was changed by an admin
//
//  A form holds plain text: a word of the list by its key, somebody's own word with a + in front ("+Soup swap"). `find` is what the
//  listing is found by; `know` is what its owner says under Good to know, always their own words. Tests: tagsLib.test.ts.
// ════════════════════════════════════════════════════════════════════
const { useState, useEffect } = React;

export type Kind = 'event' | 'place' | 'contributor';
export type Part = 'find' | 'know';
export interface Word { key: string; label: string; group: string; kinds: Kind[]; look: string[]; fills: string[] }
export interface Hint { kind: Kind; category: string; hours: number; look: string[]; suggest: string[] }
export interface Book { live: boolean; groups: { key: string; label: string }[]; words: Word[]; most: Record<Part, number>; hints: Hint[] }
/** One row of listing_tags. `off`: taken off, so it is not suggested again; `admin`: an admin put it there. */
export interface Put { id: string; part: Part; key?: string; own?: string; off?: boolean; admin?: boolean }
/** What a form holds: keys, and own words with a + in front. */
export interface Words { find: string[]; know: string[] }
export interface Carried { labels: string[]; fills: string[] }
interface Item { id: string; words?: Words | null }

const NO_BOOK: Book = { live: false, groups: [], words: [], most: { find: 0, know: 0 }, hints: [] };
const NONE: Carried = { labels: [], fills: [] };
const AGAIN = 5 * 60000;                                   // everybody's words are read again after this
const OWN = [2, 30];                                       // characters in somebody's own word (listing_tags)
const COLUMN: Record<Kind, string> = { event: 'event_id', place: 'place_id', contributor: 'contributor_id' };
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MISSING = ['42P01', 'PGRST205'];                     // the table is not there: migration 234 is not live

/** Lower case, no accents, straight apostrophes: how look_for is written. */
const fold = (t: string) => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019]/g, "'").toLowerCase();
const plain = (w: string) => w.replace(/[^a-z0-9' -]/g, '');
/** Whether a folded text says one of these words, each as a whole word. */
function says(folded: string, look: string[]) {
  const list = look.map(plain).filter(Boolean);
  return list.length > 0 && new RegExp("(?:^|[^a-z0-9'])(?:" + list.join('|') + ")(?![a-z0-9'])").test(folded);
}

// ── the words there are ─────────────────────────────────────────────
let book: Book = NO_BOOK;
let asked: Promise<Book> | null = null;
interface TagRow { key: string; label: string; group_key: string; kinds: Kind[]; look_for: string[]; fills: string[] }
interface HintRow { kind: Kind; category: string; hours: number | string | null; look_for: string[]; suggest: string[] }
export function bookOf(groups: { key: string; label: string }[], tags: TagRow[], rules: { part: Part; most: number }[], hints: HintRow[]): Book {
  const most = { ...NO_BOOK.most };
  rules.forEach((r) => { most[r.part] = r.most; });
  return {
    live: tags.length > 0, groups, most,
    words: tags.map((t) => ({ key: t.key, label: t.label, group: t.group_key, kinds: t.kinds || [], look: t.look_for || [], fills: t.fills || [] })),
    hints: hints.map((x) => ({ kind: x.kind, category: x.category, hours: Number(x.hours) || 0, look: x.look_for || [], suggest: x.suggest || [] })),
  };
}
/** Read once. A database without migration 234 answers with no words at all; a read that failed is tried again by the next screen. */
function loadBook(): Promise<Book> {
  const sb = window.CC_SUPABASE;
  if (!sb) return Promise.resolve(book);
  if (!asked) {
    asked = Promise.all([
      sb.from('tag_groups').select('key,label,sort').order('sort'),
      sb.from('tags').select('key,label,group_key,kinds,look_for,fills,sort').order('sort'),
      sb.from('tag_rules').select('part,most'),
      sb.from('listing_hints').select('kind,category,hours,look_for,suggest,sort').order('sort'),
    ]).then((r) => {
      const bad = r.find((x) => !x || x.error || !Array.isArray(x.data));
      if (bad) { if (!bad.error || MISSING.indexOf(bad.error.code) === -1) asked = null; return book; }
      book = bookOf(r[0].data as { key: string; label: string }[], r[1].data as TagRow[], r[2].data as { part: Part; most: number }[], r[3].data as HintRow[]);
      return book;
    }).catch(() => { asked = null; return book; });
  }
  return asked;
}
function useBook(): Book {
  const [b, setB] = useState(book);
  useEffect(() => {
    let on = true;
    const again = () => setB(book);
    loadBook().then((x) => { if (on) setB(x); });
    listeners.add(again);
    return () => { on = false; listeners.delete(again); };
  }, []);
  return b;
}
/** The list itself was changed (listings-desk.tsx): everybody who shows it reads it again, and what listings carry with it. */
async function reload() { asked = null; await loadBook(); tell(); await refresh(); }
const wordOf = (b: Book, key: string) => b.words.find((w) => w.key === key) || null;

// ── what every listing carries ──────────────────────────────────────
let all: Map<string, Put[]> = new Map();
let readAt = 0;
let reading: Promise<Map<string, Put[]>> | null = null;
const listeners = new Set<(m: Map<string, Put[]>) => void>();
const tell = () => listeners.forEach((f) => f(all));
async function readAll(): Promise<Map<string, Put[]>> {
  const b = await loadBook();
  const sb = window.CC_SUPABASE;
  if (!b.live || !sb) return all;
  const r = await sb.rpc('listing_words');
  if (!r.error && r.data && typeof r.data === 'object') { all = new Map(Object.entries(r.data as Record<string, Put[]>)); readAt = Date.now(); tell(); }
  return all;
}
function refresh() {
  if (!reading) reading = readAll().catch(() => all).finally(() => { reading = null; });
  return reading;
}
/** The words of every listing, by "event:<id>". Whoever shows listings asks here, so what they carry is there to be read (carry). */
function useWords(): Map<string, Put[]> {
  const [m, setM] = useState(all);
  useEffect(() => {
    listeners.add(setM);
    setM(all);
    if (Date.now() - readAt > AGAIN) refresh();
    return () => { listeners.delete(setM); };
  }, []);
  return m;
}

/** The rows of a listing as a form holds them. */
function wordsOf(puts: Put[] | undefined): Words {
  const out: Words = { find: [], know: [] };
  (puts || []).forEach((p) => { if (!p.off && out[p.part]) out[p.part].push(p.own ? '+' + p.own : p.key || ''); });
  return out;
}
const isOwn = (v: string) => v.charAt(0) === '+';
/** What a word is called: the list's own name for it, or what its owner wrote. '' for one the list no longer has. */
const labelOf = (b: Book, v: string) => (isOwn(v) ? v.slice(1) : (wordOf(b, v) || { label: '' }).label);
/** The word of the list that somebody's own word says, the way the database ties them (check_listing_tags). */
function tied(b: Book, kind: Kind, v: string): Word | null {
  const w = fold(v).trim();
  const fits = b.words.filter((x) => x.kinds.indexOf(kind) !== -1);
  return fits.find((x) => fold(x.label) === w) || fits.find((x) => x.look.indexOf(w) !== -1) || null;
}
/** What one listing carries. An item that is still being made brings its own `words`. */
function carry(type: Kind, item: Item): Carried {
  if (!book.live) return NONE;
  const puts: Put[] = item.words ? item.words.find.map((v): Put => (isOwn(v) ? { id: v, part: 'find', own: v.slice(1), key: (tied(book, type, v.slice(1)) || { key: undefined }).key } : { id: v, part: 'find', key: v }))
    .concat(item.words.know.map((v): Put => ({ id: v, part: 'know', own: v.slice(1) }))) : all.get(type + ':' + item.id) || [];
  if (!puts.length) return NONE;
  const labels: string[] = [];
  const fills: string[] = [];
  puts.forEach((p) => {
    if (p.off) return;
    const w = p.key ? wordOf(book, p.key) : null;
    if (p.own) labels.push(p.own);
    if (w) { labels.push(w.label); w.fills.forEach((x) => { if (fills.indexOf(x) === -1) fills.push(x); }); }
  });
  return { labels, fills };
}

// ── what somebody writes ────────────────────────────────────────────
/** The words of the list that a text says, in the list's own order. A person says yes to them: a loose word is a guess. */
const saidIn = (b: Book, kind: Kind, text: string) => { const t = fold(text); return b.words.filter((w) => w.kinds.indexOf(kind) !== -1 && says(t, w.look)).map((w) => w.key); };
/** The words that answer a search, those whose name begins with it first. */
function find(b: Book, kind: Kind, q: string) {
  const t = fold(q).trim();
  if (!t) return [];
  const hit = b.words.filter((w) => w.kinds.indexOf(kind) !== -1 && (fold(w.label).indexOf(t) !== -1 || w.look.some((x) => x.indexOf(t) === 0)));
  const first = (w: Word) => (fold(w.label).indexOf(t) === 0 ? 0 : 1);
  return hit.sort((x, y) => first(x) - first(y)).map((w) => w.key);
}
/** What somebody typed as a word of their listing: one of the list when it is that, else their own; '' when it can't be one. */
function own(b: Book, kind: Kind, part: Part, text: string) {
  const t = String(text || '').replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069<>@/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, OWN[1]).trim();
  if (t.length < OWN[0] || !/[\p{L}\p{N}]/u.test(t)) return '';
  const same = part === 'find' ? b.words.find((w) => w.kinds.indexOf(kind) !== -1 && fold(w.label) === fold(t)) : null;
  return same ? same.key : '+' + t.charAt(0).toUpperCase() + t.slice(1);
}
/** `v` in or out of the list, at most `most` of them; the list comes back as it was when there is no room. */
function flip(list: string[], v: string, most: number) {
  const low = fold(v);
  if (list.some((x) => fold(x) === low)) return list.filter((x) => fold(x) !== low);
  return list.length < most ? list.concat(v) : list;
}
/** Any value as a form's words: text only, no doubles, no more than there may be. */
function clean(v: unknown): Words {
  const d = (v && typeof v === 'object' ? v : {}) as Partial<Record<Part, unknown>>;
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s, i, a): s is string => typeof s === 'string' && s.length > 1 && a.indexOf(s) === i) : []);
  return { find: list(d.find), know: list(d.know).filter(isOwn) };
}

// ── one listing, for the editor ─────────────────────────────────────
const isReal = (type: string, id: unknown): type is Kind => type in COLUMN && typeof id === 'string' && UUID_RE.test(id);
interface Row { id: string; part: Part; key: string | null; own: string | null; state: string }
async function rowsFor(type: Kind, id: string): Promise<Row[] | null> {
  const r = await window.CC_SUPABASE.from('listing_tags').select('id,part,key,own,state,created_at').eq(COLUMN[type], id).order('created_at');
  return r.error ? null : (r.data as Row[]) || [];
}
/** The words a listing carries now; null when they can't be read, and before migration 234. */
const readStored = (type: string, id: string): Promise<Words | null> => (isReal(type, id)
  ? loadBook().then((b) => (b.live ? rowsFor(type, id) : null)).then((rows) => rows && wordsOf(rows.map((r) => ({ id: r.id, part: r.part, key: r.key || undefined, own: r.own || undefined, off: r.state === 'off' })))).catch((): null => null)
  : Promise.resolve(null));
/** The same for a screen: null while they are read, too. */
function useStored(type: string, id: string): Words | null {
  const [w, setW] = useState<Words | null>(null);
  useEffect(() => {
    let on = true;
    setW(null);
    readStored(type, id).then((x) => { if (on && x) setW(x); });
    return () => { on = false; };
  }, [type, id]);
  return w;
}
/** Which rows go, come back or are new, so that a listing carries `want` and nothing else. */
export function changesTo(rows: Row[], want: Words) {
  const name = (r: Row) => (r.own ? '+' + fold(r.own) : r.key || '');
  const wanted = (['find', 'know'] as Part[]).flatMap((part) => want[part].map((v) => ({ part, v, name: isOwn(v) ? '+' + fold(v.slice(1)) : v })));
  const keeps = (r: Row) => wanted.some((w) => w.part === r.part && w.name === name(r));
  const there = (w: { part: Part; name: string }) => rows.some((r) => r.part === w.part && name(r) === w.name);
  return {
    gone: rows.filter((r) => r.own && !keeps(r)).map((r) => r.id),                              // their own word: nothing to remember
    off: rows.filter((r) => !r.own && r.state === 'on' && !keeps(r)).map((r) => r.id),          // a word of the list: not suggested again
    on: rows.filter((r) => r.state === 'off' && keeps(r)).map((r) => r.id),
    fresh: wanted.filter((w) => !there(w)).map((w) => (isOwn(w.v) ? { part: w.part, own: w.v.slice(1) } : { part: w.part, key: w.v })),
  };
}
/** Store the words of a listing. True when they are kept, and when there was nothing to keep. */
async function save(type: string, id: string, words: Words | null | undefined): Promise<boolean> {
  const b = await loadBook();
  if (!b.live || !words || !isReal(type, id)) return true;
  const rows = await rowsFor(type, id);
  if (!rows) return false;
  const c = changesTo(rows, clean(words));
  const table = () => window.CC_SUPABASE.from('listing_tags');
  const ok = (r: { error: unknown }) => !r.error;
  let fine = true;
  // what goes makes room before what comes: a listing carries only so many
  if (c.gone.length) fine = ok(await table().delete().in('id', c.gone)) && fine;
  if (c.off.length) fine = ok(await table().update({ state: 'off' }).in('id', c.off)) && fine;
  if (c.on.length) fine = ok(await table().update({ state: 'on' }).in('id', c.on)) && fine;
  if (c.fresh.length) fine = ok(await table().insert(c.fresh.map((x) => ({ part: x.part, key: 'key' in x ? x.key : null, own: 'own' in x ? x.own : null, [COLUMN[type]]: id })))) && fine;
  if (c.gone.length || c.off.length || c.on.length || c.fresh.length) await refresh();
  return fine;
}

export const CCTags = {
  NO_BOOK, bookOf, fold, says, loadBook, useBook, wordOf, useWords, refresh, wordsOf, labelOf, isOwn, tied, carry, saidIn, find, own, flip, clean, useStored, readStored, changesTo, save, reload,
  /** For tests, and for the admin's Listings after the list itself changed. */
  forget: (b?: Book, words?: Map<string, Put[]>) => { asked = b ? Promise.resolve(b) : null; book = b || NO_BOOK; all = words || new Map(); readAt = words ? Date.now() : 0; tell(); },
};
window.CCTags = CCTags;
