// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — REAL map (MapLibre GL + MapTiler)
//  ------------------------------------------------------------------
//  Phase 2: replaces the decorative SVG prototype with a real geographic
//  map. Keeps the same public interface the home screen consumes:
//    window.StylizedMap({ markers, filterCategory, selectedId, onSelect,
//                         onDismissBubble, onZoomBandChange })
//  (the old no-op MapFloatersLayer export is gone — bubbles and labels have
//   ridden the markers themselves since the pin redesign.)
//  Markers are native MapLibre markers: one floating SVG badge per item,
//  carrying that item's own category glyph in its own category colour, on a
//  shape that encodes the entity type — circle for a Place, rounded rectangle
//  for an Event, ringed circle (or its logo) for a Contributor (+ live pulse +
//  broadcast bubble + selected label). Coordinates use real lat/lng when an
//  item has them; legacy mock items (only mapX/mapY) are projected into a
//  greater-Pretoria bounding box so they still place sensibly during the
//  mock→real data migration.
//
//  Visibility: DENSITY-GATED BY ZOOM (founder ask). A place is a street-level
//  fact, an event a city-level one and a Contributor a regional one, so past a
//  certain distance each stops being useful and starts being noise — see
//  ZOOM_GATES below. There is still no clustering (Map v2 only adds a "+N" hint
//  on overlapping pins, worked out when the map goes idle), and gating is pure CSS
//  `display` on markers MapLibre already owns — no marker churn on zoom.
// ════════════════════════════════════════════════════════════════════
const { useRef, useEffect } = React;
const env = window.__CC_ENV || {};

// ── Geo frame ──────────────────────────────────────────────────────
const PRETORIA = [28.2293, -25.7479];           // [lng, lat] — Church Square (legacy % proj + tests)
// Country overview when the guest has no location (founder, 2026-11-23): never fitBounds to a
// southern outlier (e.g. a worship event above Durban) on first paint.
const SOUTH_AFRICA = [24.7, -28.5];             // [lng, lat] — roughly the Republic's centre
const COUNTRY_ZOOM = 5.5;
const SUBURB_ZOOM = 12.5;                       // guest with a location: suburb, not metro
// Greater-Pretoria bbox used only to project legacy % coords (mock items).
const BBOX = { west: 28.10, east: 28.36, south: -25.86, north: -25.66 };

// ── Zoom gates ─────────────────────────────────────────────────────
//  Web-Mercator zoom, calibrated against South Africa on a phone viewport:
//    z≈5–6   the whole country          ("national")
//    z≈8–9   one province, e.g. Gauteng ("provincial")
//    z≈10–11 one metro, e.g. Pretoria
//    z≈13+   suburb / street
//  Founder's rule: places drop out at provincial scale, events at a wider
//  scale still. Contributors are not a pin (a profile status). A contributor
//  shows up here only as a place or an event listing.
//  This is the ONE place the thresholds live; each type hides when z < gate.
const ZOOM_GATES = { place: 9.5, event: 7.5 };
const LEAN = 0.3;            // how much further out the search frames its answers (frame, below)
const FRAME_ZOOM = 14;       // Explore's pull-up never frames its cards closer than this
//  What the current zoom is showing — reported upward so the map screen can
//  say WHY pins vanished instead of leaving it a mystery.
//    'all'          places and events
//    'places'       places gated out (provincial) — events remain
//    'none'         events gated out too — nothing is pinned
function zoomBandFor(z) {
  if (z >= ZOOM_GATES.place) return 'all';
  if (z >= ZOOM_GATES.event) return 'places';
  return 'none';
}
// A pin is hidden only when its own type is gated out (Impact Ideas are an
// opt-in layer and are never gated). The SELECTED pin is always drawn: its
// preview panel is open, and a preview pointing at nothing would be worse
// than one extra marker.
function markerHidden(type, z, selected: boolean) {
  if (selected) return false;
  const gate = ZOOM_GATES[type];
  return gate !== undefined && z < gate;
}
// Titles only earn their space once you are close enough to read a
// neighbourhood; below that they'd overlap into mush. Tuned 12.6 → 15.6 →
// 18 → 16.5 (2026-08-26) — 18 was too tight (labels almost never showed at
// normal browsing zoom), so pulled back in — then 15 (2026-10-02, founder:
// neighbourhood scale). The selected pin keeps its label at every zoom
// (CSS `.cc-pin-label.is-selected`).
const ZOOM_LABELS = 15;
// Map v2 (founder D8): a Contributor pin shows its LOGO at and above this zoom and its
// category glyph below it; the selected pin always shows its logo. The founder's map-layering.md says no
// pictures in the mid tier. Tuned inside 13-15 (tracker E6); starts where the name labels start.
const ZOOM_PHOTO = 15;

function coordsFor(m) {
  if (typeof m.lng === 'number' && typeof m.lat === 'number' && (m.lng !== 0 || m.lat !== 0)) {
    return [m.lng, m.lat];
  }
  if (typeof m.mapX === 'number' && typeof m.mapY === 'number') {
    const lng = BBOX.west + (m.mapX / 100) * (BBOX.east - BBOX.west);
    const lat = BBOX.north - (m.mapY / 100) * (BBOX.north - BBOX.south);
    return [lng, lat];
  }
  return null;
}

function styleUrl() {
  const key = env.MAPTILER_KEY;
  if (!key || key.indexOf('REPLACE_WITH') === 0) return null;
  const style = env.MAPTILER_STYLE || 'streets-v2';
  return 'https://api.maptiler.com/maps/' + style + '/style.json?key=' + key;
}

// Map v2 dark look (founder D1; docs/audit/map-tiles.md): MapTiler's own dark sibling of the production
// Dataviz-based style. It loads with the existing key (HTTP 200 on 2026-10-10): no new key, tier or CSP entry.
// MAPTILER_STYLE_DARK may override it, but the build does not emit that variable, so the default is the rule.
const DARK_STYLE = 'dataviz-dark';
function styleUrlFor(theme) {
  const key = env.MAPTILER_KEY;
  if (!key || key.indexOf('REPLACE_WITH') === 0) return null;
  const style = theme === 'dark' ? (env.MAPTILER_STYLE_DARK || DARK_STYLE) : (env.MAPTILER_STYLE || 'streets-v2');
  return 'https://api.maptiler.com/maps/' + style + '/style.json?key=' + key;
}

// MapTiler's Free plan (founder: staying on it, tracker MAP:D12) requires its logo, linked to
// maptiler.com, bottom-left on every map that shows its tiles, beside the © MapTiler / © OpenStreetMap
// text attribution (docs.maptiler.com, "Map attribution and how to add it"). The image is MapTiler's own
// file (67 x 20 px; the CSP's img-src already allows api.maptiler.com). Its lettering is white, so it sits
// on a translucent plate in the app's near-black (#171310), readable on the light and the dark map. Two ways in:
//   - MapTilerLogo: a React element; the home map renders it at the foot of its bottom-left overlay column
//     (under the zoom hint), so nothing overlaps it and it clears the phone's bottom navigation at every width.
//   - mapTilerLogoControl(): a MapLibre control for maps with no such column (the LocationPicker).
const MAPTILER_LOGO = {
  href: 'https://www.maptiler.com',
  src: 'https://api.maptiler.com/resources/logo.svg',
  alt: 'MapTiler logo',
  plate: 'display:inline-block;line-height:0;padding:3px 6px;border-radius:999px;background:rgba(23,19,16,0.62);',
};
// The rest of the credit line, after the tiles' own © MapTiler / © OpenStreetMap: MapLibre's link (its default, which a list
// of our own replaces) and the event icons' (CC BY 4.0 asks for it wherever they show). legal/credits.html has the full
// credit: the line stays short enough to sit beside the zoom hint on a 360 px phone.
const MAP_CREDITS = [
  '<a href="https://maplibre.org/" target="_blank">MapLibre</a>',
  '<a href="' + (window.CC_ROUTES ? window.CC_ROUTES.appUrl : (u) => u)('/legal/credits.html') + '" target="_blank">Icons: EmojiTwo</a>',
];
function MapTilerLogo() {
  return React.createElement('a', {
    href: MAPTILER_LOGO.href, target: '_blank', rel: 'noopener noreferrer', 'data-cc-maptiler-logo': '',
    style: { display: 'inline-block', lineHeight: 0, padding: '3px 6px', borderRadius: 999, background: 'rgba(23,19,16,0.62)' },
  }, React.createElement('img', { src: MAPTILER_LOGO.src, alt: MAPTILER_LOGO.alt, width: 67, height: 20, decoding: 'async' }));
}
function mapTilerLogoControl() {
  let el = null;
  return {
    onAdd() {
      el = document.createElement('a');
      el.className = 'maplibregl-ctrl';
      el.href = MAPTILER_LOGO.href;
      el.target = '_blank';
      el.rel = 'noopener noreferrer';
      el.setAttribute('data-cc-maptiler-logo', '');
      el.style.cssText = MAPTILER_LOGO.plate;
      const img = document.createElement('img');
      img.src = MAPTILER_LOGO.src;
      img.alt = MAPTILER_LOGO.alt;
      img.width = 67;
      img.height = 20;
      img.decoding = 'async';
      el.appendChild(img);
      return el;
    },
    onRemove() {
      if (el && el.parentNode) el.parentNode.removeChild(el);
      el = null;
    },
  };
}

