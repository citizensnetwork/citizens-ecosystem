// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2 pins (tracker P1-04), drawn by map.tsx.
//  ------------------------------------------------------------------
//  What changed against the old map (docs/MAP_UX_TRACKER.md §8 P1-04, decisions D8):
//    · Contributor: a 48 px circle on a tail. BELOW the photo zoom (15) it shows
//      the category glyph on the category colour (founder's map-layering.md: no
//      pictures at mid zoom); AT AND ABOVE it, its logo (a small category
//      glyph badge keeps a non-colour cue). The SELECTED pin always shows its logo.
//    · Place and Event kept the old shapes (circle / rounded rectangle with a
//      nub): a venue, a gathering and an organisation stay distinguishable (Q2).
//    · Every pin is a real control: role=button, tabindex=0, aria-label
//      "{name}, {category}", Enter / Space, a visible focus ring, a 44 px hit area.
//    · Only transform and opacity ever animate; no looping pulse (calm motion,
//      tracker §2.3 principle 3). A chosen event's icon hops once, turns to its
//      photo and rests; events in the focus circle peek for 1.6 s every 5 s. A live event gets a static dot and "live now" in
//      its label instead.
//    · Selection toggles a class on the pin that is already there (no rebuild of
//      every marker per tap), so the 200 ms scale can actually animate.
//    · "+N" overlap badge and label collision hiding run when the map goes
//      IDLE, never per frame.
//    · Inner nodes carry NO class attribute (data-mv2="..." instead; only the root
//      pin has classes): the Tailwind Play CDN re-read the classes under every
//      element whose attributes changed, and a marker's style changes on every
//      frame of a pan. Measured 2026-10-10 on 150 pins at CPU x4: classes on every
//      inner node cost +31 ms p95 per frame (127 ms with, 96 ms without). Tailwind
//      is compiled at build time since 2026-11-25 (QA plan PR F1); the rule stays,
//      as fewer attributes are still less work per frame.
//  Styles live in assets/map-v2.css (tokens only). Colours come from the
//  category data; text/glyph colour is chosen per fill for >= 4.5:1.
// ════════════════════════════════════════════════════════════════════
const NS = 'http://www.w3.org/2000/svg';
const INK = '#0A0908';   // near-black glyph colour (same value as --accent-contrast)
const WHITE = '#FFFFFF';
const OVERLAP_PX = 28;   // pins closer than this on screen count as overlapping

// ── pure helpers (unit-tested in src/__tests__/frontend/mapV2Pins.test.ts) ──
// Logo at and above the photo zoom; the selected pin always shows it.
const photoShown = (zoom, photoZoom: number, selected: boolean) => !!selected || zoom >= photoZoom;

const lum = (hex) => {
  const h = String(hex).replace('#', '');
  const v = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
};
const ratio = (a: string, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
// White or near-black, whichever reads better on this fill: always >= 4.5:1.
const glyphColor = (fillHex: string) => (ratio(WHITE, fillHex) >= ratio(INK, fillHex) ? WHITE : INK);

// S = window.MapV2Strings.pin ({ listing, live }): no text of its own lives in this file.
const ariaLabelFor = (m, categoryLabel, S) => {
  const bits = [(m && m.title) || S.listing];
  if (categoryLabel) bits.push(categoryLabel);
  if (m && m.isLive) bits.push(S.live);
  if (m && m.popUp) bits.push(S.here);
  return bits.join(', ');
};

// Who keeps a label / is the head of an overlap group: the selected pin, then a
// pin with an UPCOMING event (soonest first), then the most recent activity, then
// the name (stable, never popularity). `nextEventAt` / `lastActivityAt` are epoch ms.
function comparePriority(a, b) {
  if (!!a.selected !== !!b.selected) return a.selected ? -1 : 1;
  const an = typeof a.nextEventAt === 'number', bn = typeof b.nextEventAt === 'number';
  if (an !== bn) return an ? -1 : 1;
  if (an && bn && a.nextEventAt !== b.nextEventAt) return a.nextEventAt - b.nextEventAt;
  const aa = typeof a.lastActivityAt === 'number' ? a.lastActivityAt : -Infinity;
  const ba = typeof b.lastActivityAt === 'number' ? b.lastActivityAt : -Infinity;
  if (aa !== ba) return ba - aa;
  const t = String(a.title || '').localeCompare(String(b.title || ''));
  return t !== 0 ? t : String(a.id).localeCompare(String(b.id));
}

// Group pins whose screen positions are within `minDist` of each other (single link).
// Returns [{ head, count }] for groups of 2+; `head` is the highest-priority member.
// items: [{ id, x, y, selected?, nextEventAt?, lastActivityAt?, title? }]
function overlapGroups(items, minDist: number) {
  const n = items.length;
  const parent = items.map((_, i) => i);
  const find = (i: number) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  // grid hashing keeps this near-linear for a few hundred pins
  const cell = Math.max(1, minDist);
  const grid = new Map();
  items.forEach((it, i) => {
    const cx = Math.floor(it.x / cell), cy = Math.floor(it.y / cell);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get((cx + dx) + ':' + (cy + dy));
        if (!bucket) continue;
        for (const j of bucket) {
          const ddx = it.x - items[j].x, ddy = it.y - items[j].y;
          if (ddx * ddx + ddy * ddy <= minDist * minDist) parent[find(i)] = find(j);
        }
      }
    }
    const key = cx + ':' + cy;
    if (!grid.has(key)) grid.set(key, []);
    grid.get(key).push(i);
  });
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(items[i]); }
  const out = [];
  groups.forEach((members) => {
    if (members.length < 2) return;
    members.sort(comparePriority);
    out.push({ head: members[0], count: members.length });
  });
  return out;
}

