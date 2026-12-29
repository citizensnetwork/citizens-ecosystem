// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the admin's table of listings, with no React and no words (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  "Could we rather use basic low on css tables with filters including filtering by category, dates added, search for keywords, empty,
//  popularity in views, taps, visits, connects."
//
//    linesOf       every listing people can find, with what it carries, the parts of Explore it is in, and what its own text suggests
//    pick, sort    the lines a set of filters leaves, in the order of one column
//    tilesOf       every part of Explore and how much is in it. Empty is empty: nothing is made up to fill one
//    keyOf         the key of a new word
//
//  Visits in person are not counted anywhere in Connect, so there is no column for them.
//  Unit-tested in deskLib.test.ts. The screen: listings-desk.tsx. Public surface: window.DeskLib.
// ════════════════════════════════════════════════════════════════════
import type { Row } from './explore-lib';
import type { Book, Put, Words } from './tags-lib';

export interface Count { views: number; taps: number; connects: number }
export interface Line {
  row: Row; name: string; type: string; cat: string; owner: string; born: number; when: number;
  words: Words; own: Put[]; labels: string[]; parts: string[]; suggest: string[]; missing: string[]; hay: string;
  views: number; taps: number; connects: number;
}
export const NO_FILTER = { q: '', show: '', type: '', cat: '', added: '', popular: '', part: '', missing: '', owner: '', when: '' };
export type Filter = typeof NO_FILTER;
export type Column = 'name' | 'views' | 'taps' | 'connects' | 'tags' | 'parts' | 'cat' | 'born' | 'type' | 'owner';
export interface Sort { by: Column; up: boolean }

const DAY = 86400000;
const WEEK_AHEAD = 7;
const PLAIN = ['search', 'map', 'days', 'fresh'];             // where a listing is anyway: being only there is being in no part of its own
/** The things a listing is better with, and how each is told from its row. */
const MISSING: [string, (r: Row, text: string) => boolean][] = [['photo', (r) => !r.photo], ['words', (_r, text) => !text.trim()], ['spot', (r) => !r.pinned && !r.online]];

export function linesOf(rows: Row[], textOf: (r: Row) => string, words: Map<string, Put[]>, book: Book, counts: Map<string, Count>, now: number): Line[] {
  const T = window.CCTags;
  const E = window.ExploreLib;
  const dates = new Map<string, number>();
  rows.forEach((r) => { if (r.series) dates.set(r.series, (dates.get(r.series) || 0) + 1); });
  return rows.map((row) => {
    const puts = words.get(row.key) || [];
    const has = T.wordsOf(puts);
    const labels = has.find.concat(has.know).map((v) => T.labelOf(book, v)).filter(Boolean);
    const seen = new Set(puts.map((p) => p.key || ''));       // what is on, and what somebody took off: neither is suggested
    const text = textOf(row);
    const n = counts.get(row.key);
    const line = {
      row, name: row.title, type: row.type, cat: row.type === 'event' ? row.kindWord : row.what, owner: row.type === 'contributor' ? row.title : row.ownerName, born: row.born || 0, when: row.start,
      words: has, own: puts.filter((p) => p.own && !p.off), labels, parts: E.partsOf(row, now, !!row.series && (dates.get(row.series) || 0) > 1),
      suggest: T.saidIn(book, row.type, row.title + '. ' + text).filter((k) => !seen.has(k)).slice(0, Math.max(0, book.most.find - has.find.length)),
      missing: MISSING.filter(([, test]) => test(row, text)).map(([id]) => id), hay: '',
      views: n ? n.views : 0, taps: n ? n.taps : 0, connects: n ? n.connects : 0,
    };
    line.hay = T.fold([line.name, line.cat, line.owner, row.where, text].concat(labels, line.suggest.map((k) => T.labelOf(book, k)), line.parts.map(E.partName)).join(' '));
    return line;
  });
}

