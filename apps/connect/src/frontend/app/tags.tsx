// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — choosing the words of a listing (founder, 2026-12-27 and 2026-12-29)
//  ------------------------------------------------------------------
//    Pick       what it is found by: the ones it has, the ones worth adding, a field that finds the rest, and all of them in their groups.
//               Nothing answers what was typed? It becomes a word of their own
//    Own        one small button that turns into a field: "Add your own"
//    Chip       one word, on or off
//
//  The wizard (create.tsx) and the page editor (studio.tsx) draw the same two. Rules and reading: tags-lib.tsx. Words:
//  MapV2Strings.tags. Styles: assets/create.css. Public surface: window.TagPick.
// ════════════════════════════════════════════════════════════════════
import type { Book, Kind, Part, Words } from './tags-lib';

const h = React.createElement;
const { useState, useRef, useEffect } = React;
const L = window.CCTags;
const W = () => window.MapV2Strings.tags;
const OFFERED = 6;                  // words offered at once, before "All words"

/** `guess`: nobody said it, it was worked out. */
function Chip({ label, on, go, guess, id }: { label: string; on: boolean; go: () => void; guess?: boolean; id?: string }) {
  return h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-word': id, 'data-guess': guess ? '' : undefined, 'aria-pressed': on ? 'true' : 'false', onClick: go },
    h(window.Icon, { name: on ? 'Check' : 'Plus', size: 16, 'aria-hidden': true }), label);
}

/** "Add your own": a field once it is pressed, that stays open for the next one. add: false when there is no room or it is no word. */
function Own({ add, label, max }: { add: (text: string) => boolean; label?: string; max: number }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => { if (open && field.current) field.current.focus({ preventScroll: true }); }, [open]);
  const go = () => { if (!text.trim()) { setOpen(false); return; } if (add(text)) setText(''); };
  if (!open) return h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', onClick: () => setOpen(true) }, h(window.Icon, { name: 'Pencil', size: 16, 'aria-hidden': true }), label || W().own);
  return h('form', { 'data-mv2': 'wz-own', onSubmit: (e: { preventDefault: () => void }) => { e.preventDefault(); go(); } },
    h('input', { ref: field, type: 'text', value: text, maxLength: max, 'aria-label': label || W().own, placeholder: W().ownHint, autoComplete: 'off', enterKeyHint: 'done',
      onChange: (e: { target: { value: string } }) => setText(e.target.value), onBlur: go }),
    h('button', { type: 'submit', 'aria-label': W().add, disabled: !text.trim() }, h(window.Icon, { name: 'Plus', size: 18, 'aria-hidden': true })));
}

/** The words that are worth offering: what their own text says, then what goes with this kind of listing. */
export function offers(book: Book, kind: Kind, text: string, category: string, has: string[]) {
  const hint = book.hints.find((x) => x.kind === kind && x.category === category);
  const list = L.saidIn(book, kind, text).concat(hint ? hint.suggest : [], book.words.filter((w) => w.kinds.indexOf(kind) !== -1).map((w) => w.key));
  return list.filter((k, i) => list.indexOf(k) === i && has.indexOf(k) === -1 && !!L.wordOf(book, k)).slice(0, OFFERED);
}

interface PickProps { kind: Kind; text: string; category: string; value: string[]; guess?: boolean; change: (list: string[]) => void }
function Pick({ kind, text, category, value, guess, change }: PickProps) {
  const S = W();
  const book = L.useBook();
  const [q, setQ] = useState('');
  const [every, setEvery] = useState(false);
  const most = book.most.find;
  const full = value.length >= most;
  const flip = (v: string) => change(L.flip(value, v, most));
  const chip = (v: string) => h(Chip, { key: v, id: v, label: L.labelOf(book, v), on: value.indexOf(v) !== -1, guess: guess && value.indexOf(v) !== -1, go: () => flip(v) });
  const found = L.find(book, kind, q).filter((k) => value.indexOf(k) === -1).slice(0, OFFERED);
  const mine = q.trim() ? L.own(book, kind, 'find', q) : '';
  const known = !mine || !L.isOwn(mine) || value.some((v) => L.fold(v) === L.fold(mine));      // already on the list, or already theirs
  const add = () => { if (mine && !full) { if (value.indexOf(mine) === -1) flip(mine); setQ(''); } };
  if (!book.live) return null;
  return h('div', { 'data-mv2': 'wz-tags' },
    h('form', { 'data-mv2': 'wz-find', role: 'search', onSubmit: (e: { preventDefault: () => void }) => { e.preventDefault(); if (found.length && known) { flip(found[0]); setQ(''); } else add(); } },
      h(window.Icon, { name: 'Search', size: 18, 'aria-hidden': true }),
      h('input', { type: 'search', value: q, 'aria-label': S.find, placeholder: S.findHint, autoComplete: 'off', enterKeyHint: 'done', maxLength: 30, onChange: (e: { target: { value: string } }) => setQ(e.target.value) })),
    h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': S.title, 'data-tag-chips': '' },
      value.map(chip),
      q.trim() ? found.map(chip) : full ? null : offers(book, kind, text, category, value).map(chip),
      mine && !known && !full ? h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', onClick: add }, h(window.Icon, { name: 'Pencil', size: 16, 'aria-hidden': true }), S.addThis(mine.slice(1))) : null,
      q.trim() || full ? null : h(Own, { max: 30, add: (t) => { const v = L.own(book, kind, 'find', t); if (!v) return false; if (value.indexOf(v) === -1) flip(v); return true; } })),
    h('div', { 'data-mv2': 'wz-more' },
      h('button', { type: 'button', 'data-mv2': 'portal-link', 'aria-expanded': every ? 'true' : 'false', onClick: () => setEvery(!every) }, every ? S.fewer : S.every),
      h('p', { 'data-mv2': 'wz-fine', role: 'status' }, full ? S.full(most) : S.count(value.length, most))),
    every ? book.groups.map((g) => {
      const list = book.words.filter((w) => w.group === g.key && w.kinds.indexOf(kind) !== -1);
      return list.length ? h('div', { key: g.key, 'data-mv2': 'wz-group' }, h('h3', null, g.label), h('div', { 'data-mv2': 'wz-chips' }, list.map((w) => chip(w.key)))) : null;
    }) : null);
}

/** The words of one part of a form, changed: what the other part holds stays as it is. */
export const withPart = (words: Words | null | undefined, part: Part, list: string[]): Words => ({ ...L.clean(words), [part]: list });

export const TagPick = { Pick, Own, Chip, offers, withPart };
window.TagPick = TagPick;
