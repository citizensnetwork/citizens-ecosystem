// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — courses, playlists and recordings, where people come across them (founder, 2027-01-01)
//  ------------------------------------------------------------------
//    Card          one of them: its picture with the edges of more behind it, what it is, and how much is in it
//    SeriesShelf   the row on an organisation's page and in its pull-up, and all of theirs in a sheet
//    SeriesLearn   Explore's "Learn something": every kind there is as a pill, a row, and the ones that meet in person
//    SeriesGoing   Me: what somebody is busy with, its dates, and what they kept for later
//
//  Each is drawn only when there is something in it (CCSeries.Spot). Fetched with the group 'series' (later.tsx).
//  Words: MapV2Strings.series; the kinds' own come from the database. Styles: assets/series.css. Tests: series.test.tsx.
//  Public surface: window.SeriesCard, SeriesShelf, SeriesLearn, SeriesGoing.
// ════════════════════════════════════════════════════════════════════
import type { Card, Going, Kind, Mine, Part } from './series-lib';

const h = React.createElement;
const { useState } = React;
const S = window.CCSeries;
const K = window.ExploreKit;
const T = () => window.MapV2Strings.series;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

interface App { realUser: { id: string } | null; go: (page: string, params?: object) => void }
const useApp = () => window.useApp() as unknown as App;
const kindOf = (kinds: Kind[], key: string) => kinds.find((k) => k.key === key) || null;
const countOf = (c: Card, kind: Kind | null) => (kind ? T().count(c.parts, kind.part, kind.parts) : '');
const colour = (c: Pick<Card, 'by_category'>) => K.toneOf({ category: c.by_category || undefined });

/** What stands for one of them: its picture, or its organisation's colour with the kind's own icon. */
function Cover({ card, kind, large }: { card: Pick<Card, 'cover' | 'video' | 'by_category'>; kind: Kind | null; large?: boolean }) {
  const src = S.picOf(card, large);
  return h('span', { className: 'sr-pic', style: { '--who': colour(card) } as React.CSSProperties }, h(Glyph, { name: S.iconOf(kind), size: 34 }), src ? h(K.Pic, { key: src, src }) : null);
}
/** `by`: say whose it is (Explore), else only how much there is (their own page). */
function SeriesCard({ card, kind, by, go }: { card: Card; kind: Kind | null; by?: boolean; go: () => void }) {
  const count = countOf(card, kind);
  const sub = by && card.by ? card.by : card.live ? count : T().draft;
  return h('button', { type: 'button', className: 'sr-card', 'data-series': card.slug, 'data-kind': card.kind, style: { '--who': colour(card) } as React.CSSProperties, onClick: go },
    h('span', { className: 'sr-stack' }, h('i', { 'aria-hidden': 'true' }), h('i', { 'aria-hidden': 'true' }), h('span', null, h(Cover, { card, kind }), kind ? h('span', { className: 'sr-kind' }, h(Glyph, { name: S.iconOf(kind), size: 15 }), kind.label) : null)),
    h('b', null, card.title), sub ? h('small', null, by && count ? sub + ', ' + count : sub) : null);
}
const open = (app: App, card: Card, item?: string) => () => app.go('series', item ? { slug: card.slug, item } : { slug: card.slug });

/** The kinds that are there, as pills. Nothing to choose with one kind. */
function useKinds(cards: Card[], kinds: Kind[]) {
  const [at, setAt] = useState('');
  const here = kinds.filter((k) => cards.some((c) => c.kind === k.key));
  const on = here.some((k) => k.key === at) ? at : '';
  const pills = here.length > 1 ? h(K.Pills, { label: T().which, list: [{ id: 'all', label: T().every, on: !on, go: () => setAt('') }].concat(here.map((k) => ({ id: k.key, label: k.plural, on: on === k.key, go: () => setAt(k.key) }))) }) : null;
  return { pills, list: on ? cards.filter((c) => c.kind === on) : cards };
}

function AllOf({ name, cards, kinds, onClose }: { name: string; cards: Card[]; kinds: Kind[]; onClose: () => void }) {
  const app = useApp();
  const { pills, list } = useKinds(cards, kinds);
  window.useBackGuard(true, onClose);
  return h(K.Sheet, { id: 'series', title: T().shelf, why: T().allOf(name), stacked: false, onBack: onClose, onClose },
    pills, h('div', { className: 'sr-grid' }, list.map((c) => h(SeriesCard, { key: c.id, card: c, kind: kindOf(kinds, c.kind), go: open(app, c) }))));
}
/** On an organisation's page. A draft is among them for its own team alone: the database gives it to nobody else. */
function SeriesShelf({ name, cards, kinds }: { name: string; cards: Card[]; kinds: Kind[] }) {
  const app = useApp();
  const [all, setAll] = useState(false);
  return h('section', { className: 'ex sr-shelf', 'data-section': 'series', 'aria-label': T().shelf },
    h(K.Head, { title: T().shelf, tight: true, link: cards.length > 1 ? T().all : undefined, go: () => setAll(true) }),
    h(K.Side, { className: 'sr-row' }, cards.map((c) => h(SeriesCard, { key: c.id, card: c, kind: kindOf(kinds, c.kind), go: open(app, c) }))),
    all ? h(AllOf, { name, cards, kinds, onClose: () => setAll(false) }) : null);
}

