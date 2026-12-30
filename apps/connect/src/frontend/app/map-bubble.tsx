// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a broadcast on the map, whole (founder, 2026-12-29)
//  ------------------------------------------------------------------
//  "Broadcasts on map, when tapped, show a full circular edged preview spanned to fit text. Highest layer." The note over a pin has room for one
//  line (map-v2-pins.tsx). A press on it opens all of it here: a round card as large as its words, over everything on the screen, growing out of
//  its pin. A press beside it, Escape or Back closes it; its name opens the listing.
//
//  The note itself holds the first 160 letters (map_bubbles, migration 226). The rest of a longer one is read from the event's updates.
//  Styles: assets/map-v2.css, "a short update over the pin". Words: MapV2Strings.bubble. Public surface: window.MapBubble.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useRef, useEffect, useLayoutEffect, useState } = React;
const CUT = 160;                 // letters in a note on the map (types: map_bubbles.body, store.tsx noteUpdate)
const EDGE = 16;                 // px to the edge of the screen
const OVER = 6;                  // px below the note's own edge, so none of it looks out from under this

export interface Said { id: string; type: string; title: string; message: string; at: { x: number; bottom: number } }
interface Update { body: string }
function MapBubble({ said, onClose, onOpen }: { said: Said; onClose: () => void; onOpen: (id: string, type: string) => void }) {
  const W = window.MapV2Strings.bubble;
  const card = useRef<HTMLDivElement>(null);
  const [spot, setSpot] = useState<{ left: number; top: number } | null>(null);
  const cut = said.type === 'event' && Array.from(said.message).length >= CUT;
  const updates: { state: string; rows: Update[] } = window.EventUpdates.useUpdates(cut ? said.id : '');
  const whole = cut ? updates.rows.find((u) => u.body.indexOf(said.message.trimEnd()) === 0) : undefined;
  const words = whole ? whole.body : cut ? said.message.trimEnd() + '\u2026' : said.message;
  window.useBackGuard(true, onClose);
  // over its pin, and always whole on the screen
  useLayoutEffect(() => {
    const el = card.current;
    if (!el) return;
    const w = el.offsetWidth;
    const tall = el.offsetHeight;
    setSpot({ left: Math.max(EDGE, Math.min(window.innerWidth - w - EDGE, said.at.x - w / 2)), top: Math.max(EDGE, Math.min(window.innerHeight - tall - EDGE, said.at.bottom + OVER - tall)) });
  }, [words, said]);
  useEffect(() => {
    const el = card.current;
    const from = document.activeElement as HTMLElement | null;
    if (!el) return undefined;
    el.focus({ preventScroll: true });
    const free = window.MapV2.trapFocus(el);
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey, true);
    window.addEventListener('resize', onClose);
    return () => {
      free();
      document.removeEventListener('keydown', onKey, true);
      window.removeEventListener('resize', onClose);
      if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
    };
  }, []);     // eslint-disable-line react-hooks/exhaustive-deps
  const icon = (name: string) => h(window.Icon, { name, size: 18, 'aria-hidden': true });
  return ReactDOM.createPortal(h('div', { 'data-mv2': 'said-veil', onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) { e.preventDefault(); onClose(); } } },
    h('div', { ref: card, 'data-mv2': 'said', role: 'dialog', 'aria-modal': 'true', 'aria-label': W.from(said.title), tabIndex: -1, style: spot ? { ...spot, '--from': said.at.x - spot.left + 'px' } as React.CSSProperties : { visibility: 'hidden' } },
      h('p', null, words),
      h('div', null,
        h('button', { type: 'button', 'data-mv2': 'said-open', onClick: () => { onClose(); onOpen(said.id, said.type); } }, h('span', null, said.title), icon('ChevronRight')),
        h('button', { type: 'button', 'data-mv2': 'said-close', 'aria-label': W.close, onClick: onClose }, icon('X'))))), document.body);
}

window.MapBubble = MapBubble;
export { MapBubble };