// Greedy label collision: walk labels by priority, keep one only if it overlaps no kept
// label (rects inflated by `pad`). Returns the ids to HIDE. labels: [{ id, x, y, w, h, ...priority }]
function hiddenLabels(labels, pad: number) {
  const sorted = labels.slice().sort(comparePriority);
  const kept = [];
  const hide = [];
  for (const l of sorted) {
    const hit = kept.some((k) => l.x < k.x + k.w + pad && l.x + l.w + pad > k.x && l.y < k.y + k.h + pad && l.y + l.h + pad > k.y);
    if (hit && !l.selected) hide.push(l.id); else kept.push(l);
  }
  return hide;
}

// ── DOM builders ───────────────────────────────────────────────────
function glyphSvg(inner, part: string) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('data-mv2', part);
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.innerHTML = inner;
  return svg;
}

// Place / Event / Idea keep the old silhouettes; the hairline is a wider dark stroke under the
// white one, and the glyph colour is picked per fill. Geometry mirrors map.tsx pinSvg.
const PLACE_PIN = 34; // a place's circle, without its shadow line
function shapeSvg({ shape, hex, glyph, pinType }: { shape: string; hex: any; glyph: any; pinType: string }) {
  // Rest size only. Selection grows the pin with a CSS transform, so the SVG is not rebuilt.
  const selected = false;
  const svg = document.createElementNS(NS, 'svg');
  let w, h, body, gx, gy, gsize;
  if (shape === 'event') {
    w = selected ? 48 : 40; h = selected ? 38 : 32;
    const nub = 7, r = 9, cx = w / 2, pad = 3;
    const W = w + pad * 2, H = h + nub + pad * 2;
    const x0 = pad, y0 = pad, x1 = pad + w, y1 = pad + h, ncx = pad + cx;
    const d = 'M' + (x0 + r) + ' ' + y0 + ' H' + (x1 - r) + ' A' + r + ' ' + r + ' 0 0 1 ' + x1 + ' ' + (y0 + r) +
      ' V' + (y1 - r) + ' A' + r + ' ' + r + ' 0 0 1 ' + (x1 - r) + ' ' + y1 + ' H' + (ncx + 5) + ' L' + ncx + ' ' + (y1 + nub) +
      ' L' + (ncx - 5) + ' ' + y1 + ' H' + (x0 + r) + ' A' + r + ' ' + r + ' 0 0 1 ' + x0 + ' ' + (y1 - r) +
      ' V' + (y0 + r) + ' A' + r + ' ' + r + ' 0 0 1 ' + (x0 + r) + ' ' + y0 + ' Z';
    body = '<path data-mv2="shape-hair" d="' + d + '"/><path data-mv2="shape" d="' + d + '" fill="' + hex + '"/>';
    gsize = Math.round(h * 0.58); gx = pad + cx - gsize / 2; gy = pad + h / 2 - gsize / 2;
    w = W; h = H;
  } else {
    const dd = shape === 'place' ? PLACE_PIN : 30, pad = 3, W = dd + pad * 2, c = pad + dd / 2;
    body = '<circle data-mv2="shape-hair" cx="' + c + '" cy="' + c + '" r="' + (dd / 2 - 1.25) + '"/>' +
      '<circle data-mv2="shape" cx="' + c + '" cy="' + c + '" r="' + (dd / 2 - 1.25) + '" fill="' + hex + '"/>';
    gsize = Math.round(dd * 0.46); gx = c - gsize / 2; gy = c - gsize / 2;
    w = W; h = W;
  }
  svg.setAttribute('data-cc-pin', pinType || shape);
  svg.setAttribute('data-mv2', 'shape-svg');
  svg.setAttribute('width', String(w));
  svg.setAttribute('height', String(h));
  svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = body + (glyph
    ? '<g transform="translate(' + gx + ' ' + gy + ') scale(' + (gsize / 24) + ')" fill="none" stroke="' + glyphColor(hex) +
      '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + glyph + '</g>'
    : '');
  return svg;
}

/**
 * Build one pin's inner node.
 * m: { id, type, title, category, kind, profilePhoto, isLive, isBusy, broadcast }
 * deps: { lucideInner(name), icon (glyph name), hex (fill colour), strings (MapV2Strings.pin), onDismissBubble, onReadBubble(m, node): whether it opened }
 * Returns the node; `.mv2-pin` carries data-state hooks the map toggles later.
 */
