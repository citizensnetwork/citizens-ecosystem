// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2: categories, the map's cards and the pin carousel (issue #210)
//  ------------------------------------------------------------------
//  GROUPS: one muted colour per group of categories (founder, 2026-10-26). Every event category, place
//  category and Contributor type belongs to exactly one group (a unit test reads data.tsx and checks it).
//  The colour is a token, --cat-<group> (assets/map-v2.css), never a value in this file. Gold stays the
//  brand and the selection colour. The words carry the meaning; the colour only helps the eye.
//
//  PinCarousel: a pin tapped on the map opens a row of cards at its foot, that pin among its neighbours; the chosen card tapped again
//  raises the listing's own pull-up (pull-up.tsx), and under it PeekExplore: what else is near, by "Where to…" and by row.
//
//  Explore's own pull-up is explore-near.tsx since 2026-12-26 (the panel that stood here, its app tabs and its lists are gone).
//
//  Pure helpers (groupOf, rank, TILES) are unit-tested in mapV2Explore.test.tsx.
//  Styles: assets/map-v2.css sections 4j and 4k (tokens only). Text: MapV2Strings.explore.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useLayoutEffect, useRef, useMemo } = React;

const REDUCED_MQ = '(prefers-reduced-motion: reduce)';
const NARROW_MQ = '(max-width: 767px)';
const ROW_CAP = 20;                // cards in a row: the nearest twenty
const S = () => (window.MapV2Strings && window.MapV2Strings.explore) || ({} as any);
// The nearby radius in km (Settings > Map), kept current; 50 when the Nearby module is not loaded.
const useNearKm = () => (window.MapV2Nearby && window.MapV2Nearby.useRadiusKm ? window.MapV2Nearby.useRadiusKm() : 50);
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

/**
 * The Explore row's order: listings with a position, nearest to `origin` first (then by name), at most `cap`.
 * The selected listing is always included: when it is further than the cap it is added at the END, so the cards
 * already in the row never move (no reorder, no layout shift under the person's thumb).
 * `maxMeters` (optional): only listings at most this far from `origin` (the nearby radius); the selected one still
 * comes last when it is further. Without an origin nothing is measured, so nothing is left out.
 * Returns [{ m, meters }]. Ideas are not listings and never appear.
 */
function rank(origin, markers, selectedId, cap: number, maxMeters?: number) {
  const near = window.MapV2Nearby;
  const max = Number.isFinite(cap) && cap > 0 ? Math.floor(cap) : ROW_CAP;
  const all = (Array.isArray(markers) ? markers : [])
    .filter((m) => m && m.type !== 'idea' && typeof m.lat === 'number' && typeof m.lng === 'number')
    .map((m) => ({ m: m, meters: origin && near ? near.metersBetween(origin, m) : NaN }));
  const limit = Number.isFinite(maxMeters) && maxMeters > 0 ? maxMeters : Infinity;
  const list = limit === Infinity ? all : all.filter((r) => !Number.isFinite(r.meters) || r.meters <= limit);
  list.sort((a, b) => {
    const da = Number.isFinite(a.meters) ? a.meters : Infinity;
    const db = Number.isFinite(b.meters) ? b.meters : Infinity;
    if (da !== db) return da - db;
    return String(a.m.title || '').localeCompare(String(b.m.title || ''));
  });
  const head = list.length <= max ? list : list.slice(0, max);
  if (selectedId && !head.some((r) => r.m.id === selectedId)) {
    const sel = all.find((r) => r.m.id === selectedId);
    if (sel) head.push(sel);
  }
  return head;
}

