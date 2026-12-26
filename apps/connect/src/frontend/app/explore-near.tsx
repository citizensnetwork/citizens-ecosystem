// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Explore's pull-up over the map, and the phone's nav there (founder's drawing, approved 2026-12-26)
//  ------------------------------------------------------------------
//  "A pull-up is a quick select and scroll glimpse" (founder); the whole page digs deeper. It shows what is near, kind by kind, only
//  kinds with something in them, nearest first, at most eight cards. The map shows those same listings and nothing else while it is
//  up; the chosen card's pin is the gold one. Pressing the chosen card again opens the listing over the map.
//
//  Three heights: 'rest' (only the nav), 'low' (its name and the kinds, so the map can be seen) and 'up'. A pull follows the finger and
//  settles on the next one; up from 'up' is the whole page. A wide screen has no rest: it keeps the low one beside the map.
//    Explore in the nav     up, and pressed again the whole page          Map in the nav     rest
//    a tap on empty map     rest, and with nothing open the low one (home.tsx decides, `restSignal` and `stripSignal`)
//
//  showOnMap(app, key) is the way here from the page and from a full listing: the map, that listing's pin and its sheet, and a
//  button back to where the person was. Directions live here only (founder, 2026-12-26).
//
//  What is near is worked out in explore-lib, drawn with explore-kit, opened by explore-sheets. Words: MapV2Strings.ex and
//  explore.panel (the nav). Styles: assets/explore.css; the nav's own are in map-v2.css (4757). Public surface: window.ExploreNear.
// ════════════════════════════════════════════════════════════════════
import type { PointerEvent as Press, MouseEvent as Click, KeyboardEvent as Key, RefObject } from 'react';
import type { Row, From, WhereId } from './explore-lib';
import type { Chip, IconName } from './explore-kit';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef, useCallback } = React;
const L = window.ExploreLib;
const K = window.ExploreKit;
const W = L.W;

type Level = 'rest' | 'low' | 'up';
interface Spot { lat: number; lng: number }
/** The part of the map this file moves (map.tsx, `apiRef`). */
interface MapApi {
  view: () => { centre: Spot | null; user: Spot | null }; onView: (fn: () => void) => () => void;
  frame: (points: Spot[], foot: number) => void; revealSelected: (foot: number, id: string, minZoom?: number) => void;
  survey: (lat: number, lng: number, zoom: number, opts: { band: boolean; foot: number }) => void;
}
interface Marker { id: string; type: string }
interface Props {
  hidden: boolean; markers: Marker[]; apiRef: RefObject<MapApi | null>; peek: boolean; level: number; onLevelReset: () => void;
  restSignal: number; stripSignal: number; pin: { id: string; type: string; n: number } | null;
  onMode: (mode: string) => void; onShown: (keys: string[] | null) => void; onSelect: (id: string | null, type?: string) => void; onGo: (page: string, params?: Record<string, string>) => void;
}

const SHOW = 'cc_ex_show';
const CARD_ZOOM = 14;            // the zoom a chosen listing is shown at, as everywhere on the map (home.tsx)
const SHEET = 0.66;              // a listing's sheet over the map takes at most this much of the screen
const SETTLE = 220;
const TOP: Record<Level, number> = { rest: 1, low: 0.69, up: 0.4 };      // where each height begins, as a share of the screen
const FLICK = 0.45;              // px per ms
const PULL = 60;
interface Shown { key: string; back: { page: string; params?: Record<string, string> } }

/** Show a listing on the map: its pin in the middle, its sheet open, and a button back to the screen it was asked from. */
function showOnMap(app: { go: (page: string, params?: Record<string, string>) => void }, key: string, back?: Shown['back']) {
  const shown: Shown = { key, back: back || { page: 'explore' } };
  try { window.sessionStorage.setItem(SHOW, JSON.stringify(shown)); } catch { /* private mode: the event below still carries it */ }
  app.go('home', {});
  window.dispatchEvent(new CustomEvent('cc-ex-show', { detail: shown }));
}
function takeShown(): Shown | null {
  try {
    const raw = window.sessionStorage.getItem(SHOW);
    window.sessionStorage.removeItem(SHOW);
    const s = raw ? JSON.parse(raw) : null;
    return s && typeof s.key === 'string' && s.back && typeof s.back.page === 'string' ? s : null;
  } catch { return null; }
}

