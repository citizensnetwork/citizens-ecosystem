// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Admin, Explore: what is in every part of Explore, and every listing in one plain table (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  "We must make sure it all is accounted for and no section is found withheld", and lists for admins as "basic low on css tables with
//  filters".
//
//    Parts     a tile for every part, with how many listings it holds. One that is empty says so; a press says what fills it, and a word
//              can be added to the list right there
//    Table     search, filters, a press on a heading sorts. Tick a few and tag them together. A suggestion comes from the listing's own
//              words and waits for a yes
//    Own words what owners wrote themselves. Tied to a word of the list, or to a part of Explore, it fills Explore too
//
//  An admin's word is marked as theirs in the database and the owner can take it off. Reading and rules: tags-lib.tsx, desk-lib.tsx.
//  Words: MapV2Strings.desk. Styles: assets/create.css, "The admin's table". Public surface: window.ListingsDesk.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';
import type { Column, Count, Filter, Line, Sort, Tile } from './desk-lib';
import type { Kind, Words } from './tags-lib';
import type { Row } from './explore-lib';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const D = window.DeskLib;
const T = window.CCTags;
const W = () => window.MapV2Strings.desk;
const PAGE = 100;                                    // lines drawn at once; the rest is a press away
type Sources = Parameters<typeof window.ExploreLib.rowsOf>[0];
interface App { events: Sources['events']; places: Sources['places']; contributors: Sources['contributors']; toast: (words: string, tone?: string) => void }
type Pressed = { target: { value: string } };
type Ticked = { target: { checked: boolean } };

/** How much every listing is opened, pressed and joined (listing_counts, migration 234). null while it is read, or when it can't be. */
function useCounts(live: boolean): Map<string, Count> | null {
  const [n, setN] = useState<Map<string, Count> | null>(null);
  useEffect(() => {
    let on = true;
    const sb = window.CC_SUPABASE;
    if (live && sb) {
      sb.rpc('listing_counts').then((r: { error: unknown; data: ({ entity_type: string; entity_id: string } & Count)[] | null }) => {
        if (on && !r.error) setN(new Map((r.data || []).map((x) => [x.entity_type + ':' + x.entity_id, { views: Number(x.views), taps: Number(x.taps), connects: Number(x.connects) }])));
      }, () => {});
    }
    return () => { on = false; };
  }, [live]);
  return n;
}

const Pick = ({ label, value, options, change, wide }: { label: string; value: string; options: [string, string][]; change: (v: string) => void; wide?: boolean }) => h('label', { 'data-wide': wide ? '' : undefined }, label,
  h('select', { value, onChange: (e: Pressed) => change(e.target.value) }, options.map(([v, t]) => h('option', { key: v, value: v }, t))));
const same = (list: string[]): [string, string][] => Array.from(new Set(list.filter(Boolean))).sort((a, b) => a.localeCompare(b)).map((x) => [x, x]);

/** One field and a button: a new word for a part. */
function AddWord({ label, add }: { label: string; add: (t: string) => Promise<boolean> }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  return h('form', { 'data-desk': 'line', onSubmit: async (e: { preventDefault: () => void }) => { e.preventDefault(); if (busy || !text.trim()) return; setBusy(true); if (await add(text)) setText(''); setBusy(false); } },
    h('input', { type: 'text', value: text, maxLength: 30, 'aria-label': label, placeholder: W().newWord, onChange: (e: Pressed) => setText(e.target.value) }),
    h('button', { type: 'submit', disabled: busy || !text.trim() }, W().add));
}