const FEW = 12;
const MEETS = 4;
/** In Explore. `q`: only what says these words (the search there). */
function SeriesLearn({ cards, kinds }: { cards: Card[]; kinds: Kind[] }) {
  const app = useApp();
  const { pills, list } = useKinds(cards, kinds);
  const M = window.MapV2Time;
  const meets = list.filter((c) => !!c.next).sort((a, b) => String(a.next).localeCompare(String(b.next))).slice(0, MEETS);
  return h('div', { className: 'sr-learn' }, pills,
    h(K.Side, { className: 'sr-row' }, list.slice(0, FEW).map((c) => h(SeriesCard, { key: c.id, card: c, kind: kindOf(kinds, c.kind), by: true, go: open(app, c) }))),
    meets.length ? h(React.Fragment, null, h(K.Head, { title: T().meets, dates: true }), h(K.Lines, { rows: meets.map((c) => ({
      key: c.id, icon: 'cal' as const, gold: true, title: c.title, sub: [T().starts(M.dateLine(c.next || '')), c.by].filter(Boolean).join(', '), go: open(app, c) })) })) : null);
}

// ── Me ──────────────────────────────────────────────────────────────
const SHOWN = 4;
function GoingCard({ g, kind, app }: { g: Going; kind: Kind | null; app: App }) {
  const { card, parts, marks, events } = g;
  const at = S.standing(parts, marks);
  const last = parts.find((p) => p.id === g.last);
  const left = last && last.seconds && marks[last.id] && marks[last.id].at > 0 && !marks[last.id].done ? last.seconds - marks[last.id].at : 0;
  // a playlist is watched on YouTube's player, which doesn't say how far somebody is: it opens at the last one, and has no bar
  const counts = card.kind !== 'playlist';
  const to: Part | undefined = !counts || left > 0 ? last : parts[at.next] || parts[0];
  const sub = !counts ? (last ? T().last(S.titleOf(last, events)) : '') : left > 0 && last ? S.titleOf(last, events) + ', ' + T().left(S.clock(left)) : at.all ? T().allDone : to ? T().nextUp(S.titleOf(to, events)) : '';
  const pct = left > 0 && last && last.seconds ? ((at.done + marks[last.id].at / last.seconds) / parts.length) * 100 : at.pct;
  return h('button', { type: 'button', className: 'sr-going', 'data-series': card.slug, onClick: open(app, card, to && to.id) },
    h(Cover, { card, kind }), h('span', null, h('b', null, card.title), sub ? h('small', null, sub) : null,
      counts ? h('span', { className: 'sr-line', role: 'progressbar', 'aria-label': card.title, 'aria-valuemin': 0, 'aria-valuemax': 100, 'aria-valuenow': Math.round(pct) }, h('i', { style: { width: pct + '%' } })) : null));
}
function SeriesGoing({ going, kept, kinds }: Mine) {
  const app = useApp();
  const Part = window.MeIdentity.Part;
  const M = window.MapV2Time;
  const now = Date.now();
  const busy = going.slice(0, SHOWN);
  const dates = going.flatMap((g) => g.parts.filter((p) => p.event_id && g.events[p.event_id] && g.events[p.event_id].status === 'published' && Date.parse(g.events[p.event_id].date) > now).map((p) => ({ g, p, e: g.events[p.event_id as string] })))
    .sort((a, b) => a.e.date.localeCompare(b.e.date)).slice(0, SHOWN);
  return h(React.Fragment, null,
    busy.length ? h('div', { 'data-me': 'going' }, h(Part, { title: T().going }, busy.map((g) => h(GoingCard, { key: g.card.id, g, kind: kindOf(kinds, g.card.kind), app })),
      h('p', { className: 'sr-only-you' }, h(Glyph, { name: 'Lock', size: 15 }), T().onlyYou))) : null,
    dates.length ? h(Part, { title: T().dates }, dates.map(({ g, p, e }) => h('button', { key: p.id, type: 'button', className: 'me-row', onClick: open(app, g.card, p.id) },
      h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'CalendarDays', size: 20 })), h('span', null, h('b', null, S.titleOf(p, g.events)), h('small', null, [M.dateLine(e.date), g.card.title].filter(Boolean).join(', ')))))) : null,
    kept.length ? h('div', { 'data-me': 'kept' }, h(Part, { title: T().keptFor }, kept.map((c) => h('button', { key: c.id, type: 'button', className: 'me-row', 'data-series': c.slug, onClick: open(app, c) },
      h(Cover, { card: c, kind: kindOf(kinds, c.kind) }), h('span', null, h('b', null, c.title), c.by ? h('small', null, c.by) : null))))) : null);
}

export { SeriesCard, SeriesShelf, SeriesLearn, SeriesGoing };
export const SeriesCover = Cover;
window.SeriesCard = SeriesCard;
window.SeriesCover = SeriesCover;
window.SeriesShelf = SeriesShelf;
window.SeriesLearn = SeriesLearn;
window.SeriesGoing = SeriesGoing;