const NAV: { id: string; kind: string; page?: string }[] = [{ id: 'me', kind: 'Me', page: 'profile' }, { id: 'map', kind: 'Map' }, { id: 'do', kind: 'Do' }, { id: 'explore', kind: 'Explore', page: 'explore' }];

function Panel(props: Props) {
  const { apiRef, onMode, onShown, onSelect, onGo, peek, hidden } = props;
  const [from, setFrom] = useState<From | null>(null);
  const x = window.ExploreSheets.useExplore(from);
  const radius = window.MapV2Nearby.useRadiusKm() as number;
  const wide = window.ConnectChrome.useWide();
  const floor: Level = wide ? 'low' : 'rest';
  const [chosen, setChosen] = useState<Level>(floor);
  const level: Level = peek || hidden ? 'rest' : chosen === 'rest' ? floor : chosen;
  const [kind, setKind] = useState('');
  const [sel, setSel] = useState('');
  const [door, setDoor] = useState(false);
  const [back, setBack] = useState<Shown['back'] | null>(null);
  const box = useRef<HTMLElement>(null);
  const body = useRef<HTMLDivElement>(null);

  // ── where "near" is measured from: the person, else the middle of the map they look at ──
  // It holds still while the map moves for a chosen card, so the cards never change order under a finger.
  const ours = useRef(false);
  useEffect(() => {
    const api = apiRef.current;
    if (!api) return undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const read = () => {
      const v = window.MapV2Explore.keepView(apiRef.current ? apiRef.current.view() : null) as { centre: Spot | null; user: Spot | null } | null;
      const moved = ours.current;
      ours.current = false;
      if (!v) return;
      const at = v.user || v.centre;
      setFrom((was) => (!at || (was && (was.lat === at.lat && was.lng === at.lng)) || (was && moved && was.mine === !!v.user) ? was : { lat: at.lat, lng: at.lng, mine: !!v.user }));
    };
    read();
    const off = api.onView(() => { clearTimeout(timer); timer = setTimeout(read, SETTLE); });
    return () => { clearTimeout(timer); off(); };
  }, [apiRef]);

  // ── what is near ──
  // "How far near goes" (Settings) is measured from the person, else from the middle of the map they look at, and then no distance is
  // claimed. Somebody without a location who looks at a whole country has nothing that close: they see what is nearest the middle.
  const mine = !!from && from.mine;
  const listed = props.markers.map((m) => m.type + ':' + m.id).join('|');
  const rows = useMemo(() => {
    const on = new Set(listed.split('|'));
    return x.all.filter((r) => on.has(r.key));
  }, [x.all, listed]);
  const km = useMemo(() => (mine || L.nearKinds(rows, x.now, radius).length ? radius : Infinity), [rows, x.now, radius, mine]);
  const kinds = useMemo(() => L.nearKinds(rows, x.now, km), [rows, x.now, km]);
  const now = kinds.find((k) => k.id === kind) || kinds[0] || null;
  const cards = useMemo(() => (now ? now.rows.slice(0, L.NEAR_CARDS) : []), [now]);
  const first = cards.find((r) => r.key === sel) || cards[0] || null;
  const later = useMemo(() => L.laterThisWeek(rows, x.now, km), [rows, x.now, km]);
  const s = window.ExploreSheets.useSheets(x, { onMap: true });
  const open = level === 'up';
  const foot = (share: number) => Math.round((box.current && box.current.parentElement ? box.current.parentElement.clientHeight : window.innerHeight) * share);

  // ── the map follows ──
  const shown = open ? cards.map((r) => r.key).join('|') : '';
  useEffect(() => { onShown(shown ? shown.split('|') : null); }, [shown, onShown]);
  useEffect(() => () => onShown(null), [onShown]);
  const firstId = open && first ? first.id : '';
  const firstType = first ? first.type : '';
  useEffect(() => { if (firstId) onSelect(firstId, firstType); }, [firstId, firstType, onSelect]);
  const was = useRef<Level>(level);
  useEffect(() => {
    const before = was.current;
    was.current = level;
    if (before === 'up' && level !== 'up' && !peek && !s.top) onSelect(null);
  }, [level, peek, s.top, onSelect]);
  useEffect(() => {
    if (!shown || !apiRef.current) return;
    ours.current = true;
    apiRef.current.frame(cards.map((r) => ({ lat: r.lat, lng: r.lng })), foot(1 - TOP.up));
  }, [shown, apiRef]);   // eslint-disable-line react-hooks/exhaustive-deps

  const look = useCallback((r: Row, share: number, zoom?: number) => {
    const api = apiRef.current;
    if (!api) return;
    ours.current = true;
    if (zoom) api.survey(r.lat, r.lng, zoom, { band: true, foot: foot(share) });
    else api.revealSelected(foot(share), r.id);
  }, [apiRef]);
  const show = useCallback((r: Row, zoom?: number) => { onSelect(r.id, r.type); s.only('l:' + r.key); look(r, SHEET, zoom); }, [onSelect, s.only, look]);   // eslint-disable-line react-hooks/exhaustive-deps
  const press = (r: Row) => {
    if (first && r.key === first.key) { show(r); return; }
    setSel(r.key);
    look(r, 1 - TOP.up);
  };
  // a pin pressed while the pull-up is up opens what it stands for
  const pin = props.pin;
  useEffect(() => {
    if (!pin) return;
    const r = x.find(pin.type + ':' + pin.id);
    if (r) { setSel(r.key); show(r); }
  }, [pin]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── asked for from another screen ──
  const wanted = useRef<Shown | null>(null);
  const [ask, setAsk] = useState(0);
  useEffect(() => {
    const take = (e?: Event) => {
      const got = takeShown() || (e instanceof CustomEvent ? (e.detail as Shown) : null);
      if (got) { wanted.current = got; setAsk((n) => n + 1); }
    };
    take();
    window.addEventListener('cc-ex-show', take);
    return () => window.removeEventListener('cc-ex-show', take);
  }, []);
  useEffect(() => {
    const w = wanted.current;
    const r = w && x.find(w.key);
    if (!w || !r || !r.pinned) return undefined;
    const go = () => { wanted.current = null; setChosen('rest'); setBack(w.back); show(r, CARD_ZOOM); };
    if (window.__ccMap && apiRef.current) { go(); return undefined; }
    window.addEventListener('cc-map-ready', go, { once: true });
    return () => window.removeEventListener('cc-map-ready', go);
  }, [ask, x.find]);   // eslint-disable-line react-hooks/exhaustive-deps

  // ── the heights ──
  const to = useCallback((next: Level) => { setDoor(false); setChosen(next); if (next !== 'rest') setBack(null); }, []);
  const full = () => onGo('explore', {});
  const up = () => { if (level === 'up') full(); else to('up'); };
  const down = () => to(level === 'up' ? 'low' : 'rest');
  const mode = s.top ? 'sheet' : level;
  useEffect(() => { onMode(mode); }, [mode, onMode]);
  const closeSheet = s.close;
  const sheetUp = !!s.top;
  const { restSignal, stripSignal } = props;
  useEffect(() => {
    if (!restSignal) return;
    if (sheetUp) { closeSheet(); if (chosen !== 'up') onSelect(null); } else to('rest');
  }, [restSignal]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (stripSignal) to('low'); }, [stripSignal, to]);
  useEffect(() => {
    const rest = () => { closeSheet(); to('rest'); };
    // The nav's Explore, from another screen: the shell leaves a flag and goes home, and the pull-up comes up here.
    const raise = () => {
      let flag = '';
      try { flag = window.sessionStorage.getItem('cc_explore_raise') || ''; window.sessionStorage.removeItem('cc_explore_raise'); } catch { flag = ''; }
      if (flag) to('up');
    };
    raise();
    window.addEventListener('cc-explore-raise', raise);
    window.addEventListener('cc-rail-map', rest);
    window.addEventListener('cc-crown-home', rest);
    return () => { window.removeEventListener('cc-explore-raise', raise); window.removeEventListener('cc-rail-map', rest); window.removeEventListener('cc-crown-home', rest); };
  }, [to, closeSheet]);
  useEffect(() => {
    if (!open || sheetUp) return undefined;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); to('low'); } };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [open, sheetUp, to]);
  useEffect(() => { if (!open && body.current) body.current.scrollTop = 0; }, [open]);

  // ── a pull ──
  // The panel follows the finger, then settles: a flick or a real pull moves it one height. On the cards the browser scrolls; a finger
  // pulls the panel there only downward, from the top of its rows. The handle and its name pull both ways.
  const steps = useRef({ up, down, level });
  steps.current = { up, down, level };
  const pulled = useRef(false);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    let p: { x: number; y: number; id: number; grab: boolean; on: boolean; dy: number; trail: [number, number][] } | null = null;
    const move = (dy: number) => { el.style.setProperty('--near-pull', dy + 'px'); };
    const start = (px: number, py: number, id: number, target: EventTarget | null, t: number) => {
      const at = target instanceof Element ? target : null;
      const grab = steps.current.level === 'low' || !!(at && at.closest('[data-pull]'));
      if (!grab && body.current && body.current.scrollTop > 0) return;
      pulled.current = false;
      p = { x: px, y: py, id, grab, on: false, dy: 0, trail: [[t, 0]] };
    };
    const track = (px: number, py: number, t: number) => {
      if (!p) return false;
      const dx = px - p.x;
      const dy = py - p.y;
      if (!p.on) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return false;
        if (Math.abs(dx) > Math.abs(dy) || (!p.grab && dy < 0)) { p = null; return false; }
        p.on = true;
        pulled.current = true;
        el.setAttribute('data-dragging', '');
      }
      p.dy = p.grab ? dy : Math.max(0, dy);
      p.trail.push([t, p.dy]);
      if (p.trail.length > 6) p.trail.shift();
      move(p.dy);
      return true;
    };
    const end = (t: number) => {
      const g = p;
      p = null;
      el.removeAttribute('data-dragging');
      move(0);
      if (!g || !g.on) return;
      const recent = g.trail.filter((q) => t - q[0] <= 100);
      const a = recent[0];
      const b = recent[recent.length - 1];
      const speed = a && b && a !== b ? (b[1] - a[1]) / Math.max(1, b[0] - a[0]) : 0;
      if (speed < -FLICK || g.dy < -PULL) steps.current.up();
      else if (speed > FLICK || g.dy > PULL) steps.current.down();
    };
    const ts = (e: TouchEvent) => { if (e.touches.length === 1) start(e.touches[0].clientX, e.touches[0].clientY, 0, e.target, e.timeStamp); };
    const tm = (e: TouchEvent) => { if (p && track(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault(); };
    const te = (e: TouchEvent) => end(e.timeStamp);
    // a mouse pulls by the handle or the name only: on the cards it presses
    const md = (e: globalThis.PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !(e.target instanceof Element) || !e.target.closest('[data-pull]')) return;
      start(e.clientX, e.clientY, e.pointerId, e.target, e.timeStamp);
      const mm = (m: globalThis.PointerEvent) => { track(m.clientX, m.clientY, m.timeStamp); };
      const mu = (m: globalThis.PointerEvent) => { document.removeEventListener('pointermove', mm); document.removeEventListener('pointerup', mu); end(m.timeStamp); };
      document.addEventListener('pointermove', mm);
      document.addEventListener('pointerup', mu);
    };
    el.addEventListener('touchstart', ts, { passive: true });
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('touchend', te);
    el.addEventListener('touchcancel', te);
    el.addEventListener('pointerdown', md);
    return () => { el.removeEventListener('touchstart', ts); el.removeEventListener('touchmove', tm); el.removeEventListener('touchend', te); el.removeEventListener('touchcancel', te); el.removeEventListener('pointerdown', md); };
  }, []);
  /** A press that was really a pull does nothing more. */
  const tap = (fn: () => void) => () => { if (pulled.current) { pulled.current = false; return; } fn(); };

  // The nav: a stroke up brings the pull-up, a stroke down puts it away, a sideways one turns to the screen beside.
  const stroked = useRef(false);
  const stroke = (nav: boolean) => ({
    onPointerDown: (e: Press<HTMLElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      stroked.current = false;
      const a = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      const id = e.pointerId;
      const done = (ev: globalThis.PointerEvent) => {
        if (ev.pointerId !== id) return;
        document.removeEventListener('pointerup', done, true);
        document.removeEventListener('pointercancel', done, true);
        if (ev.type !== 'pointerup') return;
        const X = window.ConnectExplore;
        const next = nav ? X.navNext('map', X.swipeDir(a, { x: ev.clientX, y: ev.clientY, t: ev.timeStamp })) : '';
        if (next) { stroked.current = true; onGo(next === 'explore' ? 'explore' : 'profile', {}); return; }
        const dy = ev.clientY - a.y;
        if (Math.abs(dy) < 24 || Math.abs(dy) < Math.abs(ev.clientX - a.x)) return;
        stroked.current = true;
        if (dy < 0 && steps.current.level !== 'up') steps.current.up(); else if (dy > 0 && steps.current.level !== 'rest') steps.current.down();
      };
      document.addEventListener('pointerup', done, true);
      document.addEventListener('pointercancel', done, true);
    },
    onClickCapture: (e: Click<HTMLElement>) => { if (stroked.current) { stroked.current = false; e.preventDefault(); e.stopPropagation(); } },
  });
  const P = window.MapV2Strings.explore.panel;
  const navGo = (it: { id: string; page?: string }) => () => {
    if (it.id === 'do') { setDoor(!door); return; }
    setDoor(false);
    closeSheet();
    if (it.id === 'map') { if (props.level) props.onLevelReset(); setBack(null); onSelect(null); to('rest'); return; }
    if (it.id === 'explore' && !open) { to('up'); return; }
    if (it.page) onGo(it.page, {});
  };
  const count = !now ? W.near.nothing : now.id === 'now' ? W.near.now(now.rows.length) : mine ? W.near.within(now.rows.length, km) : W.near.here(now.rows.length);
  const low = level !== 'up';

  return h('div', { 'data-mv2': 'explore-host', 'data-mode': level, hidden: hidden || undefined },
    back && level === floor ? h('div', { className: 'ex' }, h('button', { type: 'button', className: 'ex-pill ex-backto', onClick: () => { closeSheet(); setBack(null); onSelect(null); onGo(back.page, back.params); } },
      h(K.Ico, { n: 'back', s: 18, w: 2.2 }), back.page === 'explore' ? W.backTo : W.back)) : null,
    h('section', { ref: box, className: 'ex ex-near', 'data-mv2': 'explore', 'data-level': level, 'aria-label': W.near.title, inert: level === 'rest' },
      h('div', { className: 'ex-near-fade', 'aria-hidden': 'true' }),
      h('div', { className: 'ex-near-panel' },
        h('button', { type: 'button', className: 'ex-grab', 'data-pull': '', 'aria-label': low ? W.near.show : W.near.open, onClick: tap(up),
          onKeyDown: (e: Key<HTMLElement>) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); if (e.key === 'ArrowUp') up(); else down(); } } }, h('span')),
        h('div', { ref: body, className: 'ex-near-in', onFocus: K.seen },
          h('div', { className: 'ex-near-top' }, h('button', { type: 'button', className: 'ex-near-tuck', 'data-pull': '', title: low ? W.near.show : W.near.lower, onClick: tap(() => to(low ? 'up' : 'low')) }, h('b', null, W.near.title), h('small', { 'aria-live': 'polite' }, x.loaded ? count : '')),
            h('button', { type: 'button', className: 'ex-link', onClick: full }, W.near.all)),
          kinds.length ? h('div', { className: 'ex-hs ex-kinds', role: 'group', 'aria-label': W.near.kinds }, kinds.map((k): Chip & { icon: IconName } => ({ id: k.id, label: (W.kinds as Record<string, string>)[k.id] || window.ExploreSheets.whereName(k.id as WhereId), on: now === k, icon: k.icon as IconName, go: tap(() => { setKind(k.id); setSel(''); to('up'); }) }))
            .map((k) => h('button', { key: k.id, type: 'button', className: 'ex-pill', 'data-kind': k.id, 'aria-pressed': k.on, onClick: k.go }, h(K.Ico, { n: k.icon, s: 18 }), k.label))) : null,
          low ? null : h(React.Fragment, null,
            cards.length ? h('div', { key: (now ? now.id : '') + (mine ? ':near' : ''), className: 'ex-hs ex-near-cards' }, cards.map((r) => h(K.NearCard, { key: r.key, row: r, stat: L.stat(r, x.now), on: r === first, go: () => press(r),
              sub: [r.what || (r.type === 'event' ? W.word.event : W.word.place), mine && Number.isFinite(r.km) ? W.km(L.kmText(r.km)) : r.where].filter(Boolean).join(', ') }))) : null,
            later.length ? h(React.Fragment, null, h(K.Head, { title: W.near.later, tight: true }), h(K.Lines, { rows: later.map((r) => K.lineOf(r, L.under(r, x.now), () => show(r))) })) : null)))),
    level === 'rest' ? null : h('div', { className: 'ex ex-melt', 'aria-hidden': 'true' }),
    wide ? null : h('div', { 'data-mv2': 'phone-pull', 'aria-hidden': 'true', ...stroke(false) }),
    wide ? null : h('nav', { 'data-mv2': 'explore-dock', 'aria-label': P.dock, 'data-ride': level === 'rest' ? '' : undefined, 'data-rest': level === 'rest' && !peek ? '' : undefined, ...stroke(true) },
      h('span', { 'data-mv2': 'nav-swipe', 'aria-hidden': 'true' }),
      door ? h('div', { 'data-mv2': 'dock-door', className: 'cn-glass', role: 'menu', 'aria-label': P.door.label },
        h('button', { type: 'button', role: 'menuitem', onClick: () => { setDoor(false); onGo('lets', {}); } }, P.door.lets),
        h('button', { type: 'button', role: 'menuitem', onClick: () => { setDoor(false); onGo('community', {}); } }, P.door.community)) : null,
      NAV.map((it) => h('button', { key: it.id, type: 'button', 'data-mv2': 'explore-nav', 'data-nav': it.id, 'data-emphasis': it.id === 'map' ? '' : undefined,
        'aria-current': it.id === (open ? 'explore' : 'map') ? 'page' : undefined, 'aria-expanded': it.id === 'do' ? door : undefined, onClick: navGo(it) },
        h('span', { className: 'inline-icon' }, h(window.ConnectChrome.Icon, { kind: it.kind })), h('small', null, P.nav[it.id as keyof typeof P.nav])))),
    s.node);
}

export const ExploreNear = { Panel, showOnMap };
window.ExploreNear = ExploreNear;
