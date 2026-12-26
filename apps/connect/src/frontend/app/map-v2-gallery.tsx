// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2 gallery (tracker P1-09): a 3-column grid of the
//  Contributor's OWN photos and a viewer that shows one uncropped.
//  ------------------------------------------------------------------
//  · Only images the contributor supplied (founder D5): their cover photos and
//    gallery images. Nothing is imported from another site or a social network,
//    and the CSP (`img-src`) would not draw one anyway.
//  · Tiles reserve their space with an aspect-ratio (CLS 0), load lazily and
//    decode off the main thread; at most TILE_LIMIT tiles are in the page until
//    the person asks for more (no endless scroll, tracker Q4).
//  · The viewer is a labelled dialog: arrows, swipe, Escape and Back all close or
//    step it. Back goes through useBackGuard like every overlay, so the sheet
//    underneath is still one more Back away (guards unwind last-in first-out).
//  Styles: assets/map-v2.css (tokens only). Text: MapV2Strings.gallery.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef } = React;
const useBackGuard = window.useBackGuard || function () {};
const TILE_LIMIT = 12;      // tiles in the page before "Show more"; also the cap on first-scroll image requests
const SWIPE_PX = 48;        // horizontal travel that counts as a swipe

/** A listing's own photos, each once: its covers first, then its gallery. `detail` adds a Contributor's from their detail fetch. */
function photosOf(item, detail?: any) {
  const seen = new Set();
  const out = [];
  if (!item) return out;
  const add = (p) => {
    const url = window.UI.safeUrl(typeof p === 'string' ? p : p && p.url);
    if (!url || seen.has(url)) return;
    seen.add(url);
    out.push({ url, caption: (p && typeof p === 'object' && p.caption) || '' });
  };
  [item.coverPhotos, [item.coverPhoto], detail && detail.covers, detail && detail.gallery, item.gallery].forEach((list) => (Array.isArray(list) ? list : []).forEach(add));
  return out;
}

// images: [{ url, caption }]
function Grid({ images, onOpen, strings }: { images: any; onOpen: Fn; strings: any }) {
  const [all, setAll] = useState(false);
  const shown = all ? images : images.slice(0, TILE_LIMIT);
  return h('div', null,
    h('ul', { 'data-mv2': 'grid', role: 'list' },
      shown.map((im, i) => h('li', { key: im.url + i, 'data-mv2': 'tile' },
        h('button', {
          type: 'button', 'data-mv2': 'tile-btn',
          'aria-label': strings.photoOf(i + 1, images.length) + (im.caption ? ': ' + im.caption : ''),
          onClick: (e: React.MouseEvent<HTMLButtonElement>) => onOpen(i, e.currentTarget),
        },
          h('img', { src: im.url, alt: '', loading: 'lazy', decoding: 'async', 'data-mv2': 'tile-img' }))))),
    !all && images.length > TILE_LIMIT && h('button', {
      type: 'button', 'data-mv2': 'more', onClick: () => setAll(true),
    }, strings.showAll(images.length)));
}

// A grid-shaped skeleton: the same boxes, so nothing moves when the photos arrive.
function GridSkeleton({ count = 6, label }: { count?: any; label: string }) {
  return h('div', { 'data-mv2': 'grid', role: 'status', 'aria-label': label },
    Array.from({ length: count }, (_, i) => h('div', { key: i, 'data-mv2': 'tile', 'data-skeleton': '' })));
}

function Viewer({ images, index, onClose, onIndex, strings, returnFocus }: { images: any; index: number; onClose: Fn; onIndex: Fn; strings: any; returnFocus: any }) {
  const stage = useRef(null);
  const closeBtn = useRef(null);
  const rootRef = useRef(null);
  const drag = useRef(null);
  const backTo = useRef(returnFocus);
  backTo.current = returnFocus;
  useBackGuard(true, onClose);
  useEffect(() => {
    if (closeBtn.current) closeBtn.current.focus({ preventScroll: true });
    // Lift the page lock before returning focus: the opener is inside #root.
    const hold = window.MapV2 && window.MapV2.lockBehind ? window.MapV2.lockBehind() : function () {};
    const trap = window.MapV2 && window.MapV2.trapFocus ? window.MapV2.trapFocus(rootRef.current) : function () {};
    return () => {
      trap();
      hold();
      const el = backTo.current;
      if (el && el.isConnected) el.focus({ preventScroll: true });
    };
  }, []);
  const n = images.length;
  const step = (d: number) => onIndex((index + d + n) % n);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
      else if (e.key === 'ArrowRight' && n > 1) { e.stopPropagation(); step(1); }
      else if (e.key === 'ArrowLeft' && n > 1) { e.stopPropagation(); step(-1); }
    };
    // capture, so the sheet's own Escape handler (bubble phase) never sees this key
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }); // re-bound every render: `index` changes
  const im = images[index];
  const down = (e) => { drag.current = { x: e.clientX, y: e.clientY }; };
  const up = (e) => {
    const d = drag.current; drag.current = null;
    if (!d || n < 2) return;
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (Math.abs(dx) >= SWIPE_PX && Math.abs(dx) > Math.abs(dy)) step(dx < 0 ? 1 : -1);
  };
  return h('div', {
    ref: rootRef, 'data-mv2': 'viewer', role: 'dialog', 'aria-modal': 'true', 'aria-label': strings.viewerLabel(index + 1, n),
    // On the root, not the stage: the stage's own press still starts a swipe,
    // and the press does not bubble out to the sheet's drag.
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => e.stopPropagation(),
  },
    h('div', { 'data-mv2': 'viewer-stage', ref: stage, onPointerDown: down, onPointerUp: up, onPointerCancel: () => { drag.current = null; } },
      h('img', { src: im.url, alt: im.caption || '', 'data-mv2': 'viewer-img', decoding: 'async', draggable: false })),
    im.caption && h('p', { 'data-mv2': 'viewer-caption' }, im.caption),
    h('button', { type: 'button', ref: closeBtn, 'data-mv2': 'viewer-close', 'aria-label': strings.closePhoto, onClick: onClose }, '×'),
    n > 1 && h('button', { type: 'button', 'data-mv2': 'viewer-prev', 'aria-label': strings.prevPhoto, onClick: () => step(-1) }, '‹'),
    n > 1 && h('button', { type: 'button', 'data-mv2': 'viewer-next', 'aria-label': strings.nextPhoto, onClick: () => step(1) }, '›'),
    n > 1 && h('p', { 'data-mv2': 'viewer-count', 'aria-hidden': 'true' }, (index + 1) + ' / ' + n));
}

/** The grid with its viewer: a page's photos, each opening full screen (rendered into <body>, over everything). */
function Album({ images }: { images: any }) {
  const strings = window.MapV2Strings.sheet.gallery;
  const [at, setAt] = useState(null);   // { index, from }
  return h(React.Fragment, null,
    h(Grid, { images, strings, onOpen: (index, from) => setAt({ index, from }) }),
    at && images[at.index] ? ReactDOM.createPortal(h(Viewer, {
      images, index: at.index, strings, returnFocus: at.from, onClose: () => setAt(null), onIndex: (index) => setAt((was) => ({ index, from: was && was.from })),
    }), document.body) : null);
}

export const MapV2Gallery = { Grid, Album, photosOf, GridSkeleton, Viewer, TILE_LIMIT, SWIPE_PX };
window.MapV2Gallery = MapV2Gallery;
