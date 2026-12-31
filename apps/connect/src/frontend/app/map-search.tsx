// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the map's search (founder, 2026-12-31: "matching it with the rest of Explore")
//  ------------------------------------------------------------------
//  The bar itself stands in home.tsx, so the keyboard comes up on the first press. This is what stands under it: the tags, and the
//  very tray of Find it in the Kingdom (explore-kingdom.tsx), with the answers of Explore's own search over everything on the map.
//  While there are answers the map holds their pins and nothing else, and moves to them.
//
//    nothing typed      the kinds of the pull-up, floating over the map: only the ones with something in them. One pressed is a search too
//    answers            All and the kinds among them, the cards, the lists, and "Not it? Ask for it"
//    a press on the map the tray folds to one line and the pins stay (`folded`, home.tsx)
//    nothing found      what is close to it, and "Ask for it"
//
//  A room of Explore is no pin, so what it holds is shown instead. Fetched with Find it in the Kingdom (later.tsx, group 'find').
//  Words: MapV2Strings.ex. Styles: explore.css, "ms" and "kd".
// ════════════════════════════════════════════════════════════════════
import type { RefObject } from 'react';
import type { Row, From, WhereId } from './explore-lib';
import type { IconName } from './explore-kit';
import type { Answers } from './explore-sheets';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;
const A = window.ExploreSheets;
const P = window.KingdomParts;
const W = L.W;

const REST = 450;         // ms of no typing before the map moves
const FOOT = 120;         // px the nav and the map's credits keep at the foot of the map
const MOST = 30;          // listings shown at once, as in Explore

interface Spot { lat: number; lng: number }
interface MapApi { view: () => { centre: Spot | null; user: Spot | null }; frame: (points: Spot[], foot: number, cover?: { top?: number; left?: number }) => void }
interface Props {
  q: string; tag: string; pick: (tag: string) => void; folded: boolean; unfold: () => void; clear: () => void; apiRef: RefObject<MapApi | null>;
  onFound: (keys: string[] | null) => void;          // what the map shows while there are answers; null: everything
  onOpen: (id: string, type: string) => void;
}
interface Tag { id: string; label: string; icon?: IconName; n?: number }

const labelOf = (id: string): string => (W.kinds as Record<string, string>)[id] || A.whereName(id as WhereId);

function Tags({ list, on, pick, float }: { list: Tag[]; on: string; pick: (id: string) => void; float?: boolean }) {
  return h(K.Side, { className: 'ex-kinds ms-tags' + (float ? ' ms-float' : ''), role: 'group', 'aria-label': W.near.kinds }, list.map((t) => h('button', {
    key: t.id, type: 'button', className: 'ex-pill', 'data-kind': t.id || 'all', 'aria-pressed': on === t.id, onClick: () => pick(on === t.id ? '' : t.id) },
  t.icon ? h(K.Ico, { n: t.icon, s: 18 }) : null, t.label, t.n ? h('i', null, t.n) : null)));
}