/** The nearby radius in metres when the row is measured from the person's own location; otherwise no limit. */
function nearbyLimit(origin, user, km) {
  if (!origin || !user || origin.lat !== user.lat || origin.lng !== user.lng) return Infinity;
  return Number.isFinite(km) && km > 0 ? km * 1000 : Infinity;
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

/** Full records by 'type:id': covers and names live there; the map's markers carry only what a pin needs. */
function indexSources(src) {
  const map = new Map();
  const s = src || {};
  (s.contributors || []).forEach((r) => map.set('contributor:' + r.id, r));
  (s.places || []).forEach((r) => map.set('place:' + r.id, r));
  (s.events || []).forEach((r) => map.set('event:' + r.id, r));
  return map;
}

/**
 * ONE large Explore card, used by the Explore row (the Discover page that shared it was retired on 2026-11-26): the cover (or a
 * neutral tile with the category icon), the category chip in its group colour, the title and the distance in km.
 * opts: m (marker), meters, rec (full record), idPrefix (unique per row: one listing can sit in several rows),
 * words (distance words), selected + badge (the map's gold outline and its word), onOpen(id, type).
 */
function cardFor(opts) {
  const Card = window.MapV2Card;
  const near = window.MapV2Nearby;
  const m = opts.m;
  const rec = opts.rec || {};
  const cat = window.DATA && window.DATA.getItemCategory ? window.DATA.getItemCategory(m) : null;
  const group = groupOf(m);
  const cover = rec.coverPhoto || '';
  return h('div', { 'data-mv2': 'explore-card', 'data-explore-id': m.id, 'data-selected': opts.selected ? '' : undefined },
    // "Selected" in words (never the outline alone), laid OVER the picture so the card never changes size
    opts.selected ? h('span', { 'data-mv2': 'explore-badge', 'aria-hidden': 'true' }, opts.badge) : null,
    h(Card, {
      variant: 'image', idPrefix: opts.idPrefix, title: m.title,
      media: cover ? { src: cover } : null,
      tile: { icon: (cat && cat.icon) || 'MapPin' },
      category: cat ? { name: cat.name } : null, kind: m.kind, cat: group || undefined,
      meta: [Number.isFinite(opts.meters) && near ? near.distanceText(opts.meters, opts.words) : ''],
      'aria-current': opts.selected ? 'true' : undefined,
      onClick: () => opts.onOpen(m.id, m.type),
    }));
}

// Where the Explore row last looked ({ centre, user }), so the Discover page can measure from the same place.
let lastView = { centre: null, user: null };

// "Where to…" (Stephen, 2026-12-17): an activity language, "Where to coffee", "Where to pray". THE one config for the strip, the
// pull-up's category carousels (row id 'cat-' + tile id), the chip, the map's pin glyphs and Explore's "Things to do".
// A tile is something a person does or goes to, mapped onto existing category slugs; its label is MapV2Strings.explore.tiles[id].
// The order is the strip's order. A tile with nothing in the loaded pool is not drawn (and has no carousel).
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

// The panel's rows. Each one can take the panel over as a "focus" (founder, 2026-11-17): the panel settles at ONE
// height with that row's cards, and stays there while the person taps through cards and tabs.
const SECTIONS = ['around', 'weekend', 'online', 'fresh', 'more'];
// One carousel per Where to… category (founder, 2026-12-16), straight after Near & now. A category's row id is
// 'cat-' + its tile id; it behaves exactly like any other row (its title takes it over as a focus, a card's first tap
// chooses it and zooms, the second raises). Only categories with something in the loaded pool get a row or a tile.
const CAT_PREFIX = 'cat-';
const isCatRow = (id) => typeof id === 'string' && id.indexOf(CAT_PREFIX) === 0;
const catTile = (id) => (isCatRow(id) ? tileOf(id.slice(CAT_PREFIX.length)) : null);
// THE order of the panel's carousels (founder, 2026-12-16): change it here and nowhere else. A string is a row id; a
// number n takes the next n populated category carousels (an empty category has no row, so it never uses up a place);
// 'rest' takes all that are left. Near & now stays on top. Anything not named here is appended, so a new row cannot vanish.
const PANEL_ORDER = ['around', 'weekend', 3, 'fresh', 3, 'online', 3, 'more', 'rest'];
function orderRows(catIds) {
  const left = catIds.slice();
  const out = [];
  PANEL_ORDER.forEach((step) => {
    if (typeof step === 'number') out.push.apply(out, left.splice(0, step));
    else if (step === 'rest') out.push.apply(out, left.splice(0, left.length));
    else out.push(step);
  });
  SECTIONS.forEach((id) => { if (out.indexOf(id) === -1) out.push(id); });
  return out.concat(left);
}
/** How many of the pool each Where to… category holds: one pass over the pool, then a lookup per tile. */
function tileCounts(pool) {
  const counts = Object.create(null);
  TILES.forEach((t) => { counts[t.id] = 0; });
  pool.forEach((m) => { TILES.forEach((t) => { if (tileMatches(t.id, m)) counts[t.id] += 1; }); });
  return counts;
}
/** A pool is "loaded" unless the host says its feeds are still arriving (then no tile or row is drawn: no flicker). */
const isLoaded = (props) => props.loaded !== false;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NEW_WINDOW = 30 * DAY;

function weekendBounds(now: number) {
  const d = new Date(now);
  const day = d.getDay();
  const sat = new Date(d);
  if (day === 0) sat.setDate(d.getDate() - 1);
  else sat.setDate(d.getDate() + ((6 - day + 7) % 7));
  sat.setHours(0, 0, 0, 0);
  const end = new Date(sat);
  end.setDate(sat.getDate() + 1);
  end.setHours(23, 59, 59, 999);
  return { start: sat.getTime(), end: end.getTime() };
}
/** Street-like address fragment (number or road word). Used to prefer building → street → suburb. */
function looksStreet(part: string) {
  return /^\d/.test(part) || /\b(rd|road|st\.?|street|ave\.?|avenue|dr\.?|drive|ln\.?|lane|way|blvd|boulevard|cres(?:cent)?|close|straat)\b/i.test(part);
}

/**
 * Short place line for a preview card: building name if the address has one, else the street,
 * else the suburb (founder, 2026-11-22). City/town is never shown here.
 */
function placeWhereLine(address, location) {
  const raw = String(address || location || '').trim();
  if (!raw) return '';
  const parts = raw.split(',').map((s) => s.trim()).filter(Boolean);
  if (!parts.length) return '';
  if (parts.length === 1) return parts[0];
  const local = parts.slice(0, -1);
  // Building only when it leads the address (before any street); else street, else suburb.
  if (local[0] && !looksStreet(local[0])) return local[0];
  const street = local.find(looksStreet);
  if (street) return street;
  return local[local.length - 1] || parts[0];
}

/** Event date only on preview cards (no weekday · time). */
function eventDateLine(m, rec) {
  if (!m) return '';
  const t = Date.parse(m.startsAt || (rec && rec.startsAt) || m.date || (rec && rec.date) || '');
  if (isNaN(t)) return '';
  return new Date(t).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
}

/** Meta under the category: gold pin + where (place) or gold calendar + date (event). */
function cardMetaLine(m, rec) {
  if (!m) return { icon: '', text: '' };
  if (m.type === 'place') {
    return { icon: 'MapPin', text: placeWhereLine((rec && rec.address) || m.address, (rec && rec.location) || m.location) };
  }
  if (m.type === 'event') return { icon: 'Calendar', text: eventDateLine(m, rec) };
  if (m.popUp) return { icon: 'MapPin', text: m.popUp.spot || '' };
  return { icon: '', text: '' };
}
/** Near and now: who is out right now first (Catch us here), then the live and soon events and the places, nearest first in each. */
function nearAndNow(ranked: Fn, pool, soon: Fn) {
  const out = ranked(pool.filter((m) => m.popUp), 12);
  return out.concat(ranked(pool.filter((m) => (m.type === 'event' && (m.isLive || soon(m))) || m.type === 'place'), 12)
    .filter((r) => !out.some((o) => o.m.id === r.m.id))).slice(0, 12);
}
function looksOnline(m, rec) {
  const bits = [m && m.location, m && m.address, rec && rec.location, rec && rec.address, rec && rec.website];
  const socials = rec && rec.socials;
  if (socials && typeof socials === 'object') Object.keys(socials).forEach((k) => { if (typeof socials[k] === 'string') bits.push(socials[k]); });
  return /online|zoom|livestream|live stream|meet\.google|teams\.microsoft/i.test(bits.filter(Boolean).join(' '));
}

/** Gold-ring Details button on the chosen card, the same box as the category glyph beside the distance: the card is the button, this says what the next tap does. */
function DetailsCue() {
  const Icon = window.Icon;
  return h('span', { 'data-mv2': 'xcard-cue', 'aria-hidden': 'true' },
    Icon ? h(Icon, { name: 'ArrowUpRight', size: 16 }) : null);
}

/**
 * The one preview card (Explore rows, Where-to, Near-and-now and the pin carousel all draw this). Top row: category
 * glyph, distance in the middle, the Details button on the chosen card. A cover photo, when the listing has one, is the
 * whole card's backdrop and fades out behind the text block on the lowest edge: title, category, a gold pin/calendar
 * with building·street·suburb or the event date, and the organiser ("by …").
 */
function XCard(props) {
  const m = props.m;
  const rec = props.rec || {};
  const group = groupOf(m);
  const words = props.groupWords || {};
  const peek = !!props.peek;
  const kind = m.type === 'event' || m.type === 'place' || m.type === 'contributor' ? m.type : '';
  const kindIcon = kind === 'event' ? 'Calendar' : (kind === 'place' ? 'MapPin' : (kind === 'contributor' ? 'User' : ''));
  const raw = rec.coverPhoto || m.coverPhoto || (m.type === 'contributor' ? m.profilePhoto : '') || '';
  const cover = window.UI && window.UI.safeUrl ? (window.UI.safeUrl(raw) || '') : (/^https?:\/\//i.test(raw) ? raw : '');
  const Icon = window.Icon;
  const cat = window.DATA && window.DATA.getItemCategory ? window.DATA.getItemCategory(m) : null;
  const tile = tileFor(m);
  const glyph = (tile && tile.icon) || (cat && cat.icon) || kindIcon || 'MapPin';
  const near = window.MapV2Nearby;
  const dist = Number.isFinite(props.meters) && near ? near.distanceText(props.meters, props.distWords || {}) : '';
  const meta = cardMetaLine(m, rec);
  // Every place / event has a contributor owner; "by …" sits indented under the tile body (founder, 2026-11-22).
  const byWord = (window.MapV2Strings && window.MapV2Strings.sheet && window.MapV2Strings.sheet.by) || 'by';
  const ownerRaw = (m.ownerName || rec.organizerName || rec.organizer || '').trim();
  const ownerLine = (kind === 'place' || kind === 'event') && ownerRaw
    ? (byWord + ' ' + ownerRaw)
    : '';
  const catLabel = (cat && cat.name) || (group && words[group]) || '';
  // A place with hours says so on its card, in the free band under the top row (the same spot an event's Live pill takes),
  // so the card keeps its size. The pin pull-up's cards turn it off: lowered, its own row under the card says it; raised, the details list the hours themselves.
  const hoursText = kind === 'place' && props.showHours !== false ? String(rec.openHours || m.openHours || '').trim() : '';
  const hoursWord = (S().peek && S().peek.hoursPeek) || '';
  return h('button', {
    type: 'button', 'data-mv2': 'xcard', 'data-explore-id': m.id,
    'data-peek': peek ? '' : undefined,
    'data-kind': kind || undefined,
    'data-cat': group || undefined,
    'data-selected': props.selected ? '' : undefined,
    'data-has-img': cover ? '' : undefined,
    'aria-current': props.selected ? 'true' : undefined,
    // the card's pin colour (map.tsx fills the pin with the same category hex; ideas are gold), for the chosen look
    style: cat && cat.hex ? { '--card-pin': cat.hex } : undefined,
    onClick: () => props.onOpen && props.onOpen(m.id, m.type),
  },
    cover ? h('span', { 'data-mv2': 'xcard-img', 'aria-hidden': 'true' }, h('img', { src: cover, alt: '' })) : null,
    h('span', { 'data-mv2': 'xcard-head' },
      Icon ? h('span', { 'data-mv2': 'xcard-glyph', 'aria-hidden': 'true' }, h(Icon, { name: glyph, size: 16 })) : null,
      dist ? h('small', { 'data-mv2': 'xcard-dist' }, dist) : null,
      props.selected && props.detailsCue ? h(DetailsCue) : null,
      props.selected && props.detailsCue && props.cueLabel
        ? h('span', { 'data-mv2': 'sr' }, props.cueLabel) : null),
    m.isLive ? h('span', { 'data-mv2': 'xcard-live' }, h('i', { 'aria-hidden': 'true' }), 'Live') : null,
    m.popUp ? h('span', { 'data-mv2': 'xcard-live', 'data-here': '' }, h('i', { 'aria-hidden': 'true' }), window.MapV2Strings.popUp.hereNow) : null,
    hoursText && hoursWord ? h('span', { 'data-mv2': 'xcard-hours' },
      Icon ? h(Icon, { name: 'Clock', size: 12 }) : null, h('span', null, hoursWord)) : null,
    h('span', { 'data-mv2': 'xcard-body' },
      h('span', { 'data-mv2': 'xcard-top' },
        h('b', null, m.title || ''),
        catLabel ? h('span', { 'data-mv2': 'xcard-chip' },
          h('span', { 'data-mv2': 'card-chip-label' }, catLabel)) : null,
        meta.text ? h('span', { 'data-mv2': 'xcard-meta' },
          Icon && meta.icon ? h(Icon, { name: meta.icon, size: 12 }) : null,
          h('span', null, meta.text)) : null),
      ownerLine ? h('small', { 'data-mv2': 'xcard-by' }, ownerLine) : null));
}

/**
 * Draws its children (a row of cards) once it is near the panel's visible part, and keeps them after that. Until then a
 * block of the row's exact height holds the place, so the panel's scroll length never jumps. Without IntersectionObserver
 * (old browsers, unit tests) it draws at once.
 */
function LazyBlock(props: { rows: number; children?: any }) {
  const ref = useRef(null);
  const [on, setOn] = useState(() => typeof window.IntersectionObserver !== 'function');
  useEffect(() => {
    if (on) return undefined;
    const el = ref.current;
    if (!el) return undefined;
    const scroller = el.closest ? el.closest("[data-mv2='explore-scroll']") : null;
    const io = new window.IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting)) { setOn(true); io.disconnect(); }
    }, { root: scroller || null, rootMargin: '480px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [on]);
  // Until it is drawn, the hold shows the row's card outlines (QA review, 2026-12-22: a bare heading over an empty block
  // read as a category with nothing in it, though the row holds cards).
  return on ? props.children() : h('div', { ref: ref, 'data-mv2': 'xrow-hold', 'aria-hidden': 'true' },
    [0, 1, 2].map((i) => h('span', { key: i, 'data-mv2': 'xrow-ghost' })));
}

function XRow(props) {
  const scroller = useRef(null);
  const [edges, setEdges] = useState({ l: false, r: false });
  // props.onSettle(id, type): a row the person scrolls themselves reports the card that comes to rest in its middle
  // (founder, 2026-12-22: the Where to… row inside the raised details). A scroll the row makes itself never counts.
  const byHand = useRef(false);
  const rest = useRef(null);
  useEffect(() => () => clearTimeout(rest.current), []);
  const settled = () => {
    const el = scroller.current;
    if (!el || !props.onSettle || !byHand.current) return;
    byHand.current = false;
    const mid = el.getBoundingClientRect();
    const centre = mid.left + mid.width / 2;
    let best = null;
    let gap = Infinity;
    el.querySelectorAll('[data-explore-id]').forEach((card) => {
      const b = card.getBoundingClientRect();
      const d = Math.abs(b.left + b.width / 2 - centre);
      if (d < gap) { gap = d; best = card.getAttribute('data-explore-id'); }
    });
    const hit = best && (props.list || []).find((r) => String(r.m.id) === best);
    if (hit && hit.m.id !== props.selectedId) props.onSettle(hit.m.id, hit.m.type);
  };
  const measure = () => {
    const el = scroller.current;
    if (!el) return;
    const l = el.scrollLeft > 4;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setEdges((p) => (p.l === l && p.r === r ? p : { l: l, r: r }));
    if (props.onSettle && byHand.current) { clearTimeout(rest.current); rest.current = setTimeout(settled, 180); }
  };
  const hand = props.onSettle ? {
    onPointerDown: () => { byHand.current = true; },
    onTouchStart: () => { byHand.current = true; },
    onWheel: () => { byHand.current = true; },
  } : {};
  useEffect(() => {
    measure();
    const t = setTimeout(measure, 80);
    return () => clearTimeout(t);
  }, [props.children && props.children.length]);
  // The chosen card comes to the middle of its row, whether a pin or a card chose it (founder, 2026-11-25).
  useEffect(() => {
    const el = scroller.current;
    const id = props.selectedId;
    if (!el || !id || typeof el.scrollTo !== 'function') return;
    const card = el.querySelector('[data-explore-id="' + cssId(id) + '"]');
    if (!card) return;
    const row = el.getBoundingClientRect();
    const box = card.getBoundingClientRect();
    const left = Math.max(0, el.scrollLeft + (box.left - row.left) - (el.clientWidth - box.width) / 2);
    el.scrollTo({ left: left, behavior: matches(REDUCED_MQ) ? 'auto' : 'smooth' });
  }, [props.selectedId, (props.list || []).map((r) => r.m.id).join('|')]);
  const nudge = (dir: number) => {
    const el = scroller.current;
    if (el) el.scrollBy({ left: dir * Math.max(160, el.clientWidth * 0.8), behavior: matches(REDUCED_MQ) ? 'auto' : 'smooth' });
  };
  const Icon = window.Icon;
  const P = S().panel || {};
  // Always float arrows when the row overflows (phones included) — founder, 2026-11-22 Explore filters.
  const showArrows = props.arrows !== false;
  return h('div', { 'data-mv2': 'xrow-wrap' },
    showArrows && edges.l ? h('button', { type: 'button', 'data-mv2': 'xarrow', 'data-dir': 'prev', 'aria-label': P.scrollLeft, onClick: () => nudge(-1) }, Icon ? h(Icon, { name: 'ChevronLeft', size: 16 }) : null) : null,
    h('div', Object.assign({
      'data-mv2': 'xrow', 'data-row': props.id, ref: scroller, onScroll: measure,
    }, hand), props.children),
    showArrows && edges.r ? h('button', { type: 'button', 'data-mv2': 'xarrow', 'data-dir': 'next', 'aria-label': P.scrollRight, onClick: () => nudge(1) }, Icon ? h(Icon, { name: 'ChevronRight', size: 16 }) : null) : null);
}

// ── The pin carousel (founder, 2026-11-18; polish 2026-11-22) ─────────
// A pin tapped on the map home opens a row of cards at the foot of the map: that pin centred among its province
// neighbours (nearest alternating left/right), with wrap so either swipe direction always has a card. The same cards
// as the Explore row (XCard). Swiping, the arrows or a tap on a neighbour choose a card, and its pin lights on the
// map. A second tap on the chosen card raises the panel, with that card's details (the listing sheet, inline) below
// the cards. The levels and their history entries belong to the map screen (home.tsx); this component only draws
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
  const others = rank(target, pool, null, Math.max(0, max - 1)).slice(0, Math.max(0, max - 1)).map((r) => r.m);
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
 * The details under the cards, once raised. Its clean-up runs while the details are still in the page, so it can say whether the
 * keyboard was in them: the cards then take the focus instead of dropping it to the page.
 */
function PeekDetails({ label, onLeave, children }: { label: any; onLeave: Fn; children?: React.ReactNode }) {
  const own = useRef(null);
  const leave = useRef(onLeave);
  leave.current = onLeave;
  useLayoutEffect(() => {
    const el = own.current;
    return () => { if (el && el.contains(document.activeElement)) leave.current(); };
  }, []);
  return h('div', { ref: own, 'data-mv2': 'pinpeek-details', role: 'region', 'aria-label': label }, children);
}

/** The frame with an event's Updates, when the finger or the wheel is in it (event-updates.tsx). */
const innerScroll = (el) => (el && el.closest ? el.closest("[data-updates='scroll']") : null);

const SWIPE_SETTLE_MS = 140;   // a swipe has ended once the row has been still this long (snap and momentum included)
const PULL_PX = 36;            // a vertical pull this long on the panel raises it or steps back
/**
 * props: items (markers, in order), index, raised, origin + distWords (the cards' distance), sources (indexSources()),
 *        hidden, focusCard (a counter: move focus to the chosen card, for a pin chosen from the keyboard), onIndex(i),
 *        onRaise(), onBack(), onClose(), details(m, openFull) (the node under the cards when raised; openFull() opens the panel to its full height), returnFocus(id) (it closed
 *        with focus inside: `id` is the card that was chosen last).
 */
function PinCarousel(props) {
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
  const [opened, setOpened] = useState(false);
  const str = S();
  const P = str.peek || {};
  const pullWords = window.MapV2Strings.sheet.pull;
  const Icon = window.Icon;
  const near = window.MapV2Nearby;
  const byKey = useMemo(() => indexSources(props.sources), [props.sources]);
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
    if (props.hidden) return undefined;
    const onKey = (e) => { if (e.key === 'Escape' && !e.defaultPrevented) { e.preventDefault(); if (back.current) back.current(); } };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [props.hidden]);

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

  // Follow-finger vertical drag, snap on release (founder, 2026-11-23).
  // Whole preview (bar + body/cards): swipe down closes / steps back — not handle-only.
  // Raised body: only a FRESH downward swipe that starts at scroll-top can lower
  // (finger must lift after scrolling to the top, then swipe down again).
  const peekX = () => {
    const home = root.current && root.current.closest && root.current.closest("[data-mv2='home']");
    return (home && !home.hasAttribute('data-narrow')) ? 'translateX(-50%) ' : '';
  };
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
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    // Back / Close / arrows / social chips / focus chrome own their clicks.
    if (e.target.closest && e.target.closest(
      "[data-mv2='pinpeek-back'], [data-mv2='pinpeek-close'], [data-mv2='xarrow'], [data-mv2='xfocus-back'], [data-mv2='xfocus-close']",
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
    el.style.transform = peekX() + 'translateY(' + y + 'px)';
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
    raised: raised, opened: opened, setOpened: setOpened, restY: restY, land: land,
    peekPx: peekPx, peekX: peekX, clear: clearPeekDrag, onBack: props.onBack, onRaise: props.onRaise,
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
      if (api.raised && sc && sc.scrollTop > 0) return;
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
      el.style.transform = touchApi.current.peekX() + 'translateY(' + Math.max(0, Math.min(t.H, t.base + t.dy)) + 'px)';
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
      if (!dy || Math.abs(e.deltaX) > Math.abs(dy)) return;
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
  const meters = (m) => (props.origin && near ? near.metersBetween(props.origin, m) : NaN);
  const iconBtn = (attrs, icon: string, word?: any) => h('button', Object.assign({ type: 'button' }, attrs),
    Icon ? h(Icon, { name: icon, size: 18 }) : null, word ? h('span', null, word) : null);

  return h('section', {
    ref: root, 'data-mv2': 'pinpeek', 'data-raised': raised ? '' : undefined, 'data-rest': raised && !opened ? '' : undefined, hidden: props.hidden || undefined,
    'data-hint': hint && !raised ? '' : undefined,
    onAnimationEnd: (e: React.AnimationEvent<HTMLElement>) => { if (e.animationName === 'mv2-pp-tug') setHint(false); },
    'aria-label': P.label,
    onPointerDown: onPullDown, onPointerMove: onPullMove, onPointerUp: onPullUp,
    onPointerCancel: onPullCancel,
  },
    h('div', { 'data-mv2': 'pinpeek-bar' },
      raised ? iconBtn({
        'data-mv2': 'pinpeek-back',
        // Back = one level (raised → cards → closed via onBack).
        onClick: (e) => {
          e.stopPropagation();
          if (swallow.current) { swallow.current = false; return; }
          if (props.onBack) props.onBack();
        },
      }, 'ChevronLeft', P.back) : null,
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
      h('span', { 'data-mv2': 'drawer-mark', 'aria-hidden': 'true' },
        (window.MapV2Strings && window.MapV2Strings.explore && window.MapV2Strings.explore.panel
          && window.MapV2Strings.explore.panel.brandMark) || ''),
      iconBtn({
        // X = close the whole carousel / go home.
        'data-mv2': 'pinpeek-close', 'aria-label': P.close,
        onClick: (e) => {
          e.stopPropagation();
          if (swallow.current) { swallow.current = false; return; }
          if (props.onClose) props.onClose();
        },
      }, 'X')),
    // Body owns vertical scroll when raised (bar stays fixed). Lowered: no independent scroll.
    h('div', { ref: body, 'data-mv2': 'pinpeek-body' },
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
        }, items.map((m, i) => h(XCard, {
          key: 'peek:' + m.id, m: m, meters: meters(m), rec: byKey.get(m.type + ':' + m.id),
          groupWords: str.groups, distWords: props.distWords || {},
          peek: true, selected: i === index, showHours: false,
          detailsCue: !raised, cueLabel: P.detailsCue || P.detailsBadge || '',
          onOpen: tap,
        }))),
        n > 1 ? iconBtn({ 'data-mv2': 'xarrow', 'data-dir': 'next', 'aria-label': P.next, onClick: () => step(1) }, 'ChevronRight') : null),
      /* Opening-hours peek under the card (mockup): hint of what’s below; tap raises. */
      !raised && current && current.type === 'place' && (() => {
        const rec = byKey.get(current.type + ':' + current.id) || {};
        const hours = (rec.openHours || current.openHours || '').trim();
        if (!hours) return null;
        return h('button', {
          type: 'button', 'data-mv2': 'pinpeek-hours',
          'aria-label': P.detailsCue || P.raise || '',
          onClick: (e: React.MouseEvent<HTMLButtonElement>) => {
            e.stopPropagation();
            if (swallow.current) return;
            if (props.onRaise) props.onRaise();
          },
        },
          Icon ? h(Icon, { name: 'Clock', size: 14 }) : null,
          h('span', null, P.hoursPeek || ''),
          Icon ? h(Icon, { name: 'ChevronRight', size: 14 }) : null);
      })(),
      raised && current && props.details ? h(PeekDetails, {
        label: P.details ? P.details(current.title || '') : '', onLeave: () => { fromDetails.current = true; },
      }, props.details(current, () => setOpened(true))) : null));
}

