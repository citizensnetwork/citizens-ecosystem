// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2: categories, the map's cards and the pin carousel (issue #210)
//  ------------------------------------------------------------------
//  GROUPS: one muted colour per group of categories (founder, 2026-10-26). Every event category, place
//  category and Contributor type belongs to exactly one group (a unit test reads data.tsx and checks it).
//  The colour is a token, --cat-<group> (assets/map-v2.css), never a value in this file. Gold stays the
//  brand and the selection colour. The words carry the meaning; the colour only helps the eye.
//
//  PinCarousel: a pin tapped on the map opens a row of cards at its foot, that pin among its neighbours; the chosen card tapped again
//  raises that listing. This is the panel, its two heights and the finger that moves it; what stands in it, the cards and the
//  listing, is Explore's own (explore-pin.tsx; founder, 2026-12-27).
//
//  Explore's own pull-up is explore-near.tsx since 2026-12-26 (the panel that stood here, its app tabs and its lists are gone).
//
//  Pure helpers (groupOf, TILES, peekOrder) are unit-tested in mapV2Explore.test.tsx.
//  Styles: assets/map-v2.css sections 4j and 4k (tokens only). Text: MapV2Strings.explore.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useLayoutEffect, useRef } = React;

const REDUCED_MQ = '(prefers-reduced-motion: reduce)';
const NARROW_MQ = '(max-width: 767px)';
const DESK_MQ = '(min-width: 64rem)';                 // a computer's width: the wide rules of explore.css and map-v2.css begin here
const DESK_MOUSE_MQ = DESK_MQ + ' and (pointer: fine)';
const ROW_CAP = 20;                // cards in the row of a pin, unless told otherwise
const S = () => (window.MapV2Strings && window.MapV2Strings.explore) || ({} as any);
const matches = (q: string) => !!(window.matchMedia && window.matchMedia(q).matches);

// Category id -> group. Event categories follow their own `group` (data.tsx); places and Contributor
// types are placed by meaning. The founder reviews this list in the PR.
const GROUP_OF = {
  'worship-prayer': 'worship', 'church-services': 'worship', 'conferences-summits': 'worship', 'churches-ministries': 'worship',
  'outreach-missions': 'serve', 'community-upliftment': 'serve', 'care-recovery': 'serve', 'health-wellness': 'serve',
  'safe-spaces': 'serve', 'retreat-healing': 'serve', clinic: 'serve', 'rehab-development': 'serve',
  'markets-expos': 'culture', 'sport-recreation': 'culture', 'arts-culture': 'culture', 'social-gatherings': 'culture',
  'recreation-sport': 'culture', 'arts-creative': 'culture', 'media-broadcasting': 'culture',
  'education-equipping': 'learn', 'marriage-family': 'learn', 'education-training': 'learn',
  'mens-community': 'audiences', 'womens-community': 'audiences', 'youth-students': 'audiences', kids: 'audiences',
  'members-only': 'audiences',
  'hospitality-cafes': 'business', 'retail-shopping': 'business', 'christian-businesses': 'business',
};
const GROUPS = ['worship', 'serve', 'culture', 'learn', 'audiences', 'business'];

/** The group a marker or listing belongs to, or '' when its category is unknown. */
function groupOf(item) {
  return (item && Object.prototype.hasOwnProperty.call(GROUP_OF, item.category) && GROUP_OF[item.category]) || '';
}

/**
 * THE category list (founder, 2026-12-17): the formal category groups, one source for every place that offers a category
 * choice. The map's search bar and the pulled-up panel's Filter both draw it with GroupChips, so they always list the same
 * groups, in the same order, with the same words and colours. Each group's categories are GROUP_OF above.
 * Returns [{ id, name, colour }] ; the colour is the --grp-<id> token.
 */
function categoryChoices() {
  const names = S().groups || {};
  return GROUPS.map((id) => ({ id: id, name: names[id] || id, colour: 'var(--grp-' + id + ')' }));
}

/**
 * The group choices as buttons. props: value (group id or ''), onPick(id) (the same id again clears: the caller decides),
 * hook (the data-mv2 value its stylesheet rule hangs on), radio (the map search's radiogroup semantics, else pressed buttons).
 */
function GroupChips(props) {
  return categoryChoices().map((g) => {
    const on = props.value === g.id;
    const a = props.radio ? { role: 'radio', 'aria-checked': on ? 'true' : 'false' } : { 'aria-pressed': on ? 'true' : 'false' };
    return h('button', Object.assign({
      key: g.id, type: 'button', 'data-mv2': props.hook, 'data-group': g.id, style: { '--chip': g.colour },
      onClick: () => props.onPick(on ? '' : g.id),
    }, a), h('span', { 'data-mv2': 'filter-dot', 'aria-hidden': 'true' }), props.hook === 'xfilter-chip' ? h('span', null, g.name) : g.name);
  });
}

