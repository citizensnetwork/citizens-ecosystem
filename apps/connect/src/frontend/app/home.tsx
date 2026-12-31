// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the map home: the map, its search, and what opens at its foot
// ════════════════════════════════════════════════════════════════════
import type { Sources } from './explore-lib';

const { useState, useRef, useMemo, useCallback, useEffect } = React;
const Icon = window.Icon;
const OFF_HAND = { on: false, hand: 'right' };
const useOneHand = (window.MapOneHand && window.MapOneHand.usePref) || (() => OFF_HAND);
const useBackGuard = window.useBackGuard || function () {};

function decorateForV2(markers, events, newsPosts, now: number) {
  const ms = (v) => { const t = v ? Date.parse(v) : NaN; return Number.isNaN(t) ? undefined : t; };
  const byOrg = Object.create(null);
  const byEvent = Object.create(null);
  const bump = (id, key: string, t: number, pick: Fn) => { if (t === undefined || !id) return; const o = byOrg[id] || (byOrg[id] = {}); o[key] = o[key] === undefined ? t : pick(o[key], t); };
  events.forEach((e) => {
    const start = ms(e.startsAt);
    byEvent[e.id] = { next: start, last: ms(e.createdAt) };
    if (!window.DATA.isPastEvent(e, now)) bump(e.organizerId, 'next', start, Math.min);
    bump(e.organizerId, 'last', ms(e.createdAt), Math.max);
  });
  newsPosts.forEach((n) => bump(n.contributorId, 'last', ms(n.createdAt) || ms(n.date), Math.max));
  markers.forEach((m) => {
    if (m.type === 'contributor' && byOrg[m.id]) { m.nextEventAt = byOrg[m.id].next; m.lastActivityAt = byOrg[m.id].last; }
    else if (m.type === 'event' && byEvent[m.id]) { m.nextEventAt = byEvent[m.id].next; m.lastActivityAt = byEvent[m.id].last; }
  });
}

// The crown's reset lands on the person's own place at suburb zoom.
const HOME_ZOOM = 12.5;
const BARE_OPEN_WAIT = 320; // ms: longer than a double tap's gap, so the map's double-tap zoom opens nothing

