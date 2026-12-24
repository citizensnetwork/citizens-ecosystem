// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2 category pills and the Explore row (issue #210)
//  ------------------------------------------------------------------
//  GROUPS: one muted colour per group of categories (founder, 2026-10-26). Every event category, place
//  category and Contributor type belongs to exactly one group (a unit test reads data.jsx and checks it).
//  The colour is a token, --cat-<group> (assets/map-v2.css), never a value in this file. Gold stays the
//  brand and the selection colour. The words carry the meaning; the colour only helps the eye.
//
//  PILLS: one sideways row (All, the groups, Events, Ideas). The selected pill is a gold fill. A pill filters
//  by a test per marker, which the map uses to dim the rest; "Events" is a type, not a group.
//
//  EXPLORE PANEL: the listings near the person (or near the middle of the map before we know where they are),
//  closest first, as cards on the shared sideways row (map-v2-row.jsx, map-v2-card.jsx). Tapping a pin scrolls
//  the row to that card and outlines it in gold. Tapping a card does the same without moving the row: it is
//  chosen, the map eases to its pin, and the SECOND tap on the chosen card opens the full listing (home.jsx).
//  The panel also holds the category choice (founder, 2026-10-30): its title is a switch between the cards and a
//  compact list of the groups, and a handle lowers it to a title strip so the map's own buttons come back.
//  The home screen shows the panel OR the full listing, never both. The row ranks again only when the map settles (moveend),
//  never per frame, and holds its own state, so a pan never re-renders the map screen. "See all" opens the
//  Explore page (connect-explore.jsx, pulled in over this map since 2026-11-26).
//
//  Pure helpers (groupOf, pillMatches, rank, PILLS, TILES) are unit-tested in mapV2Explore.test.tsx.
//  Styles: assets/map-v2.css sections 4j and 4k (tokens only). Text: MapV2Strings.explore.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useLayoutEffect, useRef, useMemo } = React;

  const ROW_CAP = 20;                // cards in the row: the nearest twenty (plus the selected one, wherever it is)
  const LIST_CAP = 100;              // rows in an Events or Places list of the full panel (nearest first)
  const SETTLE_MS = 150;             // rank again only once the map has been still this long (a programmatic pan ends a move every frame)
  const REDUCED_MQ = '(prefers-reduced-motion: reduce)';
  const NARROW_MQ = '(max-width: 767px)';
  const S = () => (window.MapV2Strings && window.MapV2Strings.explore) || {};
  // The nearby radius in km (Settings > Map), kept current; 50 when the Nearby module is not loaded.
  const useNearKm = () => (window.MapV2Nearby && window.MapV2Nearby.useRadiusKm ? window.MapV2Nearby.useRadiusKm() : 50);
  const matches = (q) => !!(window.matchMedia && window.matchMedia(q).matches);

  // Category id -> group. Event categories follow their own `group` (data.jsx); places and Contributor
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

  // The pill row, in order. `group` pills carry their colour dot; Events and Ideas carry an icon instead.
  const PILLS = [
    { id: 'all' },
    { id: 'worship', group: true },
    { id: 'events', icon: 'CalendarDays' },
    { id: 'business', group: true },
    { id: 'serve', group: true },
    { id: 'culture', group: true },
    { id: 'learn', group: true },
    { id: 'audiences', group: true },
  ];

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

  /** Does a marker pass the chosen pill? 'all' (or nothing) passes everything. */
  function pillMatches(pill, m) {
    if (!pill || pill === 'all') return true;
    if (!m) return false;
    if (pill === 'events') return m.type === 'event';
    return groupOf(m) === pill;
  }

  /**
   * The Explore row's order: listings with a position, nearest to `origin` first (then by name), at most `cap`.
   * The selected listing is always included: when it is further than the cap it is added at the END, so the cards
   * already in the row never move (no reorder, no layout shift under the person's thumb).
   * `maxMeters` (optional): only listings at most this far from `origin` (the nearby radius); the selected one still
   * comes last when it is further. Without an origin nothing is measured, so nothing is left out.
   * Returns [{ m, meters }]. Ideas are not listings and never appear.
   */
  function rank(origin, markers, selectedId, cap, maxMeters) {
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

  function useMedia(query) {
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

  /**
   * The pill row. props: value (pill id), onChange(id), label (defaults to the map's), and ideas (bool) + onIdeas():
   * the Ideas pill is drawn only with onIdeas (the Discover page lists listings, and Ideas are not listings).
   */
  function Pills(props) {
    const words = S().groups || {};
    const Icon = window.Icon;
    const pill = (id, selected, onClick, lead) => h('button', {
      key: id, type: 'button', 'data-mv2': 'pill', 'data-pill': id, 'aria-pressed': selected ? 'true' : 'false', onClick: onClick,
    }, lead, h('span', null, words[id]));
    return h('div', { 'data-mv2': 'pills', role: 'group', 'aria-label': props.label || S().pillsLabel },
      PILLS.map((p) => pill(p.id, (props.value || 'all') === p.id, () => props.onChange(p.id),
        p.group ? h('span', { 'data-mv2': 'pill-dot', 'data-cat': p.id, 'aria-hidden': 'true' })
          : (p.icon && Icon ? h(Icon, { name: p.icon, size: 16 }) : null))),
      props.onIdeas ? pill('ideas', !!props.ideas, props.onIdeas, Icon ? h(Icon, { name: 'Lightbulb', size: 16 }) : null) : null);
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

  /**
   * The category list inside the Explore panel (founder, 2026-10-30): compact rows, in the pill row's own order
   * (All, the six groups, Events), then Ideas. A group row says its colour with the same dot the cards carry. Choosing
   * one sends the panel back to its cards, filtered; Ideas is a switch beside them, so it leaves the list open.
   * A check mark says which rows are on (never the colour alone).
   * props: value (pill id), ideas (bool), onPick(id), onIdeas()
   */
  function Categories(props) {
    const words = S().groups || {};
    const Icon = window.Icon;
    const row = (id, on, click, lead) => h('li', { key: id, 'data-mv2': 'cat-item' },
      h('button', { type: 'button', 'data-mv2': 'cat', 'data-cat-id': id, 'aria-pressed': on ? 'true' : 'false', onClick: click },
        lead,
        h('span', { 'data-mv2': 'cat-name' }, words[id]),
        on && Icon ? h(Icon, { name: 'Check', size: 16 }) : null));
    const lead = (p) => (p.group ? h('span', { 'data-mv2': 'pill-dot', 'data-cat': p.id, 'aria-hidden': 'true' })
      : Icon ? h(Icon, { name: p.icon || 'LayoutGrid', size: 16 }) : null);
    return h('ul', { 'data-mv2': 'cats', role: 'list', 'aria-label': S().categoriesLabel },
      PILLS.map((p) => row(p.id, (props.value || 'all') === p.id, () => props.onPick(p.id), lead(p))),
      row('ideas', !!props.ideas, props.onIdeas, Icon ? h(Icon, { name: 'Lightbulb', size: 16 }) : null));
  }

  // "Where to…" (Stephen, 2026-12-17): an activity language, "Where to coffee", "Where to pray". THE one config for the strip, the
  // pull-up's category carousels (row id 'cat-' + tile id), the chip, the map's pin glyphs and Explore's "Things to do".
  // A tile is something a person does or goes to, mapped onto existing category slugs; its label is MapV2Strings.explore.tiles[id].
  // The order is the strip's order. A tile with nothing in the loaded pool is not drawn (and has no carousel).
  // Audience and identity words are never activities, so they get no tile (NO_TILE): their listings stay in the app and in
  // Explore's category filters. Contributors get no tile either: a Contributor is a who, not a thing to do.
  // Founder decisions (2026-12-17): Church, Market and Social are back (Listen is folded into Social); Gather (conferences only) is
  // PROVISIONAL while the founder decides where conferences belong; Bond is family bonding; Serve is places open to volunteers.
  const TILES = [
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
  function tileMatches(id, m) {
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

  // ── The app hero (founder, 2026-12-21: option A, "app hero"; stage 1 on 2026-12-22; stages 2 and 3 on 2026-12-23) ──
  // The pull-up's first row is the Citizens Economy's apps, one tab each. Connect is the map itself: its tab shows
  // today's Where to… tiles and rows. Every other app is a focus of its own ({ kind: 'app', id }): the map keeps only
  // the Connect listings that app is about, the pull-up shows them as cards, and the row's last card is the app's own.
  // An app's pins are Connect's own listings (founder lock 2026-12-07: no Connect entities for clothing or courses),
  // matched through its Where to… tiles. Wear is built, so its last card opens it. Learn, Impact and Move are "Coming":
  // their last card asks "I would use this", and that answer and each tab's taps are counted (POST /api/app-interest,
  // migration 224) so the founder can see which app people want next (founder, 2026-12-21: "Maybe this can inform which
  // features become their own fully dev apps through usage"). Wear's own brands stay out for now: all of them are samples.
  // A tab's words are MapV2Strings.explore.apps[id] (name, empty, endTitle, endLine, endButton).
  const SIBLING_HUB = 'https://219.co.za/citizens';
  const APPS = [
    { id: 'connect', icon: 'MapPin' },
    { id: 'wear', icon: 'Shirt', tiles: ['shop'], slug: 'wear' },
    { id: 'learn', icon: 'BookOpen', tiles: ['learn'], coming: true },
    { id: 'impact', icon: 'HandHelping', tiles: ['serve', 'ideas'], coming: true },
    { id: 'move', icon: 'Footprints', tiles: ['run'], coming: true },
  ];
  function appOf(id) {
    for (let i = 0; i < APPS.length; i++) if (APPS[i].id === id) return APPS[i];
    return null;
  }
  /** Whether a listing belongs on the map under an app's tab. Connect has no filter of its own (it is the whole map). */
  function appMatches(id, m) {
    const app = appOf(id);
    return !!(app && app.tiles && app.tiles.some((t) => tileMatches(t, m)));
  }
  /** Where an app's last card goes: the full app on the Citizens front door. Connect (this app) and a Coming app have none. */
  function appUrl(id) {
    const app = appOf(id);
    return app && app.slug && !app.coming ? SIBLING_HUB + '/' + app.slug : '';
  }
  // A window into Wear (founder, 2026-12-23: "Add them", then "Build the picture tiles"). Wear's tab shows Connect's shops,
  // then Wear's brands and its community's concepts as square picture tiles, the way Wear shows them, then the way into
  // Wear. Only what Wear shares without a sign-in is read: the brand list, each brand's page (its latest photo) and the
  // concepts. Wear's feed needs a sign-in, so it stays in Wear. Everything is read once per page, the first time the tab
  // opens. Nothing here has a place, so these are tiles in the row, never pins. A brand or a concept made by one of Wear's
  // seed accounts (apps/wear/scripts/seed/seed-feed.sql, removed by teardown-feed.sql) is marked Demo, like Connect's demo
  // listings. The reads go through Connect's own GET /api/wear-window, which reads Wear on the server, because Wear's API
  // sends no CORS headers: read straight from the browser, a preview and the phone app showed no tiles (founder,
  // 2026-12-23: "I don't see Wear images integrated"). A failure leaves the row with no tiles.
  const WEAR_BRAND_PAGES = 8;
  const WEAR_SEED_OWNERS = [
    '5eed0001-0000-4000-a000-000000000001', '5eed0002-0000-4000-a000-000000000002', '5eed0003-0000-4000-a000-000000000003',
    '5eed0004-0000-4000-a000-000000000004', '5eed0005-0000-4000-a000-000000000005', '5eed0011-0000-4000-a000-000000000011',
    '5eed0012-0000-4000-a000-000000000012',
  ];
  const WEAR_IMG = /^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/public\/[A-Za-z0-9/._-]+$/;
  const wearText = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  /** The first photo of a list of media, only from Wear's own storage. */
  function wearPhoto(media) {
    const list = Array.isArray(media) ? media : [];
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m && m.kind === 'image' && typeof m.url === 'string' && WEAR_IMG.test(m.url) && m.url.indexOf('..') < 0) {
        return { src: m.url, alt: wearText(m.altText, 140) };
      }
    }
    return null;
  }
  /** The brands worth a tile, from Wear's brand list: a name, a short line, at most 12. */
  function wearBrandsFrom(body) {
    const items = body && Array.isArray(body.items) ? body.items : [];
    return items
      .filter((b) => b && typeof b.id === 'string' && wearText(b.name, 60) && typeof b.slug === 'string' && /^[a-z0-9-]{1,80}$/.test(b.slug))
      .slice(0, 12)
      .map((b) => ({
        kind: 'brand', id: b.id, slug: b.slug, name: wearText(b.name, 60), line: wearText(b.tagline, 90),
        demo: WEAR_SEED_OWNERS.indexOf(b.ownerUserId) >= 0, photo: null,
      }));
  }
  /** A brand page's latest photo (its newest post that has one). */
  function wearBrandPhoto(body) {
    const posts = body && body.posts && Array.isArray(body.posts.items) ? body.posts.items : [];
    for (let i = 0; i < posts.length; i++) {
      const photo = wearPhoto(posts[i] && posts[i].media);
      if (photo) return photo;
    }
    return null;
  }
  /** The community's concepts worth a tile: a title, who made it and its photo, at most 12. */
  function wearConceptsFrom(body) {
    const items = body && Array.isArray(body.items) ? body.items : [];
    return items
      .filter((c) => c && typeof c.id === 'string' && wearText(c.title, 80))
      .slice(0, 12)
      .map((c) => {
        const by = c.creator && typeof c.creator === 'object' ? c.creator : {};
        return {
          kind: 'concept', id: c.id, name: wearText(c.title, 80), by: wearText(by.displayName, 40),
          demo: WEAR_SEED_OWNERS.indexOf(by.id) >= 0, photo: wearPhoto(c.media),
        };
      });
  }
  const wearWindow = { promise: null, brands: [], concepts: [] };
  /** One of the three Wear reads, through Connect's own /api/wear-window (r=brands, r=concepts, r=brand&slug=). */
  const wearGet = (query) => Promise.resolve()
    .then(() => {
      if (typeof fetch !== 'function') return null;
      const base = (typeof window !== 'undefined' && window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
      return fetch(base + '/api/wear-window?' + query, { credentials: 'omit' });
    })
    .then((r) => (r && r.ok ? r.json() : null))
    .catch(() => null);
  /** Read Wear's window once per page; a failure leaves it empty (it is not retried until the page reloads). */
  function loadWearWindow() {
    if (wearWindow.promise) return wearWindow.promise;
    wearWindow.promise = Promise.all([wearGet('r=brands'), wearGet('r=concepts')])
      .then(([brandsBody, conceptsBody]) => {
        const brands = wearBrandsFrom(brandsBody);
        return Promise.all(brands.slice(0, WEAR_BRAND_PAGES).map((b) => wearGet('r=brand&slug=' + encodeURIComponent(b.slug))))
          .then((pages) => {
            pages.forEach((page, i) => { brands[i].photo = wearBrandPhoto(page); });
            wearWindow.brands = brands;
            wearWindow.concepts = wearConceptsFrom(conceptsBody);
            return { brands: wearWindow.brands, concepts: wearWindow.concepts };
          });
      })
      .catch(() => ({ brands: [], concepts: [] }));
    return wearWindow.promise;
  }
  function resetWearWindow() { wearWindow.promise = null; wearWindow.brands = []; wearWindow.concepts = []; }
  // Counting interest (stage 3). A tab counts once per visit (sessionStorage) and "I would use this" once per device
  // (localStorage), so a count is people, not taps. Nothing about the person is sent: only the app and which kind.
  // Best effort: a failure (offline, the table not applied yet) is ignored and never blocks the tab.
  const INTEREST_KINDS = ['tab', 'want'];
  function interestStore(kind) {
    try { return kind === 'want' ? window.localStorage : window.sessionStorage; } catch (e) { return null; }
  }
  /** Whether this visit (a tab) or this device (want) has already counted for the app. */
  function appNoted(id, kind) {
    const store = interestStore(kind);
    try { return !!(store && store.getItem('cn.apps.' + kind + '.' + id)); } catch (e) { return false; }
  }
  /** Count a tab tap or an "I would use this" once; true when it was sent now. */
  function noteApp(id, kind) {
    if (!appOf(id) || INTEREST_KINDS.indexOf(kind) < 0 || appNoted(id, kind)) return false;
    const store = interestStore(kind);
    try { if (store) store.setItem('cn.apps.' + kind + '.' + id, '1'); } catch (e) { /* private browsing: count anyway */ }
    if (typeof fetch !== 'function') return true;
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    try {
      Promise.resolve(fetch(base + '/api/app-interest', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ app: id, kind: kind }), keepalive: true,
      })).catch(() => {});
    } catch (e) { /* never block the tab */ }
    return true;
  }
  // The map home's nav. Do and Central are hidden until they are built out (founder, 2026-11-17); with them gone the
  // sticky nav keeps Map in the middle (Explore, Map, Me). Me opens the account menu (the top-right person button is a
  // Search button now), so everything that button held is one tap from the nav.
  // Order (founder, 2026-12-09): Me, Map, Do, Explore — Do and Explore swapped on the pill.
  // Me still opens from the map's left edge and Explore from its right.
  const DOCK = [
    { id: 'me', icon: 'User', page: 'profile' },
    { id: 'map', icon: 'Map', close: true, emphasis: true },
    { id: 'do', icon: 'LayoutGrid', door: true },
    { id: 'explore', icon: 'Compass', page: 'explore' },
  ];
  const RAIL = [
    { id: 'map', icon: 'Map', act: 'map', emphasis: true },
    { id: 'explore', icon: 'Compass', act: 'open' },
    { id: 'me', icon: 'User', me: true },
  ];
  // The account menu's extra rows on the map home: Let's\u2026 is a Do page, so it is hidden with Do.
  const ME_EXTRAS = ['messages', 'notifications'];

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
  const FINE_MQ = '(min-width: 1024px) and (pointer: fine)';
  const DESK_MQ = '(min-width: 64rem)';    // the desktop nav beside the search bar takes over from the crown
  // A phone (founder, 2026-11-25): the app shell has no rail there, and the full nav stands where the crown stood.
  const PHONE_MQ = '(max-width: 767px)';
  const HOUR = 60 * 60 * 1000;
  const DAY = 24 * HOUR;
  const NEW_WINDOW = 30 * DAY;

  function weekendBounds(now) {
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
  function looksStreet(part) {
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
  function nearAndNow(ranked, pool, soon) {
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
      // the card's pin colour (map.jsx fills the pin with the same category hex; ideas are gold), for the chosen look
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
  function LazyBlock(props) {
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
    const nudge = (dir) => {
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

  /**
   * The home Explore panel (founder, 2026-11-17). Four looks, one element:
   *   rest   the crown alone at the foot (a phone's default: the map gets the whole screen)
   *   strip  the handle and the Where to… tiles (the crown's tap; a wide screen's default)
   *   focus  ONE row taken over: a Where to… tile, or Near and Now… / This weekend / Online / New on Connect / More near
   *          you. Tabs, a line, and that row's cards, at one fixed height that never changes while the person taps
   *          through tabs and cards. The map shows the row's pins, glowing.
   *   open   every row, scrolled (dragged up from any of the others); the crown is the sticky nav.
   * The panel moves by transform only (never its height), and the crown and the nav swap without a morph, so a phone
   * does no layout work while it moves. The focus itself (`props.focus`, { kind: 'tile' | 'sec', id }) belongs to the
   * map screen, which filters the pins with it and owns the filter chip that clears it.
   * props: markers, ideas, sources, apiRef, selectedId, reveal, hidden, focus, filtered, query, onFocus(next), onReset(),
   *        onSectionIds(ids), onOpen(id, type), onSeeAll, onHeight(px), onOpenChange(open), onGo(page, params).
   */
  function Explore(props) {
    const api = props.apiRef;
    const nearKm = useNearKm();
    const desk = useMedia(DESK_MQ);
    const fine = useMedia(FINE_MQ);
    const phone = useMedia(PHONE_MQ);
    const [stage, setStage] = useState(() => (matches(DESK_MQ) ? 'strip' : 'rest'));
    const [rail, setRail] = useState(true);
    const [me, setMe] = useState('');          // '' | 'rail' | 'dock': where the account menu is open
    const [door, setDoor] = useState(false);
    // The kind switch in the pulled-up panel (All, Events, Places, Contributors), its category choice and the category it set.
    const [kind, setKind] = useState('all');
    const [filterOpen, setFilterOpen] = useState(false);
    const [lgroup, setLgroup] = useState('');   // the panel's own category choice (a group id); never the map's, never Where to…'s
    const [view, setView] = useState(() => (api && api.current ? api.current.view() : { centre: null, user: null }));
    const host = useRef(null);
    const root = useRef(null);
    const tabsRef = useRef(null);
    const scrollRef = useRef(null);
    const str = S();
    const P = str.panel || {};
    const Icon = window.Icon;
    const focus = props.focus || null;
    const tile = focus && focus.kind === 'tile' ? focus.id : '';
    const sec = focus && focus.kind === 'sec' ? focus.id : '';
    const contrib = focus && focus.kind === 'contrib' ? focus.id : '';
    const appId = focus && focus.kind === 'app' ? focus.id : '';   // an app's tab (Connect's own tab is no focus)
    // A wide screen has no crown-only rest (its crown heads the nav beside the search bar).
    // While the pin carousel is up (`peek`, founder 2026-11-18) the panel rests: the carousel has the foot of the map, and the
    // crown rides on its top edge. The panel's own look comes back exactly as it was when the carousel closes.
    const base = props.peek ? 'rest' : (stage === 'rest' && desk ? 'strip' : stage);
    // Rest wins over focus so the handle can minimize the panel while the filter stays on (founder, 2026-11-22).
    const mode = props.peek ? 'rest'
      : (base === 'open' ? 'open'
        : (base === 'rest' ? 'rest'
          : (focus ? 'focus' : base)));
    const open = mode === 'open';
    const setFocus = (next) => { if (props.onFocus) props.onFocus(next); };

    useEffect(() => {
      if (!api || !api.current || !api.current.onView) return undefined;
      let timer = null;
      const read = () => {
        const v = api.current ? api.current.view() : null;
        if (!v) return;
        lastView = v;
        setView((p) => {
          const same = (a, b) => (a === b) || (a && b && a.lat === b.lat && a.lng === b.lng);
          return same(p.centre, v.centre) && same(p.user, v.user) ? p : v;
        });
      };
      const later = () => { clearTimeout(timer); timer = setTimeout(read, SETTLE_MS); };
      read();
      const off = api.current.onView(later);
      return () => { clearTimeout(timer); off(); };
    }, [api]);

    useEffect(() => { if (props.onOpenChange) props.onOpenChange(open); }, [open]);
    useEffect(() => { if (props.onMode) props.onMode(mode); }, [mode]);
    useEffect(() => {
      if (!open || props.hidden) return undefined;
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); if (filterOpen) setFilterOpen(false); else setStage('strip'); } };
      document.addEventListener('keydown', onKey, true);
      return () => document.removeEventListener('keydown', onKey, true);
    }, [open, props.hidden, filterOpen]);
    useEffect(() => { if (!open) setFilterOpen(false); }, [open]);
    // Leaving the full panel puts its rows back at the top, so the strip and the focus always show their own head.
    useEffect(() => { if (!open && scrollRef.current) scrollRef.current.scrollTop = 0; }, [open]);
    // How much of the map the panel covers, for the map's corner and controls: read from the CSS (one source of truth).
    useEffect(() => {
      if (!props.onHeight) return undefined;
      const el = host.current;
      const px = el && !open && window.getComputedStyle ? parseFloat(window.getComputedStyle(el).getPropertyValue('--xp-vis')) : 0;
      // before the stylesheet has arrived the token reads empty: the strip and the focus still take room
      props.onHeight(Number.isFinite(px) ? px : (mode === 'strip' || mode === 'focus' ? 1 : 0));
      return undefined;
    }, [mode, desk]);
    useEffect(() => () => { if (props.onHeight) props.onHeight(0); }, []);
    // Off screen, the panel's buttons leave the tab order and the screen reader (React 18 has no `inert` prop).
    useEffect(() => {
      const el = root.current;
      if (!el) return;
      if (mode === 'rest') el.setAttribute('inert', '');
      else el.removeAttribute('inert');
    }, [mode]);
    useEffect(() => { if (open || props.hidden) setMe(''); }, [open, props.hidden]);
    // A tap on empty map (founder, 2026-11-18): back to the crown alone. A focus stays (it is a filter, and its chip says so);
    // the Where to… strip and the menu fold away. A wide screen's rest is its strip.
    const restSignal = props.restSignal || 0;
    useEffect(() => { if (restSignal) { setStage('rest'); setMe(''); } }, [restSignal]);
    // Close-search (and similar): reopen the Where-to strip under the crown (founder, 2026-11-22).
    const stripSignal = props.stripSignal || 0;
    useEffect(() => { if (stripSignal) { setStage('strip'); setMe(''); } }, [stripSignal]);
    // The app rail's Map returns the Where to… panel to its minimum.
    useEffect(() => {
      const min = () => { setFocus(null); setMe(''); setStage(desk ? 'strip' : 'rest'); };
      window.addEventListener('cc-rail-map', min);
      // The phone's top-left crown: home, with every panel folded (the map screen clears the filters itself).
      window.addEventListener('cc-crown-home', min);
      return () => {
        window.removeEventListener('cc-rail-map', min);
        window.removeEventListener('cc-crown-home', min);
      };
    }, [desk]);
    // The nav's Explore, from any screen: the fully raised panel on the map (founder, 2026-12-17). Off the map the shell
    // leaves a flag and goes home; the panel takes it on mount, or at once by event when it is already there.
    useEffect(() => {
      const take = () => {
        let flag = '';
        try { flag = sessionStorage.getItem('cc_explore_raise') || ''; } catch (e) { flag = ''; }
        if (!flag) return;
        try { sessionStorage.removeItem('cc_explore_raise'); } catch (e) { /* private mode */ }
        setFocus(null); setMe(''); setStage('open');
      };
      take();
      window.addEventListener('cc-explore-raise', take);
      return () => window.removeEventListener('cc-explore-raise', take);
    }, []);
    // The Do menu folds whenever the panel changes its look.
    useEffect(() => { setDoor(false); }, [mode]);

    // the chosen tab in view, in the middle of its row
    const tabKey = tile || sec;
    useEffect(() => {
      const row = tabsRef.current;
      if (!row || !tabKey) return undefined;
      const el = row.querySelector('[data-tab="' + cssId(tabKey) + '"]');
      if (!el || typeof row.scrollTo !== 'function') return undefined;
      const left = Math.max(0, el.offsetLeft - row.clientWidth / 2 + el.offsetWidth / 2);
      row.scrollTo({ left: left, behavior: matches(REDUCED_MQ) ? 'auto' : 'smooth' });
      return undefined;
    }, [tabKey, mode]);

    const byKey = useMemo(() => indexSources(props.sources), [props.sources]);
    const SWX = window.MapV2Switch;
    const owners = useMemo(() => {
      const src = props.sources || {};
      return SWX.ownerIndex(src.events, src.places, Date.now(), (e) => window.DATA.isPastEvent(e));
    }, [props.sources]);
    // The rows rank from where the map looks, but a focus holds its first origin until it ends: the map moves for the
    // focus itself (to the town, to a chosen card), and re-ranking then would reorder the cards under the person's finger.
    // Where-to tiles and Explore section filters rank from the current town view (centre), not GPS — founder 2026-11-22.
    const liveTown = view.centre || view.user;
    const liveElse = view.user || view.centre;
    const live = (focus && (focus.kind === 'tile' || focus.kind === 'sec' || focus.kind === 'app')) ? liveTown : liveElse;
    const held = useRef(null);
    if (!focus) held.current = null;
    else if (!held.current && live) held.current = live;
    const origin = (focus && held.current) || live;
    // where the cards measured from, handed to the sheet a card opens, so its distance says what the card said
    const measuredFrom = view.user ? view : { centre: origin, user: null };
    const markers = (Array.isArray(props.markers) ? props.markers : []).filter((m) => m && (m.type !== 'contributor' || m.popUp));
    const ideas = Array.isArray(props.ideas) ? props.ideas : [];
    const pool = markers.concat(ideas.filter((m) => m && markers.every((x) => x.id !== m.id)));
    const distWords = view.user ? str : (str.centre || {});
    const current = tileOf(tile);
    const searchQ = typeof props.query === 'string' ? props.query.trim() : '';

    // Rows measured from where the person is hold only what is within the nearby radius (founder, 2026-12-21);
    // Online is "join from anywhere", so distance never leaves anything out of it.
    const limit = nearbyLimit(origin, view.user, nearKm);
    const ranked = (list, cap) => rank(origin, list, props.selectedId, cap || 12, limit);
    const anywhere = (list, cap) => rank(origin, list, props.selectedId, cap || 12);
    const tileItems = current ? ranked(pool.filter((m) => tileMatches(current.id, m)), 12) : [];
    const appItems = appId ? ranked(pool.filter((m) => appMatches(appId, m)), 12) : [];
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
    // Where to… and the category carousels draw only what the loaded pool holds (the same pool the cards come from, whatever
    // its distance or the map's view); nothing is drawn while the feeds are still arriving, so no block flashes in and out.
    const loaded = isLoaded(props);
    const poolCounts = useMemo(() => tileCounts(pool), [props.markers, props.ideas]);
    const counts = loaded ? poolCounts : {};
    const shownTiles = TILES.filter((t) => counts[t.id] > 0 || t.id === tile);
    const catIds = shownTiles.filter((t) => counts[t.id] > 0).map((t) => CAT_PREFIX + t.id);
    catIds.forEach((id) => { rows[id] = ranked(pool.filter((m) => tileMatches(id.slice(CAT_PREFIX.length), m)), 12); });
    const SEC_IDS = orderRows(catIds);
    const rowTitle = (id) => (isCatRow(id) ? ((catTile(id) || {}).word || id) : (P[id] || id));
    const rowHint = (id) => (isCatRow(id) ? '' : (P[id + 'Hint'] || ''));

    // A row in focus tells the map which pins it holds (the map keeps them on screen and makes them glow).
    const secIds = sec && rows[sec] ? rows[sec].map((r) => r.m.id).join('|') : '';
    useEffect(() => { if (props.onSectionIds) props.onSectionIds(secIds ? secIds.split('|') : []); }, [secIds]);

    const pendingFocus = useRef('');
    useEffect(() => {
      const r = props.reveal;
      if (!r || r.id !== props.selectedId || !r.focus) return undefined;
      const m = pool.find((x) => x.id === r.id);
      // under an app's tab a pin of that app keeps the tab (its card is in the app's row already)
      const keepApp = !!(m && appId && appMatches(appId, m));
      const next = m && !keepApp ? tileFor(m) : null;
      if (next) setFocus({ kind: 'tile', id: next.id });
      setStage((s) => (s === 'rest' ? 'strip' : s));
      pendingFocus.current = r.id;
      return undefined;
    }, [props.reveal]);
    useEffect(() => {
      const id = pendingFocus.current;
      if (!id || mode === 'rest' || !root.current) return undefined;
      const card = root.current.querySelector('[data-explore-id="' + cssId(id) + '"]');
      if (card && card.focus) { card.focus({ preventScroll: true }); pendingFocus.current = ''; }
      return undefined;
    }, [mode, tile, props.reveal]);

    // A tile or a row taken over: the panel settles at its focus height (from the full panel too).
    const chooseTile = (id) => { setFocus(tile === id ? null : { kind: 'tile', id: id }); setStage('strip'); };
    const chooseRow = (id) => { setFocus(sec === id ? null : { kind: 'sec', id: id }); setStage('strip'); };
    // An app's tab: Connect is the map with no focus; any other app takes the panel over like a Where to… tile.
    const chooseApp = (id) => {
      if ((appId || 'connect') !== id) noteApp(id, 'tab');
      setFocus(id === 'connect' || !appOf(id) ? null : { kind: 'app', id: id }); setStage('strip');
    };
    // Wear's window (brands, then concepts), read the first time Wear's tab opens; it joins Wear's row after its shops.
    const [wearTiles, setWearTiles] = useState(() => wearWindow.brands.concat(wearWindow.concepts));
    useEffect(() => {
      if (appId !== 'wear') return undefined;
      let live = true;
      loadWearWindow().then((w) => { if (live) setWearTiles(w.brands.concat(w.concepts)); });
      return () => { live = false; };
    }, [appId]);
    // "I would use this" on a Coming app's last card: counted once per device, then the card says thanks.
    const [, setWanted] = useState(0);
    const wantApp = (id) => { noteApp(id, 'want'); setWanted((n) => n + 1); };
    const raise = () => setStage('open');
    const lower = () => {
      if (open) { setStage('strip'); return; }
      // Focus (Where-to or Explore filter): minimize completely, keep the filter (founder, 2026-11-22).
      if (focus || mode === 'focus') { setStage('rest'); return; }
      if (!desk) setStage('rest');
    };
    // Drag follows the finger, then snaps on release (founder, 2026-11-23). Grab and panel share one pull.
    // Open: only a FRESH downward swipe that starts at scroll-top can lower (lift after scrolling to top first).
    const dragged = useRef(false);
    const panelPull = useRef(null);
    const xpVis = (kind) => {
      const el = host.current;
      if (!el || !window.getComputedStyle) return kind === 'open' ? 600 : (kind === 'focus' ? 340 : 152);
      const cs = window.getComputedStyle(el);
      if (kind === 'open') return (root.current && root.current.offsetHeight) || 600;
      if (kind === 'focus') {
        const v = parseFloat(cs.getPropertyValue('--xp-focus'));
        return Number.isFinite(v) ? v : 340;
      }
      const v = parseFloat(cs.getPropertyValue('--xp-strip'));
      return Number.isFinite(v) ? v : 152;
    };
    // data-narrow is set as '' when narrow — check attribute presence.
    const panelX = () => {
      const home = host.current && host.current.closest && host.current.closest("[data-mv2='home']");
      return (home && !home.hasAttribute('data-narrow')) ? 'translateX(-50%) ' : '';
    };
    const clearPanelDrag = () => {
      const el = root.current;
      if (!el) return;
      el.style.transition = '';
      el.style.transform = '';
    };
    const startPanelPull = (e, opts) => {
      const o = opts || {};
      const el = root.current;
      if (!el) return;
      const H = el.offsetHeight;
      let vis = 0;
      if (mode === 'open') vis = H;
      else if (mode === 'focus') vis = xpVis('focus');
      else if (mode === 'strip') vis = xpVis('strip');
      // rest: panel fully off-screen (vis 0) — grab can still pull it up.
      panelPull.current = {
        x: e.clientX, y: e.clientY, id: e.pointerId, captured: false,
        open: mode === 'open', onlyDown: !!o.onlyDown, fromGrab: !!o.fromGrab,
        fromRest: mode === 'rest',
        baseY: Math.max(0, H - vis), H: H, lastY: Math.max(0, H - vis),
      };
    };
    const onGrabDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      dragged.current = false;
      startPanelPull(e, { fromGrab: true });
      // Capture now: otherwise a drag that leaves the thin grab never gets pointermove (e2e + phones).
      if (e.currentTarget && e.currentTarget.setPointerCapture) {
        try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* optional */ }
      }
    };
    const onGrabClick = () => {
      if (dragged.current) { dragged.current = false; return; }
      if (mode === 'focus' || (focus && mode === 'open')) { setStage('rest'); return; }
      if (open) lower();
      else if (focus && mode === 'rest') { setStage('strip'); }
      else raise();
    };
    const onPanelDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      if (mode === 'rest') return;
      // A finger on the panel is the touch pull's (below): the browser's own scrolling would cancel this one.
      if (e.pointerType === 'touch') return;
      if (e.target.closest && e.target.closest("[data-mv2='explore-grab']")) return;
      // Where-to tiles own horizontal pan-x; only start a panel pull once the move is clearly vertical.
      if (mode === 'open') {
        const sc = scrollRef.current;
        // Fresh gesture only: must already be at top when the finger goes down (founder, 2026-11-23).
        if (sc && sc.scrollTop >= 6) return;
        if (innerScroll(e.target)) return;   // a mouse in an event's posts selects text and presses buttons
        startPanelPull(e, { onlyDown: true });
        return;
      }
      startPanelPull(e, {});
    };
    const onPanelMove = (e) => {
      const p = panelPull.current;
      if (!p || p.id !== e.pointerId) return;
      const dx = e.clientX - p.x;
      const dy = e.clientY - p.y;
      if (!p.captured) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        if (p.onlyDown && dy < 0) { panelPull.current = null; return; }
        if (Math.abs(dy) <= Math.abs(dx)) { panelPull.current = null; return; }
        p.captured = true;
        dragged.current = true;
        if (e.currentTarget && e.currentTarget.setPointerCapture) {
          try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* optional */ }
        }
      }
      if (e.cancelable && (p.onlyDown || p.fromGrab)) e.preventDefault();
      const el = root.current;
      if (!el) return;
      const y = Math.max(0, Math.min(p.H, p.baseY + dy));
      p.lastY = y;
      el.style.transition = 'none';
      el.style.transform = panelX() + 'translateY(' + y + 'px)';
    };
    const finishPanelPull = (e) => {
      const p = panelPull.current;
      panelPull.current = null;
      clearPanelDrag();
      if (!p || (e && p.id !== e.pointerId)) return;
      if (!p.captured) return;
      const dy = (e ? e.clientY : p.y) - p.y;
      const y = p.lastY;
      // Snap by how far the panel travelled (and a short flick).
      if (Math.abs(dy) < 24 && Math.abs(y - p.baseY) < 24) return;
      if (p.open || p.onlyDown) { if (dy > 0 || y > p.baseY + 40) lower(); return; }
      if (p.fromRest) { if (dy < 0 || y < p.baseY - 40) raise(); return; }
      if (dy < 0 || y < p.baseY - 40) raise();
      else lower();
    };
    const onPanelUp = (e) => { finishPanelPull(e); };
    // A finger on the panel (founder, 2026-11-25). Its rows scroll natively, and a native scroll cancels pointer drags, so a
    // finger is read from touch events, with the first clear move deciding: sideways belongs to the card rows; up or down
    // drags the panel with the finger. On the strip and a focus row both ways work (up raises, down lowers); on the open
    // panel only down, and only with its rows at their top. A flick moves it at once (speed from the last 100 ms), and
    // on the open panel a long pull takes it all the way down. The grab keeps its own pointer pull.
    const pull = useRef({});
    pull.current = { panelX: panelX, xpVis: xpVis, clear: clearPanelDrag, raise: raise, lower: lower, desk: desk, setStage: setStage };
    const modeRef = useRef(mode);
    modeRef.current = mode;
    useEffect(() => {
      const el = root.current;
      const sc = scrollRef.current;
      if (!el) return undefined;
      let t = null;
      const start = (e) => {
        t = null;
        const m = modeRef.current;
        if (m === 'rest' || e.touches.length !== 1) return;
        if (e.target.closest && e.target.closest("[data-mv2='explore-grab']")) return;
        if (m === 'open' && sc && sc.scrollTop > 0) return;
        const p0 = e.touches[0];
        const H = el.offsetHeight;
        const vis = m === 'open' ? H : pull.current.xpVis(m === 'focus' ? 'focus' : 'strip');
        t = { m: m, x: p0.clientX, y: p0.clientY, H: H, base: Math.max(0, H - vis), decided: false, pulling: false, dy: 0, trail: [[e.timeStamp || Date.now(), 0]] };
      };
      const move = (e) => {
        if (!t) return;
        const p0 = e.touches[0];
        const dx = p0.clientX - t.x;
        const dy = p0.clientY - t.y;
        if (!t.decided) {
          if (Math.abs(dx) < 6 && Math.abs(dy) < 6) return;
          t.decided = true;
          if (Math.abs(dx) > Math.abs(dy)) { t = null; return; }
          if (t.m === 'open' && (dy <= 0 || (sc && sc.scrollTop > 0))) { t = null; return; }
          t.pulling = true;
          panelPull.current = null;
        }
        if (!t.pulling) return;
        if (e.cancelable) e.preventDefault();
        t.dy = t.m === 'open' ? Math.max(0, dy) : dy;
        t.trail.push([e.timeStamp || Date.now(), t.dy]);
        if (t.trail.length > 6) t.trail.shift();
        const y = Math.max(0, Math.min(t.H, t.base + t.dy));
        el.style.transition = 'none';
        el.style.transform = pull.current.panelX() + 'translateY(' + y + 'px)';
      };
      const end = (e) => {
        const g = t;
        t = null;
        if (!g || !g.pulling) return;
        const api = pull.current;
        api.clear();
        // only the last 100 ms count: a finger that stopped before lifting is not a flick
        const last = (e && e.timeStamp) || Date.now();
        const recent = g.trail.filter((p) => last - p[0] <= 100);
        const a = recent[0];
        const b = recent[recent.length - 1];
        // px per ms, down is positive; a flick can land its moves in the same millisecond, which is as fast as it gets
        const speed = a && b && b !== a ? (b[1] - a[1]) / Math.max(1, b[0] - a[0]) : 0;
        if (g.m === 'open') {
          if (g.H > 0 && g.dy > g.H * 0.55 && !api.desk) api.setStage('rest');
          else if (speed > 0.45 || g.dy > 80) api.lower();
          return;
        }
        if (speed < -0.45 || g.dy < -60) api.raise();
        else if (speed > 0.45 || g.dy > 60) api.lower();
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
    const onGrabUp = (e) => { finishPanelPull(e); };
    const onPanelCancel = () => { panelPull.current = null; clearPanelDrag(); };
    // PC: wheel down continues into the pull-up (raises); wheel up lowers. At open, wheel down past scroll-top
    // still scrolls content; wheel up at scroll-top lowers (founder, 2026-12-09 invert).
    useEffect(() => {
      const el = root.current;
      if (!el) return undefined;
      const onWheel = (e) => {
        const m = modeRef.current;
        if (m === 'rest') return;
        const sc = scrollRef.current;
        const dy = e.deltaY;
        if (!dy) return;
        const api = pull.current;
        if (m === 'open') {
          if (dy < 0 && sc && sc.scrollTop <= 0) {
            e.preventDefault();
            api.lower();
          }
          return;
        }
        // strip / focus: vertical wheel moves the panel; sideways gestures on tiles stay native.
        if (Math.abs(e.deltaX) > Math.abs(dy)) return;
        e.preventDefault();
        if (dy > 0) api.raise();
        else api.lower();
      };
      el.addEventListener('wheel', onWheel, { passive: false });
      return () => el.removeEventListener('wheel', onWheel);
    }, []);
    // The crown: with any filter on, it clears them all and goes home (the map screen snaps to the person's place);
    // otherwise it shows or hides the Where to… strip.
    const filtered = !!focus || !!props.filtered;
    // Above the map's rest (search open, or the pin carousel: `level`, founder 2026-11-18) it goes straight back to the crown
    // alone, closing every level at once.
    const onCrown = () => {
      setMe('');
      // Minimized-with-filter: first tap reopens the focus panel; second tap (or chip) clears (founder, 2026-11-22).
      if (filtered) {
        if (mode === 'rest') { setStage('strip'); return; }
        if (props.onReset) props.onReset();
        setStage('rest');
        return;
      }
      if (props.level) { if (props.onLevelReset) props.onLevelReset(); setStage('rest'); return; }
      setStage((s) => (s === 'rest' ? 'strip' : 'rest'));
    };
    const crownLabel = filtered ? (P.reset) : props.level ? P.home : (base === 'rest' ? (P.open) : (P.close));
    // Crown drag (phone): same snap stages as the pill — pull down lowers / closes; a short tap keeps onCrown.
    const crownPull = useRef(null);
    const crownDragged = useRef(false);
    const onCrownDown = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      crownPull.current = { y: e.clientY, id: e.pointerId };
      crownDragged.current = false;
    };
    const onCrownUp = (e) => {
      const p = crownPull.current;
      crownPull.current = null;
      if (!p || p.id !== e.pointerId) return;
      const dy = e.clientY - p.y;
      if (Math.abs(dy) < 24) return;
      crownDragged.current = true;
      if (dy > 0) {
        if (props.level && props.onLevelReset) props.onLevelReset();
        else lower();
      } else if (!props.level) {
        raise();
      }
    };
    const onCrownClick = () => {
      if (crownDragged.current) { crownDragged.current = false; return; }
      onCrown();
    };
    // The phone's nav and the nudge under it (founder, 2026-11-25): a stroke up steps the panel up (rest, Where to…,
    // every row), a stroke down steps it back; a tap is still a tap. The end of the stroke is read from the document, so
    // a finger that leaves the nav still counts, and the click a stroke would make is swallowed.
    const navSwiped = useRef(false);
    const stepPanel = (dir) => {
      setMe('');
      setDoor(false);
      if (dir < 0) {
        if (props.level && props.onLevelReset) { props.onLevelReset(); return; }
        lower();
        return;
      }
      if (props.peek) return;
      if (mode === 'rest') setStage('strip');
      else raise();
    };
    // On the nav itself a sideways swipe also turns to the screen beside (founder, 2026-12-22): left to Explore, right
    // to Me (ConnectExplore.navNext). Up and down still step the panel, as before, and only while it is not open.
    const onStrokeDown = (e) => {
      if (!phone || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const onNav = !!(e.currentTarget && e.currentTarget.getAttribute && e.currentTarget.getAttribute('data-mv2') === 'explore-dock');
      if (open && !onNav) return;
      navSwiped.current = false;
      const s = { x: e.clientX, y: e.clientY, id: e.pointerId, t: e.timeStamp };
      const up = (ev) => {
        if (ev.pointerId !== s.id) return;
        document.removeEventListener('pointerup', up, true);
        document.removeEventListener('pointercancel', up, true);
        if (ev.type !== 'pointerup') return;
        const X = window.ConnectExplore;
        const next = onNav && X && X.swipeDir ? X.navNext('map', X.swipeDir(s, { x: ev.clientX, y: ev.clientY, t: ev.timeStamp })) : '';
        if (next && props.onGo) {
          navSwiped.current = true;
          setDoor(false);
          props.onGo(next === 'explore' ? 'explore' : 'profile', {});
          return;
        }
        if (open) return;
        const dy = ev.clientY - s.y;
        if (Math.abs(dy) < 24 || Math.abs(dy) < Math.abs(ev.clientX - s.x)) return;
        navSwiped.current = true;
        stepPanel(dy < 0 ? 1 : -1);
      };
      document.addEventListener('pointerup', up, true);
      document.addEventListener('pointercancel', up, true);
    };
    const onStrokeClick = (e) => {
      if (!navSwiped.current) return;
      navSwiped.current = false;
      e.preventDefault();
      e.stopPropagation();
    };
    const onNudgeClick = () => {
      setMe('');
      if (mode === 'strip') raise();
      else setStage('strip');
    };

    // A card in the full panel takes its row over first; the map screen then chooses it (a second tap opens it).
    const openCard = (row) => (id, type) => {
      if (open) {
        if (row === 'tile' || row === 'results' || row === 'app') setStage('strip');
        // (a card never turns its row's focus off, even when that row is the focus already: only its tab toggles)
        else if (SECTIONS.indexOf(row) !== -1 || isCatRow(row)) { setFocus({ kind: 'sec', id: row }); setStage('strip'); }
      }
      if (props.onOpen) props.onOpen(id, type, measuredFrom);
    };
    const cardDist = (str.peek && str.peek.dist) || distWords;
    const cards = (id, list) => h(XRow, { id: id, list: list, selectedId: props.selectedId }, list.map((r) => h(XCard, {
      key: id + ':' + r.m.id, m: r.m, meters: r.meters, rec: byKey.get(r.m.type + ':' + r.m.id),
      groupWords: str.groups, distWords: cardDist,
      selected: props.selectedId === r.m.id,
      detailsCue: true, cueLabel: (str.peek && (str.peek.detailsCue || str.peek.detailsBadge)) || '',
      onOpen: openCard(id),
    })));
    const kindOf = current ? pool.find((m) => tileMatches(current.id, m)) : null;
    const kindPlural = (kindOf && P.kind && P.kind[kindOf.type]) || 'listings';
    const kindWord = tileItems.length === 1 ? ({ events: 'event', places: 'place', contributors: 'contributor', ideas: 'idea', listings: 'listing' })[kindPlural] || kindPlural : kindPlural;

    const tab = (id, word, icon, on, onClick, extra) => h('button', Object.assign({
      key: id, type: 'button', 'data-mv2': 'explore-tile', 'data-tab': id,
      role: 'tab', 'aria-selected': on ? 'true' : 'false', onClick: onClick,
    }, extra), icon && Icon ? h(Icon, { name: icon, size: 16 }) : null, h('span', null, word));
    // Where to… strip: sideways scroll with edge arrows (same language as card rows).
    const [tileEdges, setTileEdges] = useState({ l: false, r: false });
    const measureTiles = () => {
      const el = tabsRef.current;
      if (!el) return;
      const l = el.scrollLeft > 4;
      const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
      setTileEdges((p) => (p.l === l && p.r === r ? p : { l: l, r: r }));
    };
    useEffect(() => { measureTiles(); }, [mode, tile, sec, open]);
    const nudgeTiles = (dir) => {
      const el = tabsRef.current;
      if (!el) return;
      el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.6), behavior: matches(REDUCED_MQ) ? 'auto' : 'smooth' });
    };
    const tilesShell = (inner) => h('div', { 'data-mv2': 'tiles-wrap' },
      fine && tileEdges.l ? h('button', {
        type: 'button', 'data-mv2': 'xarrow', 'data-dir': 'prev', 'aria-label': P.scrollLeft,
        onClick: () => nudgeTiles(-1),
      }, Icon ? h(Icon, { name: 'ChevronLeft', size: 16 }) : null) : null,
      inner,
      fine && tileEdges.r ? h('button', {
        type: 'button', 'data-mv2': 'xarrow', 'data-dir': 'next', 'aria-label': P.scrollRight,
        onClick: () => nudgeTiles(1),
      }, Icon ? h(Icon, { name: 'ChevronRight', size: 16 }) : null) : null);
    // Where to… shows only the categories the pool holds. While the feeds arrive it holds the block's place with quiet
    // placeholders (same size as the tiles), so nothing flashes in and out; with nothing at all the whole block goes.
    const tilesBig = () => {
      if (!loaded) {
        return h('div', { 'data-mv2': 'where-block', 'data-loading': '' },
          appTabs(),
          h('div', { 'data-mv2': 'explore-tiles', 'aria-hidden': 'true' },
            [0, 1, 2, 3, 4].map((i) => h('span', { key: i, 'data-mv2': 'explore-tile', 'data-skeleton': '' }))));
      }
      if (!shownTiles.length) return null;
      return h('div', { 'data-mv2': 'where-block' },
        appTabs(),
        tilesShell(h('div', {
          ref: tabsRef, 'data-mv2': 'explore-tiles', role: 'group', 'aria-label': P.where, onScroll: measureTiles,
        }, shownTiles.map((t) => h('button', {
          key: t.id, type: 'button', 'data-mv2': 'explore-tile', 'data-tile': t.id, 'data-tab': t.id,
          onClick: () => chooseTile(t.id),
        }, Icon ? h(Icon, { name: t.icon, size: 24 }) : null, h('span', null, t.word))))));
    };
    const tileTabs = () => tilesShell(h('div', {
      ref: tabsRef, 'data-mv2': 'explore-tiles', 'data-tabs': '', role: 'tablist', 'aria-label': P.where, onScroll: measureTiles,
    }, shownTiles.map((t) => tab(t.id, t.word, t.icon, tile === t.id, () => chooseTile(t.id), { 'data-tile': t.id }))));
    const rowTabs = () => tilesShell(h('div', {
      ref: tabsRef, 'data-mv2': 'explore-tiles', 'data-tabs': '', role: 'tablist', 'aria-label': P.rows, onScroll: measureTiles,
    }, SEC_IDS.filter((id) => (rows[id] || []).length || id === sec).map((id) => tab(id, rowTitle(id), null, sec === id, () => chooseRow(id), { 'data-sec': id }))));
    // The app hero's tabs (founder, 2026-12-21: option A): one per app of the Citizens Economy, Connect first. They head the
    // strip (in place of the old "Where Christians…" lead) and an app's own focus, so a tap moves between the apps from either.
    const A = str.apps || {};
    const appTabs = () => h('div', {
      'data-mv2': 'app-tabs', role: 'tablist', 'aria-label': (A.label || ''),
    }, APPS.map((a) => {
      const on = (appId || 'connect') === a.id;
      const words = A[a.id] || {};
      return h('button', {
        key: a.id, type: 'button', role: 'tab', 'data-mv2': 'app-tab', 'data-app': a.id,
        'aria-selected': on ? 'true' : 'false', onClick: () => chooseApp(a.id),
      }, Icon ? h(Icon, { name: a.icon, size: 16 }) : null, h('span', null, words.name || a.id),
      a.coming ? h('span', { 'data-mv2': 'app-soon' }, A.coming || '') : null);
    }));
    // The app's last card: what the app is for, and the way into the full app (a new tab: it is a sibling app).
    const appEnd = (id) => {
      const words = A[id] || {};
      const app = appOf(id) || {};
      // a Coming app has nothing to open yet: its card asks whether the person would use it
      if (app.coming) {
        const done = appNoted(id, 'want');
        return h('div', { key: 'app-end:' + id, 'data-mv2': 'app-end', 'data-app': id, 'data-coming': '' },
          h('strong', null, words.endTitle || ''),
          h('span', null, words.endLine || ''),
          h('button', {
            type: 'button', 'data-mv2': 'app-end-go', 'data-want': id, disabled: done,
            onClick: () => wantApp(id),
          }, done ? (A.wanted || '') : (A.want || '')));
      }
      const href = appUrl(id);
      return h('a', {
        key: 'app-end:' + id, 'data-mv2': 'app-end', 'data-app': id, href: href || undefined,
        target: '_blank', rel: 'noopener noreferrer',
      },
        h('strong', null, words.endTitle || ''),
        h('span', null, words.endLine || ''),
        h('span', { 'data-mv2': 'app-end-go' }, words.endButton || '', Icon ? h(Icon, { name: 'ExternalLink', size: 14 }) : null));
    };
    // A Wear tile, the way Wear shows it: a square bordered picture with the name under it (a brand's latest photo, a
    // concept's own), Demo on Wear's samples, and the way into Wear. With no photo, the name's first letter stands in.
    const wearTile = (t) => {
      const W = A.wear || {};
      const sub = t.kind === 'concept' ? (t.by && typeof W.by === 'function' ? W.by(t.by) : '') : t.line;
      return h('a', {
        key: t.kind + ':' + t.id, 'data-mv2': 'wear-tile', 'data-kind': t.kind, 'data-id': t.id,
        href: appUrl('wear') || undefined, target: '_blank', rel: 'noopener noreferrer',
      },
        h('span', { 'data-mv2': 'wear-tile-img' },
          t.photo
            ? h('img', { src: t.photo.src, alt: t.photo.alt || '', loading: 'lazy', decoding: 'async' })
            : h('span', { 'data-mv2': 'wear-tile-mono', 'aria-hidden': 'true' }, t.name.charAt(0).toUpperCase()),
          t.demo ? h('span', { 'data-mv2': 'app-demo' }, A.demo || '') : null),
        h('span', { 'data-mv2': 'wear-tile-cap' },
          h('strong', null, t.name),
          sub ? h('span', null, sub) : null));
    };
    // An app's focus: the corners, the app tabs, then its cards and the way into the app (the focus height is shared with
    // Where to…, so what the app is for lives on the last card, not on a line of its own).
    const appFocusView = () => {
      const words = A[appId] || {};
      const brandCards = appId === 'wear' ? wearTiles.map(wearTile) : [];
      return h('div', { 'data-mv2': 'xfocus', 'data-focus': 'app', 'data-app': appId },
        h('div', { 'data-mv2': 'xfocus-chrome' },
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-back', 'aria-label': P.closeRow || P.allTypes,
            onClick: () => setFocus(null),
          }, Icon ? h(Icon, { name: 'ChevronLeft', size: 18 }) : null),
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-close', 'aria-label': P.lower,
            onClick: () => { setFocus(null); setStage(desk ? 'strip' : 'rest'); },
          }, Icon ? h(Icon, { name: 'X', size: 18 }) : null)),
        appTabs(),
        appItems.length
          ? h(XRow, { id: 'app', list: appItems, selectedId: props.selectedId }, appItems.map((r) => h(XCard, {
            key: 'app:' + r.m.id, m: r.m, meters: r.meters, rec: byKey.get(r.m.type + ':' + r.m.id),
            groupWords: str.groups, distWords: cardDist,
            selected: props.selectedId === r.m.id,
            detailsCue: true, cueLabel: (str.peek && (str.peek.detailsCue || str.peek.detailsBadge)) || '',
            onOpen: openCard('app'),
          })).concat(brandCards, [appEnd(appId)]))
          : brandCards.length
            // no shop nearby, but Wear's tiles: say so, then the tiles and the way into Wear in the one row
            ? h(React.Fragment, null,
              h('p', { 'data-mv2': 'explore-empty', 'data-app-note': '' }, words.empty || ''),
              h(XRow, { id: 'app', list: [], selectedId: props.selectedId }, brandCards.concat([appEnd(appId)])))
            : h('div', { 'data-mv2': 'app-empty' },
              h('p', { 'data-mv2': 'explore-empty' }, words.empty || ''),
              appEnd(appId)));
    };
    // The focus: Back + Close on the corners (subtle), tabs, and the row's cards — same drawer chrome language
    // as pinpeek (founder, 2026-11-22: no "Live and nearby" / "Close" labels).
    // A Contributor chosen in the list (first tap): only their places and events are lit on the map; the second tap opens the profile.
    const contribFocusView = () => {
      const sw = str.sw;
      const row = SWX.contributorRows((props.sources || {}).contributors, owners, origin, window.MapV2Nearby).rows.find((r) => r.c.id === contrib);
      return h('div', { 'data-mv2': 'xfocus', 'data-focus': 'contrib' },
        h('div', { 'data-mv2': 'xfocus-chrome' },
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-back', 'aria-label': P.closeRow || P.allTypes,
            onClick: () => { setFocus(null); setStage('open'); },
          }, Icon ? h(Icon, { name: 'ChevronLeft', size: 18 }) : null),
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-close', 'aria-label': P.lower,
            onClick: () => { setFocus(null); setStage(desk ? 'strip' : 'rest'); },
          }, Icon ? h(Icon, { name: 'X', size: 18 }) : null)),
        row ? h('ul', { 'data-mv2': 'xlist-rows', role: 'list' }, h(SWX.ContributorRow, {
          row: row, words: cardDist, expanded: true, onTap: (id) => { if (props.onGo) props.onGo('profile', { id: id }); },
        })) : h('p', { 'data-mv2': 'explore-empty' }, sw.none.contributors));
    };
    const focusView = () => {
      if (contrib) return contribFocusView();
      if (appId) return appFocusView();
      const list = tile ? tileItems : (rows[sec] || []);
      return h('div', { 'data-mv2': 'xfocus', 'data-focus': tile ? 'tile' : 'sec' },
        h('div', { 'data-mv2': 'xfocus-chrome' },
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-back', 'aria-label': P.closeRow || P.allTypes,
            onClick: () => setFocus(null),
          }, Icon ? h(Icon, { name: 'ChevronLeft', size: 18 }) : null),
          h('button', {
            type: 'button', 'data-mv2': 'xfocus-close', 'aria-label': P.lower,
            onClick: () => { setFocus(null); setStage(desk ? 'strip' : 'rest'); },
          }, Icon ? h(Icon, { name: 'X', size: 18 }) : null)),
        tile ? tileTabs() : rowTabs(),
        list.length ? cards(tile ? 'tile' : sec, list)
          : h('p', { 'data-mv2': 'explore-empty' }, tile ? (P.emptyTile ? P.emptyTile(current ? current.word : '') : '') : (P.emptyRow || '')));
      // No separate quick-details card under the carousel (founder, 2026-12-09): 2nd tap fills the shared pull-up.
    };
    // The panel's own category choice narrows each row's cards (an emptied row is not drawn); the rows' focus and the map never see it.
    const rowList = (id) => (rows[id] || []).filter((r) => inGroup(r.m));
    const section = (id) => (rowList(id).length ? h('section', { key: id, 'data-mv2': 'xsec', 'data-sec': id, 'aria-label': rowTitle(id) },
      h('div', { 'data-mv2': 'xsec-h' },
        h('h3', null, h('button', { type: 'button', 'data-mv2': 'xsec-go', onClick: () => chooseRow(id) }, rowTitle(id))),
        rowHint(id) ? h('small', null, rowHint(id)) : null),
      // a category's cards are drawn once its row nears the screen: up to twenty rows of twelve cards are not all needed at once
      isCatRow(id) ? h(LazyBlock, { rows: rowList(id).length }, () => cards(id, rowList(id))) : cards(id, rowList(id))) : null);
    // The bar under the Where to… strip: the kind switch with the round Filter button at its right, in view while the lists scroll
    // under it. The Filter swaps the switch for the category choice (and back with its X). The choice is the panel's own: it
    // narrows the cards and lists in this panel and nothing else (not the map's pins, not Where to…, which it never reads).
    const filterRow = useRef(null);
    const toggleFilter = () => {
      if (filterOpen) { setFilterOpen(false); return; }
      if (scrollRef.current) scrollRef.current.scrollTop = 0;
      setFilterOpen(true);
    };
    const pickGroup = (id) => { setFilterOpen(false); setLgroup(id); };
    const inGroup = (m) => !lgroup || groupOf(m) === lgroup;
    const groupName = lgroup ? ((S().groups || {})[lgroup] || lgroup) : '';
    const xsbar = () => h('div', { key: 'xsbar', 'data-mv2': 'xsbar', 'data-filter': filterOpen ? '' : undefined },
      filterOpen
        ? h(SWX.FilterRow, { value: lgroup, onPick: pickGroup, rowRef: filterRow })
        : h(SWX.KindSwitch, { value: kind, onChange: (k) => setKind(k) }),
      h(SWX.FilterButton, { open: filterOpen, on: !!lgroup, onClick: toggleFilter }));
    const filterNote = () => (lgroup ? h('p', { key: 'fnote', 'data-mv2': 'xfilter-note', role: 'status' },
      h('span', null, str.filter.note(groupName)),
      h('button', { type: 'button', onClick: () => setLgroup('') }, str.filter.clear)) : null);
    const listNote = (text) => h('p', { key: 'note', 'data-mv2': 'xlist-note' }, text);
    const kindList = () => {
      const sw = str.sw;
      if (kind === 'contributors') {
        const pick = ((props.sources || {}).contributors || []).filter((c) => inGroup({ category: c.category }));
        const res = SWX.contributorRows(pick, owners, origin, window.MapV2Nearby);
        return [
          listNote(res.measured ? (view.user ? sw.nearest : (str.labelCentre || sw.nearest)) : sw.alphabetical),
          res.rows.length ? h('ul', { key: 'rows', 'data-mv2': 'xlist-rows', role: 'list' }, res.rows.map((r) => h(SWX.ContributorRow, {
            key: r.c.id, row: r, words: cardDist, expanded: false,
            onTap: (id) => { setFocus({ kind: 'contrib', id: id }); setStage('strip'); },
          }))) : h('p', { key: 'none', 'data-mv2': 'explore-empty' }, lgroup ? str.filter.none(groupName) : sw.none.contributors),
        ];
      }
      const type = kind === 'events' ? 'event' : 'place';
      const list = rank(origin, pool.filter((m) => m.type === type && inGroup(m)), props.selectedId, LIST_CAP);
      return [
        listNote(sw.nearest),
        list.length ? h('ul', { key: 'rows', 'data-mv2': 'xlist-rows', role: 'list' }, list.map((r) => h(SWX.ListRow, {
          key: r.m.id, m: r.m, meters: r.meters, rec: byKey.get(r.m.type + ':' + r.m.id), words: cardDist,
          selected: props.selectedId === r.m.id, cue: (str.peek && (str.peek.detailsCue || str.peek.detailsBadge)) || '',
          onOpen: (id, t) => { setStage('strip'); if (props.onOpen) props.onOpen(id, t, measuredFrom); },
        }))) : h('p', { key: 'none', 'data-mv2': 'explore-empty' }, lgroup ? str.filter.none(groupName) : sw.none[kind]),
      ];
    };
    // The pulled-up panel, top to bottom: Where to… (it filters the MAP), then the bar (kind switch + the panel's own Filter), then
    // what the bar shows. The Filter sits directly under Where to… and is a separate feature: it never reads or sets Where to….
    const whereBlock = () => h('div', { key: 'tiles' }, tile ? tileTabs() : tilesBig());
    const openView = () => [whereBlock(), xsbar(), filterNote()].concat(kind !== 'all' ? [h('div', {
      key: 'klist', 'data-mv2': 'xlist', 'data-kind': kind, role: 'tabpanel', 'aria-labelledby': 'xswitch-' + kind,
    }, kindList())] : allView());
    const allView = () => {
      // Words typed in the map's search: one list of what matches, each listing once, nearest first (QA review, 2026-12-22:
      // the same place showed in Near & now, More nearby and its category row). Nothing at all is said under the search bar.
      if (searchQ) {
        const found = anywhere(pool.filter((m) => m.type !== 'idea' && inGroup(m)), 16);
        return found.length ? [h('section', { key: 'results', 'data-mv2': 'xsec', 'data-sec': 'results', 'aria-label': P.results(searchQ) },
          h('div', { 'data-mv2': 'xsec-h' }, h('h3', null, P.results(searchQ))),
          cards('results', found))] : [];
      }
      const secs = SEC_IDS.map(section);
      return [
        current ? h('div', { key: 'tile', 'data-mv2': 'xsec' },
          h('div', { 'data-mv2': 'xsec-h' },
            h('h3', null, current.word),
            h('small', null, P.matches ? P.matches(tileItems.length, kindWord) : '')),
          tileItems.length ? cards('tile', tileItems) : h('p', { 'data-mv2': 'explore-empty' }, P.emptyTile ? P.emptyTile(current.word) : '')) : null,
      ].concat(secs, [lgroup && !secs.some(Boolean) ? h('p', { key: 'none', 'data-mv2': 'explore-empty' }, str.filter.none(groupName)) : null]);
    };

    // Me: the account menu, beside the desktop nav or above the sticky nav.
    const meItem = (where, item, attrs, lead) => h('div', { key: item.id, 'data-mv2': 'me-wrap' },
      h('button', Object.assign({
        type: 'button', 'data-nav': item.id, 'aria-expanded': me === where ? 'true' : 'false', 'aria-haspopup': 'true',
        onClick: () => setMe((v) => (v === where ? '' : where)),
      }, attrs), lead, h('small', null, (P.nav && P.nav[item.id]) || item.id)),
      me === where && window.ProfilePanel ? h(window.ProfilePanel, { anchor: where, extras: ME_EXTRAS, onClose: () => setMe('') }) : null);
    const navIcon = (item) => {
      const chrome = window.ConnectChrome;
      const kind = item.id === 'me' ? 'Me' : item.id === 'explore' ? 'Explore' : item.id === 'map' ? 'Map' : item.id === 'do' ? 'Do' : '';
      if (chrome && kind) return h('span', { className: 'inline-icon' }, h(chrome.Icon, { kind: kind }));
      return Icon ? h(Icon, { name: item.icon, size: 20 }) : null;
    };
    const railGo = (item) => {
      setMe('');
      if (item.act === 'map') { setStage('strip'); return; }
      if (item.act === 'open') raise();
    };

    return h('div', {
      ref: host, 'data-mv2': 'explore-host', 'data-mode': mode, 'data-open': open ? '' : undefined, 'data-tabbed': tile ? '' : undefined,
      hidden: props.hidden || undefined,
    },
      !open && h('div', { 'data-mv2': 'desktop-nav' },
        h('button', {
          type: 'button', 'data-mv2': 'desktop-crown', 'aria-expanded': rail ? 'true' : 'false',
          'aria-label': props.level ? P.home : (rail ? P.hideNav : P.showNav),
          onClick: () => {
            setMe('');
            // the desktop crown is the crown too: above the map's rest it goes back to it, and only then folds the nav
            if (props.level && props.onLevelReset) { props.onLevelReset(); return; }
            setRail((v) => !v);
          },
        }, window.CrownMark ? h(window.CrownMark, { size: 26 }) : (Icon ? h(Icon, { name: 'Crown', size: 22 }) : null)),
        rail && h('nav', { 'data-mv2': 'desktop-items', 'aria-label': P.dock }, RAIL.map((item) => (item.me
          ? meItem('rail', item, { 'data-mv2': 'desktop-item' }, navIcon(item))
          : h('button', {
            key: item.id, type: 'button', 'data-mv2': 'desktop-item', 'data-nav': item.id,
            'data-emphasis': item.emphasis ? '' : undefined,
            'aria-current': item.act === 'map' ? 'page' : undefined,
            onClick: () => railGo(item),
          }, navIcon(item), h('small', null, (P.nav && P.nav[item.id]) || item.id)))))),
      h('div', { 'data-mv2': 'explore-scrim', onClick: () => setStage('strip') }),
      h('section', {
        ref: root, 'data-mv2': 'explore', 'data-mode': mode, 'data-open': open ? '' : undefined, 'data-tabbed': tile ? '' : undefined,
        'aria-label': str.title,
        onPointerDown: onPanelDown, onPointerMove: onPanelMove, onPointerUp: onPanelUp,
        onPointerCancel: onPanelCancel,
        // now, and again one frame later: the browser's own focus scroll can land after this handler and undo it
        onFocus: (e) => { const t = e.target; revealInRow(t, root.current); requestAnimationFrame(() => { if (document.activeElement === t) revealInRow(t, root.current); }); },
      },
        h('div', {
          'data-mv2': 'explore-grab', role: 'button', tabIndex: 0, 'aria-expanded': open ? 'true' : 'false',
          'aria-label': open ? (P.lower) : (P.raise),
          onPointerDown: onGrabDown, onPointerMove: onPanelMove, onPointerUp: onGrabUp,
          onPointerCancel: onPanelCancel, onClick: onGrabClick,
          onKeyDown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (open) lower(); else raise(); } },
        },
          // a bare bar: the gold nudge under the nav says there is more (founder, 2026-11-25: the chevron is gone)
          h('span', { 'data-mv2': 'explore-handle', 'aria-hidden': 'true' },
            h('span', { 'data-mv2': 'handle-bar' })),
          h('span', { 'data-mv2': 'drawer-mark', 'aria-hidden': 'true' }, P.brandMark || '')),
        h('div', { 'data-mv2': 'explore-scroll', ref: scrollRef },
          mode === 'focus' ? focusView() : mode === 'open' ? openView() : tilesBig())),
      // The crown and the sticky nav swap outright (founder, 2026-11-17: the morph was slow on a phone).
      !open && !phone ? h('button', {
        type: 'button', 'data-mv2': 'explore-crown', 'aria-label': crownLabel,
        'data-filtered': filtered ? '' : undefined,
        onPointerDown: onCrownDown, onPointerUp: onCrownUp, onClick: onCrownClick,
        onPointerCancel: () => { crownPull.current = null; },
      }, window.CrownMark ? h(window.CrownMark, { size: 32 }) : (Icon ? h(Icon, { name: 'Crown', size: 28 }) : null)) : null,
      // Phone pull zone: from mid nav-pill down (under + beside). Cream/charcoal circular fade; swipe up raises.
      phone && mode === 'rest' && !props.peek ? h('div', {
        'data-mv2': 'phone-pull', 'aria-hidden': 'true',
        onPointerDown: onStrokeDown, onClickCapture: onStrokeClick,
      }) : null,
      // Gold edge pill: under the foot nav at rest; rides the strip/focus top with the Where-to title;
      // alone in Where-to focus (nav collapses into it).
      phone && !props.peek && mode !== 'open' ? h('button', {
        type: 'button', 'data-mv2': 'explore-nudge', 'aria-label': P.nudge,
        'data-mode': mode,
        onPointerDown: onStrokeDown, onClickCapture: onStrokeClick, onClick: onNudgeClick,
      }, Icon ? h(Icon, { name: 'ChevronUp', size: 18 }) : null) : null,
      (open || phone) ? h('nav', {
        'data-mv2': 'explore-dock', 'aria-label': P.dock,
        'data-ride': phone && !open ? '' : undefined,
        'data-rest': phone && mode === 'rest' && !props.peek ? '' : undefined,
        onPointerDown: onStrokeDown, onClickCapture: onStrokeClick,
      },
        h('span', { 'data-mv2': 'nav-swipe', 'aria-hidden': 'true' }),
        door && h('div', { 'data-mv2': 'dock-door', className: 'cn-glass', role: 'menu', 'aria-label': P.door.label },
          h('button', { type: 'button', role: 'menuitem', onClick: () => { setDoor(false); if (props.onGo) props.onGo('lets', {}); } }, P.door.lets),
          h('button', { type: 'button', role: 'menuitem', onClick: () => { setDoor(false); if (props.onGo) props.onGo('community', {}); } }, P.door.community)),
        DOCK.map((item) => {
          const lead = navIcon(item);
          if (item.me) return meItem('dock', item, { 'data-mv2': 'explore-nav' }, lead);
          return h('button', {
            key: item.id, type: 'button', 'data-mv2': 'explore-nav', 'data-nav': item.id,
            'data-emphasis': item.emphasis ? '' : undefined,
            // the highlight says where you are: with the panel up on a phone, that is Explore
            'aria-current': item.id === (phone && open ? 'explore' : 'map') ? 'page' : undefined,
            'aria-expanded': item.door ? (door ? 'true' : 'false') : undefined,
            onClick: () => {
              setMe('');
              // Explore's second tap opens the Explore screen (founder, 2026-12-22: no time limit between the taps): the
              // first raises the pull-up, and a tap while it is open goes on to Explore
              if (item.id === 'explore' && phone && open && props.onGo) { setDoor(false); props.onGo('explore', {}); return; }
              if (item.door) { setDoor((v) => !v); return; }
              setDoor(false);
              if (item.close) {
                if (props.level && props.onLevelReset) props.onLevelReset();
                setStage(desk ? 'strip' : 'rest');
                return;
              }
              if (item.id === 'explore' && phone) { raise(); return; }
              if (item.page && props.onGo) props.onGo(item.page, {});
            },
          }, lead, h('small', null, (P.nav && P.nav[item.id]) || item.id));
        })) : null);
  }

  // ── The pin carousel (founder, 2026-11-18; polish 2026-11-22) ─────────
  // A pin tapped on the map home opens a row of cards at the foot of the map: that pin centred among its province
  // neighbours (nearest alternating left/right), with wrap so either swipe direction always has a card. The same cards
  // as the Explore row (XCard). Swiping, the arrows or a tap on a neighbour choose a card, and its pin lights on the
  // map. A second tap on the chosen card raises the panel, with that card's details (the listing sheet, inline) below
  // the cards. The levels and their history entries belong to the map screen (home.jsx); this component only draws
  // them and reports what was asked.

  /**
   * The carousel's order for the province pool: the tapped pin in the middle, then its nearest neighbours alternating
   * right then left (so a swipe either way has a card), at most `cap` cards in all. `visible` (ids; null = every one
   * in `markers`) still scopes the pool when given. Ideas never appear. Returns markers.
   */
  function peekOrder(target, markers, visible, cap) {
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
  const hintSet = (n) => { try { window.localStorage.setItem(HINT_KEY, String(n)); } catch { /* private mode: the hint just repeats */ } };

  /**
   * The details under the cards, once raised. Its clean-up runs while the details are still in the page, so it can say whether the
   * keyboard was in them: the cards then take the focus instead of dropping it to the page.
   */
  function PeekDetails({ label, onLeave, children }) {
    const own = useRef(null);
    const leave = useRef(onLeave);
    leave.current = onLeave;
    useLayoutEffect(() => {
      const el = own.current;
      return () => { if (el && el.contains(document.activeElement)) leave.current(); };
    }, []);
    return h('div', { ref: own, 'data-mv2': 'pinpeek-details', role: 'region', 'aria-label': label }, children);
  }

  /** The frame with an event's Updates, when the finger or the wheel is in it (event-updates.jsx). */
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
    const centreCard = (i, smooth) => {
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
    const land = (dy, flick, far) => {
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
    const touchApi = useRef({});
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
    const step = (d) => { if (n > 1) props.onIndex((index + d + n) % n); };
    const meters = (m) => (props.origin && near ? near.metersBetween(props.origin, m) : NaN);
    const iconBtn = (attrs, icon, word) => h('button', Object.assign({ type: 'button' }, attrs),
      Icon ? h(Icon, { name: icon, size: 18 }) : null, word ? h('span', null, word) : null);

    return h('section', {
      ref: root, 'data-mv2': 'pinpeek', 'data-raised': raised ? '' : undefined, 'data-rest': raised && !opened ? '' : undefined, hidden: props.hidden || undefined,
      'data-hint': hint && !raised ? '' : undefined,
      onAnimationEnd: (e) => { if (e.animationName === 'mv2-pp-tug') setHint(false); },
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
          onClick: (e) => {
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
            onPointerDownCapture: touch, onTouchStart: (e) => {
              touch();
              if (e.touches && e.touches[0]) swipeStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, index: indexRef.current };
            }, onTouchEnd: (e) => {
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
            onClick: (e) => {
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
  function cssId(id) {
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
    const ranked = (list, cap) => rank(origin, list, props.selectedId, cap || 12, limit);
    const anywhere = (list, cap) => rank(origin, list, props.selectedId, cap || 12);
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
    const setFocus = (next) => { if (props.onFocus) props.onFocus(next); };
    const chooseTile = (id) => setFocus(tile === id ? null : { kind: 'tile', id: id });
    const chooseRow = (id) => setFocus(sec === id ? null : { kind: 'sec', id: id });
    const rowTitle = (id) => (isCatRow(id) ? ((catTile(id) || {}).word || id) : (P[id] || id));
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
    const tab = (id, word, icon, on, onClick, extra) => h('button', Object.assign({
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
        isCatRow(id) ? h(LazyBlock, { rows: rows[id].length }, () => cards(id, rows[id])) : cards(id, rows[id])) : null)),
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

  // QA 2026-11-25 (CCQA-0004): a Tab stop in a sideways row must be seen. Chrome scrolls a focused element into view only
  // when it is fully hidden, so a tile half past the row's edge took focus with its centre still clipped. Scroll the
  // nearest sideways row (inside the panel) just enough to show the focused element whole, clear of the row's arrow
  // buttons. Sideways only: the panel's own vertical scroller must not move (an overflow-hidden box can still be scrolled).
  function revealInRow(el, stop) {
    if (!el || !el.getBoundingClientRect) return;
    // keyboard focus only: a finger or mouse focuses the button just before its click lands, and moving the row then
    // would pull the card out from under the tap (the founder's Where to… taps rely on the card staying put)
    let byKey = false;
    try { byKey = el.matches(':focus-visible'); } catch { byKey = false; }
    if (!byKey) return;
    let row = el.parentElement;
    while (row && row !== stop) {
      const ox = window.getComputedStyle(row).overflowX;
      if ((ox === 'auto' || ox === 'scroll') && row.scrollWidth > row.clientWidth + 1) break;
      row = row.parentElement;
    }
    if (!row || row === stop) return;
    const r = el.getBoundingClientRect();
    const b = row.getBoundingClientRect();
    // the arrows show only once the row holds focus (so they can measure 0 here): always leave an arrow's room, 52 px
    // (a 44 px button 4 px in from the edge, plus a little air), or more if a wider arrow is already showing
    let edge = row.parentElement && row.parentElement.querySelector(':scope > [data-mv2="xarrow"]') ? 52 : 0;
    (row.parentElement ? row.parentElement.querySelectorAll(':scope > [data-mv2="xarrow"]') : []).forEach((a) => {
      const w = a.getBoundingClientRect().width + 8;
      if (w > edge) edge = w;
    });
    if (r.left < b.left + edge) row.scrollLeft -= (b.left + edge) - r.left;
    else if (r.right > b.right - edge) row.scrollLeft += r.right - (b.right - edge);
  }

  window.MapV2Explore = {
    APPS, appOf, appMatches, appUrl, appNoted, noteApp, wearBrandsFrom, wearBrandPhoto, wearConceptsFrom, wearPhoto, loadWearWindow, resetWearWindow, ROW_CAP, SETTLE_MS, GROUPS, nearbyLimit, GROUP_OF, categoryChoices, GroupChips, PILLS, TILES, NO_TILE, groupOf, pillMatches, tileOf, tileMatches, tileFor, catTile, tileCounts, PANEL_ORDER, orderRows, rank, useNarrow, indexSources, cardFor, Pills, Categories, Explore, SECTIONS,
    peekOrder, nearestIndex, PinCarousel, PeekExplore,
    placeWhereLine, eventDateLine, cardMetaLine, looksStreet,
    lastView: () => lastView,
  };
})();