function useMedia(query: string) {
  const [on, setOn] = useState(() => matches(query));
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const update = () => setOn(mq.matches);
    update();
    mq.addEventListener('change', update);
    return () => mq.removeEventListener('change', update);
  }, [query]);
  return on;
}

// Where the Explore row last looked ({ centre, user }), so the Discover page can measure from the same place.
let lastView = { centre: null, user: null };

// "Where to…" (Stephen, 2026-12-17): an activity language, "Where to coffee", "Where to pray". THE one config for the map's
// pin glyphs, the glyph a person picks in Me, and the words of Explore's Where to… (explore-lib.tsx, WHERE_TO).
// A tile is something a person does or goes to, mapped onto existing category slugs; its label is MapV2Strings.explore.tiles[id].
// Audience and identity words are never activities, so they get no tile (NO_TILE): their listings stay in the app and in
// Explore's category filters. Contributors get no tile either: a Contributor is a who, not a thing to do.
// Founder decisions (2026-12-17): Church, Market and Social are back (Listen is folded into Social); Gather (conferences only) is
// PROVISIONAL while the founder decides where conferences belong; Bond is family bonding; Serve is places open to volunteers.
/** One thing to do. `word` is its label, read from the strings file when it is used (below). */
type Tile = { id: string; icon: string; categories: string[]; volunteerPlaces?: boolean; ideas?: boolean; group?: string; readonly word?: string };
const TILES: Tile[] = [
  { id: 'coffee', icon: 'Coffee', categories: ['hospitality-cafes'] },
  { id: 'church', icon: 'Church', categories: ['churches-ministries'] },
  { id: 'worship', icon: 'Music', categories: ['church-services'] },
  { id: 'pray', icon: 'HeartHandshake', categories: ['worship-prayer'] },
  { id: 'gather', icon: 'Mic', categories: ['conferences-summits'] },
  { id: 'market', icon: 'Store', categories: ['markets-expos'] },
  // Social: gatherings, plus what used to be Listen (radio, broadcasts, listening sessions and music are social things)
  { id: 'social', icon: 'Users', categories: ['social-gatherings', 'media-broadcasting'] },
  { id: 'bond', icon: 'House', categories: ['marriage-family'] },
  { id: 'run', icon: 'Footprints', categories: ['sport-recreation', 'recreation-sport'] },
  { id: 'learn', icon: 'BookOpen', categories: ['education-equipping', 'education-training'] },
  // Serve (founder, 2026-12-17) is a union: the two outreach categories (places AND events), OR any place that has switched on
  // "volunteer applications" (places.volunteer_openings, migration 103; the marker's `volunteering`), whatever its category.
  { id: 'serve', icon: 'HandHelping', categories: ['outreach-missions', 'community-upliftment'], volunteerPlaces: true },
  // Heal: receiving restoration (care, counselling, recovery, rest). Ways to give care are what Serve is for.
  { id: 'heal', icon: 'HeartPulse', categories: ['care-recovery', 'health-wellness', 'safe-spaces', 'retreat-healing', 'clinic', 'rehab-development'] },
  { id: 'create', icon: 'Palette', categories: ['arts-culture', 'arts-creative'] },
  { id: 'shop', icon: 'ShoppingBag', categories: ['retail-shopping', 'christian-businesses'] },
  { id: 'ideas', icon: 'Lightbulb', categories: [], ideas: true },
];
/** Categories that name WHO a listing is for, not something to do: no Where to… tile (they keep their Explore filters). */
const NO_TILE = ['mens-community', 'womens-community', 'youth-students', 'kids', 'members-only'];
// A tile's label comes from the strings file, read when it is used (the strings load before the first render, not before this file).
TILES.forEach((t) => {
  Object.defineProperty(t, 'word', { enumerable: true, get: () => ((S().tiles || {})[t.id]) || t.id });
});
const TILE_OF = Object.create(null);
TILES.forEach((tile) => {
  const set = Object.create(null);
  (tile.categories || []).forEach((id) => { set[id] = true; });
  TILE_OF[tile.id] = set;
});
function tileOf(id) {
  for (let i = 0; i < TILES.length; i++) if (TILES[i].id === id) return TILES[i];
  return null;
}
function tileMatches(id: string, m) {
  const tile = tileOf(id);
  const set = id && Object.prototype.hasOwnProperty.call(TILE_OF, id) ? TILE_OF[id] : null;
  if (!tile || !set || !m) return false;
  if (tile.ideas) return m.type === 'idea';
  if (typeof m.category === 'string' && Object.prototype.hasOwnProperty.call(set, m.category) && set[m.category] === true) return true;
  return !!tile.volunteerPlaces && m.type === 'place' && m.volunteering === true;
}
function tileFor(m) {
  for (let i = 0; i < TILES.length; i++) if (tileMatches(TILES[i].id, m)) return TILES[i];
  return null;
}

