// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — putting a listing in order: its parts, and its buttons (founder, 2026-12-29)
//  ------------------------------------------------------------------
//    Sorter    a list to drag, or to move with the arrow keys; each line can be renamed or put away
//    Buttons   "two hero buttons ... and have the rest of the buttons interchangeable": Connect and the main two as people see them, and
//              under them every other button in its order. Press one of the two, then the button that belongs there
//    Event     both of them for one event, in the wizard while it is made and in the editor after (create.tsx, studio.tsx). It is kept with that
//              event (listing_details, migration 237); until somebody changes it, it is as their other events are
//
//  An organisation and its places have theirs in the page editor (page-look.tsx). Nothing without anything behind it is in a list.
//  Rules: page-look-lib.tsx (arranged, asSetOut, moveTo). Words: MapV2Strings.arrange. Styles: assets/create.css, "The order". Public surface: window.Arrange.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode, PointerEvent, KeyboardEvent } from 'react';
import type { Arranged } from './page-look-lib';
import type { Details } from './listing-details';

const h = React.createElement;
const { useState, useRef } = React;
const P = window.PageLookLib;
const W = () => window.MapV2Strings.arrange;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });
const FACE: Record<string, string> = { directions: 'Navigation', contact: 'Phone', message: 'MessageCircle', volunteer: 'HandHeart', apply: 'UserPlus', website: 'Globe', share: 'Share2', consider: 'Star', save: 'Bookmark', email: 'Mail', calendar: 'CalendarPlus', qr: 'QrCode' };
const buttonName = (k: string) => (window.MapV2Strings.portal.look.button as Record<string, string>)[k] || '';

interface SorterProps {
  /** What is in the list, and everything it stands among: what has nothing in it keeps its place (PageLookLib.moveTo). */
  rows: string[]; all: string[]; label: (k: string) => string; put: (all: string[], merge?: string) => void;
  off: string[]; flip: (k: string) => void; stays?: (k: string) => boolean; middle: (k: string) => ReactNode;
  /** In place of the switch: what the line ends with. */
  end?: (k: string) => ReactNode;
}
function Sorter({ rows, all, label, put, off, flip, stays, middle, end }: SorterProps) {
  const list = useRef<HTMLUListElement>(null);
  const [drag, setDrag] = useState<{ k: string; dy: number } | null>(null);
  const start = useRef({ y: 0, step: 1, turn: 0 });
  const to = (k: string, by: number, merge?: string) => { const at = rows.indexOf(k); put(P.moveTo(all, rows, at, at + by), merge); };
  const down = (k: string) => (e: PointerEvent<HTMLButtonElement>) => {
    const li = e.currentTarget.closest('li');
    if (!li) return;
    e.preventDefault();
    e.currentTarget.focus({ preventScroll: true });
    if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId);
    const gap = list.current ? parseFloat(getComputedStyle(list.current).rowGap) || 0 : 0;
    start.current = { y: e.clientY, step: li.getBoundingClientRect().height + gap, turn: start.current.turn + 1 };
    setDrag({ k, dy: 0 });
  };
  const move = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag) return;
    let dy = e.clientY - start.current.y;
    const at = rows.indexOf(drag.k);
    const by = Math.max(-at, Math.min(rows.length - 1 - at, Math.round(dy / start.current.step)));
    if (by) { to(drag.k, by, 'drag' + start.current.turn); start.current.y += by * start.current.step; dy -= by * start.current.step; }
    setDrag({ ...drag, dy });
  };
  const key = (k: string) => (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (!by) return;
    e.preventDefault();
    const at = rows.indexOf(k);
    if (at + by >= 0 && at + by < rows.length) to(k, by);
  };
  const drop = () => setDrag(null);
  return h('ul', { ref: list, 'data-mv2': 'pl-order', role: 'list' }, rows.map((k) => {
    const away = off.indexOf(k) !== -1;
    const held = !!drag && drag.k === k;
    return h('li', { key: k, 'data-row': k, 'data-off': away ? '' : undefined, 'data-held': held ? '' : undefined, style: held && drag ? { transform: 'translateY(' + drag.dy + 'px)' } : undefined },
      h('button', { type: 'button', 'data-mv2': 'pl-grip', 'aria-label': W().move(label(k)), onPointerDown: down(k), onPointerMove: move, onPointerUp: drop, onPointerCancel: drop, onKeyDown: key(k) }, h(Glyph, { name: 'GripVertical', size: 20 })),
      middle(k),
      end ? end(k) : stays && stays(k) ? h('small', null, W().always) : h('button', { type: 'button', role: 'switch', 'aria-checked': away ? 'false' : 'true', 'aria-label': W().show(label(k)), 'data-mv2': 'pl-switch', onClick: () => flip(k) }, h('i')));
  }));
}