/**
 * Whether the disc's picture is a photo, filled edge to edge (cover), and not a logo kept whole (contain, padded).
 * A person's picture is a photo. So is a listing's own cover photo (an event's picture is its cover photo, a wide shot):
 * shrunk to fit whole it read as a thin strip in a white circle (founder, 2026-12-23). A Contributor's logo stays whole.
 */
function isPhoto(m) {
  if (!m) return false;
  if (m.kind === 'individual') return true;
  return !m.profilePhoto && !!m.coverPhoto;
}
// One file per event category in assets/event-icons (its README has the source and licence).
const EVENT_ICONS = [
  'worship-prayer', 'church-services', 'outreach-missions', 'markets-expos', 'sport-recreation', 'arts-culture',
  'social-gatherings', 'community-upliftment', 'education-equipping', 'marriage-family', 'mens-community',
  'womens-community', 'youth-students', 'kids', 'care-recovery', 'members-only', 'conferences-summits',
];
const EVENT_ICONS_V = '20261223k';
/**
 * An event pin's drawn icon, or null (an unknown category keeps the disc). Icon first, then the photo (founder,
 * 2026-12-23): the icon stands on the map in full colour with only a soft shadow; chosen, it hops once and turns over to
 * the event's photo. An event with no photo (or one that fails to load) keeps its icon. The turn itself is in map-v2.css.
 */
function eventIcon(m) {
  if (!m || m.type !== 'event' || EVENT_ICONS.indexOf(m.category) < 0) return null;
  return (window.CC_ROUTES ? window.CC_ROUTES.appUrl : (u) => u)('/assets/event-icons/' + m.category + '.svg?v=' + EVENT_ICONS_V);
}
// The icon stands in for the disc, always in full colour (founder, 2026-12-23: grey events were lost behind places; the
// neutral-until-tapped rule of 2026-11-25 now covers places and ideas only). Plain <img>: a picture cannot run code. The
// disc stays underneath, hidden, for the photo and for an icon that fails to load (is-noicon: the pin is then the old
// disc in every way).
function iconBody(root, bodyEl, icon) {
  root.classList.add('mv2-pin--icon');
  const shade = document.createElement('span');
  shade.setAttribute('data-mv2', 'icon-shade');
  const box = document.createElement('span');
  box.setAttribute('data-mv2', 'icon');
  const img = document.createElement('img');
  img.setAttribute('data-mv2', 'icon-img');
  img.alt = '';
  img.decoding = 'async';
  img.width = 48; img.height = 48;
  img.draggable = false;
  img.onerror = () => { root.classList.add('is-noicon'); };
  img.setAttribute('src', icon);
  box.appendChild(img);
  bodyEl.appendChild(shade);
  bodyEl.appendChild(box);
}
/**
 * A place pin's icon (founder, 2026-12-31): one file per place category in assets/place-icons (its README has the source and licence), black
 * and white in the pin's circle. It is put in the page as shapes, not as a picture, so it takes the pin's colour and can be moved when it is
 * its turn (moveChosen). Until its file is here, or when it does not come, the pin keeps its plain glyph.
 */
const PLACE_ICONS = [
  'churches-ministries', 'hospitality-cafes', 'recreation-sport', 'media-broadcasting', 'retail-shopping', 'health-wellness',
  'education-training', 'arts-creative', 'christian-businesses', 'safe-spaces',
];
const PLACE_ICONS_V = '20270101a';
const PLACE_ICON_PX = 24;
const placeArt = new Map<string, Promise<Element | null>>();
let placeCopies = 0;
function placeIcon(m: { type?: string; category?: string } | null) {
  if (!m || m.type !== 'place' || !m.category || PLACE_ICONS.indexOf(m.category) < 0) return null;
  return (window.CC_ROUTES ? window.CC_ROUTES.appUrl : (u: string) => u)('/assets/place-icons/' + m.category + '.svg?v=' + PLACE_ICONS_V);
}
function readIcon(text: string) {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement;
  return root.localName === 'svg' && root.namespaceURI === NS ? root : null;
}
/** The drawing of one category, asked for once; one that did not come is asked for again by the next pin that needs it. */
function loadPlaceIcon(m: { type?: string; category?: string }) {
  const url = placeIcon(m);
  if (!url || typeof fetch !== 'function') return Promise.resolve(null);
  const had = placeArt.get(url);
  if (had) return had;
  const art = fetch(url).then((r) => (r.ok ? r.text() : '')).then(readIcon).catch(() => null);
  placeArt.set(url, art);
  art.then((a) => { if (!a) placeArt.delete(url); });
  return art;
}
/** Every category's drawing, asked for as the map opens, so the pins find them ready. */
function loadPlaceIcons() { PLACE_ICONS.forEach((category) => { loadPlaceIcon({ type: 'place', category }); }); }
/** One pin's own copy, in the middle of its circle. A clip is found by id, and an id is one per page, so each copy has its own. */
function wearIcon(shape: SVGElement, art: Element) {
  const copy = document.importNode(art, true);
  const mine = 'pi' + (++placeCopies) + '-';
  copy.querySelectorAll('[id]').forEach((el) => { el.id = mine + el.id; });
  copy.querySelectorAll('[clip-path]').forEach((el) => { el.setAttribute('clip-path', (el.getAttribute('clip-path') || '').replace('#', '#' + mine)); });
  const at = String((PLACE_PIN + 6 - PLACE_ICON_PX) / 2);
  Object.entries({ x: at, y: at, width: String(PLACE_ICON_PX), height: String(PLACE_ICON_PX), 'data-mv2': 'place-icon' }).forEach(([k, v]) => copy.setAttribute(k, v));
  const glyph = shape.querySelector(':scope > g');
  if (glyph) glyph.replaceWith(copy); else shape.appendChild(copy);
}
const movesOf = (icon: Element) => Array.from(icon.querySelectorAll<SVGAnimationElement>('animate, animateTransform'));
/** Starts an icon's movement from its beginning. It plays once and ends as it began. Returns how long it lasts, in ms. */
function playIcon(icon: Element) {
  const moves = movesOf(icon);
  moves.forEach((a) => { if (typeof a.beginElement === 'function') a.beginElement(); });
  return Math.max(0, ...moves.map((a) => parseFloat(a.getAttribute('dur') || '0') * 1000));
}
/** Stops it where it is: the icon is at rest again at once. */
function restIcon(icon: Element) { movesOf(icon).forEach((a) => { if (typeof a.endElement === 'function') a.endElement(); }); }