/** Street-like address fragment (number or road word). Used to prefer building → street → suburb. */
function looksStreet(part: string) {
  return /^\d/.test(part) || /\b(rd|road|st\.?|street|ave\.?|avenue|dr\.?|drive|ln\.?|lane|way|blvd|boulevard|cres(?:cent)?|close|straat)\b/i.test(part);
}

// ── The pin carousel (founder, 2026-11-18; polish 2026-11-22) ─────────
// A pin tapped on the map home opens a row of cards at the foot of the map: that pin centred among its province
// neighbours (nearest alternating left/right), with wrap so either swipe direction always has a card. The same cards
// as in Explore's pull-up (ExploreKit.NearCard). Swiping, the arrows or a tap on a neighbour choose a card, and its pin
// lights on the map. A second tap on the chosen card raises the panel, and that listing takes the cards' place. The levels and their history entries belong to the map screen (home.tsx); this component only draws
// them and reports what was asked.

/**
 * The carousel's order for the province pool: the tapped pin in the middle, then its nearest neighbours alternating
 * right then left (so a swipe either way has a card), at most `cap` cards in all. `visible` (ids; null = every one
 * in `markers`) still scopes the pool when given. Ideas never appear. Returns markers.
 */
function peekOrder(target, markers, visible, cap: number) {
  if (!target) return [];
  const max = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : ROW_CAP;
  const vis = Array.isArray(visible) ? new Set(visible) : null;
  const pool = (Array.isArray(markers) ? markers : [])
    .filter((m) => m && m.id !== target.id && m.type !== 'idea' && (!vis || vis.has(m.id)));
  const far = window.MapV2Nearby.metersBetween;
  const others = pool.filter((m) => typeof m.lat === 'number' && typeof m.lng === 'number')
    .map((m) => ({ m, gap: far(target, m) }))
    .sort((a, b) => (Number.isFinite(a.gap) ? a.gap : Infinity) - (Number.isFinite(b.gap) ? b.gap : Infinity) || String(a.m.title || '').localeCompare(String(b.m.title || '')))
    .slice(0, Math.max(0, max - 1)).map((r) => r.m);
  // nearest alternate onto the right, then the left, so the target sits with neighbours either side
  const out = [target];
  for (let i = 0; i < others.length; i++) {
    if (i % 2 === 0) out.push(others[i]);
    else out.unshift(others[i]);
  }
  return out;
}

/** Which card's middle is closest to `mid` (the row's middle, in the row's scroll coordinates)? -1 for no cards. */
function nearestIndex(centres, mid) {
  let best = -1;
  let gap = Infinity;
  (centres || []).forEach((c, i) => { const d = Math.abs(c - mid); if (d < gap) { gap = d; best = i; } });
  return best;
}

// The pull-up hint (founder, 2026-12-16): a lowered carousel tugs up twice, rests and repeats (CSS, 3 cycles) so a first-timer
// sees it can be pulled. It stops on the first touch, key or wheel, once raised, and never runs with reduced motion. The
// count of hints shown lives in localStorage; pulling the panel up once means it has been learned, and it never shows again.
const HINT_KEY = 'cc_pp_hint';
const HINT_MAX = 4;     // hints shown to a person who never pulls the panel up
const hintCount = () => { try { return parseInt(window.localStorage.getItem(HINT_KEY) || '0', 10) || 0; } catch { return HINT_MAX; } };
const hintSet = (n: number) => { try { window.localStorage.setItem(HINT_KEY, String(n)); } catch { /* private mode: the hint just repeats */ } };

/**
 * A part of the raised panel. Its clean-up runs while it is still in the page, so it can say whether the keyboard was in it: the
 * cards then take the focus instead of dropping it to the page.
 */
