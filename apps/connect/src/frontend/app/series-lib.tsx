// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — courses, playlists and recordings of an organisation: what is read, and the sums (founder, 2027-01-01; migration 240)
//  ------------------------------------------------------------------
//  One thing with parts in order is a series. What kinds there are, what a part of each is called and whose words a recording can hold are
//  rows in the database (series_kinds, series_sources), so a new kind needs no new version of the app.
//
//    useShelf(id)     the cards of one organisation, or with '' every live one. Nothing at all while there are none
//    read(slug)       one series with everything in it
//    useMine()        what this person began, finished and kept. Private (RLS): the organisation only ever sees counts
//    span, clock      how long something is, in words and on a player
//    standing         how far somebody is: done, of how many, and the part that comes next
//
//  Only the reading and the sums are here, in the first script. What draws them comes when there is something to draw (later.tsx, 'series').
//  Words: MapV2Strings.series. Tests: seriesLib.test.ts. Public surface: window.CCSeries.
// ════════════════════════════════════════════════════════════════════
import type { ComponentType } from 'react';

const h = React.createElement;
const { useState, useEffect, useCallback } = React;

export type PartKind = 'video' | 'text' | 'audio' | 'file' | 'event';
export interface Kind { key: string; label: string; plural: string; part: string; parts: string; icon: string; item_kinds: PartKind[]; needs_source: boolean }
export interface Source { key: string; label: string; hint: string; credit: string; asks_who: boolean }
export interface Card {
  id: string; slug: string; kind: string; title: string; about: string; who: string; live: boolean; cover: string | null; video: string | null;
  contributor: string; by: string | null; by_slug: string | null; by_logo: string | null; by_category: string | null; parts: number; seconds: number; next: string | null; at: string;
}
export interface Part {
  id: string; series_id?: string; position: number; section: string; kind: PartKind; title: string; seconds: number | null; youtube_id: string | null; yt_title: string; yt_channel?: string; yt_gone: boolean;
  file_path: string | null; event_id: string | null; body: string; transcript?: string; refs: string[]; words?: boolean;
}
export interface When { id: string; title: string; date: string; location: string | null; status: string }
export interface Whole { id: string; kind: string; title: string; about: string; who: string; learn: string[]; source: string | null; source_who: string; talk: boolean; live: boolean; items: Part[]; card: Card; events: Record<string, When> }
export interface Mark { at: number; done: boolean; when: string }
export type Marks = Record<string, Mark>;

const BUCKET = 'series-media';
const ALL = '';
const PART = 'id, series_id, position, section, kind, title, seconds, youtube_id, yt_title, yt_channel, yt_gone, file_path, event_id, body, refs';
/** The icons of the kinds and parts, named here so the build keeps them: the kinds' own come from the database. */
const ICONS = ['ListVideo', 'GraduationCap', 'Headphones', 'Library', 'Podcast', 'BookOpen'];
const PART_ICON: Record<PartKind, string> = { video: 'Play', text: 'BookOpen', audio: 'Headphones', file: 'FileText', event: 'CalendarDays' };
const iconOf = (kind?: Kind | null) => (kind && ICONS.indexOf(kind.icon) !== -1 ? kind.icon : 'Library');
const sb = () => window.CC_SUPABASE;

// ── the lists ───────────────────────────────────────────────────────
let lists: Promise<{ kinds: Kind[]; sources: Source[] }> | null = null;
function readLists() {
  if (!lists) {
    if (!sb()) return Promise.reject(new Error('series: nothing to read from'));
    const ask = async () => Promise.all([sb().from('series_kinds').select('key, label, plural, part, parts, icon, item_kinds, needs_source').order('sort'), sb().from('series_sources').select('key, label, hint, credit, asks_who').order('sort')]);
    lists = ask()
      .then(([k, s]) => { if (k.error || s.error) throw k.error || s.error; return { kinds: (k.data || []) as Kind[], sources: (s.data || []) as Source[] }; });
    lists.catch(() => { lists = null; });
  }
  return lists;
}

// ── the cards ───────────────────────────────────────────────────────
const shelves = new Map<string, Promise<Card[]>>();
const CHANGED = 'cc-series';
function readCards(of: string): Promise<Card[]> {
  const before = shelves.get(of);
  if (before) return before;
  const ask = async () => {
    const { data, error } = await sb().rpc('series_cards', of ? { _contributor: of } : {});
    if (error || !Array.isArray(data)) throw error || new Error('series');
    return data as Card[];
  };
  const asked = ask();
  shelves.set(of, asked);
  asked.catch(() => shelves.delete(of));
  return asked;
}
/** Something changed: every list is read again, where one is on screen at once. */
function forget() { shelves.clear(); window.dispatchEvent(new Event(CHANGED)); }