// ── Home / Discover ──
// under: Explore is pulled in over this map (shell.tsx MapStage). The map stays mounted underneath as a backdrop, so its
// own levels close first: a Back press then belongs to Explore, never to a carousel nobody can see.
function HomePage({ under }: { under?: boolean } = {}) {
  const app = window.useApp();
  const { events, places, contributors, newsPosts, dismissBubble, trackImpression } = app;
  const popUps = window.PopUps.useLive();   // Contributors who are out right now ("Catch us here", migration 225)
  const [selected, setSelected] = useState(null);
  // The sheet reports how much of the map it covers; the map keeps the selected pin clear of it
  const mapApi = useRef(null);
  const [query, setQuery] = useState('');
  const [finderAt, setFinderAt] = useState<{ start: string; words: string } | null>(null);   // what the services finder is open at
  const [searchOpen, setSearchOpen] = useState(false);
  const [group, setGroup] = useState('');
  const [litId, setLitId] = useState(null);
  // Which entity types the current zoom is showing ('all' | 'places' |
  // 'none' — see map.tsx zoomBandFor). The map owns the
  // thresholds and only reports when the band actually changes, so this is
  // one state update per crossing, not one per zoom frame.
  const [zoomBand, setZoomBand] = useState('all');
  // Map v2 (#210): the pill (a group, Events or All: chosen inside the Explore panel), the listing whose full sheet is
  // open (a chosen card was tapped AGAIN; the first tap only chooses it and moves the map), whether the panel is
  // lowered to its title strip, and which pin was just tapped (so the panel brings that card into view; a card tap
  // never does, the panel stays exactly where it is).
  const X = window.MapV2Explore;
  const [sheet, setSheet] = useState(null);
  // Explore's pull-up (explore-near.tsx): 'rest', 'low' or 'up', and the listings its cards hold (the map then shows those pins only).
  const [exploreMode, setExploreMode] = useState('rest');
  const [shown, setShown] = useState<string[] | null>(null);
  const rootRef = useRef(null);
  // The map home's levels (founder, 2026-11-18). 0: the crown alone. 1: the search bar open, with its row of category
  // chips (searchOpen). 2: a pin tapped, its card and its neighbours in the pin carousel at the foot (peek). 3: the chosen
  // card tapped again, the carousel raised with that card's details below it (peek.raised). Each level is ONE history
  // entry (useBackGuard below), so the phone's Back, the browser's Back, the carousel's Back and a pull down all step
  // back one level, and each level keeps what it was entered with (the camera, the card) so Back puts it all back. The
  // crown, the carousel's Close and a tap on empty map go straight to level 0 and take every entry off at once.
  // peek: { ids (the cards, in order), index, camera + view (as level 2 was entered), raised, raisedAt ({ index, camera }
  // as level 3 was entered), from (the peek a listing was opened from inside a raised one, which Back returns to; `at` is the
  // camera then), near (it was opened over Explore's pull-up, which is there again once this closes), focusCard (a counter:
  // a pin chosen from the keyboard takes focus into the cards) }
  const [peek, setPeek] = useState(null);
  const peekRef = useRef(null);
  peekRef.current = peek;
  const press = useRef(null);       // where a press on the map began: a pan is not a tap on empty map
  const [restSignal, setRestSignal] = useState(0);   // a tap on empty map: Explore's pull-up goes back to its rest too
  const [stripSignal, setStripSignal] = useState(0); // close-search: the pull-up comes back, low
  const bareOpen = useRef(null);    // a tap on empty map with nothing open: the pull-up opens low once a double tap is ruled out
  useEffect(() => () => clearTimeout(bareOpen.current), []);
  const narrow = X.useNarrow();
  const clean = !!(app.nav && app.nav.params && app.nav.params.view === 'map');
  // One-hand mode (INNOV-02, Settings): its pad shows wherever the map's own zoom and locate buttons would (a lowered
  // panel or the clean map on a phone), never under a sheet, the pin carousel, Explore or Me.
  const oneHand = useOneHand();
  const padUp = oneHand.on && !under && !sheet && !peek && (clean || !narrow || exploreMode !== 'up');
  // the listings the quiet card reads (the same rows Explore builds), rebuilt only when the data changes
  const quietItems = useMemo(() => (window.ConnectPreviews ? window.ConnectPreviews.listingsFrom(app, 'all', '') : []),
    [app.events, app.places, app.contributors]);   // eslint-disable-line react-hooks/exhaustive-deps
  const XS = window.MapV2Strings.explore;
  /** The category chosen under the search is the pins the map shows. */
  const pinFilter = useMemo(() => (group ? (m) => X.groupOf(m) === group : null), [group, X]);
  /** A listing chosen in Explore's pull-up: its pin is the gold one. null: nothing is. */
  const chooseNear = useCallback((id: string | null) => { setSelected(id); setLitId(id); }, []);
  const q = query.trim();
  // The very search Explore uses (explore-lib, searchRows): a listing's name, kind, tags, place, owner and its own words about itself.
  const words = window.CCTags.useWords();
  const found = useMemo(() => {
    const L = window.ExploreLib;
    if (!L.wordsOf(q).length) return null;
    // every state of a listing: what its owner alone sees on the map can be found there too
    return new Set(L.searchRows(L.rowsOf(app as unknown as Sources, popUps, Date.now(), null, true), q).map((r) => r.key));
  }, [q, events, places, contributors, popUps, words]);   // eslint-disable-line react-hooks/exhaustive-deps
  const matches = (type: string) => (t: { id: string }) => !found || found.has(type + ':' + t.id);
  // Owner display name from the contributors already loaded. No new request. Blank when the owner isn't in that list.
  const ownerName = (id, fallback) => {
    const row = id && contributors.find((c) => c.id === id);
    return (row && row.name) || fallback || '';
  };
  // the public feeds have answered (or failed): until then nothing says that nothing was found
  const feedsLoaded = app.feedsSettled ? !!(app.feedsSettled.events && app.feedsSettled.places) : true;
  const now = Date.now();
  const markers = [
    // A finished event is history, not a place to turn up: it leaves the map
    // (it stays on its organiser's profile and dashboard, under "Past events").
    ...events.filter((e) => !window.DATA.isPastEvent(e, now)).filter(matches('event')).map((e) => ({ id: e.id, type: 'event', title: e.title, category: e.category, lat: e.lat, lng: e.lng, mapX: e.mapX, mapY: e.mapY, isLive: e.isLive, isBusy: e.isBusy, broadcast: e.broadcast, coverPhoto: e.coverPhoto, startsAt: e.startsAt, endsAt: e.endsAt, createdAt: e.createdAt, location: e.location, address: e.address, ownerId: e.organizerId || null, moment: e.moment || '', ownerName: ownerName(e.organizerId, e.organizerName) })),
    ...places.filter(matches('place')).map((p) => ({ id: p.id, type: 'place', title: p.name, category: p.category, volunteering: !!p.volunteeringEnabled, lat: p.lat, lng: p.lng, mapX: p.mapX, mapY: p.mapY, broadcast: p.broadcast, coverPhoto: p.coverPhoto, openHours: p.openHours, createdAt: p.createdAt, location: p.location, address: p.address, ownerId: p.organizerId || null, moment: p.moment || '', ownerName: ownerName(p.organizerId, p.organizerName) })),
    ...popUps.map((p) => { const c = contributors.find((x) => x.id === p.contributorId); return c ? window.CCPopUps.marker(c, p) : null; }).filter((m) => !!m && matches('contributor')(m)),
  ];
  // What decides which pin keeps its name label when two collide, and who heads a "+N" group:
  // an upcoming event first (soonest), then the most recent activity, then the name. Never popularity.
  decorateForV2(markers, events, newsPosts || [], now);

  const searchNone = !!found && feedsLoaded && markers.length === 0;
  // When the words name a service ("sound hire"), or somebody typed them into theirs, the note offers the people who offer it
  const searchOffers = window.CCServices.useOffers(searchNone ? q : '');
  const byId = new Map(markers.map((m) => [m.id, m]));
  const shownKeys = shown ? new Set(shown) : null;

  // ── the levels ──
  const camera = () => (mapApi.current && mapApi.current.camera ? mapApi.current.camera() : null);
  const putCamera = (c) => { if (c && mapApi.current && mapApi.current.setCamera) mapApi.current.setCamera(c); };
  const choose = (id) => {
    const m = byId.get(id);
    setSelected(m ? id : null); setLitId(null);
  };
  // The chosen pin comes to the middle of the screen (founder, 2026-12-16), or to the middle of what the panel leaves open when it
  // covers that: under the lowered cards always, and above a raised listing at its resting height. The height it covers is a token
  // (a calc(): parseFloat is NaN), measured through a probe, because the panel is still sliding in when this runs. On a wide screen
  // the panel stands beside the map's middle and covers no foot (map.tsx, nearPanel).
  const covered = (peekEl, token: string) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden;width:0;height:var(' + token + ')';
    peekEl.appendChild(probe);
    const px = probe.offsetHeight || 0;
    peekEl.removeChild(probe);
    return px;
  };
  const revealChosen = (id, minZoom?: number) => {
    const home = rootRef.current;
    if (!home || !mapApi.current || !mapApi.current.revealSelected) return;
    // Double rAF: the panel may still be mounting when openPeek runs from crown-only rest.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (!mapApi.current || !mapApi.current.revealSelected) return;
      const peekEl = home.querySelector && home.querySelector("[data-mv2='pinpeek']:not([hidden])");
      const raised = !!(peekRef.current && peekRef.current.raised);
      mapApi.current.revealSelected(peekEl && narrow ? covered(peekEl, raised ? '--pp-rest' : '--pp-peek') : 0, id, minZoom);
    }));
  };
  // What the pull-up can show under an id: a pin of this map, or a listing with no pin here (no spot, or a search hides it).
  const listingAt = (id) => {
    const pin = byId.get(id);
    if (pin) return pin;
    const found = [['contributor', contributors], ['event', events], ['place', places]].map(([type, list]) => ({ type, row: list.find((x) => x.id === id) })).find((x) => x.row);
    return found ? { id, type: found.type, title: found.row.title || found.row.name, category: found.row.category, lat: found.row.lat, lng: found.row.lng } : null;
  };
  // A listing opened from inside a raised one takes its place, and Back returns to that one, however far somebody goes
  // (founder, 2026-12-27: as Explore's sheets do). With no pin of its own, the pin that led there stays the chosen one.
  const openFrom = (id) => {
    const cur = peekRef.current;
    if (!cur || !listingAt(id) || cur.ids[cur.index] === id) return;
    setPeek({ ids: [id], index: 0, camera: cur.camera, view: cur.view, near: cur.near, raised: true, raisedAt: null, from: cur, at: camera(), focusCard: 0 });
    if (byId.get(id)) { choose(id); revealChosen(id); }
  };
  // Level 2, or 3 when raised: a pin's card among the cards of every pin around it, or its listing at once.
  // opts: raised; near (over Explore's pull-up); zoom (at least this close).
  const openPeek = (id, byKey: boolean, opts?: { raised?: boolean; near?: boolean; zoom?: number }) => {
    const m = byId.get(id);
    if (!m) return;
    const cur = peekRef.current;
    const { raised = !!(cur && cur.raised), near = false, zoom } = opts || {};       // a pin pressed beside an open listing opens as that one did
    setSheet(null); choose(id);
    const at = cur ? cur.ids.indexOf(id) : -1;
    // its card is up already: pressed again, its Moment opens, seen or not (founder, 2026-12-27). With no Moment it does what it did
    if (cur && at !== -1 && at === cur.index && m.moment) { window.MomentView.open(m.type, id); return; }
    if (cur && at !== -1) {
      setPeek(Object.assign({}, cur, { index: at, focusCard: byKey ? cur.focusCard + 1 : cur.focusCard }));
      revealChosen(id, zoom);
      return;
    }
    const api = mapApi.current;
    const pool = pinFilter ? markers.filter((x) => x.id === id || pinFilter(x)) : markers;
    const ids = X.peekOrder(m, pool, null, pool.length).map((x) => x.id);
    setPeek({
      ids, index: Math.max(0, ids.indexOf(id)), camera: cur ? cur.camera : camera(), view: (cur && cur.view) || (api && api.view ? api.view() : null),
      // opened straight away there are no cards to go back down to as they were: lowered, its pin is brought back into view
      raised, raisedAt: null, near: cur ? cur.near : near, focusCard: cur ? cur.focusCard + (byKey ? 1 : 0) : byKey ? 1 : 0,
    });
    revealChosen(id, zoom);
  };
  // Explore's location menu and a tile. The map may be unmounted when the
  // person chooses them, so each one is stored and applied once home is back.
  useEffect(() => {
    const fly = (city) => {
      const api = mapApi.current;
      if (!city || !Number.isFinite(city.lat) || !Number.isFinite(city.lng) || !api || !api.survey) return false;
      api.survey(city.lat, city.lng, 11, { lift: false });
      return true;
    };
    const openStored = (id) => {
      if (!id || !byId.get(id)) return false;
      openPeek(id, false);
      return true;
    };
    const takeArea = () => {
      let city = null;
      try { city = JSON.parse(sessionStorage.getItem('cc_area_pending') || 'null'); } catch (e) { city = null; }
      if (!city || !fly(city)) return;
      try { sessionStorage.removeItem('cc_area_pending'); } catch (e) { /* private mode */ }
    };
    const takePick = (id: string) => {
      const itemId = id || '';
      let stored = itemId;
      if (!stored) { try { stored = sessionStorage.getItem('cc_explore_pick') || ''; } catch (e) { stored = ''; } }
      if (!stored || !openStored(stored)) return;
      try { sessionStorage.removeItem('cc_explore_pick'); } catch (e) { /* private mode */ }
    };
    const onArea = (e) => { if (fly(e.detail)) { try { sessionStorage.removeItem('cc_area_pending'); } catch (err) { /* private mode */ } } };
    const onPick = (e) => takePick(e.detail && e.detail.id);
    takeArea();
    takePick('');
    window.addEventListener('cc-set-area', onArea);
    window.addEventListener('cc-explore-pick', onPick);
    return () => {
      window.removeEventListener('cc-set-area', onArea);
      window.removeEventListener('cc-explore-pick', onPick);
    };
  });
  const peekTo = (i) => {
    const cur = peekRef.current;
    if (!cur || !cur.ids[i]) return;
    const nextId = cur.ids[i];
    setPeek(Object.assign({}, cur, { index: i }));
    choose(nextId);
    revealChosen(nextId);
  };
  // Level 3: the chosen card tapped again (or the carousel pulled up).
  const raisePeek = () => {
    const cur = peekRef.current;
    if (!cur || cur.raised) return;
    setPeek(Object.assign({}, cur, { raised: true, raisedAt: { index: cur.index, camera: camera() } }));
    revealChosen(cur.ids[cur.index]);
  };
  // Back from level 3: the cards again, on the card and the map the details were opened from; from a listing opened inside another,
  // that one again.
  const lowerPeek = () => {
    const cur = peekRef.current;
    if (!cur || !cur.raised) return;
    if (cur.from) {
      const before = cur.from.ids[cur.from.index];
      setPeek(cur.from);
      if (byId.get(before)) choose(before);
      putCamera(cur.at);
      return;
    }
    const at = cur.raisedAt || { index: cur.index, camera: null };
    setPeek(Object.assign({}, cur, { raised: false, raisedAt: null, index: at.index }));
    choose(cur.ids[at.index]);
    if (at.camera) putCamera(at.camera); else revealChosen(cur.ids[at.index]);
  };
  // Back from level 2: the carousel closes, nothing is chosen, and the map goes back to where the pin was tapped.
  const closePeek = () => {
    const cur = peekRef.current;
    if (!cur) return;
    // Close goes home: clear the drawer and any search chips under it (Back still steps one level).
    setPeek(null); setSelected(null); setLitId(null); setSearchOpen(false);
    putCamera(cur.camera);
  };
  const peekBack = () => { const cur = peekRef.current; if (cur && cur.raised) lowerPeek(); else closePeek(); };
  // Level 0 from anywhere: empty-map tap. Filter chip stays. Crown with a filter on clears via resetHome.
  const resetLevels = () => { setPeek(null); setSearchOpen(false); setSelected(null); setLitId(null); setSheet(null); };
  // Handle / crown tap: step down one level (raised → cards → closed). Founder option B, 2026-11-22.
  const stepLevels = () => {
    if (peekRef.current) { peekBack(); return; }
    if (searchOpen) { closeSearch(); return; }
    resetLevels();
  };
  // X / Back from search: close completely and bring back Explore's pull-up, low (founder, 2026-11-22).
  const closeSearch = () => {
    setSearchOpen(false);
    setQuery('');
    setStripSignal((n) => n + 1);
  };
  useBackGuard(searchOpen, closeSearch);
  useEffect(() => { if (under) resetLevels(); }, [under]); // eslint-disable-line react-hooks/exhaustive-deps
  // One history entry per level: raised Back/Escape steps down; cards-only Back closes (handle tap still uses peekBack).
  useBackGuard(!!peek, closePeek);
  useBackGuard(!!(peek && peek.raised), lowerPeek);
  let within = 0;                   // how many listings deep inside the first one
  for (let p = peek && peek.from; p; p = p.from) within += 1;
  const peekItems = peek ? peek.ids.map(listingAt).filter(Boolean) : [];
  // Words typed into the search can take every card's listing off the map: the carousel then has nothing to show, so it
  // steps back as Back would.
  const peekEmpty = !!peek && peekItems.length === 0;
  useEffect(() => { if (peekEmpty) closePeek(); }, [peekEmpty]);
  // When the carousel closes with focus inside it, focus goes back to the pin it was opened for (else the Search button).
  const peekReturn = (id) => {
    const home = rootRef.current;
    if (!home) return;
    const pins = id ? Array.prototype.slice.call(home.querySelectorAll('.maplibregl-marker[data-cc-id]')) : [];
    const pin = pins.find((el) => el.getAttribute('data-cc-id') === String(id));
    const target = pin || home.querySelector("[data-mv2='home-find']");
    if (target && target.focus) target.focus({ preventScroll: true });
  };

  // The clean map's half sheet. A Contributor who is not out right now (reached by an owner line) has no pin: the listing that
  // led there stays the chosen one.
  const openSheet = (id, t) => {
    if (t !== 'contributor' || byId.get(id)) setSelected(id);
    setSheet({ id, type: t }); if (t === 'event') trackImpression(id);
  };
  const closeSheet = () => setSheet(null);
  // The filter chip: the category that is on, in its colour, and a clear button.
  const chip = group ? { label: (XS.groups && XS.groups[group]) || group, colour: 'var(--grp-' + group + ')' } : null;
  const clearFilter = () => { setGroup(''); setLitId(null); };
  // The crown with a filter on: everything clears, and the map goes back to the person's own place (or the first framing).
  const resetHome = () => {
    setGroup(''); setQuery(''); setSearchOpen(false); setSelected(null); setLitId(null); setSheet(null); setPeek(null);
    const api = mapApi.current;
    if (!api) return;
    const v = api.view ? api.view() : null;
    if (v && v.user && api.survey) api.survey(v.user.lat, v.user.lng, HOME_ZOOM);
    else if (api.restore) api.restore();
  };
  const searchRef = useRef(null);
  const filtersRef = useRef(null);
  const [filterEdges, setFilterEdges] = useState({ l: false, r: false });
  const showSearch = !narrow || searchOpen || !!query;
  const measureFilters = () => {
    const el = filtersRef.current;
    if (!el) { setFilterEdges({ l: false, r: false }); return; }
    const l = el.scrollLeft > 4;
    const r = el.scrollLeft + el.clientWidth < el.scrollWidth - 4;
    setFilterEdges((p) => (p.l === l && p.r === r ? p : { l: l, r: r }));
  };
  useEffect(() => {
    const min = () => { setPeek(null); setSheet(null); setSearchOpen(false); setSelected(null); setLitId(null); };
    window.addEventListener('cc-rail-map', min);
    return () => window.removeEventListener('cc-rail-map', min);
  }, []);
  // Province scale (founder, 2026-11-25): when the person zooms in from the country view to where events are drawn,
  // Explore's pull-up comes up low. Only the person's own zoom counts (not the app flying somewhere).
  // Zooming further in leaves it up; a tap on empty map folds it as ever.
  const bandRef = useRef(zoomBand);
  const onZoomBand = (band, byPerson) => {
    const was = bandRef.current;
    bandRef.current = band;
    setZoomBand(band);
    // 'places' is province scale (map.tsx zoomBandFor): a pinch or a wheel from the country view passes through it
    if (!byPerson || was !== 'none' || band !== 'places') return;
    if (peekRef.current || searchOpen || group || exploreMode !== 'rest') return;
    setStripSignal((n) => n + 1);
  };
  // The phone's top-left crown (founder, 2026-11-25): home and reset, every filter, search and carousel cleared.
  const resetHomeRef = useRef(resetHome);
  resetHomeRef.current = resetHome;
  useEffect(() => {
    const home = () => resetHomeRef.current();
    window.addEventListener('cc-crown-home', home);
    return () => window.removeEventListener('cc-crown-home', home);
  }, []);
  useEffect(() => {
    if (!searchOpen) { setFilterEdges({ l: false, r: false }); return undefined; }
    measureFilters();
    const t = setTimeout(measureFilters, 80);
    return () => clearTimeout(t);
  }, [searchOpen, group]);
  const nudgeFilters = (dir: number) => {
    const el = filtersRef.current;
    if (el) el.scrollBy({ left: dir * Math.max(120, el.clientWidth * 0.7), behavior: 'smooth' });
  };
  const onFind = () => {
    if (searchOpen) { closeSearch(); return; }
    setSearchOpen(true);
    requestAnimationFrame(() => { if (searchRef.current) searchRef.current.focus(); });
  };
  return React.createElement('div', { ref: rootRef, className: 'flex-1 relative overflow-hidden', style: { height: '100%' }, 'data-screen': under ? undefined : 'discover', 'data-mv2': 'home', 'data-clean': clean ? '' : undefined, 'data-narrow': narrow ? '' : undefined, 'data-crown': clean ? undefined : '', 'data-explore-min': (!clean && exploreMode !== 'up') ? '' : undefined, 'data-one-hand': padUp ? oneHand.hand : undefined, 'data-near': exploreMode === 'up' || peek ? '' : undefined },
    // QA 2026-11-25 (CCQA-0004): the first Tab stop skips the map. It lands on the list in the Explore panel when there is
    // one, else on the nav, else opens Explore, the list of everything; the map is never the only way in.
    React.createElement('a', {
      href: '#', 'data-cc': 'skip-map',
      className: 'sr-only focus:not-sr-only focus:absolute focus:z-[80] focus:top-3 focus:left-3 focus:px-3 focus:py-2 focus:rounded-xl focus:bg-card focus:text-foreground focus:text-sm focus:font-semibold focus:shadow-lg',
      onClick: (e: React.MouseEvent<HTMLAnchorElement>) => {
        e.preventDefault();
        const root = rootRef.current;
        const focusable = 'button:not([disabled]), a[href], input, [tabindex="0"]';
        const inPanel = root && root.querySelector("[data-mv2='explore']");
        const target = (inPanel && inPanel.querySelector(focusable)) || document.querySelector("[data-mv2='nav-toggle'] " + focusable.split(', ').join(", [data-mv2='nav-toggle'] "));
        if (target) target.focus();
        else if (app && app.go) app.go('explore');
      },
    }, (window.MapV2Strings && window.MapV2Strings.pin && window.MapV2Strings.pin.skipMap) || ''),
    // A tap on empty map (not a pan, not a map control) goes back to level 0 from any level.
    React.createElement('div', {
      className: 'absolute inset-0',
      onPointerDownCapture: (e: React.PointerEvent<HTMLDivElement>) => { press.current = { x: e.clientX, y: e.clientY }; },
      onClick: (e: React.MouseEvent<HTMLDivElement>) => {
        const p = press.current;
        press.current = null;
        if (p && Math.hypot(e.clientX - p.x, e.clientY - p.y) > 8) return;
        if (e.target && (e.target as HTMLElement).closest && (e.target as HTMLElement).closest('.maplibregl-ctrl, .maplibregl-marker')) return;
        // The second click of a double tap is the map's zoom: it neither folds nor opens anything.
        if (e.detail > 1) { clearTimeout(bareOpen.current); return; }
        // With nothing open (the crown alone), a tap on empty map opens Explore's pull-up at its low height, at
        // any time after the tap that folded everything (founder, 2026-12-23: "2nd untimed map tap opens the explore
        // pull-up"). It waits a double tap's length, so a double tap zooms and opens nothing.
        if (!clean && !under && !peekRef.current && !searchOpen && !selected && !sheet && exploreMode === 'rest') {
          clearTimeout(bareOpen.current);
          bareOpen.current = setTimeout(() => setStripSignal((n) => n + 1), BARE_OPEN_WAIT);
          return;
        }
        // a listing opened over Explore's pull-up closes back to it
        if (peekRef.current && peekRef.current.near) { closePeek(); return; }
        resetLevels();
        setRestSignal((n) => n + 1);
      },
    },
      React.createElement(window.StylizedMap, {
        markers: shownKeys ? markers.filter((m) => shownKeys.has(m.type + ':' + m.id)) : markers, filterCategory: pinFilter, selectedId: selected, litId: litId, apiRef: mapApi, few: !!shownKeys,
        // A pin opens its cards at the foot (founder, 2026-11-18). While Explore's pull-up is up its pins are its own cards, so there a
        // pin opens that listing at once. The clean map (the nav's Map) opens the half sheet.
        onSelect: (id, t) => {
          if (clean) { openSheet(id, t); return; }
          const a = document.activeElement;
          const byKey = !!(a && a.closest && a.closest('.maplibregl-marker') && a.matches && (() => { try { return a.matches(':focus-visible'); } catch { return false; } })());
          openPeek(id, byKey, exploreMode === 'up' ? { raised: true, near: true } : undefined);
        },
        onDismissBubble: dismissBubble,
        onZoomBandChange: onZoomBand,
      })),

    // top: search bar stays its own width; category chips float below and scroll under/past the Find button
    // (founder, 2026-11-22). On a phone the bar folds into Find until tapped. X closes search and brings the pull-up, low.
    React.createElement('div', { 'data-mv2': 'home-top', 'data-search': searchOpen ? '' : undefined },
      React.createElement('div', { 'data-mv2': 'home-bar', 'data-search': showSearch ? '' : undefined },
        showSearch && React.createElement('div', { 'data-mv2': 'home-search', onClick: () => setSearchOpen(true) },
          React.createElement(Icon, { name: 'Search', size: 18 }),
          React.createElement('input', {
            ref: searchRef, value: query, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQuery(e.target.value), onFocus: () => setSearchOpen(true),
            // no aria-expanded here: a text box may not carry it (axe aria-allowed-attr); the Find button beside it
            // says whether search is open
            placeholder: XS.search, 'aria-label': XS.search,
          }),
          query && React.createElement('button', { type: 'button', 'data-mv2': 'home-clear', 'aria-label': XS.clearSearch, onClick: (e: React.MouseEvent<HTMLButtonElement>) => { e.stopPropagation(); setQuery(''); } }, React.createElement(Icon, { name: 'X', size: 16 }))),
        chip && !(narrow && searchOpen) && React.createElement('div', { 'data-mv2': 'filter-chip', role: 'status', style: { '--chip': chip.colour } },
          React.createElement('span', { 'data-mv2': 'filter-dot', 'aria-hidden': 'true' }),
          React.createElement('span', { 'data-mv2': 'filter-chip-label', title: XS.filterChip(chip.label) }, chip.label),
          React.createElement('button', { type: 'button', 'data-mv2': 'filter-chip-x', 'aria-label': XS.clearFilter(chip.label), onClick: clearFilter },
            React.createElement(Icon, { name: 'X', size: 14 }))),
        React.createElement('button', {
          type: 'button', 'data-mv2': 'home-find', onClick: onFind,
          'aria-label': searchOpen ? XS.closeSearch : XS.searchButton,
          'aria-expanded': searchOpen ? 'true' : 'false',
        }, React.createElement(Icon, { name: searchOpen ? 'X' : 'Search', size: 20 }))),
      searchOpen && React.createElement('div', {
        'data-mv2': 'home-filters-wrap',
        'data-fade-left': filterEdges.l ? '' : undefined,
        'data-fade-right': filterEdges.r ? '' : undefined,
      },
        filterEdges.l ? React.createElement('button', {
          type: 'button', 'data-mv2': 'home-filters-arrow', 'data-dir': 'prev',
          'aria-label': (XS.panel && XS.panel.scrollLeft) || '',
          onClick: () => nudgeFilters(-1),
        }, React.createElement(Icon, { name: 'ChevronLeft', size: 16 })) : null,
        React.createElement('div', {
          ref: filtersRef, 'data-mv2': 'home-filters', role: 'radiogroup', 'aria-label': XS.chipsLabel,
          onScroll: measureFilters,
        },
          // the one category list, (MapV2Explore.GroupChips)
          X.GroupChips({ value: group, onPick: setGroup, hook: 'filter-row', radio: true })),
        filterEdges.r ? React.createElement('button', {
          type: 'button', 'data-mv2': 'home-filters-arrow', 'data-dir': 'next',
          'aria-label': (XS.panel && XS.panel.scrollRight) || '',
          onClick: () => nudgeFilters(1),
        }, React.createElement(Icon, { name: 'ChevronRight', size: 16 })) : null),
      // A search that finds nothing says so, with a way out and a pointer to listing it (QA review, 2026-12-22).
      searchNone && React.createElement('div', { 'data-mv2': 'search-none', role: 'status', 'aria-live': 'polite' },
        React.createElement('p', null, XS.searchNone(query.trim())),
        React.createElement('p', null, XS.searchNoneHint),
        React.createElement('div', { 'data-mv2': 'search-none-acts' },
          React.createElement('button', { type: 'button', 'data-mv2': 'search-none-act', onClick: () => setQuery('') }, XS.clearSearch),
          searchOffers ? React.createElement('button', { type: 'button', 'data-mv2': 'search-none-act', 'data-primary': '', onClick: () => setFinderAt(searchOffers) }, XS.searchOffers) : null,
          // List a service: "Offer services" lives in Me (migration 222); a guest signs in first
          React.createElement('button', { type: 'button', 'data-mv2': 'search-none-act', 'data-primary': searchOffers ? undefined : '', onClick: () => app.go('profile') }, XS.searchList)))),
    finderAt && window.CCServices && React.createElement(window.CCServices.Finder, {
      start: finderAt.start, words: finderAt.words, onClose: () => setFinderAt(null),
      near: (() => { const v = mapApi.current && mapApi.current.view ? mapApi.current.view() : null; return v ? (v.user || v.centre) : null; })(),
    }),

    // zoom-gate hint + the MapTiler logo, kept above the Explore row (MapTiler's Free plan needs the logo bottom-left)
    React.createElement('div', { 'data-mv2': 'home-corner' },
      zoomBand !== 'all' && !group && React.createElement('div', { 'data-mv2': 'zoom-hint', 'data-zoom-hint': zoomBand },
        React.createElement(Icon, { name: 'ZoomIn', size: 16 }),
        React.createElement('span', null,
          zoomBand === 'none' ? 'Zoom in to see events and places'
            : 'Zoom in to see places')),
      window.MapTilerLogo && React.createElement(window.MapTilerLogo)),

    React.createElement(window.MapV2Online.Globe, { onOpenProfile: (id) => app.go('profile', { id }) }),
    // the quiet card, top right under Search (INNOV-03/04; founder 2026-11-28): the weekly card or "starting soon"
    !under && window.ConnectQuiet && React.createElement(window.ConnectQuiet.MapCard, {
      items: quietItems, view: () => (mapApi.current ? mapApi.current.view() : null),
      busy: !!sheet || !!peek || searchOpen || exploreMode === 'up', go: (page) => app.go(page),
    }),
    padUp && window.MapOneHand && React.createElement(window.MapOneHand.Pad, { hand: oneHand.hand, view: () => (mapApi.current ? mapApi.current.view() : null) }),

    // ONE bottom area: Explore's pull-up, or the cards of the pin that was tapped, never both.
    // covered by Explore or Me (under): the pull-up and its nav are not drawn at all, so there is one nav on screen
    !clean && !under && React.createElement(window.ExploreNear.Panel, {
      hidden: !!sheet, markers: markers, apiRef: mapApi, peek: !!peek, level: searchOpen || peek ? 1 : 0, onLevelReset: stepLevels,
      restSignal, stripSignal, onOpen: (id, t, zoom) => openPeek(id, false, { raised: true, near: true, zoom }), onMode: setExploreMode, onShown: setShown, onSelect: chooseNear,
      onGo: (page, params) => app.go(page, params || {}),
    }),
    // Levels 2 and 3: the cards of a pin, and once raised its listing, drawn as Explore draws them (explore-pin.tsx).
    peek && !clean && !under && React.createElement(window.ExplorePin.Peek, {
      items: peekItems, index: Math.max(0, peekItems.findIndex((m) => m.id === peek.ids[peek.index])), raised: peek.raised,
      hidden: !!sheet, focusCard: peek.focusCard, stacked: !!peek.from, view: peek.view,
      onIndex: (i) => { if (peekItems[i]) peekTo(peek.ids.indexOf(peekItems[i].id)); },
      onRaise: raisePeek, onBack: peekBack, onClose: closePeek, returnFocus: peekReturn, onPick: openFrom,
    }),
    React.createElement(window.ExploreKit.Levels, { n: within, back: lowerPeek }),
    // the clean map (the nav's Map) has no panel: there a pin opens the half sheet
    sheet && React.createElement(window.MapV2Sheet, {
      id: sheet.id, type: sheet.type,
      onClose: closeSheet, onOccupy: (pad) => { if (mapApi.current) mapApi.current.focusSelected(pad); },
      nearby: markers,
      onPick: openSheet,
    }));

}

window.HomePage = HomePage;
export { HomePage };