type Order = Pick<Arranged, 'first' | 'rest' | 'away'>;
interface ButtonsProps {
  value: Order; set: (patch: Partial<Order>, merge?: string) => void;
  /** The buttons with something behind them, and those that can be a main one. `ordered`: the others can be put in order (migration 237). */
  can: string[]; main: string[]; ordered: boolean;
}
function Buttons({ value, set, can, main, ordered }: ButtonsProps) {
  const N = W();
  const { first, rest, away } = value;
  const two = first.filter((k) => can.indexOf(k) !== -1);
  const [spot, setSpot] = useState(() => (two.length < P.FIRST_TWO ? two.length : 0));
  const fits = (k: string) => can.indexOf(k) !== -1 && !!buttonName(k);
  const others = (ordered ? rest : main).filter((k) => fits(k) && two.indexOf(k) === -1);
  /** That button in the place that is waiting; the one that stood there goes back to its own among the others. */
  const lift = (k: string) => {
    const next = two.slice();
    next[Math.min(spot, next.length)] = k;
    set({ first: next, away: away.filter((x) => x !== k) });
    setSpot((spot + 1) % P.FIRST_TWO);
  };
  return h(React.Fragment, null,
    h('div', { 'data-mv2': 'pl-main', role: 'group', 'aria-label': N.main },
      h('span', { 'data-mv2': 'pl-face', 'data-fixed': '' }, h(Glyph, { name: 'Heart', size: 20 }), h('span', null, window.MapV2Strings.sheet.connect)),
      Array.from({ length: P.FIRST_TWO }, (_, i) => {
        const k = two[i];
        return h('button', { key: i, type: 'button', 'data-mv2': 'pl-face', 'data-main': k || '', 'data-empty': k ? undefined : '', 'aria-pressed': spot === i ? 'true' : 'false', 'aria-label': N.spot(i + 1, k ? buttonName(k) : N.pick), onClick: () => setSpot(i) },
          h(Glyph, { name: k ? FACE[k] : 'Plus', size: 20 }), h('span', null, k ? buttonName(k) : N.pick));
      })),
    h('p', { 'data-mv2': 'wz-fine' }, N.mainWhy),
    others.length ? h('h3', { 'data-mv2': 'wz-h' }, ordered ? N.others : N.swap) : null,
    others.length && ordered ? h(Sorter, { rows: others, all: rest, label: buttonName, off: away, put: (list, merge) => set({ rest: list }, merge), flip: (k) => set({ away: away.indexOf(k) === -1 ? away.concat(k) : away.filter((x) => x !== k) }),
      middle: (k) => (main.indexOf(k) === -1 ? h('b', null, buttonName(k)) : h('button', { type: 'button', 'data-mv2': 'pl-lift', 'data-button': k, 'aria-label': N.lift(buttonName(k)), onClick: () => lift(k) }, h(Glyph, { name: FACE[k], size: 18 }), h('span', null, buttonName(k)))) })
      : others.length ? h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': N.swap }, others.map((k) => h('button', { key: k, type: 'button', 'data-mv2': 'wz-chip', 'data-button': k, 'aria-label': N.lift(buttonName(k)), onClick: () => lift(k) }, h(Glyph, { name: FACE[k], size: 16 }), buttonName(k)))) : null);
}

// ── an event ────────────────────────────────────────────────────────
type Groups = Parameters<typeof P.arranged>[2];
interface Listed { id: string; organizerId?: string; gallery?: string[]; coverPhoto?: string; status?: string }
interface EventProps { details: Details; set: (details: Details) => void; groups: Groups; item: Listed; only?: 'order' | 'buttons' }

/** What there is to show in an event of theirs: its photos, and what its organisation has beside it. What an event says about itself is always there. */
function useSeen(item: Listed): string[] {
  const app = window.useApp() as unknown as { contributors: { id: string; slug?: string }[]; events: Listed[]; newsPosts: { contributorId: string }[] };
  const org = app.contributors.find((c) => c.id === item.organizerId);
  const [detail] = window.MapV2Sheet.useDetail(org && org.slug, !!(org && org.slug));
  const V = window.MapV2Sheet.videos;
  const accounts = ((detail.data && detail.data.socials) || []).filter((a: unknown) => V.exploreItems(a).length > 0);
  const own = org ? window.ListingPullUp.ownRows(item, 'event', org.id, app.events, app.newsPosts, [], Date.now()) : { events: [], posts: [] };
  const has: Record<string, boolean> = { gallery: window.MapV2Gallery.photosOf(item).length > (item.coverPhoto ? 1 : 0), events: own.events.length > 0, posts: own.posts.length > 0, socials: accounts.length > 0 };
  return (window.CCPortal.always('event') as string[]).concat(Object.keys(has).filter((k) => has[k]));
}
const live = (groups: Groups) => P.ordersAll(groups, 'event');

function EventOrder({ details, set, groups, item, only }: EventProps) {
  const N = W();
  const app = window.useApp();
  const [at, setAt] = useState<'order' | 'buttons'>(only || 'order');
  const seen = useSeen(item);
  const now = P.arranged('event', details, groups);
  const put = (patch: Partial<Arranged>) => set({ ...details, ...P.asSetOut({ ...now, ...patch }, 'event', groups) });
  const lacks = window.Studio.lacksFor('event', item, app);
  const button = P.groupOf(groups, 'event', 'button');
  const always: string[] = window.CCPortal.always('event');
  const label = (k: string) => N.parts[k as 'details'] || k;
  const own = !!(details.sections || details.buttons || details.rest);
  return h(React.Fragment, null,
    only ? null : h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': N.which }, (['order', 'buttons'] as const).map((id) => h('button', { key: id, type: 'button', 'data-mv2': 'wz-chip', 'data-show': id, 'aria-pressed': at === id ? 'true' : 'false', onClick: () => setAt(id) }, N.tabs[id]))),
    at === 'order' ? h(Sorter, { rows: now.order.filter((k) => seen.indexOf(k) !== -1), all: now.order, label, off: now.off, stays: (k) => always.indexOf(k) !== -1,
      put: (order) => put({ order }), flip: (k) => put({ off: now.off.indexOf(k) === -1 ? now.off.concat(k) : now.off.filter((x) => x !== k) }), middle: (k) => h('b', null, label(k)) })
      : h(Buttons, { value: now, set: put, can: now.rest.concat(now.first).filter((k, i, all) => all.indexOf(k) === i && !lacks(k)), main: button ? button.options : [], ordered: true }),
    h('p', { 'data-mv2': 'wz-fine' }, at === 'order' ? N.last : N.eventButtons),
    own ? h('div', { 'data-mv2': 'wz-chips' }, h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-usual': '', onClick: () => set({ ...details, sections: null, buttons: null, rest: null }) }, h(Glyph, { name: 'RotateCcw', size: 16 }), N.usual)) : null);
}

export const Arrange = { Sorter, Buttons, Event: EventOrder, live, FACE, buttonName };
window.Arrange = Arrange;