/**
 * A pin stays still until it is chosen (founder, 2027-01-01: "only move when selected ... perform their movement on tap, then every 6s after").
 * It moves at once, then again every MOVE_EVERY ms for as long as it is chosen; a movement longer than that is let finish, with MOVE_PAUSE
 * after it. Before, each event and each place moved in its own time: MOVES_ALONE brings that back for either, on its own.
 */
const MOVES_ALONE: Record<'event' | 'place', boolean> = { event: false, place: false };
const MOVE_EVERY = 6000;
const MOVE_PAUSE = 1000;
const MOVE_RETRY = 250;   // the pin or its drawing is not here yet: look again
const HOP_MS = 1300;      // --dur-base and --dur-hop: an event's icon hops once its pin has grown
type Moving = { getElement(): HTMLElement; _ccType?: string } | null | undefined;
/** Moves one pin once, and says how long until its next turn. */
function moveChosen(mk: Moving): number {
  const el = mk && mk.getElement();
  if (!mk || !el || el.style.display === 'none') return MOVE_RETRY;
  if (mk._ccType === 'place') {
    const icon = el.querySelector("[data-mv2='place-icon']");
    return icon ? Math.max(MOVE_EVERY, playIcon(icon) + MOVE_PAUSE) : MOVE_RETRY;
  }
  if (mk._ccType === 'event') {
    el.setAttribute('data-move', '');
    setTimeout(() => el.removeAttribute('data-move'), HOP_MS);
  }
  return MOVE_EVERY;
}
function restChosen(mk: Moving) {
  const el = mk && mk.getElement();
  if (!el) return;
  el.removeAttribute('data-move');
  const icon = el.querySelector("[data-mv2='place-icon']");
  if (icon) restIcon(icon);
}
// Events wear the live disc and tail, or their category's icon (eventIcon). Places wear the live filled circle.
// Contributors are a pin only while they are out (popUpBody below); otherwise a profile status, shown through places and events.
function discBody(root, m, hex, glyphInner, pinType: string) {
  const bodyEl = document.createElement('span');
  bodyEl.setAttribute('data-mv2', 'body');
  const tail = document.createElement('span');
  tail.setAttribute('data-mv2', 'tail');
  const disc = document.createElement('span');
  disc.setAttribute('data-mv2', 'disc');
  disc.setAttribute('data-cc-pin', pinType);
  disc.appendChild(glyphSvg(glyphInner, 'glyph'));
  const icon = eventIcon(m);
  const photo = m.profilePhoto || m.coverPhoto || '';
  if (photo) {
    root.classList.add('has-logo');
    disc.setAttribute('data-cc-logo', '1');
    const wrap = document.createElement('span');
    wrap.setAttribute('data-mv2', 'logo-wrap');
    if (isPhoto(m)) wrap.setAttribute('data-photo', '1');
    const img = document.createElement('img');
    img.setAttribute('data-mv2', 'logo');
    img.alt = '';
    img.decoding = 'async';
    img.width = 96; img.height = 96;
    img.setAttribute('data-src', photo);
    img.onload = () => { root.classList.add('is-loaded'); };
    img.onerror = () => { root.classList.add('is-broken'); };
    wrap.appendChild(img);
    disc.appendChild(wrap);
    const badge = document.createElement('span');
    badge.setAttribute('data-mv2', 'badge');
    badge.appendChild(glyphSvg(glyphInner, 'badge-glyph'));
    bodyEl.appendChild(badge);
  }
  bodyEl.insertBefore(tail, bodyEl.firstChild);
  bodyEl.insertBefore(disc, tail.nextSibling);
  if (icon) iconBody(root, bodyEl, icon);
  return bodyEl;
}

