// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the frame every tool of an owner stands in (founder, 2026-12-30)
//  ------------------------------------------------------------------
//  "An overarching heading with a top right tick and top left x to exit. Below that, the tabbed items ... All sticky." One frame, so the page
//  editor, Details and whatever comes after them open, close and move the same way. It knows nothing of what is in it.
//
//    Top       X, what this is and whose, and the tick; under them the tabs. It never scrolls away. A tab says for itself that something in
//              it changed, or that it is finished
//    Sheet     the pull-up at the foot, in three heights: a closed strip, part of the screen, and the whole of it. Pull its bar, or press the
//              handle or its name. From 1024 px wide it stands beside the rest and is always whole
//    usePull   the heights alone, for a pull-up with a bar of its own (details.tsx)
//    Waiting   the same Top with the crown's wheel under it, until what the tool needs is here
//    useRoom   the room above the keyboard;  useWide  whether there is room side by side
//
//  Words: MapV2Strings.frame. Styles: assets/create.css, "The frame". Public surface: window.ToolFrame.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';

const h = React.createElement;
const { useState, useRef, useEffect } = React;
const useBackGuard = window.useBackGuard || function () {};
const K = window.PortalKit;
const W = () => window.MapV2Strings.frame;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

const MIN_ROOM = 0.68;            // less of the screen than this left while a field is in use: the keyboard is up
const AFTER_PRESS = 300;          // ms from a press to the moment the layout may answer it
const PULLED = 6;                 // px before a finger on the bar means to pull it
const FAR = 56;                   // px of a pull that takes it to the next height
const STRIP = 64;                 // px: never pulled smaller than its bar