// window.maplibregl comes from maplibre-loader.js (v6 dropped its UMD build, GHSA-jrc7-96c5-q579 security bump; see
// index.html), which imports it on demand: the first map to mount asks for it here, or the page's load event
// does (QA plan PR F1). So `window.maplibregl` is NOT guaranteed to exist the first time a map component's mount
// effect runs. `cb` fires once maplibregl is ready, immediately if it already is; the returned function cancels a
// pending wait (call it from cleanup if the component unmounts before maplibregl loads).
function whenMaplibreReady(cb: Fn) {
  if (window.maplibregl) { cb(); return () => {}; }
  if (window.ccLoadMaplibre) window.ccLoadMaplibre().catch(() => {}); // the interval below sees it arrive
  const id = setInterval(() => {
    if (window.maplibregl) { clearInterval(id); cb(); }
  }, 30);
  return () => clearInterval(id);
}

// Raw-DOM Lucide icon builder — mirrors icons.tsx's <Icon>, but map pins
// are plain DOM nodes (MapLibre markers), not React, so it can't reuse
// that component. Reads the same window.lucide UMD data.
//
// Shape-tolerant on purpose: lucide's UMD has shipped its icon nodes both
// as a flat child list ([[tag, attrs], …], the current 1.x form) and as a
// full element triple (['svg', attrs, children]) in the 0.44x line. Reading
// only one of those turns every icon into a hard error, so normalise first.
function lucideChildren(name) {
  const lib = window.lucide && window.lucide.icons;
  let node = lib && lib[name];
  if (lib && !Array.isArray(node) && window.ccMissingIcon) window.ccMissingIcon(name); // see icons.tsx
  if (!node || !Array.isArray(node)) return null;
  if (typeof node[0] === 'string') node = Array.isArray(node[2]) ? node[2] : [];
  return node.filter((c) => Array.isArray(c) && typeof c[0] === 'string');
}

const esc = (v) => String(v).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

// Inner markup of a lucide glyph, ready to drop inside a <g> of a bigger SVG.
function lucideInner(name) {
  const kids = lucideChildren(name);
  if (!kids || !kids.length) return '';
  return kids.map(([tag, attrs]) => {
    const a = Object.keys(attrs || {}).map((k) => k + '="' + esc(attrs[k]) + '"').join(' ');
    return '<' + tag + (a ? ' ' + a : '') + '></' + tag + '>';
  }).join('');
}

// ── Pin glyphs ──────────────────────────────────────────────────────
// Default glyph per entity type, for the (common) rows that carry no
// category yet — honest and type-specific rather than a generic drop pin.
const FALLBACK_ICON = Object.assign(Object.create(null),
  { event: 'CalendarDays', place: 'Landmark', contributor: 'Building2', idea: 'Lightbulb' });
// Most Contributors have not picked a category yet, but nearly all have a
// kind — so an uncategorised org still gets a glyph that says something true
// about it rather than one generic building for the whole directory.
const KIND_ICON = Object.assign(Object.create(null),
  { ministry: 'Church', organization: 'Building2', business: 'Store', individual: 'User' });

function pinIcon(m, cat) {
  if (m.type === 'idea') return 'Lightbulb';
  // Prefer the Where-to block glyph so map pins match the strip tiles (founder, 2026-11-22).
  const X = window.MapV2Explore;
  const tile = X && X.tileFor ? X.tileFor(m) : null;
  if (tile && tile.icon) return tile.icon;
  if (cat && cat.icon) return cat.icon;
  if (m.type === 'contributor' && KIND_ICON[m.kind]) return KIND_ICON[m.kind];
  return FALLBACK_ICON[m.type] || 'MapPin';
}

// ── The map component ──────────────────────────────────────────────
// The "frame the data" fallback keeps pins clear of what sits over the map. Off the home screen: 70 px all round. On Map v2's home
// (#210): measured, not guessed: below its top bar and pills, above the Explore row and the folding nav.
const FRAME_GAP = 40;
function framePadding(el) {
  const home = el && el.closest ? el.closest("[data-mv2='home']") : null;
  if (!home) return 70;
  const box = el.getBoundingClientRect();
  // the folding nav lives in the shell, outside the home screen: look for it in the document
  const reach = (sel: string, fromTop: boolean, root?: any) => {
    const o = (root || home).querySelector(sel);
    if (!o || o.hidden) return 0;
    const r = o.getBoundingClientRect();
    if (!r.height) return 0;
    return fromTop ? Math.max(0, r.bottom - box.top) : Math.max(0, box.bottom - r.top);
  };
  const top = FRAME_GAP + reach("[data-mv2='home-top']", true);
  const side = sideCover(el);
  const bottom = FRAME_GAP + Math.max(side ? 0 : footCover(el, 0), reach("[data-mv2='nav-toggle']", false, document));
  const h = box.height || el.clientHeight || 0;
  // never ask for more padding than the map is tall (MapLibre would refuse to fit at all)
  if (h && top + bottom > h * 0.8) return 70;
  return { top, bottom, left: FRAME_GAP + (side < box.width / 2 ? side : 0), right: FRAME_GAP };
}

// The share of the map's height a focused point sits above the middle (founder, 2026-11-17: "25% higher").
// Explore card first-tap still uses this; Where to… and pin peek use bandOffset (search ↔ drawer mid-band).
const FOCUS_LIFT = 0.25;
function liftOffset(el) {
  const h = el ? (el.clientHeight || el.getBoundingClientRect().height || 0) : 0;
  return [0, -Math.round(h * FOCUS_LIFT)];
}

/**
 * MapLibre easeTo offset so a point lands on the mid Y between the search bar (home-top) and a foot panel.
 * Founder 2026-11-22: Where-to town centre and pin reveal share this band (no fixed % guess when measurable).
 */
// How much of the map's foot a panel covers, in px: `footPx` when the caller knows it, else measured from the lowered
// carousel or the Explore pull-up (at rest it covers nothing).
// The pull-up is measured where it is going, never where it is on the way (founder, 2026-12-23: a pin was placed above a panel that was
// already leaving): --near-top is where its height begins, as a share of the screen, and it changes at once. On a wide screen the
// pull-up stands beside the map's middle instead, so it covers a side (`sideCover`) and no foot. The lowered pin carousel is measured
// as before (its callers pass its resting cover, --pp-peek, as footPx).
function nearPanel(el) {
  const home = (el.closest && el.closest("[data-mv2='home']")) || el;
  // where its right side will stand: a panel that is still sliding in from the side is not there yet
  const edge = (p: HTMLElement): number => home.getBoundingClientRect().left + p.offsetLeft + p.offsetWidth;
  // the cards of a pin, and the listing they open, stand where Explore's pull-up stands
  const pin = home.querySelector && home.querySelector("[data-mv2='pinpeek']:not([hidden])");
  if (pin) {
    if (!(pin.offsetWidth > 0) || pin.offsetWidth >= home.clientWidth * 0.9) return null;
    const at = pin.getBoundingClientRect();
    return { top: at.top, right: edge(pin), beside: true };
  }
  const xp = home.querySelector && home.querySelector("[data-mv2='explore']");
  const host = xp && xp.parentElement;
  if (!host || host.hidden || typeof window === 'undefined' || !window.getComputedStyle) return null;
  const share = parseFloat(window.getComputedStyle(xp).getPropertyValue('--near-top')) / 100;
  if (!Number.isFinite(share) || share >= 1) return null;
  const box = host.getBoundingClientRect();
  return { top: box.top + box.height * share, right: edge(xp), beside: xp.offsetWidth < host.clientWidth * 0.9 };
}
function sideCover(el) {
  const near = nearPanel(el);
  return near && near.beside ? Math.max(0, near.right - el.getBoundingClientRect().left) : 0;
}
function footCover(el, footPx) {
  const box = el.getBoundingClientRect();
  const home = (el.closest && el.closest("[data-mv2='home']")) || el;
  let bottom = Math.max(0, Number(footPx) || 0);
  if (!(bottom > 0)) {
    const peek = home.querySelector && home.querySelector("[data-mv2='pinpeek']:not([hidden])");
    const near = nearPanel(el);
    if (near && near.beside) return 0;
    if (peek) bottom = Math.max(0, box.bottom - peek.getBoundingClientRect().top);
    else if (near) bottom = Math.max(0, box.bottom - near.top);
  }
  return bottom;
}