const SHOW: Record<string, (l: Line) => boolean> = {
  suggest: (l) => l.suggest.length > 0,
  untagged: (l) => !l.words.find.length,
  nowhere: (l) => l.parts.every((p) => PLAIN.indexOf(p) !== -1),
  own: (l) => l.own.some((p) => p.part === 'find' && !p.key),
};
const POPULAR: Record<string, (l: Line) => boolean> = {
  unseen: (l) => !l.views, seen: (l) => l.views > 0, taps: (l) => l.taps > 0, connects: (l) => l.connects > 0,
};
export const SHOWS = Object.keys(SHOW);
export const POPULARS = Object.keys(POPULAR);
export const MISSES = MISSING.map(([id]) => id);

export function pick(lines: Line[], f: Filter, now: number): Line[] {
  const q = window.CCTags.fold(f.q).trim().split(/\s+/).filter(Boolean);
  const old = (l: Line) => (l.born ? (now - l.born) / DAY : Infinity);
  const ahead = (l: Line) => (l.when - now) / DAY;
  return lines.filter((l) => q.every((w) => l.hay.indexOf(w) !== -1)
    && (!f.show || SHOW[f.show](l)) && (!f.popular || POPULAR[f.popular](l))
    && (!f.type || l.type === f.type) && (!f.cat || l.cat === f.cat) && (!f.owner || l.owner === f.owner)
    && (!f.part || l.parts.indexOf(f.part) !== -1) && (!f.missing || l.missing.indexOf(f.missing) !== -1)
    && (!f.added || (f.added === 'older' ? old(l) > 30 : old(l) <= Number(f.added)))
    && (!f.when || (l.type === 'event' && (f.when === 'week') === (ahead(l) < WEEK_AHEAD))));
}

const BY: Record<Column, (l: Line) => string | number> = {
  name: (l) => l.name, views: (l) => l.views, taps: (l) => l.taps, connects: (l) => l.connects, tags: (l) => l.labels.length, parts: (l) => l.parts.length,
  cat: (l) => l.cat, born: (l) => l.born, type: (l) => l.type, owner: (l) => l.owner,
};
export const TEXT: Column[] = ['name', 'cat', 'type', 'owner'];
export function sort(lines: Line[], s: Sort): Line[] {
  const of = BY[s.by];
  return lines.slice().sort((a, b) => {
    const [x, y] = [of(a), of(b)];
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y))) * (s.up ? 1 : -1) || a.name.localeCompare(b.name);
  });
}

/** How a part gets filled: by tags, by its owner's own switch, by services people offer, or by itself. */
export type By = 'tags' | 'owner' | 'services' | 'self';
export interface Tile { id: string; count: number | null; by: By }
export function tilesOf(lines: Line[]): { id: string; tiles: Tile[] }[] {
  const E = window.ExploreLib;
  const tile = (id: string): Tile => {
    const reason = E.reasonOf(id);
    const services = !!(reason && reason.reason.services);
    return { id, by: E.TAG_PARTS.indexOf(id) !== -1 ? 'tags' : services ? 'services' : E.OWN_PARTS.indexOf(id) !== -1 ? 'owner' : 'self', count: services ? null : lines.filter((l) => l.parts.indexOf(id) !== -1).length };
  };
  return [
    { id: 'need', tiles: E.REASONS.map(({ reason }) => tile(reason.id)) },
    { id: 'explore', tiles: ['days', 'joining', 'lessons', 'artists', 'biz', 'fresh', 'sites'].map(tile) },
    { id: 'where', tiles: E.WHERE_TO.map((w) => tile(w.id)) },
    { id: 'near', tiles: ['near-eat', 'near-worship', 'near-serve', 'near-meet'].map(tile) },
  ];
}

/** "Soup swap" is soup-swap; a number behind it when that one is taken. */
export function keyOf(label: string, taken: string[]): string {
  const key = window.CCTags.fold(label).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 36).replace(/-$/, '') || 'word';
  let out = key;
  for (let i = 2; taken.indexOf(out) !== -1; i++) out = key + '-' + i;
  return out;
}

export const DeskLib = { NO_FILTER, linesOf, pick, sort, tilesOf, keyOf, SHOWS, POPULARS, MISSES, TEXT };
window.DeskLib = DeskLib;