// ── the room there is ───────────────────────────────────────────────
/** The room there is above the keyboard, and whether it is up: --wz-h on the tool. */
function useRoom() {
  const [room, setRoom] = useState({ px: 0, typing: false });
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return undefined;
    const on = () => {
      const at = document.activeElement;
      const px = Math.round(v.height);
      const typing = !!at && at.matches('textarea, input:not([type=checkbox])') && px < window.screen.height * MIN_ROOM && v.width < v.height * 2;
      setRoom((was) => (was.px === px && was.typing === typing ? was : { px, typing }));
    };
    on();
    v.addEventListener('resize', on);
    // a press on a button takes the field's focus: nothing may move under the finger before that press has landed
    let t = 0;
    const later = () => { window.clearTimeout(t); t = window.setTimeout(on, AFTER_PRESS); };
    document.addEventListener('focusin', later);
    return () => { window.clearTimeout(t); v.removeEventListener('resize', on); document.removeEventListener('focusin', later); };
  }, []);
  return room;
}
/** From 1024 px wide the pull-up stands beside the rest (assets/create.css says the same width as 64rem). */
function useWide() {
  const q = '(min-width: 64rem)';
  const [wide, setWide] = useState(() => !!window.matchMedia && window.matchMedia(q).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}

// ── the top ─────────────────────────────────────────────────────────
/** mark: something in it changed and is not kept yet, or it is finished. */
export interface Tab { id: string; label: string; icon?: string; mark?: 'changed' | 'done' }
interface TopProps {
  /** The heading's id, which names the dialog, and where focus goes when it opens. */
  id: string; heading?: { current: HTMLHeadingElement | null }; title: string; about?: string; onClose: () => void;
  undo?: (() => void) | null;
  /** The tick: what a press on it does, in words; `lit` when there is something for it to do; `here` while what it opens is open. */
  tick?: { label: string; go: () => void; lit: boolean; here?: boolean; off?: boolean };
  tabs?: Tab[]; at?: string; go?: (id: string) => void; choose?: string; inert?: boolean;
  /** Buttons of its own, before undo and the tick. */
  children?: ReactNode;
}
function Top({ id, heading, title, about, onClose, undo, tick, tabs, at, go, choose, inert, children }: TopProps) {
  const N = W();
  return h('header', { 'data-mv2': 'tf-top', inert },
    h('div', { 'data-mv2': 'tf-row' },
      h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': N.close, onClick: onClose }, h(Glyph, { name: 'X', size: 20 })),
      h('div', { 'data-mv2': 'tf-name' }, h('h2', { id, ref: heading, tabIndex: -1 }, title), about ? h('p', null, about) : null),
      children,
      undo ? h('button', { type: 'button', 'data-mv2': 'wz-round', 'data-undo': '', 'aria-label': N.undo, title: N.undo, onClick: undo }, h(Glyph, { name: 'Undo2', size: 20 })) : null,
      tick ? h('button', { type: 'button', 'data-mv2': 'wz-round', 'data-tick': tick.lit ? 'lit' : '', 'aria-label': tick.label, title: tick.label, 'aria-current': tick.here ? 'true' : undefined, disabled: tick.off, onClick: tick.go }, h(Glyph, { name: 'Check', size: 22 })) : null),
    tabs && tabs.length && go ? h('nav', { 'data-mv2': 'tf-tabs', 'aria-label': choose }, tabs.map((t) => h('button', { key: t.id, type: 'button', 'data-to': t.id, 'data-mark': t.mark, 'aria-current': at === t.id ? 'true' : undefined, onClick: () => go(t.id) },
      t.icon ? h('span', { 'data-mv2': 'tf-icon' }, h(Glyph, { name: t.icon, size: 20 }), t.mark ? h('i', null, t.mark === 'done' ? h(Glyph, { name: 'Check', size: 10 }) : null) : null) : null,
      h('span', null, t.label), t.mark ? h('span', { className: 'sr-only' }, ', ' + N.mark[t.mark]) : null))) : null);
}

// ── the pull-up ─────────────────────────────────────────────────────
export interface Heights { small: boolean; setSmall: (on: boolean) => void; full: boolean; setFull: (on: boolean) => void; wide: boolean }
/** Its height, by a pull on the bar or a press on the handle. `seen` goes on the section, `bar` on its bar and `handle` first in that. */
function usePull(label: string, { small, setSmall, full, setFull, wide }: Heights) {
  const box = useRef<HTMLElement>(null);
  const from = useRef<{ y: number; id: number; tall: number; on: boolean } | null>(null);
  const pulled = useRef(false);
  const [px, setPx] = useState(0);
  const up = () => { const at = document.activeElement as HTMLElement | null; if (at && at.blur && box.current && !box.current.contains(at)) at.blur(); setSmall(false); setFull(true); };
  useBackGuard(full && !wide, () => setFull(false));
  const down = (e: React.PointerEvent<HTMLElement>) => {
    pulled.current = false;
    if (wide || !box.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    from.current = { y: e.clientY, id: e.pointerId, tall: box.current.offsetHeight, on: false };
    // what was pressed keeps the finger, so a quick pull is not lost as it leaves the bar, and a press on a button of it stays one
    const at = e.target as Element;
    if (at.setPointerCapture) at.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const by = f.y - e.clientY;
    if (!f.on) {
      if (Math.abs(by) < PULLED) return;
      f.on = true;
      pulled.current = true;
    }
    setPx(Math.max(STRIP, Math.min((box.current && box.current.parentElement ? box.current.parentElement.clientHeight : window.innerHeight), f.tall + by)));
  };
  const drop = (e: React.PointerEvent<HTMLElement>) => {
    const f = from.current;
    from.current = null;
    setPx(0);
    if (!f || !f.on || e.type === 'pointercancel') return;
    const by = f.y - e.clientY;
    if (by > FAR) { if (small) setSmall(false); else up(); } else if (by < -FAR) { if (full) setFull(false); else setSmall(true); }
  };
  const N = W();
  return {
    seen: { ref: box, 'data-full': full && !wide ? '' : undefined, 'data-pulling': px ? '' : undefined, style: px ? { height: px } : undefined },
    // a pull that ends on a button is no press on it
    bar: { onPointerDown: down, onPointerMove: move, onPointerUp: drop, onPointerCancel: drop, onClickCapture: (e: React.MouseEvent) => { if (pulled.current) { pulled.current = false; e.preventDefault(); e.stopPropagation(); } } },
    handle: wide ? null : h('button', { type: 'button', 'data-mv2': 'wz-grab', 'aria-label': full ? N.half(label) : N.whole(label), 'aria-expanded': full ? 'true' : 'false', onClick: () => (full ? setFull(false) : up()) }, h('i')),
  };
}
interface SheetProps extends Heights {
  /** What it is, for who cannot see it; `name`: what stands on its bar, a press folds it away and back; `said`: that button's own words. */
  label: string; name: ReactNode; said?: string;
  /** The rest of the bar. What does not fit a closed strip is left out by the tool itself. */
  bar?: ReactNode; children?: ReactNode; hook?: Record<string, string | undefined>; inert?: boolean;
}
function Sheet({ label, name, said, bar, children, hook, inert, ...heights }: SheetProps) {
  const { small, setSmall, wide } = heights;
  const pull = usePull(label, heights);
  const folded = small && !wide;
  return h('section', { 'data-mv2': 'wz-seen', 'data-small': folded ? '' : undefined, 'aria-label': label, inert, ...hook, ...pull.seen },
    h('div', { 'data-mv2': 'wz-bar', ...pull.bar }, pull.handle,
      h('button', { type: 'button', 'data-mv2': 'wz-fold', 'aria-expanded': folded ? 'false' : 'true', 'aria-label': said, disabled: wide, onClick: () => setSmall(!small) },
        h('span', null, name), wide ? null : h(Glyph, { name: folded ? 'ChevronUp' : 'ChevronDown', size: 18 })),
      bar),
    folded ? null : children);
}

// ── on its way ──────────────────────────────────────────────────────
/**
 * Until what the tool needs is here. A dialog like the tool it makes room for: on the way from one to another each takes over the other's step of the
 * browser's history and the place focus goes back to, so one Back still leaves them all.
 */
function Waiting({ title, about, onClose, failed, again }: { title: string; about?: string; onClose: () => void; failed?: boolean; again?: () => void }) {
  const N = window.MapV2Strings.later;
  const { card, heading } = K.useDialog({ onClose, onBack: onClose, guarded: true, covered: false });
  return ReactDOM.createPortal(h('div', { ref: card, 'data-mv2': 'wz', 'data-waiting': '', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'tf-w' },
    h(Top, { id: 'tf-w', heading, title, about, onClose }),
    failed ? h('div', { 'data-mv2': 'tf-failed', role: 'status' }, h('p', null, N.failed), again ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: again }, N.retry) : null)
      : h(window.CrownWheel, { label: N.waiting })), document.body);
}

export const ToolFrame = { Top, Sheet, Waiting, usePull, useRoom, useWide };
window.ToolFrame = ToolFrame;