// An id inside an attribute selector: listing ids are uuids or slugs, but never trust that.
function cssId(id: string) {
  const s = String(id);
  return window.CSS && window.CSS.escape ? window.CSS.escape(s) : s.replace(/["\\]/g, '\\$&');
}

/**
 * Nested Explore inside the raised pin peek (founder, 2026-11-22): the same Where to… tiles, Near & now /
 * New / Nearby rows and Explore button as the default pull-up, below the profile. Choosing a tile or row
 * focuses that block in this panel (and filters the map); clearing focus returns to the browse layout.
 * props: markers, sources, origin, user (the person's own location, when known: rows measured from it keep to the
 * nearby radius), focus, distWords, selectedId, onFocus, onOpen(id, type), onSeeAll(), onWhere(id, type) (a card of
 * the Where to… row tapped or scrolled to: the map takes it as a first touch).
 */
function PeekExplore(props) {
  const nearKm = useNearKm();
  const str = S();
  const P = str.panel || {};
  const Icon = window.Icon;
  const focus = props.focus || null;
  const tile = focus && focus.kind === 'tile' ? focus.id : '';
  const sec = focus && focus.kind === 'sec' ? focus.id : '';
  const byKey = useMemo(() => indexSources(props.sources), [props.sources]);
  const origin = props.origin || null;
  const markers = (Array.isArray(props.markers) ? props.markers : []).filter((m) => m && m.type !== 'idea' && (m.type !== 'contributor' || m.popUp));
  const pool = markers;
  // the same nearby radius as the main panel, when measured from where the person is
  const limit = nearbyLimit(origin, props.user, nearKm);
  const ranked = (list, cap: number) => rank(origin, list, props.selectedId, cap || 12, limit);
  const anywhere = (list, cap: number) => rank(origin, list, props.selectedId, cap || 12);
  const current = tileOf(tile);
  const tileItems = current ? ranked(pool.filter((m) => tileMatches(current.id, m)), 12) : [];
  const now = Date.now();
  const soon = (m) => { const t = Date.parse(m.startsAt || ''); return !isNaN(t) && t >= now && t - now <= 6 * HOUR; };
  const weekend = weekendBounds(now);
  const rows = {
    around: nearAndNow(ranked, pool, soon),
    weekend: ranked(pool.filter((m) => m.type === 'event' && (() => { const t = Date.parse(m.startsAt || ''); return !isNaN(t) && t >= weekend.start && t <= weekend.end; })()), 12),
    online: anywhere(pool.filter((m) => looksOnline(m, byKey.get(m.type + ':' + m.id))), 12),
    fresh: ranked(pool.filter((m) => { const t = Date.parse(m.createdAt || ''); return !isNaN(t) && now - t >= 0 && now - t <= NEW_WINDOW; }), 12)
      .sort((a, b) => Date.parse(b.m.createdAt || '') - Date.parse(a.m.createdAt || '')),
    more: ranked(pool.filter((m) => m.type !== 'idea'), 16),
  };
  const loaded = isLoaded(props);
  const poolCounts = useMemo(() => tileCounts(pool), [props.markers]);
  const counts = loaded ? poolCounts : {};
  const shownTiles = TILES.filter((t) => counts[t.id] > 0 || t.id === tile);
  const catIds = shownTiles.filter((t) => counts[t.id] > 0).map((t) => CAT_PREFIX + t.id);
  catIds.forEach((id) => { rows[id] = ranked(pool.filter((m) => tileMatches(id.slice(CAT_PREFIX.length), m)), 12); });
  const SEC_IDS = orderRows(catIds);
  // a row in focus tells the map which pins it holds
  const held = sec && rows[sec] ? rows[sec].map((r) => r.m.id).join('|') : '';
  useEffect(() => { if (held && props.onSectionIds) props.onSectionIds(held.split('|')); }, [held]);
  const setFocus = (next) => { if (props.onFocus) props.onFocus(next); };
  const chooseTile = (id: string) => setFocus(tile === id ? null : { kind: 'tile', id: id });
  const chooseRow = (id) => setFocus(sec === id ? null : { kind: 'sec', id: id });
  const rowTitle = (id) => (isCatRow(id) ? ((catTile(id) || ({} as any)).word || id) : (P[id] || id));
  const rowHint = (id) => (isCatRow(id) ? '' : (P[id + 'Hint'] || ''));
  const distWords = props.distWords || str;
  // the Where to… row (a tile chosen here): a card the person scrolls to counts as chosen, like a tap (props.onWhere)
  const settle = (id) => (id === 'tile' && props.onWhere ? (cid, ctype) => props.onWhere(cid, ctype) : undefined);
  const cards = (id, list) => h(XRow, { id: id, fine: true, list: list, selectedId: props.selectedId, onSettle: settle(id) }, list.map((r) => h(XCard, {
    key: 'nest:' + id + ':' + r.m.id, m: r.m, meters: r.meters, rec: byKey.get(r.m.type + ':' + r.m.id),
    groupWords: str.groups, distWords: distWords,
    selected: props.selectedId === r.m.id,
    detailsCue: true, cueLabel: (str.peek && (str.peek.detailsCue || str.peek.detailsBadge)) || '',
    onOpen: (cid, ctype) => {
      if (id === 'tile' && props.onWhere) { props.onWhere(cid, ctype); return; }
      if (props.onOpen) props.onOpen(cid, ctype);
    },
  })));
  const tab = (id: string, word, icon: string, on: boolean, onClick: Fn, extra) => h('button', Object.assign({
    key: id, type: 'button', 'data-mv2': 'explore-tile', 'data-tab': id,
    role: 'tab', 'aria-selected': on ? 'true' : 'false', onClick: onClick,
  }, extra), icon && Icon ? h(Icon, { name: icon, size: 16 }) : null, h('span', null, word));

  if (tile || sec) {
    const list = tile ? tileItems : (rows[sec] || []);
    return h('div', { 'data-mv2': 'peek-explore', 'data-focus': tile ? 'tile' : 'sec' },
      h('div', { 'data-mv2': 'xfocus', 'data-focus': tile ? 'tile' : 'sec' },
        h('div', { 'data-mv2': 'xfocus-chrome' },
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-back', 'aria-label': P.closeRow || P.allTypes,
            onClick: () => setFocus(null),
          }, Icon ? h(Icon, { name: 'ChevronLeft', size: 18 }) : null),
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-close', 'aria-label': P.lower,
            onClick: () => setFocus(null),
          }, Icon ? h(Icon, { name: 'X', size: 18 }) : null)),
        tile
          ? h('div', { 'data-mv2': 'explore-tiles', 'data-tabs': '', role: 'tablist', 'aria-label': P.where },
            shownTiles.map((t) => tab(t.id, t.word, t.icon, tile === t.id, () => chooseTile(t.id), { 'data-tile': t.id })))
          : h('div', { 'data-mv2': 'explore-tiles', 'data-tabs': '', role: 'tablist', 'aria-label': P.rows },
            SEC_IDS.filter((id) => (rows[id] || []).length || id === sec).map((id) => tab(id, rowTitle(id), null, sec === id, () => chooseRow(id), { 'data-sec': id }))),
        list.length ? cards(tile ? 'tile' : sec, list)
          : h('p', { 'data-mv2': 'explore-empty' }, tile ? (P.emptyTile ? P.emptyTile(current ? current.word : '') : '') : (P.emptyRow || ''))));
  }

  const whereBlock = () => {
    if (!loaded) {
      return h('div', { 'data-mv2': 'where-block', 'data-loading': '' },
        h('h3', { 'data-mv2': 'where-lead' }, P.whereLead || P.where),
        h('div', { 'data-mv2': 'explore-tiles', 'aria-hidden': 'true' },
          [0, 1, 2, 3, 4].map((i) => h('span', { key: i, 'data-mv2': 'explore-tile', 'data-skeleton': '' }))));
    }
    if (!shownTiles.length) return null;
    return h('div', { 'data-mv2': 'where-block' },
      h('h3', { 'data-mv2': 'where-lead' }, P.whereLead || P.where),
      h('div', { 'data-mv2': 'explore-tiles', role: 'group', 'aria-label': P.where },
        shownTiles.map((t) => h('button', {
          key: t.id, type: 'button', 'data-mv2': 'explore-tile', 'data-tile': t.id, 'data-tab': t.id,
          onClick: () => chooseTile(t.id),
        }, Icon ? h(Icon, { name: t.icon, size: 24 }) : null, h('span', null, t.word)))));
  };
  return h('div', { 'data-mv2': 'peek-explore' },
    whereBlock(),
    SEC_IDS.map((id) => ((rows[id] || []).length ? h('section', { key: id, 'data-mv2': 'xsec', 'data-sec': id, 'aria-label': rowTitle(id) },
      h('div', { 'data-mv2': 'xsec-h' },
        h('h3', null, h('button', { type: 'button', 'data-mv2': 'xsec-go', onClick: () => chooseRow(id) }, rowTitle(id))),
        rowHint(id) ? h('small', null, rowHint(id)) : null),
      isCatRow(id) ? h(LazyBlock, { rows: rows[id].length }, (() => cards(id, rows[id])) as any) : cards(id, rows[id])) : null)),
    // The nav is hidden while this pull-up is up, so this is the way to the Explore page from here: kept, but compact.
    h('button', {
      type: 'button', 'data-mv2': 'explore-more', 'data-compact': '', 'aria-label': P.seeAll,
      onClick: () => { if (props.onSeeAll) props.onSeeAll(); },
    },
      Icon ? h(Icon, { name: 'Compass', size: 16 }) : null,
      h('small', null, P.seeAll)));
}

/** True on a phone-width screen, where the folding nav sits at the foot (the home screen clears room for it). */
const useNarrow = () => useMedia(NARROW_MQ);

export const MapV2Explore = {
  GROUPS, nearbyLimit, GROUP_OF, categoryChoices, GroupChips, TILES, NO_TILE, groupOf, tileOf, tileMatches, tileFor, catTile, tileCounts, PANEL_ORDER, orderRows, rank, useNarrow, indexSources, cardFor,
  peekOrder, nearestIndex, PinCarousel, PeekExplore,
  placeWhereLine, eventDateLine, cardMetaLine, looksStreet,
  lastView: () => lastView,
  /** The pull-up (explore-near.tsx) says where the map looks each time it settles; Me and Explore measure from it off the map. */
  keepView: (v: typeof lastView | null) => { if (v) lastView = v; return v; },
};
window.MapV2Explore = MapV2Explore;