function bandOffset(el, footPx) {
  if (!el) return [0, 0];
  const h = el.clientHeight || 0;
  if (!(h > 0)) return [0, 0];
  const box = el.getBoundingClientRect();
  const home = (el.closest && el.closest("[data-mv2='home']")) || el;
  const topEl = home.querySelector && home.querySelector("[data-mv2='home-top']");
  let top = 0;
  if (topEl) top = Math.max(0, topEl.getBoundingClientRect().bottom - box.top);
  const bottom = footCover(el, footPx);
  const mid = (top + (h - bottom)) / 2;
  return [Math.round(sideCover(el) / 2), Math.round(mid - h / 2)];
}

// A chosen icon sits in the MIDDLE of the screen (founder, 2026-12-16). The only exception: a foot panel tall enough to
// cover the middle (a raised carousel is never asked: the map is not looked at then). The icon then rides the middle
// of what is left (the mid-band) so it is never hidden behind the panel. CENTRE_CLEAR is the room the icon and its name need.
const CENTRE_CLEAR = 56;
function centreOffset(el, footPx?: number) {
  if (!el) return [0, 0];
  const h = el.clientHeight || 0;
  if (!(h > 0)) return [0, 0];
  if (h / 2 + CENTRE_CLEAR <= h - footCover(el, footPx)) return [Math.round(sideCover(el) / 2), 0];
  return bandOffset(el, footPx);
}

/** Country overview (no fitBounds): guest landing and crown restore without a location. */
function frameCountry(mp, el) {
  if (!mp) return;
  const pad = framePadding(el);
  const dy = typeof pad === 'object' ? (pad.top - pad.bottom) / 2 : 0;
  mp.jumpTo({ center: SOUTH_AFRICA, zoom: COUNTRY_ZOOM }, { originalEvent: {} });
  if (dy) mp.easeTo({ center: SOUTH_AFRICA, zoom: COUNTRY_ZOOM, offset: [0, dy], duration: 0 }, { originalEvent: {} });
}

