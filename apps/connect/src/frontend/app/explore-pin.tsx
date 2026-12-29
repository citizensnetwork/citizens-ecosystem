// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a pin on the map, opened: Explore's cards and Explore's listing in the map's own panel (founder, 2026-12-27)
//  ------------------------------------------------------------------
//  "Bring them to operating and looking the same", and keep what the map does: the row of cards goes on through every pin around the
//  one that was pressed, either way, and under a listing there is always more to go down to.
//
//  The panel and its gestures are MapV2Explore.PinCarousel, its levels and their Back steps belong to the map screen (home.tsx), the
//  card is ExploreKit.NearCard and the listing is ExploreListing.Body. This file only brings them together. A listing opened from
//  another one opens in this same panel, with an arrow back.
//
//  Styles: explore.css (.ex-pin…) and map-v2.css, Pack 09. Public surface: window.ExplorePin.
// ════════════════════════════════════════════════════════════════════
import type { Row, From, Kind, Point, EventIn, PlaceIn, PersonIn } from './explore-lib';

const h = React.createElement;
const { useMemo, useRef, useEffect, useId } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;

interface Item { id: string; type: string; title?: string; lat?: number; lng?: number }
interface Props {
  items: Item[]; index: number; raised: boolean; hidden: boolean; focusCard: number;
  stacked: boolean;                          // opened from another listing, which Back returns to
  view: { user: Point | null } | null;       // where the person is, when they share it: only then is a distance said
  onIndex: (i: number) => void; onRaise: () => void; onBack: () => void; onClose: () => void; returnFocus: (id: string) => void;
  onPick: (id: string, type: string) => void;
}

function Peek({ items, index, raised, hidden, focusCard, stacked, view, onIndex, onRaise, onBack, onClose, returnFocus, onPick }: Props) {
  const current = items[index] || items[0];
  const lat = raised && current && typeof current.lat === 'number' ? current.lat : NaN;
  const lng = raised && current && typeof current.lng === 'number' ? current.lng : NaN;
  const spot = useMemo<Point | null>(() => (Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null), [lat, lng]);
  // measured from the person. Without them, from the listing itself: what is near it stands first, and nobody is told how far they are
  const me = view ? view.user : null;
  const from = useMemo<From | null>(() => (me ? { lat: me.lat, lng: me.lng, mine: true } : spot ? { ...spot, mine: false } : null), [me, spot]);
  const x = window.ExploreSheets.useExplore(from, spot);
  const s = window.ExploreSheets.useSheets(x, { onMap: true, listing: (r) => onPick(r.id, r.type) });
  /** The listing behind a pin. One that Explore does not list (its owner alone sees it on the map) is drawn like any other. */
  const rowOf = (m: Item): Row | null => {
    const row = x.find(m.type + ':' + m.id);
    if (row) return row;
    const list = (m.type === 'event' ? x.app.events : m.type === 'place' ? x.app.places : x.app.contributors) as { id: string }[];
    const item = list.find((o) => o.id === m.id);
    return item ? L.rowFor(m.type as Kind, item as EventIn & PlaceIn & PersonIn, x.now, x.app.contributors, x.app.places) : null;
  };
  const r = raised && current ? rowOf(current) : null;
  const head = useRef<HTMLHeadingElement>(null);
  const name = useId();
  const key = r ? r.key : '';
  useEffect(() => { if (key && head.current) head.current.focus({ preventScroll: true }); }, [key]);
  const mine = !!from && from.mine;

  return h(React.Fragment, null,
    h(window.MapV2Explore.PinCarousel, {
      items, index, raised, hidden, covered: !!s.top, focusCard, onIndex, onRaise, onBack, onClose, returnFocus,
      card: (m, chosen, tap) => {
        const row = rowOf(m as Item);
        // a card always stands for its pin, so the row and the map never lose count of each other
        return row ? h(K.NearCard, { row, stat: L.stat(row, x.now), sub: K.cardSub(row, mine), on: chosen, go: tap }) : h('button', { type: 'button', className: 'ex-ncard', onClick: tap }, m.title || '');
      },
      out: r ? h(K.Out, { stacked, over: true, onBack: stacked ? onBack : onClose, own: { 'data-mv2': stacked ? 'pinpeek-back' : 'pinpeek-close' } }) : null,
      details: r ? (onFull) => h('div', { className: 'ex-pin-in', 'data-listing': r.key, onFocus: K.seen }, h(window.ExploreListing.Body, { key, x, r, s, onMap: true, onFull, top: { id: name, why: L.about(r, x.from, x.middle), head, own: { 'data-mv2': 'pinpeek-head' } } })) : undefined,
    }), s.node);
}

export const ExplorePin = { Peek };
window.ExplorePin = ExplorePin;