function ListingsDesk() {
  const S = W();
  const E = window.ExploreLib;
  const app: App = window.useApp();
  const book = T.useBook();
  const words = T.useWords();
  const counts = useCounts(book.live);
  const now = useRef(Date.now()).current;
  const [f, setF] = useState<Filter>(D.NO_FILTER);
  const [order, setOrder] = useState<Sort>({ by: 'views', up: false });
  const [part, setPart] = useState('');
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  const [word, setWord] = useState('');
  const [busy, setBusy] = useState(false);
  const [most, setMost] = useState(PAGE);
  const [open, setOpen] = useState<{ key: string; words: Words } | null>(null);

  const lines = useMemo(() => {
    const said = new Map<string, string>();
    (app.events || []).forEach((x: { id: string; description?: string }) => said.set('event:' + x.id, x.description || ''));
    (app.places || []).forEach((x: { id: string; description?: string }) => said.set('place:' + x.id, x.description || ''));
    (app.contributors || []).forEach((x: { id: string; bio?: string }) => said.set('contributor:' + x.id, x.bio || ''));
    const rows: Row[] = E.rowsOf({ events: app.events, places: app.places, contributors: app.contributors }, [], now, null);
    return D.linesOf(rows, (r) => said.get(r.key) || '', words, book, counts || new Map(), now);
  }, [app.events, app.places, app.contributors, words, book, counts, now]);     // eslint-disable-line react-hooks/exhaustive-deps
  const groups = useMemo(() => D.tilesOf(lines), [lines]);
  const shown = useMemo(() => D.sort(D.pick(lines, f, now), order), [lines, f, order, now]);
  const put = (patch: Partial<Filter>) => { setMost(PAGE); setF({ ...f, ...patch }); };
  const label = (v: string) => T.labelOf(book, v);

  // ── keeping ──
  const keep = async (list: { line: Line; words: Words }[]) => {
    if (busy || !list.length) return false;
    setBusy(true);
    let fine = true;
    for (const x of list) fine = await T.save(x.line.type, x.line.row.id, x.words) && fine;
    setBusy(false);
    app.toast(fine ? S.kept(list.length) : S.failed, fine ? 'gold' : 'red');
    return fine;
  };
  const withWords = (line: Line, more: string[]) => ({ line, words: { ...line.words, find: more.reduce((l, k) => (l.indexOf(k) === -1 && l.length < book.most.find ? l.concat(k) : l), line.words.find) } });
  const chosen = lines.filter((l) => ticked.has(l.row.key));
  const fits = (l: Line) => { const w = T.wordOf(book, word); return !!w && w.kinds.indexOf(l.type as Kind) !== -1; };
  const tag = async () => { if (await keep(chosen.filter(fits).map((l) => withWords(l, [word])))) { setTicked(new Set()); setWord(''); } };
  const yes = async () => { if (await keep(chosen.filter((l) => l.suggest.length).map((l) => withWords(l, l.suggest)))) setTicked(new Set()); };

  /** A word of the list that brings a listing to `id`: the one that says it already, or a new one. Answers its key, or '' when it could not be kept. */
  const wordFor = async (text: string, id: string): Promise<string> => {
    const name = T.own(book, 'event', 'know', text).slice(1);
    if (!name) return '';
    const there = book.words.find((w) => T.fold(w.label) === T.fold(name));
    const table = window.CC_SUPABASE.from('tags');
    const key = there ? there.key : D.keyOf(name, book.words.map((w) => w.key));
    const look = T.fold(name).replace(/[^a-z0-9' -]/g, ' ').replace(/\s+/g, ' ').trim();
    const r = there ? (there.fills.indexOf(id) !== -1 ? { error: null } : await table.update({ fills: there.fills.concat(id) }).eq('key', key))
      : await table.insert({ key, label: name, group_key: book.groups[0].key, look_for: look ? [look] : [], fills: [id] });
    return r.error ? '' : key;
  };
  const addWord = async (text: string) => {
    const key = await wordFor(text, part);
    if (key) await T.reload();
    app.toast(key ? S.wordAdded : S.failed, key ? 'gold' : 'red');
    return !!key;
  };
  // somebody's own word: every listing that says the same is tied with it
  const loose = useMemo(() => {
    const m = new Map<string, { text: string; ids: string[]; names: string[] }>();
    lines.forEach((l) => l.own.forEach((p) => {
      if (p.part !== 'find' || p.key) return;
      const k = T.fold(p.own || '');
      const was = m.get(k) || { text: p.own || '', ids: [], names: [] };
      m.set(k, { text: was.text, ids: was.ids.concat(p.id), names: was.names.concat(l.name) });
    }));
    return Array.from(m.values()).sort((a, b) => b.ids.length - a.ids.length || a.text.localeCompare(b.text));
  }, [lines]);
  const tie = async (x: { text: string; ids: string[] }, to: string) => {
    if (busy || !to) return;
    setBusy(true);
    const key = to.indexOf('part:') === 0 ? await wordFor(x.text, to.slice(5)) : to;
    const r = key ? await window.CC_SUPABASE.from('listing_tags').update({ key }).in('id', x.ids) : { error: true };
    await T.reload();
    setBusy(false);
    app.toast(r.error ? S.failed : S.tied(x.text), r.error ? 'red' : 'gold');
  };

  if (!book.live) return h('p', { 'data-desk': 'none' }, S.notYet);
  const tiles = groups.flatMap((g) => g.tiles);
  const at: Tile | undefined = tiles.find((t) => t.id === part);
  const empty = tiles.filter((t) => t.count === 0).length;
  const day = (ms: number) => (ms ? new Date(ms).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '');
  const allTicked = shown.length > 0 && shown.every((l) => ticked.has(l.row.key));
  const COLUMNS: { by: Column; num?: boolean; cell: (l: Line) => ReactNode }[] = [
    { by: 'views', num: true, cell: (l) => (counts ? l.views : S.unknown) }, { by: 'taps', num: true, cell: (l) => (counts ? l.taps : S.unknown) }, { by: 'connects', num: true, cell: (l) => (counts ? l.connects : S.unknown) },
    { by: 'tags', cell: (l) => h(React.Fragment, null, l.labels.join(', '),
      l.suggest.length ? h('em', null, S.suggested(l.suggest.map(label).join(', '))) : null,
      h('div', null,
        l.suggest.length ? h('button', { type: 'button', disabled: busy, 'aria-label': S.approveFor(l.name), onClick: () => keep([withWords(l, l.suggest)]) }, S.approve) : null,
        h('button', { type: 'button', 'aria-label': S.changeFor(l.name), onClick: () => setOpen({ key: l.row.key, words: l.words }) }, S.change))) },
    { by: 'parts', cell: (l) => l.parts.map(E.partName).join(', ') },
    { by: 'cat', cell: (l) => l.cat }, { by: 'born', cell: (l) => day(l.born) }, { by: 'type', cell: (l) => S.types[l.type as Kind] }, { by: 'owner', cell: (l) => l.owner },
  ];
  const head = (by: Column, num?: boolean) => h('th', { key: by, scope: 'col', 'data-num': num ? '' : undefined, 'aria-sort': order.by === by ? (order.up ? 'ascending' : 'descending') : undefined },
    h('button', { type: 'button', onClick: () => setOrder({ by, up: order.by === by ? !order.up : D.TEXT.indexOf(by) !== -1 }) }, S.columns[by], order.by === by ? h('span', { 'aria-hidden': 'true' }, order.up ? ' \u2191' : ' \u2193') : null));
  const line = open && lines.find((l) => l.row.key === open.key);

  return h('div', { 'data-desk': 'all' },
    h('section', null, h('h3', null, S.parts), h('p', null, S.empty(empty, tiles.length)),
      groups.map((g) => h('div', { key: g.id }, h('h4', null, S.groups[g.id as 'need']), h('div', { 'data-desk': 'tiles' }, g.tiles.map((t) => h('button', {
        key: t.id, type: 'button', 'data-tile': t.id, 'data-empty': t.count === 0 ? '' : undefined, 'aria-pressed': part === t.id ? 'true' : 'false', onClick: () => setPart(part === t.id ? '' : t.id),
      }, E.partName(t.id), h('b', null, t.count === null ? S.services : t.count === 0 ? S.none : t.count)))),
      g.tiles.some((t) => t.id === part) && at ? h('div', { 'data-desk': 'about', role: 'status' },
        h('p', null, at.by === 'tags' ? S.filledBy(book.words.filter((w) => w.fills.indexOf(at.id) !== -1).map((w) => w.label).join(', ')) : S.by[at.by as 'owner']),
        at.by === 'tags' ? h(AddWord, { label: S.wordFor(E.partName(at.id)), add: addWord }) : null,
        at.count ? h('button', { type: 'button', onClick: () => { put({ ...D.NO_FILTER, part: at.id }); const el = document.getElementById('desk-table'); if (el) el.scrollIntoView({ block: 'start' }); } }, S.see) : null) : null))),

    loose.length ? h('section', null, h('h3', null, S.own), h('p', null, S.ownWhy),
      h('div', { 'data-desk': 'scroll' }, h('table', { 'data-own': '' }, h('tbody', null, loose.map((x) => h('tr', { key: x.text }, h('th', { scope: 'row' }, x.text), h('td', null, x.names.join(', ')),
        h('td', null, h('select', { value: '', disabled: busy, 'aria-label': S.tieFor(x.text), onChange: (e: Pressed) => tie(x, e.target.value) }, h('option', { value: '' }, S.tie),
          h('optgroup', { label: S.tieWord }, book.words.map((w) => h('option', { key: w.key, value: w.key }, w.label))),
          h('optgroup', { label: S.tiePart }, E.TAG_PARTS.map((p) => h('option', { key: p, value: 'part:' + p }, E.partName(p)))))))))))) : null,

    h('section', { id: 'desk-table' }, h('h3', null, S.table),
      h('div', { 'data-desk': 'filters' },
        h('label', { 'data-wide': '' }, S.search, h('input', { type: 'search', value: f.q, onChange: (e: Pressed) => put({ q: e.target.value }) })),
        h(Pick, { label: S.show, value: f.show, change: (show) => put({ show }), options: [['', S.all], ...D.SHOWS.map((x): [string, string] => [x, S.shows[x as 'own']])] }),
        h(Pick, { label: S.columns.type, value: f.type, change: (type) => put({ type }), options: [['', S.all], ...(['event', 'place', 'contributor'] as Kind[]).map((x): [string, string] => [x, S.types[x]])] })),
      h('details', null, h('summary', null, S.more), h('div', { 'data-desk': 'filters' },
        h(Pick, { label: S.columns.cat, value: f.cat, change: (cat) => put({ cat }), options: [['', S.all], ...same(lines.map((l) => l.cat))] }),
        h(Pick, { label: S.columns.born, value: f.added, change: (added) => put({ added }), options: [['', S.all], ['7', S.days(7)], ['30', S.days(30)], ['older', S.older]] }),
        h(Pick, { label: S.popular, value: f.popular, change: (popular) => put({ popular }), options: [['', S.all], ...D.POPULARS.map((x): [string, string] => [x, S.populars[x as 'seen']])] }),
        h(Pick, { label: S.columns.parts, value: f.part, change: (p) => put({ part: p }), options: [['', S.all], ...tiles.filter((t) => t.count !== null).map((t): [string, string] => [t.id, E.partName(t.id)])] }),
        h(Pick, { label: S.missing, value: f.missing, change: (missing) => put({ missing }), options: [['', S.all], ...D.MISSES.map((x): [string, string] => [x, S.misses[x as 'photo']])] }),
        h(Pick, { label: S.columns.owner, value: f.owner, change: (owner) => put({ owner }), options: [['', S.all], ...same(lines.map((l) => l.owner))] }),
        h(Pick, { label: S.when, value: f.when, change: (when) => put({ when }), options: [['', S.all], ['week', S.week], ['later', S.later]] }))),
      h('div', { 'data-desk': 'line', role: 'group', 'aria-label': S.doing },
        h('span', { role: 'status' }, chosen.length ? S.ticked(chosen.length) : S.count(shown.length, lines.length)),
        chosen.length ? h(React.Fragment, null,
          h('select', { value: word, 'aria-label': S.pickWord, onChange: (e: Pressed) => setWord(e.target.value) }, h('option', { value: '' }, S.pickWord), book.groups.map((g) => h('optgroup', { key: g.key, label: g.label }, book.words.filter((w) => w.group === g.key).map((w) => h('option', { key: w.key, value: w.key }, w.label))))),
          h('button', { type: 'button', disabled: busy || !chosen.some(fits), onClick: tag }, S.tag),
          chosen.some((l) => l.suggest.length) ? h('button', { type: 'button', disabled: busy, onClick: yes }, S.approveAll) : null) : null,
        Object.values(f).some(Boolean) ? h('button', { type: 'button', onClick: () => put(D.NO_FILTER) }, S.clear) : null),
      h('div', { 'data-desk': 'scroll', tabIndex: 0, role: 'region', 'aria-label': S.table }, h('table', null,
        h('thead', null, h('tr', null,
          h('th', { scope: 'col', 'data-first': '' }, h('label', null, h('input', { type: 'checkbox', checked: allTicked, 'aria-label': S.tickAll, onChange: (e: Ticked) => setTicked(new Set(e.target.checked ? shown.map((l) => l.row.key) : [])) })),
            h('button', { type: 'button', onClick: () => setOrder({ by: 'name', up: order.by === 'name' ? !order.up : true }) }, S.columns.name)),
          COLUMNS.map((c) => head(c.by, c.num)))),
        h('tbody', null, shown.slice(0, most).map((l) => h('tr', { key: l.row.key, 'data-line': l.row.key },
          h('th', { scope: 'row', 'data-first': '' }, h('label', null, h('input', { type: 'checkbox', checked: ticked.has(l.row.key), onChange: () => setTicked((s) => { const n = new Set(s); if (!n.delete(l.row.key)) n.add(l.row.key); return n; }) }), l.name)),
          COLUMNS.map((c) => h('td', { key: c.by, 'data-num': c.num ? '' : undefined, 'data-tags': c.by === 'tags' ? '' : undefined }, c.cell(l)))))))),
      shown.length > most ? h('button', { type: 'button', onClick: () => setMost(most + PAGE) }, S.next(Math.min(PAGE, shown.length - most))) : null,
      h('p', null, S.counted)),

    open && line ? h(window.PortalKit.Pull, { title: line.name, onClose: () => setOpen(null),
      foot: h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy, onClick: async () => { if (await keep([{ line, words: open.words }])) setOpen(null); } }, S.save) },
    h(window.TagPick.Pick, { kind: line.type as Kind, text: line.row.says, category: line.row.cat, value: open.words.find, change: (find: string[]) => setOpen({ key: open.key, words: { ...open.words, find } }) })) : null);
}

window.ListingsDesk = ListingsDesk;
export { ListingsDesk };