function StylizedMap({ markers, filterCategory, selectedId, litId, apiRef, few, onSelect, onDismissBubble, onZoomBandChange }: { markers: any; few?: boolean; filterCategory: Fn; selectedId: any; litId: any; apiRef: any; onSelect: Fn; onDismissBubble: any; onZoomBandChange: Fn }) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  // mapRef is a ref, so setting it alone doesn't re-run the pin-rendering
  // effect below — this state flip is what does, the one time init()
  // finishes (immediately on mount if maplibregl was already loaded, or
  // whenever whenMaplibreReady's wait resolves).
  const [mapReady, setMapReady] = React.useState(false);
  const markerObjs = useRef(new Map());    // id → maplibre Marker (individual pin)
  const userMovedRef = useRef(false);      // stop auto-framing once the user takes control
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const onDismissBubbleRef = useRef(onDismissBubble);
  onDismissBubbleRef.current = onDismissBubble;
  // a note over a pin that is being read whole (map-bubble.tsx, in the later script: before that is here, a press opens the listing)
  const [said, setSaid] = React.useState<import('./map-bubble').Said | null>(null);
  const readBubble = (m: { id: string; type: string; title?: string; broadcast: { message: string } }, node: HTMLElement) => {
    if (!window.MapBubble) return false;
    const box = node.getBoundingClientRect();
    setSaid({ id: m.id, type: m.type, title: m.title || '', message: m.broadcast.message, at: { x: box.left + box.width / 2, bottom: box.bottom } });
    return true;
  };
  const onZoomBandChangeRef = useRef(onZoomBandChange);
  onZoomBandChangeRef.current = onZoomBandChange;
  const bandRef = useRef('all');           // last band reported upward
  const selectedRef = useRef(selectedId);
  selectedRef.current = selectedId;
  // Map v2 (#210): who wants to hear that the view settled (the Explore row ranks by it), and where the person is
  // once the browser has told us. Plain refs: a pan never re-renders the map screen.
  const viewSubs = useRef(new Set<() => void>());
  const userLocRef = useRef(null);
  const framedItemsRef = useRef([]);       // what "frame the data" last framed, so #210's row can ask for it again
  const tellView = React.useCallback(() => { viewSubs.current.forEach((fn) => { try { fn(); } catch { /* one listener must not stop the rest */ } }); }, []);

  // Applies the zoom gates to markers already on the map. Runs on every zoom
  // frame, so it does nothing but flip a `display` (and one attribute for the
  // labels) — no marker is created, destroyed or re-anchored by zooming, and
  // the parent is only re-rendered when the BAND changes, not per frame.
  // `e` is MapLibre's zoom event when there is one: its originalEvent says the person zoomed (a pinch, a wheel, a
  // double tap), not the app (a fly to a place, a reset). The map screen is told which (founder, 2026-11-25).
  const applyZoomGates = React.useCallback((e?: any) => {
    const mp = mapRef.current;
    if (!mp) return;
    const z = mp.getZoom();
    const el = containerRef.current;
    if (el) el.setAttribute('data-cc-labels', z >= ZOOM_LABELS ? '1' : '0');
    if (el) el.setAttribute('data-cc-photo', z >= ZOOM_PHOTO ? '1' : '0');
    markerObjs.current.forEach((mk) => {
      const w = mk.getElement();
      if (!w) return;
      const hidden = !mk._ccKeep && !fewRef.current && markerHidden(mk._ccType, z, selectedRef.current === mk._ccId);
      w.style.display = hidden ? 'none' : '';
    });
    const band = zoomBandFor(z);
    if (band !== bandRef.current) {
      bandRef.current = band;
      if (onZoomBandChangeRef.current) onZoomBandChangeRef.current(band, !!(e && e.originalEvent));
    }
  }, []);

  // When the map goes idle (never per frame): load the logos that are about to show (zoom >=
  // ZOOM_PHOTO, inside the viewport + 20 %), put "+N" on overlapping pins, and hide colliding labels.
  const layoutV2 = React.useCallback(() => {
    const mp = mapRef.current;
    const P = window.MapV2Pins;
    if (!mp || !P) return;
    const z = mp.getZoom();
    if (P.photoShown(z, ZOOM_PHOTO, false)) {
      const b = mp.getBounds();
      const padLng = (b.getEast() - b.getWest()) * 0.2, padLat = (b.getNorth() - b.getSouth()) * 0.2;
      markerObjs.current.forEach((mk) => {
        const ll = mk.getLngLat();
        if (ll.lng >= b.getWest() - padLng && ll.lng <= b.getEast() + padLng && ll.lat >= b.getSouth() - padLat && ll.lat <= b.getNorth() + padLat) P.ensureLogo(mk.getElement());
      });
    }
    P.layoutOnIdle({ markers: markerObjs.current, project: (ll) => mp.project(ll), selectedId: selectedRef.current, showLabels: z >= ZOOM_LABELS });
  }, []);

  // Focus circle (founder, 2026-12-16): outside a circle around the middle of the map a pin is a small dot in its category
  // colour; inside it keeps its full icon (the chosen and the lit pin always do). Worked out from the map's own
  // `move` events, one pass per animation frame, with plain projection maths: no layout is read per frame (the map's
  // size is measured when it changes) and a pin's attribute is written only when it crosses the circle.
  const fewRef = useRef(few);               // Explore's pull-up shows only its own cards' pins: each stays whole, at any zoom, wherever it stands
  fewRef.current = few;
  const litRef = useRef(litId);
  litRef.current = litId;
  const dotBox = useRef({ cx: 0, cy: 0, r: 0 });
  const dotFrame = useRef(0);
  const syncDots = React.useCallback(() => {
    const mp = mapRef.current;
    const P = window.MapV2Pins;
    if (!mp || !P || !P.applyDot) return;
    const box = dotBox.current;
    if (!(box.r > 0)) return;
    markerObjs.current.forEach((mk) => {
      const w = mk.getElement();
      if (!w || w.style.display === 'none') return;
      const p = mp.project(mk.getLngLat());
      const keep = fewRef.current || mk._ccPopUp || mk._ccId === selectedRef.current || mk._ccId === litRef.current;   // somebody who is out right now is never a dot
      P.applyDot(mk, P.isDot(p.x, p.y, box.cx, box.cy, box.r, keep));
    });
  }, []);
  const scheduleDots = React.useCallback(() => {
    if (dotFrame.current) return;
    dotFrame.current = requestAnimationFrame(() => { dotFrame.current = 0; syncDots(); });
  }, [syncDots]);
  useEffect(() => {
    const mp = mapRef.current;
    const el = containerRef.current;
    const P = window.MapV2Pins;
    if (!mp || !el || !P || !P.focusRadius) return undefined;
    const measure = () => {
      const w = el.clientWidth, h = el.clientHeight;
      const r = P.focusRadius(w, h);
      dotBox.current = { cx: w / 2, cy: h / 2, r: r };
      el.setAttribute('data-cc-focus-r', String(Math.round(r)));
      scheduleDots();
    };
    measure();
    const ro = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    if (ro) ro.observe(el); else window.addEventListener('resize', measure);
    mp.on('move', scheduleDots);
    mp.on('moveend', scheduleDots);
    return () => {
      if (ro) ro.disconnect(); else window.removeEventListener('resize', measure);
      mp.off('move', scheduleDots);
      mp.off('moveend', scheduleDots);
      cancelAnimationFrame(dotFrame.current);
      dotFrame.current = 0;
    };
  }, [mapReady, scheduleDots]);

  // Pins that move by themselves (MapV2Pins.MOVES_ALONE; none since 2027-01-01): events inside the focus circle peek past the pins around them,
  // places move their icon, each in its own time. Skipped while the page is hidden, the map moves or, for events, a pin is chosen, and never
  // run for someone who asked for less motion.
  useEffect(() => {
    const P = window.MapV2Pins;
    if (!mapReady || !P || !P.peek || !(P.MOVES_ALONE.event || P.MOVES_ALONE.place)) return undefined;
    const times = new Map();
    const placeTimes = new Map<string | undefined, number>();
    const id = setInterval(() => {
      const mp = mapRef.current;
      if (!mp || document.hidden || mp.isMoving() || !(dotBox.current.r > 0)) return;
      if (window.MapV2 && window.MapV2.dur && window.MapV2.dur('base') === 0) return;
      if (P.MOVES_ALONE.event) P.peek({ markers: markerObjs.current, selectedId: selectedRef.current, litId: litRef.current, times, now: performance.now() });
      if (P.MOVES_ALONE.place) P.movePlaces({ markers: markerObjs.current, times: placeTimes, now: performance.now() });
    }, P.PEEK_TICK);
    return () => clearInterval(id);
  }, [mapReady]);

  // Keyboard and screen-reader reach (QA 2026-11-25, CCQA-0004). Only pins a sighted person can see are Tab stops
  // (MapV2Pins.chooseTabStops), worked out from the live layout: a pin counts as shown when it is displayed, its centre
  // is inside the map and the window, and the topmost element there is the pin itself (so a pin under the Explore
  // panel, a sheet or the nav is not). Run when the map settles, after pins change, and just before every Tab press,
  // so a panel that opened since is taken into account. Markers are never rebuilt for this.
  const [inView, setInView] = React.useState(null);
  const syncTabStops = React.useCallback(() => {
    const mp = mapRef.current;
    const el = containerRef.current;
    const P = window.MapV2Pins;
    if (!mp || !el || !P || !P.chooseTabStops || typeof document.elementFromPoint !== 'function') return 0;
    const box = el.getBoundingClientRect();
    const pad = framePadding(el);
    const top = box.top + (typeof pad === 'object' ? pad.top : 0);
    const bottom = box.bottom - (typeof pad === 'object' ? pad.bottom : 0);
    const mid = { x: box.left + box.width / 2, y: (top + bottom) / 2 };
    const vw = window.innerWidth || box.right;
    const vh = window.innerHeight || box.bottom;
    const active = document.activeElement;
    const entries = [];
    markerObjs.current.forEach((mk, id) => {
      const w = mk.getElement();
      if (!w) return;
      let shown = false;
      let dist = Infinity;
      if (w.style.display !== 'none') {
        const r = w.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const inside = r.width > 0 && cx >= Math.max(box.left, 0) && cx <= Math.min(box.right, vw) && cy >= Math.max(box.top, 0) && cy <= Math.min(box.bottom, vh);
        if (inside) {
          const hit = document.elementFromPoint(cx, cy);
          shown = !!hit && w.contains(hit);
          dist = Math.hypot(cx - mid.x, cy - mid.y);
        }
      }
      entries.push({ id, shown, dist, selected: selectedRef.current === id, focused: !!active && w.contains(active) });
    });
    const stops = P.chooseTabStops(entries);
    markerObjs.current.forEach((mk, id) => P.applyTabStop(mk.getElement(), stops.has(id)));
    return entries.filter((e) => e.shown).length;
  }, []);

  // init the map once — deferred until window.maplibregl is actually ready
  // (see whenMaplibreReady above); everything from here down is unchanged
  // from the old synchronous-load version, just wrapped in `init()` so it
  // can run immediately or after a short wait.
  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    let cleanupInner = null;

    function init() {
      if (mapRef.current || !containerRef.current) return; // unmounted/remounted while waiting
      if (window.MapV2Pins) window.MapV2Pins.loadPlaceIcons();
      // The base follows the phone's look, as it is now.
      let styleTheme = window.MapV2.resolvedTheme();
      const style = styleUrlFor(styleTheme);
      if (!style) { console.warn('[map] MAPTILER_KEY missing — set it in config.js'); return; }
      // The fixed tilt (R8, D17): ONE oblique angle, whatever the fingers do. min = max = the angle pins the camera,
      // touchPitch is the two-finger vertical drag, pitchWithRotate the vertical part of a right-drag; zoom and rotation
      // are untouched. MapV2.PITCH = 0 passes none of this: MapLibre's own defaults.
      const tilt = window.MapV2.PITCH > 0 ? window.MapV2.PITCH : 0;
      // Firefox on a machine without WebGL2 throws here and used to wipe the screen
      // (QA: Back from a shared listing looked blank). The shell stays up without a map.
      let map;
      try {
        map = new window.maplibregl.Map({
          container: containerRef.current,
          style,
          center: SOUTH_AFRICA,
          zoom: COUNTRY_ZOOM,
          attributionControl: { compact: true, customAttribution: MAP_CREDITS },
          ...(tilt ? { pitch: tilt, minPitch: tilt, maxPitch: tilt, touchPitch: false, pitchWithRotate: false } : {}),
        });
      } catch (err) {
        console.warn('[map] no WebGL2, the map stays blank', err && err.message);
        return;
      }
      map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      const geo = new window.maplibregl.GeolocateControl({
        positionOptions: { enableHighAccuracy: true }, trackUserLocation: true,
      });
      map.addControl(geo, 'bottom-right');
      // Map v2 (#210): the view settled, or the person's position arrived. Never per frame.
      const onLocatedV2 = (e) => { if (e && e.coords) { userLocRef.current = { lat: e.coords.latitude, lng: e.coords.longitude }; tellView(); } };
      map.on('moveend', tellView);
      geo.on('geolocate', onLocatedV2);
      // Once the user pans/zooms by hand, stop auto-framing the data.
      const onUserMove = (e) => { if (!e || e.originalEvent) userMovedRef.current = true; };
      map.on('dragstart', onUserMove);
      map.on('zoomstart', onUserMove);
      mapRef.current = map;
      // Inspection/test hook, in the same spirit as store.tsx's `window.__cc`:
      // lets a spec (or the console) jumpTo an exact zoom instead of
      // keyboard-stepping toward it. Read-only by convention; cleared on unmount.
      window.__ccMap = map;
      try { window.dispatchEvent(new Event('cc-map-ready')); } catch { /* old webview */ }   // the "Online in this area" globe waits for this (#259)
      setMapReady(true);
      // Density gates follow the zoom, including the programmatic flyTo /
      // fitBounds below, so the first frame is already correct.
      map.on('zoom', applyZoomGates);
      map.on('load', applyZoomGates);
      // The phone's own look changed (light/dark): swap the base style on the same map; the DOM pins are untouched.
      const onTheme = () => {
        const t = window.MapV2.resolvedTheme();
        if (t === styleTheme) return;
        styleTheme = t;
        const u = styleUrlFor(t);
        if (u) map.setStyle(u);
      };
      window.addEventListener('cc-map-theme', onTheme);
      // 'idle' fires after every discrete render (a programmatic pan fires it each frame), so the work is
      // debounced: it runs once the map has been quiet for 150 ms, never while it is being moved.
      let idleTimer = null;
      const onIdleV2 = () => { clearTimeout(idleTimer); idleTimer = setTimeout(layoutV2, 150); };
      map.on('idle', onIdleV2);
      applyZoomGates();

      // MapLibre sizes its canvas once, from the container's dimensions at
      // construction — it never re-measures on its own. Without this, a map
      // built while the container was phone-sized (or mid-layout, before
      // flex/grid settles) stays cropped to that size even after the window
      // grows to desktop. A ResizeObserver keeps the canvas in sync with
      // whatever the container actually measures, on every layout change.
      let ro = null;
      if (window.ResizeObserver) {
        ro = new ResizeObserver(() => { if (mapRef.current === map) map.resize(); });
        ro.observe(containerRef.current);
      }

      // ── Default framing: user location FIRST, national data as fallback ──
      // Native shell (Capacitor): route through @capacitor/geolocation so the
      // proper native permission prompt fires (raw navigator.geolocation is
      // unreliable in a WKWebView/Android WebView without it — runbook Step 4).
      // Web: unchanged browser Geolocation API. Either way this only fires once
      // the map itself has mounted (first map view), never at app boot.
      const isNativeMap = !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform());
      const positionOpts = { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 };
      const onLocated = (coords) => {
        if (mapRef.current === map) onLocatedV2({ coords });
        if (mapRef.current !== map || userMovedRef.current) return;
        userMovedRef.current = true;
        map.flyTo({ center: [coords.longitude, coords.latitude], zoom: SUBURB_ZOOM, duration: 0 });
      };
      if (isNativeMap && window.CapGeolocation) {
        window.CapGeolocation.getCurrentPosition(positionOpts)
          .then((pos) => onLocated(pos.coords))
          .catch(() => { /* denied / unavailable → keep the national fallback */ });
      } else if (navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          (pos) => onLocated(pos.coords),
          () => { /* denied / unavailable → keep the national fallback */ },
          positionOpts,
        );
      }

      cleanupInner = () => {
        if (ro) ro.disconnect();
        map.off('zoom', applyZoomGates);
        map.off('load', applyZoomGates);
        map.off('idle', onIdleV2);
        clearTimeout(idleTimer);
        map.off('moveend', tellView);
        geo.off('geolocate', onLocatedV2);
        window.removeEventListener('cc-map-theme', onTheme);
        markerObjs.current.forEach((mk) => mk.remove());
        markerObjs.current.clear();
        if (window.__ccMap === map) window.__ccMap = null;
        map.remove();
        mapRef.current = null;
      };
    }

    const stopWaiting = whenMaplibreReady(init);
    return () => {
      stopWaiting();
      if (cleanupInner) cleanupInner();
    };
  }, [applyZoomGates, layoutV2, tellView]);

  // (re)render pins whenever inputs change. Zoom gating is NOT done here (it
  // is applyZoomGates, per zoom frame), so this only needs to run on
  // data/filter/selection/style changes — MapLibre keeps each marker glued
  // to its coordinate on zoom/pan.
  useEffect(() => {
    const mp = mapRef.current;
    if (!mp || !window.maplibregl) return;

    // Resolve coordinates once.
    const items = [];
    markers.forEach((m) => { const c = coordsFor(m); if (c) items.push({ m, coords: c }); });

    // One upsert per pin. Selecting a pin only toggles a class on the pin that is already there
    // (so the 200 ms scale can animate and a tap does not rebuild every marker); a pin is rebuilt only when
    // what it shows changes (its signature). The marker's outer element is still never replaced.
    function upsertPinV2(m, cat, coords, anchor: string, dim: boolean, selected: boolean) {
      const S = window.MapV2Strings, P = window.MapV2Pins;
      const catLabel = cat ? cat.name : ((m.type === 'contributor' && S.pin.kind[m.kind]) || S.pin.type[m.type] || '');
      const label = P.ariaLabelFor(m, catLabel, S.pin);
      const sig = [m.type, m.title, m.category, m.kind, m.profilePhoto, m.coverPhoto, !!m.isLive, !!m.isBusy, m.moment || '', !!m.popUp,
        m.broadcast ? m.broadcast.message + '|' + m.broadcast.bubbleId : '', catLabel].join('');
      // Category colour, as on main. Ideas stay on the brand gold.
      const fill = m.type === 'idea' ? '#F2BD22' : (cat ? cat.hex : '#F2BD22');
      const build = () => P.build(m, { lucideInner, icon: pinIcon(m, cat), hex: fill, strings: S.pin, onDismissBubble: onDismissBubbleRef.current, onReadBubble: readBubble });
      let mk = markerObjs.current.get(m.id);
      if (mk && mk._ccAnchor === anchor) {
        const wrap = mk.getElement();
        if (mk._ccSig !== sig) { wrap.replaceChildren(build()); wrap.setAttribute('aria-label', label); mk._ccSig = sig; mk._ccDot = false; }
        mk.setLngLat(coords);
      } else {
        if (mk) mk.remove();
        const wrap = document.createElement('div');
        wrap.setAttribute('data-cc-id', m.id);
        wrap.setAttribute('aria-label', label);
        wrap.appendChild(build());
        const activate = () => { if (onSelectRef.current) onSelectRef.current(m.id, m.type); };
        P.makeOperable(wrap, activate);
        wrap.addEventListener('click', (e) => { e.stopPropagation(); activate(); });
        mk = new window.maplibregl.Marker({ element: wrap, anchor }).setLngLat(coords).addTo(mp);
        mk._ccAnchor = anchor;
        mk._ccSig = sig;
        markerObjs.current.set(m.id, mk);
      }
      mk._ccType = m.type;
      mk._ccId = m.id;
      mk._ccKeep = typeof filterCategory === 'function' && !!filterCategory(m);
      mk._ccPopUp = !!m.popUp;
      mk._ccMeta = { title: m.title, nextEventAt: m.nextEventAt, lastActivityAt: m.lastActivityAt };
      P.applyDim(mk.getElement(), dim);
      // a filter from the Explore panel (a Where to… tile, a row, a group) makes its matching pins glow
      P.applyMatch(mk.getElement(), mk._ccKeep);
      P.applySelected(mk.getElement(), selected);
      P.applyLit(mk.getElement(), litId === m.id, !!(litId && litId !== m.id));
      // the chosen, the lit and the filter's own pins are never under a faded one (founder, 2026-12-22)
      if (P.applyLayer) P.applyLayer(mk.getElement(), P.layerOf(selected, litId === m.id, mk._ccKeep && !dim));
    }

    // ── individual pins — show them all ──
    const seenPins = new Set();
    items.forEach(({ m, coords }) => {
      seenPins.add(m.id);
      const cat = window.DATA.getItemCategory(m);
      // Map v2's pills (#210) pass a test per marker (a group, or "Events"); the old map passes one category id.
      const passes = typeof filterCategory === 'function' ? filterCategory(m) : m.category === filterCategory;
      const dim = !!(filterCategory && !passes && m.type !== 'idea');
      // A Contributor is a pin only while they are out: "Catch us here" (pop-ups-lib.tsx marker).
      if (m.type === 'contributor' && !m.popUp) { seenPins.delete(m.id); return; }
      const selected = selectedId === m.id;
      // Events wear the tailed disc, so they hang from the point. Place circles sit on it.
      const anchor = m.type === 'event' ? 'bottom' : 'center';
      upsertPinV2(m, cat, coords, anchor, dim, selected);
    });
    // drop markers whose item is gone
    markerObjs.current.forEach((mk, id) => {
      if (!seenPins.has(id)) { mk.remove(); markerObjs.current.delete(id); }
    });

    // Keep country / suburb landing. Never fitBounds-to-data here: a southern outlier
    // (e.g. worship above Durban) used to steal the first paint (founder, 2026-11-23).
    // A Where-to filter must also never re-frame (race before survey sets userMoved).
    framedItemsRef.current = items;
    if (!userMovedRef.current && items.length && !filterCategory) {
      frameCountry(mp, containerRef.current);
    }
    // New/rebuilt markers start un-gated; bring them in line with the zoom
    // they were actually added at.
    applyZoomGates();
    layoutV2();
    scheduleDots();
  }, [markers, filterCategory, selectedId, litId, few, applyZoomGates, layoutV2, scheduleDots, mapReady]);

  // The chosen pin moves on the tap, then again every 6 s until another is chosen or none is (founder, 2027-01-01; MapV2Pins.moveChosen).
  // Nothing moves while the page is hidden or for someone who asked for less motion.
  useEffect(() => {
    const P = window.MapV2Pins;
    if (!mapReady || !selectedId || !P || !P.moveChosen) return undefined;
    let timer: ReturnType<typeof setTimeout>;
    const turn = () => {
      const still = document.hidden || (window.MapV2 && window.MapV2.dur && window.MapV2.dur('base') === 0);
      timer = setTimeout(turn, still ? P.MOVE_EVERY : P.moveChosen(markerObjs.current.get(selectedId)));
    };
    turn();
    return () => { clearTimeout(timer); P.restChosen(markerObjs.current.get(selectedId)); };
  }, [selectedId, mapReady]);

  // Keep the Tab stops and the spoken count in step with what is on the screen (see syncTabStops above).
  useEffect(() => {
    const mp = mapRef.current;
    if (!mp) return undefined;
    let frame = 0;
    let speak: ReturnType<typeof setTimeout> | undefined;
    const settle = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const n = syncTabStops();
        clearTimeout(speak);
        // a short pause, so panning past many places is one sentence, not a stream
        speak = setTimeout(() => setInView((prev) => (prev === n ? prev : n)), 1200);
      });
    };
    const onKey = (e) => { if (e.key === 'Tab') syncTabStops(); };
    settle();
    mp.on('moveend', settle);
    document.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(speak);
      mp.off('moveend', settle);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [mapReady, markers, filterCategory, selectedId, syncTabStops]);

  // Map v2: the sheet tells the map how much of it the sheet covers; the map eases the selected pin into the
  // middle of what is left visible (tracker E5: about 27 % from the top with the sheet at 46 %). An imperative
  // call rather than props, so a sheet opening never re-renders the whole map screen a second time; one frame
  // later, so the first paint belongs to the sheet's header. Reduced motion makes it a jump.
  // #210: a card tapped on the home screen sends `minZoom` too, so the pin it jumps to is close enough to be seen
  // (a person zoomed out over the province would otherwise land on the same blur they started from).
  useEffect(() => {
    if (!apiRef) return undefined;
    apiRef.current = {
      focusSelected(padding, minZoom) {
        requestAnimationFrame(() => {
          const mp = mapRef.current;
          const mk = selectedRef.current ? markerObjs.current.get(selectedRef.current) : null;
          if (!mp || !mk || !padding) return;
          userMovedRef.current = true;   // the "frame the data" fallback must never undo this
          const to: Record<string, any> = { center: mk.getLngLat(), padding, duration: window.MapV2.dur('slow'), essential: true };
          if (Number.isFinite(minZoom) && mp.getZoom() < minZoom) to.zoom = minZoom;   // never a zoom: undefined (easeTo reads it as NaN)
          mp.easeTo(to, { originalEvent: {} });
        });
      },
      // #210: where the map is looking and where the person is (null until known), and a way to hear when it settles.
      // "Looking" is the middle of the OPEN map, between the top bar and the Explore row, not the canvas centre
      // (on the home that is the top edge of the row, far from the pins the person is looking at when zoomed out).
      view() {
        const mp = mapRef.current;
        const el = containerRef.current;
        if (!mp) return { centre: null, user: userLocRef.current };
        const pad = framePadding(el);
        let c = mp.getCenter();
        if (typeof pad === 'object' && el && el.clientHeight) {
          c = mp.unproject([el.clientWidth / 2, pad.top + (el.clientHeight - pad.top - pad.bottom) / 2]);
        }
        return { centre: { lat: c.lat, lng: c.lng }, user: userLocRef.current };
      },
      onView(fn) {
        viewSubs.current.add(fn);
        return () => viewSubs.current.delete(fn);
      },
      // Explore row measured itself: keep country landing clear of the foot (never fitBounds-to-data).
      reframe() {
        const mp = mapRef.current;
        if (!mp || userMovedRef.current) return;
        frameCountry(mp, containerRef.current);
      },
      // Founder, 2026-12-16: a card's pin comes to the MIDDLE of the screen (centreOffset; the mid-band only when a foot
      // panel would cover the middle). With no `minZoom` the camera only pans: the zoom stays where the person left it.
      // `offset` moves the point, not the camera's padding, so nothing else on the map shifts.
      // `id` names the card's pin outright: on the first frame of a new choice selectedRef may still hold the last one.
      focusLifted(minZoom, id) {
        requestAnimationFrame(() => {
          const mp = mapRef.current;
          const target = id || selectedRef.current;
          const mk = target ? markerObjs.current.get(target) : null;
          if (!mp || !mk) return;
          userMovedRef.current = true;
          const to: Record<string, any> = { center: mk.getLngLat(), offset: centreOffset(containerRef.current), duration: window.MapV2.dur('slow'), essential: true };
          if (Number.isFinite(minZoom) && mp.getZoom() < minZoom) to.zoom = minZoom;
          mp.easeTo(to, { originalEvent: {} });
        });
      },
      // Where to… uses lift: false (same centre, zoom only — no band pan). opts.band is for pin soft-centre.
      // opts.lift === false keeps true screen centre; default still uses FOCUS_LIFT.
      survey(lat, lng, zoom, opts) {
        const mp = mapRef.current;
        if (!mp || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
        userMovedRef.current = true;
        let offset = [0, 0];
        if (opts && opts.band) offset = bandOffset(containerRef.current, opts.foot);
        else if (!(opts && opts.lift === false)) offset = liftOffset(containerRef.current);
        mp.easeTo({
          center: [lng, lat], zoom: zoom, offset,
          duration: window.MapV2.dur('slow'), essential: true,
        }, { originalEvent: {} });
      },
      // Explore's pull-up (explore-near.tsx): every listing on its cards in view, in the part of the map that `foot` px of panel leaves
      // open. Never so close that one pin is a street, never so far that the pins are hidden (ZOOM_GATES).
      // `cover`: the map's search covers this much of the top, or on a computer of the left. Its answers go as far as they are: their pins
      // are drawn at any zoom (`few`).
      frame(points: { lat: number; lng: number }[], foot: number, cover?: { top?: number; left?: number }) {
        const mp = mapRef.current;
        const el = containerRef.current;
        const at = points.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng));
        if (!mp || !el || !at.length) return;
        userMovedRef.current = true;
        const lats = at.map((p) => p.lat);
        const lngs = at.map((p) => p.lng);
        const top = cover && cover.top ? Math.min(cover.top + 40, el.clientHeight - 200) : el.clientHeight * 0.14;
        const side = (cover && cover.left) || sideCover(el);
        const right = cover ? 76 : 48;          // clear of the map's own buttons
        const room = Math.max(0, Math.min(side ? 0 : foot, el.clientHeight - top - 120)) + 32;
        const cam = mp.cameraForBounds([[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]], { padding: { top, bottom: room, left: 48 + Math.min(side, Math.max(0, el.clientWidth - 216)), right }, maxZoom: FRAME_ZOOM });
        const fits = cam && Number.isFinite(cam.zoom) ? cam.zoom : FRAME_ZOOM;
        // the map leans back, which brings its near edge closer than the camera counts on: a little further out holds every answer
        const zoom = cover ? Math.max(0, fits - LEAN) : Math.max(ZOOM_GATES.place + 0.5, fits);
        mp.easeTo({
          center: [(Math.min(...lngs) + Math.max(...lngs)) / 2, (Math.min(...lats) + Math.max(...lats)) / 2], zoom, offset: [(side + 48 - right) / 2, (top - room) / 2],
          duration: window.MapV2.dur('slow'), essential: true,
        }, { originalEvent: {} });
      },
      restore() {
        const mp = mapRef.current;
        userMovedRef.current = false;
        if (mp) frameCountry(mp, containerRef.current);
      },
      // Card tap 3: preview is closed — centre the pin on the screen, keep zoom (founder, 2026-11-23).
      centreOnScreen(id) {
        requestAnimationFrame(() => {
          const mp = mapRef.current;
          const targetId = id || selectedRef.current;
          const mk = targetId ? markerObjs.current.get(targetId) : null;
          if (!mp || !mk) return;
          userMovedRef.current = true;
          mp.easeTo({
            center: mk.getLngLat(), offset: [0, 0],
            duration: window.MapV2.dur('slow'), essential: true,
          }, { originalEvent: {} });
        });
      },
      // The map home's levels (founder, 2026-11-18): each level keeps the camera it was entered with, so Back puts the
      // map exactly where the person left it. A plain copy (no MapLibre objects), safe to keep in React state. The tilt is
      // fixed (D17, set once above), so it is neither read nor written here.
      camera() {
        const mp = mapRef.current;
        if (!mp) return null;
        const c = mp.getCenter();
        return { lng: c.lng, lat: c.lat, zoom: mp.getZoom(), bearing: mp.getBearing() };
      },
      setCamera(cam) {
        const mp = mapRef.current;
        if (!mp || !cam || !Number.isFinite(cam.lng) || !Number.isFinite(cam.lat) || !Number.isFinite(cam.zoom)) return;
        userMovedRef.current = true;
        const to = { center: [cam.lng, cam.lat], zoom: cam.zoom, bearing: Number(cam.bearing) || 0 };
        const dur = window.MapV2 && window.MapV2.dur ? window.MapV2.dur('base') : 0;
        if (!(dur > 0)) { mp.jumpTo(to, { originalEvent: {} }); return; }
        // Back must land exactly where the level was entered. If the ease is cut short (CI saw it end 80-90% of the way
        // on a slow machine) and neither the person (a press or a wheel on the map) nor a newer camera move took over,
        // the rest of the way is a jump.
        const box = mp.getCanvasContainer();
        let touched = false;
        const touch = () => { touched = true; };
        box.addEventListener('pointerdown', touch, true);
        box.addEventListener('wheel', touch, { capture: true, passive: true });
        mp.easeTo(Object.assign({}, to, { duration: dur, essential: true }), { originalEvent: {} });
        // after easeTo: stopping an earlier animation fires its own moveend first, and this must not take that one
        mp.once('moveend', () => setTimeout(() => {
          box.removeEventListener('pointerdown', touch, true);
          box.removeEventListener('wheel', touch, { capture: true });
          if (touched || mapRef.current !== mp || mp.isMoving()) return;
          const c = mp.getCenter();
          const off = Math.abs(c.lng - cam.lng) > 1e-9 || Math.abs(c.lat - cam.lat) > 1e-9 || Math.abs(mp.getZoom() - cam.zoom) > 1e-6;
          if (off) mp.jumpTo(to, { originalEvent: {} });
        }, 0));
      },
      // The pins the person can see right now: inside the map's bounds and not hidden by the zoom gates.
      visibleIds() {
        const mp = mapRef.current;
        if (!mp) return [];
        const b = mp.getBounds();
        const out = [];
        markerObjs.current.forEach((mk, id) => {
          const w = mk.getElement();
          if (!w || w.style.display === 'none') return;
          if (b.contains(mk.getLngLat())) out.push(id);
        });
        return out;
      },
      // Snap the chosen pin onto the mid-band centre between search (home-top) and `bottom` px at the foot.
      // `id` is required on the first paint of a new selection: selectedRef may still hold the previous id (React).
      // Founder 2026-11-22: always the mid-band centre (not “already somewhere in the band”).
      revealSelected(bottom, id, minZoom) {
        requestAnimationFrame(() => {
          const mp = mapRef.current;
          const el = containerRef.current;
          const targetId = id || selectedRef.current;
          const mk = targetId ? markerObjs.current.get(targetId) : null;
          if (!mp || !el || !mk) return;
          const foot = Math.max(0, Number(bottom) || 0);
          const offset = centreOffset(el, foot);
          const zoomIn = Number.isFinite(minZoom) && mp.getZoom() < minZoom;
          const p = mp.project(mk.getLngLat());
          const tx = el.clientWidth / 2 + offset[0];
          const ty = el.clientHeight / 2 + offset[1];
          if (!zoomIn && Math.abs(p.x - tx) < 10 && Math.abs(p.y - ty) < 10) return;
          userMovedRef.current = true;
          const to: Record<string, any> = { center: mk.getLngLat(), offset, duration: window.MapV2.dur('slow'), essential: true };
          if (zoomIn) to.zoom = minZoom;
          mp.easeTo(to, { originalEvent: {} });
        });
      },
    };
    return () => { apiRef.current = null; };
  }, [apiRef]);

  const reach = window.MapV2Strings && window.MapV2Strings.pin;
  return React.createElement(React.Fragment, null,
    said ? React.createElement(window.MapBubble, { key: 'said', said, onClose: () => setSaid(null), onOpen: (id, type) => { if (onSelectRef.current) onSelectRef.current(id, type); } }) : null,
    React.createElement('div', {
      ref: containerRef, className: 'absolute inset-0 cc-map',
      style: { background: 'var(--map-bg)' },
    }),
    // what a screen reader hears when the map settles: how many listings are in view (polite, never interrupts)
    React.createElement('p', { role: 'status', 'aria-live': 'polite', className: 'sr-only', 'data-cc': 'map-in-view' },
      inView === null || !reach ? '' : reach.inView(inView)));
}