function RaisedPart({ part, label, onLeave, children }: { part: string; label?: string; onLeave: () => void; children?: React.ReactNode }) {
  const own = useRef<HTMLDivElement>(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useLayoutEffect(() => {
    const el = own.current;
    return () => { if (el && el.contains(document.activeElement)) leave.current(); };
  }, []);
  return h('div', { ref: own, 'data-mv2': part, role: label ? 'region' : undefined, 'aria-label': label }, children);
}

/** The frame with an event's Updates, when the finger or the wheel is in it (event-updates.tsx). */
const innerScroll = (el) => (el && el.closest ? el.closest("[data-updates='scroll']") : null);

const SWIPE_SETTLE_MS = 140;   // a swipe has ended once the row has been still this long (snap and momentum included)
const PULL_PX = 36;            // a vertical pull this long on the panel raises it or steps back
/** What stands in the panel, drawn by its host (explore-pin.tsx). `out` is the raised listing's way out, which stays while `details`, the listing, scrolls under it. */
interface Item { id: string; type: string; title?: string }
interface CarouselProps {
  items: Item[]; index: number; raised: boolean; hidden?: boolean;
  covered?: boolean;                         // a sheet is open over it: Escape is that one's
  focusCard?: number;                        // a counter: the chosen card takes the focus (a pin chosen from the keyboard)
  card: (item: Item, chosen: boolean, tap: () => void) => React.ReactNode;
  out?: React.ReactNode; details?: (openFull: () => void) => React.ReactNode;
  onIndex: (i: number) => void; onRaise: () => void; onBack: () => void; onClose: () => void;
  returnFocus?: (id: string) => void;        // it closed with the focus inside: the card that was chosen last
}
function PinCarousel(props: CarouselProps) {
  const items = Array.isArray(props.items) ? props.items : [];
  const n = items.length;
  const index = Math.max(0, Math.min(n - 1, props.index || 0));
  const raised = !!props.raised;
  const root = useRef(null);
  const body = useRef(null);         // raised: the only vertical scroller (bar stays put)
  const row = useRef(null);
  const indexRef = useRef(index);
  indexRef.current = index;
  const touched = useRef(false);     // the person's own finger, wheel or trackpad moved the row
  const settle = useRef(null);
  const fromSwipe = useRef(false);
  const mounted = useRef(false);
  const pull = useRef(null);
  const swipeStart = useRef(null);
  const swallow = useRef(false);
  const back = useRef(props.onBack);
  back.current = props.onBack;
  const giveBack = useRef(props.returnFocus);
  giveBack.current = props.returnFocus;
  const lastId = useRef('');
  // Raised, the panel has two heights (founder, 2026-12-23): it rests with the listing's top, its facts and the start of its
  // photos in view and the map above them, and opens to the full height with a pull up, a tap on the handle or the wheel.
  // On a computer it is a panel beside the map, as tall as the screen: one height, and nothing to pull.
  const desk = useMedia(DESK_MQ);
  const side = desk && raised;
  const [openedUp, setOpened] = useState(false);
  const opened = openedUp || side;
  const str = S();
  const P = str.peek || {};
  const pullWords = window.MapV2Strings.sheet.pull;
  const Icon = window.Icon;
  const current = items[index] || null;
  lastId.current = current ? current.id : '';
  useEffect(() => { setOpened(false); }, [raised, current && current.id]);

  // the chosen card in the middle of the row, unless the person's own swipe chose it (the row is already there)
  const centreCard = (i: number, smooth: boolean) => {
    const el = row.current;
    const card = el && el.children[i];
    if (!card || typeof el.scrollTo !== 'function') return;
    const left = Math.max(0, card.offsetLeft - (el.clientWidth - card.offsetWidth) / 2);
    el.scrollTo({ left: left, behavior: smooth && !matches(REDUCED_MQ) ? 'smooth' : 'auto' });
  };
  const order = items.map((m) => m.id).join('|');
  useEffect(() => {
    if (fromSwipe.current) { fromSwipe.current = false; return; }
    centreCard(index, mounted.current);
    mounted.current = true;
  }, [index, order]);
  useEffect(() => {
    if (!props.focusCard || !row.current) return;
    const card = row.current.children[indexRef.current];
    if (card && card.focus) card.focus({ preventScroll: true });
  }, [props.focusCard]);
  // Back down from the details with the keyboard: focus returns to the card they were opened from.
  const fromDetails = useRef(false);
  const left = () => { fromDetails.current = true; };
  useEffect(() => {
    if (raised || !fromDetails.current) return;
    fromDetails.current = false;
    const card = row.current && row.current.children[indexRef.current];
    if (card && card.focus) card.focus({ preventScroll: true });
  }, [raised]);
  useEffect(() => () => clearTimeout(settle.current), []);
  // The pull-up hint: armed once per opening of the lowered carousel, off at the first interaction or when raised.
  const [hint, setHint] = useState(() => !raised && !matches(REDUCED_MQ) && hintCount() < HINT_MAX);
  useEffect(() => {
    if (raised) { hintSet(HINT_MAX + 1); setHint(false); }
  }, [raised]);
  useEffect(() => {
    if (!hint) return undefined;
    hintSet(hintCount() + 1);
    const off = () => setHint(false);
    const opts = { capture: true, passive: true };
    ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => document.addEventListener(t, off, opts));
    return () => ['pointerdown', 'keydown', 'wheel', 'touchstart'].forEach((t) => document.removeEventListener(t, off, opts));
  }, [hint]);
  // Raised: start at the top of the body so a fresh downward pull can lower; details sit under the
  // cards ready for further scroll (founder, 2026-12-09 — no auto-scroll that would eat the gesture).
  useEffect(() => {
    if (raised && body.current) body.current.scrollTop = 0;
  }, [raised, index, order]);
  // A layout effect: its clean-up runs while the carousel is still in the page, so focus can still be found inside it
  // (by the time a plain effect's clean-up runs, the removed cards have already dropped focus to the page).
  useLayoutEffect(() => {
    const el = root.current;
    return () => { if (el && el.contains(document.activeElement) && giveBack.current) giveBack.current(lastId.current); };
  }, []);
  // Escape steps back one level, like Back (not while a full sheet is open over the carousel: that one takes it)
  useEffect(() => {
    if (props.hidden || props.covered) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); if (back.current) back.current(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [props.hidden, props.covered]);

  const onRowScroll = () => {
    if (!touched.current) return;
    clearTimeout(settle.current);
    settle.current = setTimeout(() => {
      touched.current = false;
      const el = row.current;
      if (!el) return;
      const centres = Array.prototype.map.call(el.children, (c) => c.offsetLeft + c.offsetWidth / 2);
      const i = nearestIndex(centres, el.scrollLeft + el.clientWidth / 2);
      if (i !== -1 && i !== indexRef.current) { fromSwipe.current = true; props.onIndex(i); }
    }, SWIPE_SETTLE_MS);
  };
  const touch = () => { touched.current = true; };
  /** Once the listing's top has scrolled by, the handle stands on the card's own colour instead of over the words that pass under it. */
  const [past, setPast] = useState(false);
  const pastTop = (e: React.UIEvent<HTMLDivElement>) => {
    const sc = e.currentTarget;
    const top = sc.querySelector<HTMLElement>('.ex-hero');
    if (e.target === sc) setPast(!!top && sc.scrollTop > top.offsetHeight / 2);
  };

  // Follow-finger vertical drag, snap on release (founder, 2026-11-23).
  // Whole preview (bar + body/cards): swipe down closes / steps back — not handle-only.
  // Raised body: only a FRESH downward swipe that starts at scroll-top can lower
  // (finger must lift after scrolling to the top, then swipe down again).
  const peekPx = () => {
    const el = root.current;
    if (!el) return 320;
    // --pp-peek is a calc() token (parseFloat → NaN). Prefer the on-screen lowered height.
    if (!raised && typeof window !== 'undefined') {
      const box = el.getBoundingClientRect();
      const vis = Math.max(0, (window.innerHeight || 0) - box.top);
      if (vis > 80) return vis;
    }
    if (window.getComputedStyle) {
      const v = parseFloat(window.getComputedStyle(el).getPropertyValue('--pp-peek'));
      if (Number.isFinite(v) && v > 0) return v;
    }
    return Math.round((el.offsetHeight || 600) * 0.45) || 320;
  };
  /** Raised: how far down the panel sits at its resting height (--pp-rest, map-v2.css). */
  const restY = () => {
    const el = root.current;
    if (!el) return 0;
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:0;height:var(--pp-rest)';
    el.appendChild(probe);
    const seen = probe.offsetHeight || 0;
    el.removeChild(probe);
    return seen ? Math.max(0, el.offsetHeight - seen) : 0;
  };
  /**
   * Where a pull on the raised panel lands. `dy` is how far (down positive), `flick` -1 up, 1 down, 0 neither. Up opens it;
   * down closes it by one step, and a long pull down from the full height goes straight back to the cards.
   */
  const land = (dy: number, flick: number, far: number) => {
    const back = () => { if (props.onBack) props.onBack(); };
    if (!opened) { if (dy < -far || flick < 0) setOpened(true); else if (dy > far || flick > 0) back(); return; }
    if (dy > restY() + far) back();
    else if (dy > far || flick > 0) setOpened(false);
  };
  const clearPeekDrag = () => {
    const el = root.current;
    if (!el) return;
    el.style.transition = '';
    el.style.transform = '';
    el.removeAttribute('data-drag');
  };
  const onPullDown = (e) => {
    if (side || (e.pointerType === 'mouse' && e.button !== 0)) return;
    // Back / Close / arrows / social chips / focus chrome own their clicks.
    if (e.target.closest && e.target.closest(
      "[data-mv2='pinpeek-back'], [data-mv2='pinpeek-close'], [data-mv2='xarrow']",
    )) return;
    const onBar = !!(e.target.closest && (
      e.target.closest("[data-mv2='pinpeek-bar']") ||
      e.target.closest("[data-mv2='handle']") ||
      e.target.closest("[data-mv2='handle-bar']")
    ));
    const inBody = !!(e.target.closest && e.target.closest("[data-mv2='pinpeek-body']"));
    // A finger off the bar is the touch pull's (below): the body's native scrolling would cancel this one.
    if (e.pointerType === 'touch' && !onBar) return;
    const el = root.current;
    if (!el) return;
    const H = el.offsetHeight;
    const baseY = raised ? (opened ? 0 : restY()) : Math.max(0, H - peekPx());
    if (raised && inBody) {
      const sc = body.current;
      // Fresh gesture only: must already be at top when the finger goes down.
      if (sc && sc.scrollTop >= 6) return;
      pull.current = {
        x: e.clientX, y: e.clientY, id: e.pointerId, captured: false,
        fromHandle: false, onlyDown: opened, baseY: baseY, H: H, lastY: baseY,
      };
      return;
    }
    if (raised && !onBar) return;
    // Lowered: bar or the preview body/cards — vertical down closes (sideways stays with the row).
    pull.current = {
      x: e.clientX, y: e.clientY, id: e.pointerId, captured: false,
      fromHandle: onBar, onlyDown: false, baseY: baseY, H: H, lastY: baseY,
    };
    // Handle/bar: capture immediately so a drag off the bar still gets moves (founder follow-finger).
    // Cards wait for a clear vertical before capture (sideways swipe keeps the row).
    if (onBar && e.currentTarget && e.currentTarget.setPointerCapture) {
      try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* optional */ }
    }
  };
  const onPullMove = (e) => {
    const p = pull.current;
    if (!p || p.id !== e.pointerId) return;
    const dx = e.clientX - p.x;
    const dy = e.clientY - p.y;
    if (!p.captured) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      // Raised body at top: upward belongs to the scroller; only a clear downward pull lowers.
      if (p.onlyDown && dy < 0) { pull.current = null; return; }
      // Sideways: drop the panel pull so the card row keeps its pan-x scroll.
      if (Math.abs(dy) <= Math.abs(dx)) { pull.current = null; return; }
      p.captured = true;
      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* capture is optional */ }
      }
    }
    // Keep the finger glued while dragging the sheet (body or bar).
    if (e.cancelable) e.preventDefault();
    const el = root.current;
    if (!el) return;
    const y = Math.max(0, Math.min(p.H, p.baseY + dy));
    p.lastY = y;
    el.style.transition = 'none';
    el.setAttribute('data-drag', '');   // the whole body shows while the panel follows the finger
    el.style.transform = 'translateY(' + y + 'px)';
  };
  const finishPeekPull = (e) => {
    const p = pull.current;
    pull.current = null;
    clearPeekDrag();
    if (!p || (e && p.id !== e.pointerId)) return;
    const dx = e ? e.clientX - p.x : 0;
    const dy = e ? e.clientY - p.y : 0;
    // Short press on the handle / sticky bar = tap: raised, it changes the height; lowered, it steps down. Cards keep their tap.
    if (!p.captured && Math.hypot(dx, dy) < 24) {
      if (!p.fromHandle) return;
      swallow.current = true;
      setTimeout(() => { swallow.current = false; }, 50);
      if (raised) setOpened((v) => !v);
      else if (props.onBack) props.onBack();
      return;
    }
    if (!p.captured) return;
    const y = p.lastY;
    const midPeek = Math.max(0, p.H - peekPx());
    const traveled = Math.abs(y - p.baseY);
    if (traveled < PULL_PX && Math.abs(dy) < PULL_PX) return;
    swallow.current = true;
    setTimeout(() => { swallow.current = false; }, 0);
    if (raised) { land(dy, 0, PULL_PX); return; }
    // Lowered: up past mid → raise; down past a bit → close.
    if (y < midPeek / 2 || dy < -PULL_PX) { if (props.onRaise) props.onRaise(); }
    else if (y > midPeek + 48 || dy > PULL_PX) { if (props.onBack) props.onBack(); }
  };
  const onPullUp = (e) => { finishPeekPull(e); };
  const onPullCancel = () => { pull.current = null; clearPeekDrag(); };
  // A finger on the cards or the raised details (founder, 2026-11-25), read from touch events like the Explore panel:
  // the first clear move decides. Sideways stays with the card row. Lowered, up raises and down closes; raised, a pull
  // down from the top of the details follows the finger, and a flick or a long pull steps back to the cards. The bar
  // keeps its pointer pull, and the buttons keep their taps.
  const touchApi = useRef<any>({});
  touchApi.current = {
    raised: raised, side: side, opened: opened, setOpened: setOpened, restY: restY, land: land,
    peekPx: peekPx, clear: clearPeekDrag, onBack: props.onBack, onRaise: props.onRaise,
  };
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const SKIP = "[data-mv2='pinpeek-bar'], [data-mv2='handle'], [data-mv2='pinpeek-back'], [data-mv2='pinpeek-close'], [data-mv2='xarrow']";
    let t = null;
    const start = (e) => {
      t = null;
      if (e.touches.length !== 1 || (e.target.closest && e.target.closest(SKIP))) return;
      const api = touchApi.current;
      const sc = body.current;
      if (api.side || (api.raised && sc && sc.scrollTop > 0)) return;
      const inner = innerScroll(e.target);
      if (inner && inner.scrollTop > 0) return;   // the posts of an event scroll by themselves
      const p0 = e.touches[0];
      const H = el.offsetHeight;
      t = {
        raised: api.raised, opened: api.opened, x: p0.clientX, y: p0.clientY, H: H,
        base: api.raised ? (api.opened ? 0 : api.restY()) : Math.max(0, H - api.peekPx()), decided: false, pulling: false, dy: 0,
        trail: [[e.timeStamp || Date.now(), 0]],
      };
    };
    const move = (e) => {
      if (!t) return;
      const p0 = e.touches[0];
      const dx = p0.clientX - t.x;
      const dy = p0.clientY - t.y;
      if (!t.decided) {
        if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
        t.decided = true;
        const sc = body.current;
        if (Math.abs(dx) > Math.abs(dy) || (t.opened && (dy <= 0 || (sc && sc.scrollTop > 0)))) { t = null; return; }
        t.pulling = true;
        pull.current = null;
      }
      if (!t.pulling) return;
      if (e.cancelable) e.preventDefault();
      t.dy = t.opened ? Math.max(0, dy) : dy;
      t.trail.push([e.timeStamp || Date.now(), t.dy]);
      if (t.trail.length > 6) t.trail.shift();
      el.style.transition = 'none';
      el.setAttribute('data-drag', '');
      el.style.transform = 'translateY(' + Math.max(0, Math.min(t.H, t.base + t.dy)) + 'px)';
    };
    const end = (e) => {
      const g = t;
      t = null;
      if (!g || !g.pulling) return;
      const api = touchApi.current;
      api.clear();
      swallow.current = true;
      setTimeout(() => { swallow.current = false; }, 0);
      // only the last 100 ms count: a finger that stopped before lifting is not a flick
      const last = (e && e.timeStamp) || Date.now();
      const recent = g.trail.filter((p) => last - p[0] <= 100);
      const a = recent[0];
      const b = recent[recent.length - 1];
      const speed = a && b && b !== a ? (b[1] - a[1]) / Math.max(1, b[0] - a[0]) : 0;   // px per ms, down positive
      if (g.raised) { api.land(g.dy, speed > 0.45 ? 1 : speed < -0.45 ? -1 : 0, 80); return; }
      if (speed < -0.45 || g.dy < -60) { if (api.onRaise) api.onRaise(); }
      else if (speed > 0.45 || g.dy > 60) { if (api.onBack) api.onBack(); }
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, []);
  // PC: wheel down raises the peek (continue scrolling into the panel); wheel up lowers / backs.
  useEffect(() => {
    const el = root.current;
    if (!el) return undefined;
    const onWheel = (e) => {
      const api = touchApi.current;
      const dy = e.deltaY;
      if (api.side || !dy || Math.abs(e.deltaX) > Math.abs(dy)) return;   // beside the map the wheel only scrolls the listing
      const sc = body.current;
      const inner = innerScroll(e.target);
      if (inner && (dy < 0 ? inner.scrollTop > 0 : api.opened)) return;
      if (api.raised) {
        if (dy < 0 && sc && sc.scrollTop <= 0) {
          e.preventDefault();
          if (api.onBack) api.onBack();
        } else if (dy > 0 && !api.opened) {
          e.preventDefault();
          api.setOpened(true);
        }
        return;
      }
      e.preventDefault();
      if (dy > 0) { if (api.onRaise) api.onRaise(); }
      else if (api.onBack) api.onBack();
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  const tap = (id) => {
    if (swallow.current) return;
    const i = items.findIndex((m) => m.id === id);
    if (i === -1) return;
    if (i !== index) { props.onIndex(i); return; }
    // Neighbour → choose. Chosen while lowered → raise into the SAME panel (its details). Raised: stay on this panel.
    if (!raised) props.onRaise();
  };
  // wrap: province items loop, so either direction always has a neighbour when there is more than one
  const step = (d: number) => { if (n > 1) props.onIndex((index + d + n) % n); };
  const iconBtn = (attrs, icon: string, word?: any) => h('button', Object.assign({ type: 'button' }, attrs),
    Icon ? h(Icon, { name: icon, size: 18 }) : null, word ? h('span', null, word) : null);

  return h('section', {
    ref: root, className: 'ex', 'data-mv2': 'pinpeek', 'data-raised': raised ? '' : undefined, 'data-scrolled': raised && past ? '' : undefined, 'data-rest': raised && !opened ? '' : undefined, hidden: props.hidden || undefined,
    'data-hint': hint && !raised ? '' : undefined,
    onAnimationEnd: (e: React.AnimationEvent<HTMLElement>) => { if (e.animationName === 'mv2-pp-tug') setHint(false); },
    'aria-label': P.label,
    onPointerDown: onPullDown, onPointerMove: onPullMove, onPointerUp: onPullUp,
    onPointerCancel: onPullCancel,
  },
    h('div', { 'data-mv2': 'pinpeek-bar' },
      h('span', { 'data-mv2': 'pinpeek-status', role: 'status', 'aria-live': 'polite' },
        current ? h('span', { 'data-mv2': 'sr' }, current.title || '') : null),
      h('button', {
        type: 'button', 'data-mv2': 'handle',
        'aria-label': raised ? (opened ? pullWords.rest : pullWords.open) : P.lower, 'aria-expanded': raised ? String(opened) : undefined,
        // A bare bar in every look (founder, 2026-11-25: the chevron is gone; the gold nudge carries the hint).
        // Raised, the handle changes the panel's height; lowered, it steps down like Back. A tap is handled in onPullUp; click is
        // the keyboard's way.
        onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
          if (swallow.current) { swallow.current = false; return; }
          e.stopPropagation();
          if (raised) setOpened((v) => !v);
          else if (props.onBack) props.onBack();
        },
      },
        h('span', { 'data-mv2': 'handle-bar', 'aria-hidden': 'true' })),
      raised ? null : h('span', { 'data-mv2': 'drawer-mark', 'aria-hidden': 'true' },
        (window.MapV2Strings && window.MapV2Strings.explore && window.MapV2Strings.explore.panel
          && window.MapV2Strings.explore.panel.brandMark) || ''),
      raised ? null : iconBtn({
        // X = close the whole carousel / go home. Raised, the listing's own top has the way out.
        'data-mv2': 'pinpeek-close', 'aria-label': P.close,
        onClick: (e) => {
          e.stopPropagation();
          if (swallow.current) { swallow.current = false; return; }
          if (props.onClose) props.onClose();
        },
      }, 'X')),
    raised && props.out ? h(RaisedPart, { key: 'out:' + lastId.current, part: 'pinpeek-out', onLeave: left }, props.out) : null,
    // Body owns vertical scroll when raised (bar stays fixed). Lowered: no independent scroll.
    h('div', { ref: body, 'data-mv2': 'pinpeek-body', onScroll: pastTop },
      h('div', { 'data-mv2': 'xrow-wrap', 'data-peek': '' },
        n > 1 ? iconBtn({ 'data-mv2': 'xarrow', 'data-dir': 'prev', 'aria-label': P.prev, onClick: () => step(-1) }, 'ChevronLeft') : null,
        h('div', {
          ref: row, 'data-mv2': 'xrow', 'data-row': 'peek', onScroll: onRowScroll,
          onPointerDownCapture: touch, onTouchStart: (e: React.TouchEvent<HTMLDivElement>) => {
            touch();
            if (e.touches && e.touches[0]) swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, index: indexRef.current };
          }, onTouchEnd: (e: React.TouchEvent<HTMLDivElement>) => {
            const start = swipeStart.current;
            swipeStart.current = null;
            if (!start || !e.changedTouches || !e.changedTouches.length || n < 2) return;
            const dx = e.changedTouches[0].clientX - start.x;
            const dy = e.changedTouches[0].clientY - start.y;
            if (Math.abs(dx) <= Math.abs(dy)) return;
            if (start.index === 0 && dx > 40) { touched.current = false; props.onIndex(n - 1); }
            else if (start.index === n - 1 && dx < -40) { touched.current = false; props.onIndex(0); }
          }, onWheel: touch,
        }, items.map((m, i) => h(React.Fragment, { key: 'peek:' + m.id }, props.card(m, i === index, () => tap(m.id))))),
        n > 1 ? iconBtn({ 'data-mv2': 'xarrow', 'data-dir': 'next', 'aria-label': P.next, onClick: () => step(1) }, 'ChevronRight') : null),
      raised && current && props.details ? h(RaisedPart, {
        key: 'of:' + current.id, part: 'pinpeek-details', label: P.details ? P.details(current.title || '') : '', onLeave: left,
      }, props.details(() => setOpened(true))) : null),
    // at rest the body holds only what shows, so nothing focused is off the screen
    raised ? h('i', { 'data-mv2': 'pinpeek-rest', 'aria-hidden': 'true' }) : null);
}

/** True on a phone-width screen, where the folding nav sits at the foot (the home screen clears room for it). */
const useNarrow = () => useMedia(NARROW_MQ);
/** True on a computer-width screen, where what opens stands beside the page or the map (founder, 2026-12-28). */
const useDesk = () => useMedia(DESK_MQ);
/** The same, with a mouse: a row that goes on sideways gets its arrows. */
const useDeskMouse = () => useMedia(DESK_MOUSE_MQ);

export const MapV2Explore = {
  GROUPS, GROUP_OF, categoryChoices, GroupChips, TILES, NO_TILE, groupOf, tileMatches, tileFor, useNarrow, useDesk, useDeskMouse,
  peekOrder, nearestIndex, PinCarousel, looksStreet,
  lastView: () => lastView,
  /** The pull-up (explore-near.tsx) says where the map looks each time it settles; Me and Explore measure from it off the map. */
  keepView: (v: typeof lastView | null) => { if (v) lastView = v; return v; },
};
window.MapV2Explore = MapV2Explore;