export interface Shelf { cards: Card[]; kinds: Kind[]; ready: boolean }
const EMPTY: Shelf = { cards: [], kinds: [], ready: false };
/** `of`: an organisation's id, '' for every live one, or null to ask for nothing. A list that can't be read is an empty one: what it would have shown is simply not there. */
function useShelf(of: string | null): Shelf {
  const [shelf, setShelf] = useState<Shelf>(EMPTY);
  useEffect(() => {
    let on = true;
    const load = () => {
      if (of === null || !sb()) { setShelf(EMPTY); return; }
      Promise.all([readCards(of), readLists()]).then(([cards, l]) => { if (on) setShelf({ cards, kinds: l.kinds, ready: true }); }, () => { if (on) setShelf({ ...EMPTY, ready: true }); });
    };
    setShelf(EMPTY);
    load();
    window.addEventListener(CHANGED, load);
    return () => { on = false; window.removeEventListener(CHANGED, load); };
  }, [of]);
  return shelf;
}
const names = new Map<string, string>();
/** What a page is called in the browser's tab, once it was read. */
const nameOf = (slug?: string) => (slug && names.get(slug)) || '';

// ── one series ──────────────────────────────────────────────────────
/** One series with its parts in order, or null when there is none (or not for this person). Throws when it can't be read. */
async function read(slug: string): Promise<Whole | null> {
  const { data, error } = await sb().from('series').select('id, kind, title, about, who, learn, source, source_who, talk, live, items:series_items(' + PART + ')').eq('slug', slug).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as Omit<Whole, 'card' | 'events'>;
  const items = row.items.slice().sort((a, b) => a.position - b.position);
  const dates = items.map((i) => i.event_id).filter((id): id is string => !!id);
  const [cards, events] = await Promise.all([
    sb().rpc('series_cards', { _ids: [row.id] }),
    dates.length ? sb().from('events').select('id, title, date, location, status').in('id', dates) : Promise.resolve({ data: [] as When[], error: null }),
  ]);
  const card = (cards.data as Card[] | null || [])[0];
  if (cards.error || !card) throw cards.error || new Error('series');
  names.set(slug, row.title);
  return { ...row, items, card, events: Object.fromEntries(((events.data || []) as When[]).map((e) => [e.id, e])) };
}
/** Every word of one part. Long ones stay out of the first read. */
async function readWords(id: string): Promise<string> {
  const { data } = await sb().from('series_items').select('transcript').eq('id', id).maybeSingle();
  return (data && (data as { transcript: string }).transcript) || '';
}

// ── how far somebody is ─────────────────────────────────────────────
const titleOf = (p: Pick<Part, 'title' | 'yt_title' | 'event_id'>, events?: Record<string, When>) => p.title || p.yt_title || (p.event_id && events && events[p.event_id] ? events[p.event_id].title : '');
function standing(parts: { id: string }[], marks: Marks) {
  const done = parts.filter((p) => marks[p.id] && marks[p.id].done).length;
  const begun = parts.some((p) => !!marks[p.id]);
  const next = parts.findIndex((p) => !(marks[p.id] && marks[p.id].done));
  return { done, of: parts.length, pct: parts.length ? Math.round((done / parts.length) * 100) : 0, begun, next, all: parts.length > 0 && done === parts.length };
}
/** "1 h 10", "12 min", "under a minute": in the words of MapV2Strings.series. */
function span(seconds?: number | null) {
  const T = window.MapV2Strings.series.long;
  const n = Math.round(Number(seconds) || 0);
  if (n <= 0) return '';
  const m = Math.round(n / 60);
  if (m < 1) return T.under;
  return m < 60 ? T.min(m) : T.hours(Math.floor(m / 60), m % 60);
}
/** "4:05", "1:02:09". */
function clock(seconds: number) {
  const n = Math.max(0, Math.floor(Number(seconds) || 0));
  const two = (v: number) => String(v).padStart(2, '0');
  return n >= 3600 ? Math.floor(n / 3600) + ':' + two(Math.floor((n % 3600) / 60)) + ':' + two(n % 60) : Math.floor(n / 60) + ':' + two(n % 60);
}