// ── LocationPicker — bidirectional address ↔ pin widget ─────────────
//  Small embedded MapLibre map with a FIXED center pin (Uber/Airbnb-style
//  drop pin, not a draggable maplibregl.Marker — dragging the map under a
//  fixed pin is far more robust on touch than marker-drag handling).
//  · Move the map → moveend reverse-geocodes the new center into an address. Zooming keeps the pin, so it changes no words; words
//    typed while the answer was on its way win over it; words changed afterwards keep the pin while they still name the same spot.
//  onReading(true) from the move until its address is in, or could not be read: a form can wait for it (optional).
//  · Typed address (debounced) → forward-geocodes and flies the map there.
//  A `lastResolvedRef` guard against the type→geocode→reverse-geocode→
//  refill loop: we only re-geocode typed text that doesn't already match
//  the address we ourselves just resolved.
//  value: { address, lat, lng, needsConfirm? } — lat/lng may be null (no pin placed yet).
//  onChange(patch) receives only the field(s) that changed.
//  confirmMode (event and place forms, QA 2026-11-25): a typed address flies to the best guess even when the geocoder is
//  not sure, and marks it needsConfirm: true; the form will not publish until the owner drags the map to the venue or
//  presses "This is the right spot". Without confirmMode only a confident hit moves the pin (location-lib.tsx).
//  An existing pin is never replaced by re-placing the SAME words (on an edit, or when a wizard step remounts this).
const STILL_DEG = 0.00001;       // about a metre: the pin has not moved
/** fill: as tall as the box it is in. */
function LocationPicker({ value, onChange, onReading, height, confirmMode, fill }: { value: any; onChange: Fn; onReading?: (on: boolean) => void; height?: number; confirmMode?: boolean; fill?: boolean }) {
  const h = React.createElement;
  const { useRef, useEffect, useState } = React;
  const hasPin = typeof value.lat === 'number' && typeof value.lng === 'number';
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const confirmRef = useRef(!!confirmMode);
  confirmRef.current = !!confirmMode;
  const doubtRef = useRef(!!value.needsConfirm);
  doubtRef.current = !!value.needsConfirm;
  const suppressMoveRef = useRef(false);
  const lastResolvedRef = useRef(hasPin ? (value.address || '').trim() : '');
  const [busy, setBusy] = useState<false | 'geocode' | 'reverse' | 'locate'>(false); // false | 'geocode' | 'reverse' | 'locate'
  const readingRef = useRef(onReading);
  readingRef.current = onReading;
  const wordsRef = useRef('');
  wordsRef.current = (value.address || '').trim();
  const pinRef = useRef(null);             // where the pin is now
  pinRef.current = hasPin ? { lat: value.lat, lng: value.lng } : null;
  const byHandRef = useRef(false);         // the owner put it there, not the words
  const movesRef = useRef(0);

  // The owner puts the pin at a spot: the pin is theirs at once, the words follow as soon as the map has them.
  const putPin = (at: { lat: number; lng: number }, settled: boolean) => {
    const move = ++movesRef.current;
    const words = wordsRef.current;
    byHandRef.current = true;
    onChangeRef.current(settled ? { ...at, needsConfirm: false } : at);
    setBusy('reverse');
    if (readingRef.current) readingRef.current(true);
    window.reverseGeocode(at.lat, at.lng).then((addr) => {
      if (move !== movesRef.current) return;       // moved again since: that answer is on its way
      setBusy(false);
      if (addr && wordsRef.current === words) { lastResolvedRef.current = addr; onChangeRef.current({ ...at, address: addr }); }
      if (readingRef.current) readingRef.current(false);
    });
  };
  const putPinRef = useRef(putPin);
  putPinRef.current = putPin;

  useEffect(() => {
    if (mapRef.current || !containerRef.current) return;
    let cleanupInner = null;

    // See whenMaplibreReady in this file: window.maplibregl loads via a
    // deferred <script type="module">, so it may not exist yet on mount.
    function init() {
      if (mapRef.current || !containerRef.current) return;
      const style = styleUrl();
      if (!style) return;
      let map;
      try {
        map = new window.maplibregl.Map({
          container: containerRef.current, style,
          center: hasPin ? [value.lng, value.lat] : PRETORIA,
          zoom: hasPin ? 15 : 11,
          // Zooming goes in and out on the pin itself, so looking closer never moves it.
          scrollZoom: { around: 'center' }, touchZoomRotate: { around: 'center' },
          // The © MapTiler / © OpenStreetMap credit is required on every map, this small one included.
          attributionControl: { compact: true },
        });
      } catch (err) {
        console.warn('[map] no WebGL2, the picker stays blank', err && err.message);
        return;
      }
      map.addControl(mapTilerLogoControl(), 'bottom-left');
      map.addControl(new window.maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
      let last = map.getCenter();
      map.on('moveend', (e) => {
        const before = last;
        last = map.getCenter();
        if (suppressMoveRef.current) { suppressMoveRef.current = false; return; }
        // Only a move the person made places the pin (MapLibre attaches the input event to those). A resize also ends in
        // 'moveend': it used to drop a pin nobody chose at the centre, and to bring back a doubtful pin the form had cleared.
        if (!e || !e.originalEvent) return;
        if (Math.abs(last.lat - before.lat) < STILL_DEG && Math.abs(last.lng - before.lng) < STILL_DEG) return;   // only zoomed
        // the owner put the pin where the venue is: that settles any "is this the right spot?"
        putPinRef.current({ lat: last.lat, lng: last.lng }, confirmRef.current);
      });
      mapRef.current = map;
      let ro = null;
      if (window.ResizeObserver) {
        ro = new ResizeObserver(() => { if (mapRef.current === map) map.resize(); });
        ro.observe(containerRef.current);
      }
      cleanupInner = () => { if (ro) ro.disconnect(); map.remove(); mapRef.current = null; };
    }

    const stopWaiting = whenMaplibreReady(init);
    return () => {
      stopWaiting();
      if (cleanupInner) cleanupInner();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // External lat/lng change (typed-address geocode below, or "use my
  // location") flies the map there without re-triggering reverse-geocode.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !hasPin) return;
    const c = map.getCenter();
    if (Math.abs(c.lat - value.lat) > 0.0002 || Math.abs(c.lng - value.lng) > 0.0002) {
      suppressMoveRef.current = true;
      map.flyTo({ center: [value.lng, value.lat], zoom: Math.max(map.getZoom(), 14), duration: 500 });
    }
  }, [value.lat, value.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // Forward-geocode the typed address (debounced). `pendingRef` holds words not yet looked up, so a picker that
  // closes first (the person pressed Continue within the pause) still looks them up once on the way out.
  const pendingRef = useRef('');
  const mountedRef = useRef(true);
  const resolveTyped = (addr: string) => {
    pendingRef.current = '';
    if (mountedRef.current) setBusy('geocode');
    return window.CCLocation.resolveLocation(addr, { near: window.viewCentre ? window.viewCentre() : null }).then((r) => {
      if (mountedRef.current) setBusy(false);
      // a pin put down by hand is nearer the truth than the words, as long as they still mean the same spot
      const pin = pinRef.current;
      if (pin && byHandRef.current && r.best && window.CCLocation.haversineKm(pin, r.best) <= window.CCLocation.SAME_SPOT_KM) { lastResolvedRef.current = addr; return; }
      byHandRef.current = false;
      if (r.status === 'ok') { lastResolvedRef.current = addr; onChangeRef.current({ lat: r.best.lat, lng: r.best.lng, needsConfirm: false }); }
      else if (confirmRef.current && r.best) { lastResolvedRef.current = addr; onChangeRef.current({ lat: r.best.lat, lng: r.best.lng, needsConfirm: true }); }
      // New words found nothing: a doubtful guess for the OLD words is dropped (a pin the owner set or confirmed stays).
      else if (confirmRef.current && doubtRef.current) onChangeRef.current({ lat: null, lng: null, needsConfirm: false });
    });
  };
  useEffect(() => {
    const addr = (value.address || '').trim();
    if (!addr || addr === lastResolvedRef.current) { pendingRef.current = ''; return undefined; }
    pendingRef.current = addr;
    const t = setTimeout(() => resolveTyped(addr), 800);
    return () => clearTimeout(t);
  }, [value.address]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => {
    mountedRef.current = false;
    if (pendingRef.current) resolveTyped(pendingRef.current);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const useMyLocation = () => {
    if (!navigator.geolocation) return;
    setBusy('locate');
    navigator.geolocation.getCurrentPosition(
      (pos) => putPinRef.current({ lat: pos.coords.latitude, lng: pos.coords.longitude }, confirmRef.current),
      () => setBusy(false),
      { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 },
    );
  };

  const doubt = !!(confirmMode && value.needsConfirm && hasPin);
  const trust = doubt ? window.CCLocation.pinTrust({ lat: value.lat, lng: value.lng, address: value.address }) : null;
  const confirmBox = doubt && h('div', { role: 'status', 'data-cc': 'pin-confirm', className: 'mt-2 p-3 rounded-xl border border-gold bg-accent text-xs leading-relaxed text-foreground' },
    h('p', { className: 'font-semibold' }, 'Is this the right spot?'),
    h('p', null, (trust && trust.level !== 'ok' ? window.CCLocation.describeTrust(trust) + ' ' : 'We are not sure the map found the right place. ')
      + 'Drag the map until the pin sits on the venue, or confirm it.'),
    h('button', { type: 'button', 'data-cc': 'pin-confirm-yes', onClick: () => onChangeRef.current({ needsConfirm: false }),
      className: 'mt-2 min-h-[44px] px-4 rounded-full border border-border bg-card text-foreground font-semibold hover:bg-muted' }, 'This is the right spot'));
  return h(React.Fragment, null, h('div', { className: 'rounded-2xl overflow-hidden border border-border relative', 'data-fill': fill ? '' : undefined, style: { height: fill ? undefined : height || 190 } },
    h('div', { ref: containerRef, className: 'absolute inset-0', style: { background: 'var(--map-bg)' } }),
    !styleUrl() && h('div', { className: 'absolute inset-0 flex items-center justify-center text-center text-xs text-muted-foreground bg-muted px-4' }, 'Map unavailable — MapTiler key not configured.'),
    // fixed center pin (the map moves under it, not the other way round)
    h('div', { className: 'absolute left-1/2 top-1/2 pointer-events-none', style: { transform: 'translate(-50%, -100%)', filter: 'drop-shadow(0 3px 6px rgba(0,0,0,.35))' } },
      h('svg', { width: 28, height: 36, viewBox: '0 0 30 38' },
        h('path', { d: 'M15 0C6.7 0 0 6.7 0 15c0 10.5 15 23 15 23s15-12.5 15-23C30 6.7 23.3 0 15 0z', fill: 'var(--accent)' }),
        h('circle', { cx: 15, cy: 15, r: 6, fill: 'var(--accent-contrast)' }))),
    h('button', {
      type: 'button', onClick: useMyLocation, disabled: busy === 'locate',
      className: 'absolute left-2 top-2 w-11 h-11 rounded-full bg-card shadow-md border border-border flex items-center justify-center hover:bg-muted transition-colors disabled:opacity-60',
      title: 'Use my current location',
    }, busy === 'locate'
      ? h('span', { className: 'w-3.5 h-3.5 rounded-full border-2 border-gold border-t-transparent spin' })
      : h(window.Icon, { name: 'LocateFixed', size: 15, className: 'text-gold-dark' })),
    (busy === 'geocode' || busy === 'reverse') && h('div', { className: 'absolute left-16 top-4 px-2 py-1 rounded-lg bg-card shadow-sm text-xs font-semibold text-muted-foreground flex items-center gap-1.5' },
      h('span', { className: 'w-2.5 h-2.5 rounded-full border-2 border-gold border-t-transparent spin' }),
      busy === 'geocode' ? 'Finding address…' : 'Reading location…'),
    !hasPin && !busy && h('div', { className: 'absolute left-2 bottom-11 px-2 py-1 rounded-lg bg-card shadow-sm text-xs font-semibold text-muted-foreground' }, 'Drag the map to drop your pin')),
    confirmBox);
}

// Exported so tests (and any future surface) assert against the SAME
// thresholds the map enforces, instead of re-declaring them.
export const MAP_ZOOM = { GATES: ZOOM_GATES, LABELS: ZOOM_LABELS, PHOTO: ZOOM_PHOTO, bandFor: zoomBandFor, hidden: markerHidden };
window.MAP_ZOOM = MAP_ZOOM;
window.StylizedMap = StylizedMap;
window.LocationPicker = LocationPicker;
window.MapTilerLogo = MapTilerLogo;
export { StylizedMap, LocationPicker, MapTilerLogo };