/**
 * "Catch us here" (founder, 2026-12-23): the Contributor's own picture in a thin live ring, the ring broken at the lower right by
 * the stall. Colours and the slow sweep are the stylesheet's (mv2-pin--contributor).
 */
function popUpBody(root, m, deps, glyphInner) {
  const bodyEl = discBody(root, m, deps.hex, glyphInner, 'contributor');
  const badge = bodyEl.querySelector('[data-mv2="badge"]') || bodyEl.appendChild(document.createElement('span'));
  badge.setAttribute('data-mv2', 'stall');
  badge.replaceChildren(glyphSvg(deps.lucideInner('Store'), 'stall-glyph'));
  const ring = document.createElementNS(NS, 'svg');
  ring.setAttribute('data-mv2', 'live-ring');
  ring.setAttribute('viewBox', '0 0 52 52');
  ring.setAttribute('aria-hidden', 'true');
  ring.innerHTML = '<circle data-mv2="live-ring-line" cx="26" cy="26" r="24" pathLength="100"/><circle data-mv2="live-ring-sweep" cx="26" cy="26" r="24" pathLength="100"/>';
  bodyEl.insertBefore(ring, badge);
  return bodyEl;
}

/**
 * The ring of a Moment, gold until it was seen and grey after. It is part of the pin's body, drawn on the same centre as the circle it goes round, so it grows, shrinks
 * and fades with the icon; a dot wears its own ring (map-v2.css). [the box it is drawn on, its radius], in the pin's own pixels.
 */
const MOMENT_RING = { place: [PLACE_PIN + 6, PLACE_PIN / 2 + 2], event: [48, 26], popUp: [56, 30] };
function momentRing(m: { type?: string; popUp?: unknown }) {
  const [box, r] = m.popUp ? MOMENT_RING.popUp : m.type === 'place' ? MOMENT_RING.place : MOMENT_RING.event;
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('data-mv2', 'pin-moment-ring');
  svg.setAttribute('viewBox', '0 0 ' + box + ' ' + box);
  svg.setAttribute('width', String(box));
  svg.setAttribute('height', String(box));
  svg.setAttribute('aria-hidden', 'true');
  svg.innerHTML = '<circle cx="' + box / 2 + '" cy="' + box / 2 + '" r="' + r + '"/>';
  return svg;
}

function build(m, deps) {
  const hex = deps.hex;
  const root = document.createElement('div');
  const disc = m.type === 'event';
  root.className = 'mv2-pin mv2-pin--' + m.type + (disc ? ' mv2-pin--disc' : '');
  root.style.setProperty('--pin-cat', hex);
  root.style.setProperty('--pin-hex', hex);   // the category colour a dot keeps (--pin-cat goes neutral until a pin is chosen)
  root.style.setProperty('--pin-glyph', glyphColor(hex));
  const glyphInner = deps.lucideInner(deps.icon);

  if (m.type === 'contributor' && !m.popUp) return root;
  if (m.popUp) {
    root.classList.add('mv2-pin--popup');
    root.appendChild(popUpBody(root, m, deps, glyphInner));
  } else if (disc) {
    root.appendChild(discBody(root, m, hex, glyphInner, 'event'));
  } else if (m.type === 'place') {
    const bodyEl = document.createElement('span');
    bodyEl.setAttribute('data-mv2', 'body');
    const shape = shapeSvg({ shape: 'place', hex, glyph: glyphInner, pinType: 'place' });
    bodyEl.appendChild(shape);
    loadPlaceIcon(m).then((art) => { if (art) wearIcon(shape, art); });
    root.appendChild(bodyEl);
  } else {
    const bodyEl = document.createElement('span');
    bodyEl.setAttribute('data-mv2', 'body');
    bodyEl.appendChild(shapeSvg({ shape: 'idea', hex, glyph: glyphInner, pinType: 'idea' }));
    root.appendChild(bodyEl);
  }

  if (m.isLive || m.isBusy) {
    const dot = document.createElement('span');
    dot.setAttribute('data-mv2', 'live');
    dot.setAttribute('aria-hidden', 'true');
    root.appendChild(dot);
  }

  // An unread Moment of whoever runs this place or stands at this spot, or one about this listing (mig 220): quiet gold outline, no pulse.
  if (m.moment && (m.type === 'place' || m.type === 'event' || m.popUp)) {
    root.setAttribute(m.moment === 'seen' ? 'data-moment-seen' : 'data-moment-unread', '');
    const at = root.querySelector('[data-mv2="body"]');
    if (at) at.insertBefore(momentRing(m), at.firstChild);
  }

  if (m.broadcast && m.broadcast.message) {
    const b = document.createElement('div');
    b.setAttribute('data-mv2', 'bubble');
    const txt = document.createElement('span');
    txt.setAttribute('data-mv2', 'bubble-text');
    txt.textContent = m.broadcast.message;
    b.appendChild(txt);
    // a press on the note reads it whole (map-bubble.tsx); a press on the pin opens the listing
    if (deps.onReadBubble) b.addEventListener('click', (e) => { if (deps.onReadBubble(m, b)) e.stopPropagation(); });
    if (m.broadcast.bubbleId && deps.onDismissBubble) {
      const x = document.createElement('button');
      x.type = 'button';
      x.setAttribute('data-mv2', 'bubble-x');
      x.textContent = '×';
      x.setAttribute('aria-label', deps.strings.dismissUpdate);
      x.addEventListener('click', (e) => { e.stopPropagation(); deps.onDismissBubble(m.broadcast.bubbleId, m.id); });
      b.appendChild(x);
    }
    root.appendChild(b);
  }

  if (m.title) {
    const l = document.createElement('div');
    l.setAttribute('data-mv2', 'label');
    l.setAttribute('aria-hidden', 'true'); // the pin's aria-label already carries the name
    const t = document.createElement('span');
    t.setAttribute('data-mv2', 'label-text');
    t.textContent = m.title;
    l.appendChild(t);
    root.appendChild(l);
  }

  const count = document.createElement('span');
  count.setAttribute('data-mv2', 'count');
  count.setAttribute('aria-hidden', 'true');
  root.appendChild(count);
  return root;
}