const toMark = (r: { at_seconds: number; done_at: string | null; updated_at: string }): Mark => ({ at: r.at_seconds, done: !!r.done_at, when: r.updated_at });
const MARKED = 'cc-series-mark';
/** Keeps where somebody is in one part. Without `done`, a finished part stays finished. Nobody signed in: nothing is kept. */
async function mark(me: string, item: string, at: number, done?: boolean): Promise<boolean> {
  if (!me) return false;
  const now = new Date().toISOString();
  const row = { user_id: me, item_id: item, at_seconds: Math.max(0, Math.min(86400, Math.floor(at))), updated_at: now, ...(done === undefined ? null : { done_at: done ? now : null }) };
  const { error } = await sb().from('series_progress').upsert(row, { onConflict: 'user_id,item_id' });
  if (!error) window.dispatchEvent(new CustomEvent(MARKED, { detail: { item, at: row.at_seconds, done, when: now } }));
  return !error;
}
/** Where this person is in these parts, kept up to date while anything of theirs changes. */
function useMarks(me: string, ids: string[]): Marks {
  const [marks, setMarks] = useState<Marks>({});
  const key = ids.join();
  useEffect(() => {
    setMarks({});
    if (!me || !key) return undefined;
    let on = true;
    sb().from('series_progress').select('item_id, at_seconds, done_at, updated_at').eq('user_id', me).in('item_id', key.split(',')).then(({ data }) => {
      if (on && data) setMarks((now) => ({ ...Object.fromEntries((data as { item_id: string; at_seconds: number; done_at: string | null; updated_at: string }[]).map((r) => [r.item_id, toMark(r)])), ...now }));
    });
    const heard = (e: Event) => {
      const d = (e as CustomEvent<{ item: string; at: number; done?: boolean; when: string }>).detail;
      if (key.indexOf(d.item) !== -1) setMarks((now) => ({ ...now, [d.item]: { at: d.at, when: d.when, done: d.done === undefined ? !!(now[d.item] && now[d.item].done) : d.done } }));
    };
    window.addEventListener(MARKED, heard);
    return () => { on = false; window.removeEventListener(MARKED, heard); };
  }, [me, key]);
  return marks;
}

// ── kept for later, and what somebody is busy with ──────────────────
export interface Going { card: Card; parts: Part[]; marks: Marks; events: Record<string, When>; last: string }
export interface Mine { going: Going[]; kept: Card[]; kinds: Kind[]; ready: boolean }
const NOTHING: Mine = { going: [], kept: [], kinds: [], ready: false };
const LATEST = 200;
async function readMine(me: string): Promise<Mine> {
  const [marked, keeps] = await Promise.all([
    sb().from('series_progress').select('item_id, at_seconds, done_at, updated_at, item:series_items!inner(series_id)').eq('user_id', me).order('updated_at', { ascending: false }).limit(LATEST),
    sb().from('series_keeps').select('series_id').eq('user_id', me).order('kept_at', { ascending: false }),
  ]);
  if (marked.error || keeps.error) throw marked.error || keeps.error;
  const rows = (marked.data || []) as unknown as { item_id: string; at_seconds: number; done_at: string | null; updated_at: string; item: { series_id: string } }[];
  const began = Array.from(new Set(rows.map((r) => r.item.series_id)));
  const keptIds = ((keeps.data || []) as { series_id: string }[]).map((k) => k.series_id);
  const ids = Array.from(new Set(began.concat(keptIds)));
  if (!ids.length) return { ...NOTHING, ready: true };
  const [cards, parts, l] = await Promise.all([
    sb().rpc('series_cards', { _ids: ids }),
    began.length ? sb().from('series_items').select('id, series_id, position, section, kind, title, seconds, youtube_id, yt_title, yt_gone, event_id').in('series_id', began).order('position') : Promise.resolve({ data: [] as unknown[], error: null }),
    readLists(),
  ]);
  if (cards.error || parts.error) throw cards.error || parts.error;
  const all = new Map((cards.data as Card[]).filter((c) => c.live).map((c) => [c.id, c]));
  const list = (parts.data || []) as unknown as Part[];
  const dates = list.map((p) => p.event_id).filter((id): id is string => !!id);
  const met = dates.length ? await sb().from('events').select('id, title, date, location, status').in('id', dates) : { data: [] as When[] };
  const events = Object.fromEntries(((met.data || []) as When[]).map((e) => [e.id, e]));
  return {
    ready: true, kinds: l.kinds, kept: keptIds.map((id) => all.get(id)).filter((c): c is Card => !!c),
    going: began.map((id): Going | null => {
      const card = all.get(id);
      const own = rows.filter((r) => r.item.series_id === id);
      return card ? { card, events, parts: list.filter((p) => p.series_id === id), last: own[0].item_id, marks: Object.fromEntries(own.map((r) => [r.item_id, toMark(r)])) } : null;
    }).filter((g): g is Going => !!g),
  };
}
function useMine(me: string): Mine {
  const [mine, setMine] = useState<Mine>(NOTHING);
  useEffect(() => {
    setMine(NOTHING);
    if (!me || !sb()) return undefined;
    let on = true;
    readMine(me).then((m) => { if (on) setMine(m); }, () => { if (on) setMine({ ...NOTHING, ready: true }); });
    return () => { on = false; };
  }, [me]);
  return mine;
}
/** Kept for later or not, and the press that changes it. null until it is known. */
function useKeep(me: string, series: string) {
  const [on, setOn] = useState<boolean | null>(null);
  useEffect(() => {
    setOn(me ? null : false);
    if (!me || !series) return undefined;
    let here = true;
    sb().from('series_keeps').select('series_id').eq('user_id', me).eq('series_id', series).maybeSingle().then(({ data, error }) => { if (here) setOn(error ? false : !!data); });
    return () => { here = false; };
  }, [me, series]);
  const flip = useCallback(async () => {
    const was = !!on;
    setOn(!was);
    const { error } = was ? await sb().from('series_keeps').delete().eq('user_id', me).eq('series_id', series) : await sb().from('series_keeps').insert({ user_id: me, series_id: series });
    if (error) setOn(was);
    return !error;
  }, [on, me, series]);
  return [on, flip] as const;
}

