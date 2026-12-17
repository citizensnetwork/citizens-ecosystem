// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the kind switch inside the pulled-up Explore panel
//  ------------------------------------------------------------------
//  All / Events / Places / Contributors, a quiet round Filter button beside it, and the vertical lists the switch shows
//  (nested lists inside the panel, never carousels). Contributors are a profile state, never a map pin: their list is
//  nearest first, and the first tap on one lights only THEIR places and events on the map (the home screen's `contrib` focus),
//  the second tap opens their profile.
//
//  ORDER. A Contributor is measured from the profile's own physical position, or, when it has none, from its nearest place.
//  One with no position at all (online, no fixed place) comes after those that have one, A to Z. When we do not know where the
//  person (or the map) is, every row is A to Z and the line under the switch says so. Never by popularity or followers.
//  LISTED. A Contributor is listed with no places and no events, and with only past events: they stay findable.
//
//  Pure helpers (ownerIndex, contributorRows) are unit-tested in mapV2Switch.test.tsx. Text: MapV2Strings.explore.sw and .filter.
//  Styles: assets/map-v2.css, "Explore kind switch".
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;

  const KINDS = ['all', 'events', 'places', 'contributors'];
  const isNum = (n) => typeof n === 'number' && Number.isFinite(n);
  const SW = () => window.MapV2Strings.explore.sw;
  const FL = () => window.MapV2Strings.explore.filter;
  const EMPTY = Object.freeze({ places: 0, placeIds: [], placePts: [], upcoming: 0, upcomingIds: [], upcomingPts: [], past: 0 });

  /**
   * What each Contributor owns, by id: places (all, and those with a position), upcoming events (likewise) and past events.
   * `isPast(event, now)` decides past; the pins of a Contributor are placeIds + upcomingIds.
   */
  function ownerIndex(events, places, now, isPast) {
    const by = new Map();
    const slot = (id) => {
      if (!id) return null;
      let s = by.get(id);
      if (!s) { s = { places: 0, placeIds: [], placePts: [], upcoming: 0, upcomingIds: [], upcomingPts: [], past: 0 }; by.set(id, s); }
      return s;
    };
    (places || []).forEach((p) => {
      const s = p && slot(p.organizerId);
      if (!s) return;
      s.places++;
      if (isNum(p.lat) && isNum(p.lng)) { s.placeIds.push(p.id); s.placePts.push({ lat: p.lat, lng: p.lng }); }
    });
    (events || []).forEach((e) => {
      const s = e && slot(e.organizerId);
      if (!s) return;
      if (isPast(e, now)) { s.past++; return; }
      s.upcoming++;
      if (isNum(e.lat) && isNum(e.lng)) { s.upcomingIds.push(e.id); s.upcomingPts.push({ lat: e.lat, lng: e.lng }); }
    });
    return by;
  }

  /**
   * The Contributors list. Returns { rows: [{ c, o, meters, pins }], measured } where `measured` says whether the order is by
   * distance (an origin and at least one position) or A to Z. `near` is MapV2Nearby (metersBetween).
   */
  function contributorRows(contributors, owners, origin, near) {
    const hasOrigin = !!(origin && isNum(origin.lat) && isNum(origin.lng) && near && near.metersBetween);
    const rows = (Array.isArray(contributors) ? contributors : [])
      .filter((c) => c && c.id && c.name)
      .map((c) => {
        const o = owners.get(c.id) || EMPTY;
        let meters = NaN;
        if (hasOrigin) {
          const pts = isNum(c.lat) && isNum(c.lng) && !c.noFixedLocation ? [{ lat: c.lat, lng: c.lng }] : o.placePts;
          pts.forEach((p) => { const d = near.metersBetween(origin, p); if (Number.isFinite(d) && !(d >= meters)) meters = d; });
        }
        return { c, o, meters, pins: o.placeIds.concat(o.upcomingIds) };
      });
    rows.sort((a, b) => {
      const da = Number.isFinite(a.meters) ? a.meters : Infinity;
      const db = Number.isFinite(b.meters) ? b.meters : Infinity;
      if (da !== db) return da - db;
      return String(a.c.name).localeCompare(String(b.c.name));
    });
    return { rows, measured: rows.some((r) => Number.isFinite(r.meters)) };
  }

  // ── pieces ────────────────────────────────────────────────────────

  /** props: value, onChange(kind), counts ({ events, places, contributors }): a tab with nothing in it still shows (the list says so). */
  function KindSwitch(props) {
    const words = SW();
    const refs = React.useRef({});
    const onKey = (e) => {
      const i = KINDS.indexOf(props.value);
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % KINDS.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + KINDS.length) % KINDS.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = KINDS.length - 1;
      if (n < 0) return;
      e.preventDefault();
      props.onChange(KINDS[n]);
      if (refs.current[KINDS[n]]) refs.current[KINDS[n]].focus();
    };
    return h('div', { 'data-mv2': 'xswitch', role: 'tablist', 'aria-label': words.label, onKeyDown: onKey },
      KINDS.map((k) => h('button', {
        key: k, type: 'button', role: 'tab', 'data-mv2': 'xswitch-tab', 'data-kind': k, id: 'xswitch-' + k,
        'aria-selected': props.value === k ? 'true' : 'false', tabIndex: props.value === k ? 0 : -1,
        ref: (el) => { refs.current[k] = el; }, onClick: () => props.onChange(k),
      }, words[k])));
  }

  /**
   * A thin gold ring round an avatar while its Contributor has a note (Moment) that is still live. Quiet by design (the attention
   * test, tracker Q4): the same ring all day, no "unseen" state, no count, no timer, no animation. `on` false returns the child as it is.
   */
  function Ring(props) {
    if (!props.on) return props.children;
    return h('span', { 'data-mv2': 'moment-ring' }, props.children, h('span', { 'data-mv2': 'sr' }, window.MapV2Strings.sheet.cp.momentRing));
  }

  /** The quiet round button at the right of the panel's bar; open = the X that closes the category choice; on = a category is chosen. */
  function FilterButton(props) {
    const Icon = window.Icon;
    const words = FL();
    return h('button', {
      type: 'button', 'data-mv2': 'xfilter-btn', 'data-open': props.open ? '' : undefined, 'data-on': props.on ? '' : undefined,
      'aria-expanded': props.open ? 'true' : 'false', 'aria-label': props.open ? words.close : words.open,
      onClick: props.onClick,
    }, Icon ? h(Icon, { name: props.open ? 'X' : 'SlidersHorizontal', size: 18 }) : null);
  }

  /**
   * The category choice that takes the switch's place: All categories, then the formal category groups, in one sideways row.
   * The groups are the SAME list the map's search bar offers (MapV2Explore.GroupChips: one source, so the two never differ).
   * Choosing one narrows only this panel's lists and cards. props: value (group id or ''), onPick(id | ''), rowRef.
   */
  function FilterRow(props) {
    const Icon = window.Icon;
    const words = FL();
    const X = window.MapV2Explore;
    return h('div', { 'data-mv2': 'xfilter-row', ref: props.rowRef, role: 'group', 'aria-label': words.title },
      h('button', {
        type: 'button', 'data-mv2': 'xfilter-chip', 'data-group': 'all', 'aria-pressed': props.value ? 'false' : 'true',
        onClick: () => props.onPick(''),
      }, Icon ? h(Icon, { name: 'LayoutGrid', size: 16 }) : null, h('span', null, words.all)),
      X.GroupChips({ value: props.value, onPick: props.onPick, hook: 'xfilter-chip' }));
  }

  /** One event or place in a vertical list. props: m (marker), rec (full record), meters, words (distance), selected, cue, onOpen(id, type). */
  function ListRow(props) {
    const Icon = window.Icon;
    const near = window.MapV2Nearby;
    const m = props.m;
    const cat = window.DATA && window.DATA.getItemCategory ? window.DATA.getItemCategory(m) : null;
    const rec = props.rec || {};
    const dist = Number.isFinite(props.meters) && near ? near.distanceText(props.meters, props.words) : '';
    return h('li', { 'data-mv2': 'xlrow-item' },
      h('button', {
        type: 'button', 'data-mv2': 'xlrow', 'data-explore-id': m.id, 'data-selected': props.selected ? '' : undefined,
        'aria-current': props.selected ? 'true' : undefined, onClick: () => props.onOpen(m.id, m.type),
      },
      h('span', { 'data-mv2': 'xlrow-media', 'aria-hidden': 'true' },
        rec.coverPhoto ? h('img', { src: window.UI.safeUrl(rec.coverPhoto), alt: '', loading: 'lazy', decoding: 'async' })
          : (Icon ? h(Icon, { name: (cat && cat.icon) || 'MapPin', size: 20 }) : null)),
      h('span', { 'data-mv2': 'xlrow-body' },
        h('b', null, m.title),
        h('small', null, [cat ? cat.name : '', dist].filter(Boolean).join(' · '))),
      props.selected && props.cue ? h('span', { 'data-mv2': 'xlrow-cue' }, props.cue) : (Icon ? h(Icon, { name: 'ChevronRight', size: 16, 'aria-hidden': true }) : null)));
  }

  /** One Contributor in the list. props: row ({ c, o, meters, pins }), words (distance), expanded, onTap(id). */
  function ContributorRow(props) {
    const Icon = window.Icon;
    const near = window.MapV2Nearby;
    const sw = SW();
    const { c, o } = props.row;
    const cat = window.DATA.getItemCategory({ type: 'contributor', category: c.category });
    const kind = window.MapV2Strings.pin.kind[c.kind] || '';
    const facts = [o.places ? sw.placesN(o.places) : '', o.upcoming ? sw.upcomingN(o.upcoming) : '', o.past ? sw.pastN(o.past) : ''].filter(Boolean);
    const bucket = window.MapV2 ? window.MapV2.countBucket(c.followerCount) : '';
    const dist = Number.isFinite(props.row.meters) && near ? near.distanceText(props.row.meters, props.words) : (c.noFixedLocation ? sw.online : '');
    return h('li', { 'data-mv2': 'xcrow-item' },
      h('button', {
        type: 'button', 'data-mv2': 'xcrow', 'data-explore-id': c.id, 'data-expanded': props.expanded ? '' : undefined,
        'aria-current': props.expanded ? 'true' : undefined,
        'aria-label': props.expanded ? sw.chosen(c.name) : undefined,
        onClick: () => props.onTap(c.id),
      },
      h(Ring, { on: c.hasMoment === true },
        h(window.UI.Avatar, { src: c.profilePhoto, name: c.name, size: 48, rounded: 'xl', fit: window.UI.logoFit(c.kind) })),
      h('span', { 'data-mv2': 'xcrow-body' },
        h('b', null, c.name),
        h('small', null, [kind, cat ? cat.name : ''].filter(Boolean).join(' · ')),
        h('small', { 'data-mv2': 'xcrow-facts' }, facts.length ? facts.join(' · ') : sw.nothingYet),
        bucket ? h('small', { 'data-mv2': 'followers' }, window.MapV2Strings.sheet.followers(bucket)) : null,
        props.expanded
          ? h('span', { 'data-mv2': 'xcrow-cue' }, props.row.pins.length ? sw.lit : sw.notOnMap, ' ', sw.tapAgain)
          : null),
      dist ? h('span', { 'data-mv2': 'xcrow-dist' }, dist) : null,
      Icon && !props.expanded ? h(Icon, { name: 'ChevronRight', size: 16, 'aria-hidden': true }) : null));
  }

  window.MapV2Switch = { KINDS, ownerIndex, contributorRows, Ring, KindSwitch, FilterButton, FilterRow, ListRow, ContributorRow };
})();