// Make a marker's outer element an operable control (called once, when the element is created).
function makeOperable(wrap, onActivate: Fn) {
  wrap.classList.add('mv2-marker', 'mv2-focusable');
  wrap.setAttribute('role', 'button');
  wrap.setAttribute('tabindex', '0');
  wrap.setAttribute('aria-haspopup', 'dialog');
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') { e.preventDefault(); e.stopPropagation(); onActivate(); }
  });
}

// Keyboard and screen-reader reach (QA 2026-11-25, CCQA-0004): only pins a sighted person can see are Tab stops. A pin
// off the screen, gated out at this zoom, or under a panel (the Explore panel, a sheet, the nav) used to be a Tab stop
// too (22 presses reached 6 off-screen and 3 covered pins). Pure choice, so it can be tested: each entry says whether
// its pin is shown (displayed, inside the map and the window, and the topmost element at its centre), how far it is
// from the middle of the open map, and whether it must stay reachable (the focused pin, the chosen pin). At most
// MAX_TAB_STOPS shown pins, nearest the middle first; the focused pin always stays so focus is never stranded.
const MAX_TAB_STOPS = 12;
function chooseTabStops(entries, max?: any) {
  const cap = Number.isFinite(max) ? max : MAX_TAB_STOPS;
  const out = new Set();
  (entries || []).forEach((e) => { if (e && e.focused) out.add(e.id); });
  (entries || []).forEach((e) => { if (e && e.shown && e.selected && out.size < cap) out.add(e.id); });
  (entries || []).filter((e) => e && e.shown && !out.has(e.id))
    .sort((a, b) => (a.dist || 0) - (b.dist || 0))
    .forEach((e) => { if (out.size < cap) out.add(e.id); });
  return out;
}
// A pin that is not a Tab stop is also hidden from screen readers (it is not on the screen either).
function applyTabStop(wrap, on: boolean) {
  if (!wrap) return;
  const want = on ? '0' : '-1';
  if (wrap.getAttribute('tabindex') !== want) wrap.setAttribute('tabindex', want);
  if (on) { if (wrap.hasAttribute('aria-hidden')) wrap.removeAttribute('aria-hidden'); }
  else if (wrap.getAttribute('aria-hidden') !== 'true') wrap.setAttribute('aria-hidden', 'true');
}

// Start loading a pin's logo (once). Safe to call repeatedly. An icon pin shows its photo only when chosen, so the photo is
// not fetched for a pin that merely comes into view at the photo zoom.
function ensureLogo(wrap, chosen?: boolean) {
  if (!chosen && wrap.querySelector('.mv2-pin--icon:not(.is-noicon)')) return;
  const img = wrap.querySelector('[data-mv2="logo"]');
  if (img && !img.getAttribute('src')) {
    const src = img.getAttribute('data-src');
    if (src) img.setAttribute('src', src);
  }
}

// A pin outside the chosen category filter fades back. The attribute goes on the inner root, not the
// marker's outer element (that one is restyled every frame of a pan).
function applyDim(wrap, dim) {
  const pin = wrap.querySelector('.mv2-pin');
  if (pin && !!dim !== pin.hasAttribute('data-dim')) { if (dim) pin.setAttribute('data-dim', ''); else pin.removeAttribute('data-dim'); }
}

// A pin INSIDE a filter from the Explore panel glows softly in its own colour (founder, 2026-11-17: "I like the glow,
// keep it for all the panel's filters"). Same inner root as applyDim.
function applyMatch(wrap, on) {
  const pin = wrap.querySelector('.mv2-pin');
  if (pin && !!on !== pin.hasAttribute('data-match')) { if (on) pin.setAttribute('data-match', ''); else pin.removeAttribute('data-match'); }
}