// ── pictures and files ──────────────────────────────────────────────
const fileUrl = (path?: string | null) => (path && sb() ? window.UI.safeUrl(sb().storage.from(BUCKET).getPublicUrl(path).data.publicUrl) || '' : '');
const VIDEO = /^[A-Za-z0-9_-]{11}$/;
/** A video's picture. `large`: the one that fills the top of a page (it has dark bands above and below, which a wide frame cuts off). */
const videoPic = (id?: string | null, large?: boolean) => (id && VIDEO.test(id) ? 'https://i.ytimg.com/vi/' + id + '/' + (large ? 'hqdefault' : 'mqdefault') + '.jpg' : '');
/** Its own picture, else its first video's, else none: what stands there then is the organisation's own colour. */
const picOf = (c: Pick<Card, 'cover' | 'video'>, large?: boolean) => fileUrl(c.cover) || videoPic(c.video, large);

// ── the way to what draws them ──────────────────────────────────────
/**
 * Something of this that stands on another page: its script is fetched when there is something to show, and until then nothing stands there.
 * `when`: there is something. Names: SeriesShelf (an organisation's page), SeriesLearn (Explore), SeriesGoing (Me), SeriesBar (what is playing).
 */
function Spot<P extends object>({ name, when, props }: { name: 'SeriesShelf' | 'SeriesLearn' | 'SeriesGoing' | 'SeriesBar'; when: boolean; props: P }) {
  const [here, setHere] = useState(!!window[name]);
  useEffect(() => {
    let on = true;
    if (when && !here) window.CCLater.load('series').then(() => { if (on) setHere(!!window[name]); }, () => {});
    return () => { on = false; };
  }, [when, here, name]);
  return when && here ? h(window[name] as unknown as ComponentType<P>, props) : null;
}
const PLAYING = 'cc-series-sound';
/** What is playing stays within reach on every screen: a small bar above the navigation, there only while there is a recording. */
function Host() {
  const [on, setOn] = useState(false);
  useEffect(() => {
    const heard = (e: Event) => setOn(!!(e as CustomEvent<boolean>).detail);
    window.addEventListener(PLAYING, heard);
    return () => window.removeEventListener(PLAYING, heard);
  }, []);
  return h(Spot<object>, { name: 'SeriesBar', when: on, props: {} });
}

export const CCSeries = { ALL, BUCKET, PLAYING, PART_ICON, iconOf, readLists, useShelf, forget, nameOf, read, readWords, titleOf, standing, span, clock, mark, useMarks, useMine, useKeep, fileUrl, videoPic, picOf, Spot, Host };
window.CCSeries = CCSeries;