function MapSearch({ q, tag, pick, folded, unfold, clear, apiRef, onFound, onOpen }: Props) {
  // measured from the person, else from the middle of the map as it was when the search opened, so the answers hold still while it moves
  const [from] = useState<From | null>(() => {
    const v = apiRef.current ? apiRef.current.view() : null;
    const at = v && (v.user || v.centre);
    return v && at ? { lat: at.lat, lng: at.lng, mine: !!v.user } : null;
  });
  const near = A.useExplore(from);
  const x = { ...near, rows: near.all };           // the map is the whole country, not one city
  const s = A.useSheets(x, { onMap: true, listing: (r) => onOpen(r.id, r.type) });
  const { asks } = P.useAsks(x);
  const desk = window.MapV2Explore.useDesk();          // there the tray stands beside the pins, not over them
  const [asking, setAsking] = useState(false);
  const [need, setNeed] = useState('');
  const tray = useRef<HTMLDivElement>(null);
  const said = q.replace(/\s+/g, ' ').trim().slice(0, P.longest);
  useEffect(() => { setAsking(false); setNeed(''); }, [said, tag]);

  // ── the kinds there are while nothing is typed: as near as the pull-up looks, else wherever there is anything ──
  const radius = window.MapV2Nearby.useRadiusKm() as number;
  const around = useMemo(() => { const close = L.nearKinds(x.all, x.now, radius); return close.length ? close : L.nearKinds(x.all, x.now, Infinity); }, [x.all, x.now, radius]);

  // ── the answers ──
  const a = useMemo(() => A.answersTo(x, said), [x.all, x.watch, x.services, x.families, x.app.newsPosts, said]);   // eslint-disable-line react-hooks/exhaustive-deps
  const typed = a.words.length > 0;
  const kind = typed ? null : around.find((k) => k.id === tag) || null;
  const all = kind ? kind.rows.slice(0, MOST) : a.rows;
  const kinds = useMemo(() => (typed ? L.KINDS.map((k) => ({ id: k.id, icon: k.icon, rows: all.filter((r) => k.fits(r, x.now)) })).filter((k) => k.rows.length > 0 && k.rows.length < all.length) : around), [typed, all, x.now, around]);
  const one = typed ? kinds.find((k) => k.id === tag) || null : null;
  const rows = one ? one.rows : all;
  const none = typed && x.loaded && !a.rows.length && !a.watch.length && !a.posts.length && !a.services.length;
  // with a listing found nothing else is called close: the map would fill up with what nobody asked for
  const close = useMemo<Row[]>(() => (typed && !a.rows.length
    ? Array.from(new Set(a.close.rows.concat(a.starts.concat(a.close.starts).flatMap((o) => L.nearest(L.once(L.reasonRows(o.reason, x.all, x.all, x.now))))))).slice(0, MOST) : []), [typed, a, x.all, x.now]);
  const shown: Answers = { ...a, rows, starts: [], none, close: { rows: close, starts: [] }, ...(one ? { watch: [], posts: [], services: [] } : {}) };
  const open = typed || !!kind;

  // ── the map follows ──
  const keys = open && x.loaded ? rows.concat(close).map((r) => r.key).join('|') : null;
  useEffect(() => { onFound(keys === null ? null : keys.split('|').filter(Boolean)); }, [keys, onFound]);
  useEffect(() => () => onFound(null), [onFound]);
  useEffect(() => {
    if (!keys) return undefined;
    const wait = setTimeout(() => {
      const on = new Set(keys.split('|'));
      const points = x.all.filter((r) => on.has(r.key) && r.pinned).map((r) => ({ lat: r.lat, lng: r.lng }));
      const el = tray.current;
      if (!points.length || !apiRef.current || !el) return;
      const box = el.getBoundingClientRect();
      const map = (el.closest("[data-mv2='home']") || document.body).getBoundingClientRect();
      apiRef.current.frame(points, FOOT, desk ? { left: box.right - map.left } : { top: box.bottom - map.top });
    }, REST);
    return () => clearTimeout(wait);
  }, [keys, apiRef]);   // eslint-disable-line react-hooks/exhaustive-deps

  const { inside, px } = P.useHeight(open);
  const ask = need ? asks.find((o) => o.id === need) : undefined;
  const deep = asking || !!ask;
  const tags = (typed ? [{ id: '', label: W.kingdom.all, n: all.length } as Tag] : []).concat(kinds.map((k) => ({ id: k.id, label: labelOf(k.id), icon: k.icon as IconName })));
  const top = kinds.length ? h(Tags, { list: tags, on: one ? one.id : kind ? kind.id : '', pick }) : null;
  const count = rows.length + (one ? 0 : a.watch.length + a.posts.length + a.services.length);
  return h(React.Fragment, null,
    h(K.Levels, { n: open && deep ? 1 : 0, back: () => { setAsking(false); setNeed(''); } }),
    h('div', { ref: tray, className: 'kd-tray', style: { height: px }, 'data-folded': folded ? '' : undefined },
      open ? h('div', { className: 'kd-in', ref: inside, role: 'region', 'aria-label': W.kingdom.results },
        folded ? h('div', { className: 'ms-fold' }, h('b', { role: 'status' }, W.kingdom.count(count || close.length)), h('button', { type: 'button', className: 'ex-link', onClick: unfold }, W.kingdom.show))
          : ask ? h('div', { className: 'ms-need' }, h(P.One, { x, s, ask, after: () => setNeed('') }))
            : h(P.Tray, { x, s, a: shown, said, asks, asking, setAsking, done: clear, need: setNeed, room: () => {}, top })) : null),
    open || !kinds.length ? null : h(Tags, { list: tags, on: '', pick, float: true }),
    s.node);
}

window.MapSearch = MapSearch;
export { MapSearch };