// Focus circle (founder, 2026-12-16): a pin OUTSIDE a circle around the middle of the map is a small dot in its
// category colour; inside it keeps its full icon. The radius is a share of the SHORTER side of the map, so the circle
// reads the same on a phone held either way and on a wide screen. The chosen and the lit pin are never dots.
const FOCUS_CIRCLE = 1 / 6;
const focusRadius = (w, h, frac?: any) => Math.min(Number(w) || 0, Number(h) || 0) * (Number.isFinite(frac) && frac > 0 ? frac : FOCUS_CIRCLE);
const isDot = (x, y, cx: number, cy: number, r: number, keep) => !keep && ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r);
// The attribute goes on the inner root (like applyDim); a no-op when nothing changes, so a pan touches few nodes.
function applyDot(mk, dot: boolean) {
  if (!mk || !!mk._ccDot === !!dot) return;
  mk._ccDot = !!dot;
  const pin = mk.getElement().querySelector('.mv2-pin');
  if (pin) { if (dot) pin.setAttribute('data-dot', ''); else pin.removeAttribute('data-dot'); }
}

function applyLit(wrap, lit: boolean, quiet: boolean) {
  const pin = wrap.querySelector('.mv2-pin');
  if (!pin) return;
  pin.classList.toggle('is-lit', !!lit);
  if (quiet) pin.setAttribute('data-quiet', '');
  else pin.removeAttribute('data-quiet');
}

function applySelected(wrap, selected) {
  const pin = wrap.querySelector('.mv2-pin');
  if (pin) pin.classList.toggle('is-selected', !!selected);
  wrap.setAttribute('aria-expanded', selected ? 'true' : 'false');
  if (selected) ensureLogo(wrap, true);
}

// Which pins sit on top where pins overlap (founder, 2026-12-22): the chosen pin, then the lit one (a Where to… card's),
// then every pin a filter keeps; the faded rest below. One attribute on the marker's element; the order is in the
// stylesheet (.maplibregl-marker[data-layer], --z-pin-*). A no-op when nothing changes, so a pan touches few nodes.
function applyLayer(wrap, layer: string) {
  const want = layer || '';
  if ((wrap.getAttribute('data-layer') || '') === want) return;
  if (want) wrap.setAttribute('data-layer', want); else wrap.removeAttribute('data-layer');
}
const layerOf = (selected, lit: boolean, kept: boolean) => (selected ? 'chosen' : lit ? 'lit' : kept ? 'kept' : '');

// Events peek past their neighbours (founder, 2026-12-23: events hid behind places). Each event icon inside the focus circle
// keeps its own time: its first peek comes 0 to 3 s after it is in the circle, at random, then one every PEEK_EVERY ms. It
// rises over the pins around it, leans both ways and settles back. Nobody peeks while a pin is chosen or lit, and a dot, a
// faded pin or one hidden at this zoom never does; whoever stops peeking starts again with a first peek. `data-peek` goes
// on the marker's element for one pass (the lift is in map-v2.css). Off since 2027-01-01 (MOVES_ALONE.event).
const PEEK_FIRST = 3000; // at most
const PEEK_EVERY = 5000;
const PEEK_MS = 1600;    // --dur-peek
const PEEK_LATE = 1000;  // overdue by more than this: a new first peek
const PEEK_TICK = 250;   // how often the map asks who is due
function peekers({ markers, selectedId, litId }: { markers?: any; selectedId?: any; litId?: any }) {
  if (selectedId || litId) return [];
  const out: { id: string; el: HTMLElement }[] = [];
  markers.forEach((mk) => {
    const el = mk.getElement();
    if (mk._ccType !== 'event' || mk._ccDot || !el || el.style.display === 'none') return;
    const pin = el.querySelector('.mv2-pin--icon:not(.is-noicon)');
    if (!pin || pin.hasAttribute('data-dim')) return;
    out.push({ id: mk._ccId, el });
  });
  return out;
}
// Who is due now. `times` (id -> when it peeks next) belongs to the caller. An event that is long overdue (the map was
// moving, the page was hidden) gets a new first peek, so events never all go at once.
// `every` is the wait to the next one, `within` the longest wait for the first.
function duePeeks<P extends { id?: string }>(list: P[], times: Map<string | undefined, number>, now: number, random: () => number, every: () => number = () => PEEK_EVERY, within = PEEK_FIRST): P[] {
  const first = () => now + random() * within;
  const here = new Set(list.map((p) => p.id));
  Array.from(times.keys()).forEach((id) => { if (!here.has(id)) times.delete(id); });
  return list.filter((p) => {
    const at = times.get(p.id);
    if (at === undefined || now - at > PEEK_LATE) { times.set(p.id, first()); return false; }
    if (now < at) return false;
    times.set(p.id, at + every());
    return true;
  });
}
function peek(opts) {
  const due = duePeeks(peekers(opts), opts.times, opts.now, Math.random);
  due.forEach((p) => {
    p.el.setAttribute('data-peek', '');
    setTimeout(() => p.el.removeAttribute('data-peek'), PEEK_MS);
  });
  return due.map((p) => p.id);
}

/**
 * A place's icon moves too, less often than an event's: each waits its own 6 to 10 s, drawn again every time, so they never move together
 * (founder, 2026-12-31). A dot, a faded pin and one hidden at this zoom stay still. Off since 2027-01-01 (MOVES_ALONE.place).
 */
const PLACE_GAP: [number, number] = [6000, 10000];
function placeMovers(markers: Map<string, { getElement(): HTMLElement; _ccType?: string; _ccDot?: boolean; _ccId?: string }>) {
  const out: { id?: string; icon: Element }[] = [];
  markers.forEach((mk) => {
    const el = mk.getElement();
    if (mk._ccType !== 'place' || mk._ccDot || !el || el.style.display === 'none') return;
    const icon = el.querySelector(".mv2-pin:not([data-dim]) [data-mv2='place-icon']");
    if (icon) out.push({ id: mk._ccId, icon });
  });
  return out;
}
function movePlaces({ markers, times, now, random = Math.random }: { markers: Parameters<typeof placeMovers>[0]; times: Map<string | undefined, number>; now: number; random?: () => number }) {
  const [least, most] = PLACE_GAP;
  const due = duePeeks(placeMovers(markers), times, now, random, () => least + random() * (most - least), most);
  due.forEach((p) => playIcon(p.icon));
  return due.map((p) => p.id);
}

// Run when the map goes idle: "+N" badges for overlapping pins, then label collision hiding.
// markers: Map of id -> { getElement(), _ccType, _ccId, _ccMeta } ; project(lngLat) -> {x,y}.
function layoutOnIdle({ markers, project, selectedId, showLabels }: { markers: any; project: Fn; selectedId: any; showLabels: boolean }) {
  const visible = [];
  markers.forEach((mk) => {
    const el = mk.getElement();
    if (!el || el.style.display === 'none') return;
    const p = project(mk.getLngLat());
    const meta = mk._ccMeta || {};
    visible.push({ id: mk._ccId, el, x: p.x, y: p.y, selected: mk._ccId === selectedId, nextEventAt: meta.nextEventAt, lastActivityAt: meta.lastActivityAt, title: meta.title });
  });
  // 1. overlap badges
  const heads = new Map();
  overlapGroups(visible, OVERLAP_PX).forEach((g) => heads.set(g.head.id, g.count - 1));
  visible.forEach((v) => {
    const c = v.el.querySelector('[data-mv2="count"]');
    if (!c) return;
    const n = heads.get(v.id);
    const text = n ? '+' + n : '';
    if (c.textContent !== text) c.textContent = text;
    if (!!n !== c.hasAttribute('data-on')) { if (n) c.setAttribute('data-on', ''); else c.removeAttribute('data-on'); }
  });
  // 2. label collisions (reads first, writes after: one layout pass)
  if (!showLabels) {
    visible.forEach((v) => { const l = v.el.querySelector('[data-mv2="label"]'); if (l) l.removeAttribute('data-off'); });
    return;
  }
  const rects = [];
  visible.forEach((v) => {
    const t = v.el.querySelector('[data-mv2="label-text"]');
    if (!t) return;
    const r = t.getBoundingClientRect();
    rects.push({ id: v.id, x: r.left, y: r.top, w: r.width, h: r.height, selected: v.selected, nextEventAt: v.nextEventAt, lastActivityAt: v.lastActivityAt, title: v.title });
  });
  const hide = new Set(hiddenLabels(rects, 2));
  visible.forEach((v) => {
    const l = v.el.querySelector('[data-mv2="label"]');
    if (l && hide.has(v.id) !== l.hasAttribute('data-off')) { if (hide.has(v.id)) l.setAttribute('data-off', ''); else l.removeAttribute('data-off'); }
  });
}

export const MapV2Pins = {
  photoShown, isPhoto, eventIcon, EVENT_ICONS, glyphColor, ariaLabelFor, comparePriority, overlapGroups, hiddenLabels,
  placeIcon, PLACE_ICONS, PLACE_PIN, PLACE_ICON_PX, PLACE_GAP, loadPlaceIcons, playIcon, MOVES_ALONE, MOVE_EVERY, MOVE_PAUSE, MOVE_RETRY, HOP_MS, moveChosen, restChosen, placeMovers, movePlaces,
  build, makeOperable, ensureLogo, PEEK_FIRST, PEEK_EVERY, PEEK_MS, PEEK_TICK, peekers, duePeeks, peek, applyDim, applyMatch, applySelected, applyLit, applyLayer, layerOf, layoutOnIdle, OVERLAP_PX,
  FOCUS_CIRCLE, focusRadius, isDot, applyDot,
  MAX_TAB_STOPS, chooseTabStops, applyTabStop,
};
window.MapV2Pins = MapV2Pins;
