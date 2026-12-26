// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a listing in the map's pull-up: one design for a Contributor, a place and an event (founder, 2026-12-23)
//  ------------------------------------------------------------------
//  The panel itself (its bar, its two heights and the finger that moves it) is MapV2Explore.PinCarousel; this file draws what is
//  in it. The top is the portal's own hero, condensed (PageHero, size 'pull'), and the order never changes:
//
//    1. plate, name, one line, who runs it (or "Here now until"), and four buttons (ListingActions)
//    2. the words, two lines; then the facts a person needs first: when and where, or open hours and address, or what is next.
//       An event's Updates follow "What to bring" and open in place (EventUpdates.Strip and Feed; founder, 2026-12-24)
//    3. the rows this listing's Contributor chose to show (the portal's Preferences, migration 225): gallery, events, posts,
//       and at most two social accounts. A row with nothing in it is not drawn
//    4. Report and "See full page"; then "Connecting the Kingdom" and Near and now
//
//  What needs more room lives on the full page: the long description, co-hosts, who is going, visitors' posts, the round links.
//  A photo opens full screen (MapV2Gallery.Viewer), a post opens the news reader, a social item opens on its platform.
//
//  DATA. The listing, the events and the posts come from the store; the Contributor's photos, accounts and choices from their one
//  detail fetch, shared with the map sheet (MapV2Sheet.useDetail). Rows that wait for that answer appear with it, so nothing shows
//  and leaves again. Text: MapV2Strings.sheet and sheet.pull. Styles: assets/map-v2.css, 4t.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef, useMemo } = React;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const S = () => window.MapV2Strings.sheet;
const T = () => window.MapV2Time;
const BRING_CAP = 3;    // things to bring named in the pull-up's one line: the full page lists them all
const ROW_CAP = 8;      // events and posts in one sideways row: the full page has them all

// ── the colour behind it ──────────────────────────────────────────

// The colour runs from the pull-up's top to the "Connecting the Kingdom" rule (founder, 2026-12-23). The rule's place changes as
// the parts load, so the height is measured again whenever the pull-up changes size; with no rule the CSS keeps the whole of it.
function splashHeight(el) {
  const sheet = el && el.parentElement;
  const rule = sheet && sheet.querySelector("[data-mv2='slogan-rule']");
  if (!rule) return null;
  const top = sheet.getBoundingClientRect().top;
  const r = rule.getBoundingClientRect();
  const hgt = Math.round(r.top + r.height / 2 - top);
  return hgt > 0 ? hgt : null;
}

/**
 * Splashes of colour behind a listing (founder, 2026-12-23: "more colourful … image-accented splashes"): its own photo, blurred,
 * under a veil of the theme's base so the words stay easy to read in light and dark; with no photo, or one that fails, its
 * category's colour. The photo itself fades out behind the name. Purely decorative, and its pixels are never read (another
 * site's photo could refuse that); the browser only paints it.
 */
function Splash({ src, group }: { src: any; group: any }) {
  const [bad, setBad] = useState(false);
  const ref = useRef(null);
  useEffect(() => setBad(false), [src]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const fit = () => {
      const hgt = splashHeight(el);
      if (hgt == null) { el.style.removeProperty('bottom'); el.style.removeProperty('height'); return; }
      el.style.bottom = 'auto';
      el.style.height = hgt + 'px';
    };
    fit();
    if (typeof ResizeObserver !== 'function' || !el.parentElement) return undefined;
    const ro = new ResizeObserver(fit);
    ro.observe(el.parentElement);
    return () => ro.disconnect();
  }, []);
  const url = window.UI.safeUrl(src);
  const photo = !!url && !bad;
  // The colour carries on into the panel's top bar (founder, 2026-12-23: "fade into the top bar slightly"). The bar is outside
  // the scrolling body that clips this layer, so the photo (or the colour) is handed to the panel as two custom properties, and
  // its bar paints a soft glow from them (map-v2.css: pinpeek::after).
  useEffect(() => {
    const el = ref.current;
    const peek = el && el.closest ? el.closest("[data-mv2='pinpeek']") : null;
    if (!peek) return undefined;
    const tint = (window.getComputedStyle ? window.getComputedStyle(el).getPropertyValue('--cat-c') : '').trim();
    const img = photo && !/["\\\n\r]/.test(url) ? 'url("' + url + '")' : 'none';
    peek.style.setProperty('--peek-glow', img);
    if (tint) peek.style.setProperty('--peek-glow-c', tint);
    else peek.style.removeProperty('--peek-glow-c');
    peek.setAttribute('data-glow', '');
    return () => {
      peek.style.removeProperty('--peek-glow');
      peek.style.removeProperty('--peek-glow-c');
      peek.removeAttribute('data-glow');
    };
  }, [url, photo, group]);
  return h(React.Fragment, null,
    h('div', {
      ref: ref, 'data-mv2': 'sheet-splash', 'data-cat': group || undefined, 'data-fallback': group ? undefined : '',
      'data-photo': photo ? '' : undefined, 'aria-hidden': 'true',
    }, photo ? h('img', { src: url, alt: '', decoding: 'async', onError: () => setBad(true) }) : null),
    photo ? h('div', { 'data-mv2': 'pull-photo', 'aria-hidden': 'true' }, h('img', { src: url, alt: '', decoding: 'async' })) : null);
}

// ── what each kind says ───────────────────────────────────────────

/**
 * The events and posts a listing shows as its own (QA review, 2026-12-22: a place showed every event its owner runs, so a trust
 * in Atteridgeville seemed to run a dinner in Waterkloof).
 *   place         only the events that chose it (placeId, migration 212). A post has no place of its own, so the owner's posts
 *                 show only when this is their one and only place
 *   event         the organiser's other events and posts
 *   contributor   theirs, and the events they co-host
 * Upcoming events only, soonest first. Pure, for the tests.
 */
function ownRows(item, type, orgId, events, newsPosts, places, now: number) {
  if (!item) return { events: [], posts: [] };
  const oid = orgId != null ? String(orgId) : '';
  const isPlace = type === 'place';
  const theirs = (e) => !!oid && (String(e.organizerId || '') === oid
    || (type === 'contributor' && !!window.CCCohosts && window.CCCohosts.isHostOf(e, orgId)));
  const list = (Array.isArray(events) ? events : [])
    .filter((e) => e && e.id !== item.id && e.status !== 'cancelled' && !window.DATA.isPastEvent(e, now) && (isPlace ? e.placeId === item.id : theirs(e)))
    .sort((a, b) => Date.parse(a.startsAt || 0) - Date.parse(b.startsAt || 0))
    .slice(0, ROW_CAP);
  const ownerPlaces = isPlace && oid ? (Array.isArray(places) ? places : []).filter((p) => p && String(p.organizerId || '') === oid).length : 0;
  const at = (n) => String(n.date || n.createdAt || '');
  const posts = !!oid && (!isPlace || ownerPlaces === 1) && Array.isArray(newsPosts)
    ? newsPosts.filter((n) => n && String(n.contributorId || n.contributor_id || '') === oid).sort((a, b) => at(b).localeCompare(at(a))).slice(0, ROW_CAP)
    : [];
  return { events: list, posts };
}

const placeWord = (s) => (s && s.status !== 'unknown' ? s : null);

const knowFact = (says, onPage) => ({ key: 'know', icon: 'Info', title: S().lp.knowTitle, sub: says.know.join(', '), onClick: onPage });

/** The facts under the words: [{ key, icon, title, sub, status, href, onClick }]. Only what is known; pure but for the words. */
function factsFor({ type, item, own, places, now, way, says, onPick, onPage }: { type: any; item: any; own: any; places: any; now: number; way: string; says: any; onPick: any; onPage: Fn }) {
  const Str = S().pull;
  const out = [];
  if (type === 'event') {
    const F = window.EntityCardUtils || ({} as typeof window.EntityCardUtils);
    const when = item.date && F.fmtDate ? F.fmtDate(item.date) + (item.time ? ', ' + item.time : '') : '';
    if (when) out.push({ key: 'when', icon: 'Clock', title: when, sub: T().eventStartsIn(item.startsAt, now, item.endsAt) || '' });
    const where = item.location || item.address;
    if (where) out.push({ key: 'where', icon: item.isMobile ? 'Route' : 'MapPin', title: where, sub: item.address && item.address !== where ? item.address : '', href: way });
    if (says && (says.cost || says.booking)) {
      out.push({ key: 'cost', icon: 'Ticket', title: says.costWords || says.cost || Str.book, sub: says.booking && says.cost ? Str.book : '', href: says.booking || undefined });
    }
    const bring = Array.isArray(item.bringItems) ? item.bringItems : [];
    if (bring.length) out.push({ key: 'bring', icon: 'ListChecks', title: S().lp.bringTitle, sub: Str.bring(bring.slice(0, BRING_CAP).join(', '), bring.length - BRING_CAP), onClick: onPage });
    if (says && says.know.length) out.push(knowFact(says, onPage));
    const known = window.DATA.eventCounts(item);
    if (known) out.push({ key: 'who', icon: 'Users', title: S().counts(known.connected.toLocaleString(), known.considering.toLocaleString()) });
    return out;
  }
  if (type === 'place') {
    const open = placeWord(T().openState(item.openHours, now));
    if (item.openHours) out.push({ key: 'hours', icon: 'Clock', title: open ? open.text : item.openHours, sub: open ? item.openHours : '', status: open ? open.status : undefined });
    if (item.address) out.push({ key: 'where', icon: 'MapPin', title: item.address, href: way });
    if (says && says.booking) out.push({ key: 'booking', icon: 'Ticket', title: Str.book, href: says.booking });
    if (says && says.know.length) out.push(knowFact(says, onPage));
    return out;
  }
  const next = own.events[0];
  if (next) out.push({ key: 'next', icon: 'CalendarDays', title: Str.nextUp(next.title), sub: T().eventStartsIn(next.startsAt, now, next.endsAt) || '', onClick: () => onPick(next.id, 'event') });
  const home = (places || []).filter((p) => p.organizerId === item.id && p.status !== 'cancelled');
  if (home.length) {
    const open = placeWord(T().openState(home[0].openHours, now));
    out.push({
      key: 'place', icon: 'MapPin', title: home[0].name, status: open ? open.status : undefined, onClick: () => onPick(home[0].id, 'place'),
      sub: [open ? open.text : '', home.length > 1 ? Str.morePlaces(home.length - 1) : ''].filter(Boolean).join(' · '),
    });
  }
  return out;
}

// ── pieces ────────────────────────────────────────────────────────

function Fact({ f }: { f: any }) {
  const inside = [
    Glyph({ key: 'i', name: f.icon, size: 18 }),
    h('span', { key: 't', 'data-mv2': 'pull-fact-text' },
      h('b', { 'data-status': f.sub || !f.status ? undefined : f.status }, f.title),
      f.sub ? h('small', { 'data-status': f.status }, f.sub) : null),
    f.href || f.onClick ? Glyph({ key: 'c', name: 'ChevronRight', size: 16 }) : null,
  ];
  if (f.href) return h('a', { 'data-mv2': 'pull-fact', 'data-fact': f.key, href: f.href, target: '_blank', rel: 'noopener noreferrer' }, inside);
  return f.onClick
    ? h('button', { type: 'button', 'data-mv2': 'pull-fact', 'data-fact': f.key, onClick: f.onClick }, inside)
    : h('div', { 'data-mv2': 'pull-fact', 'data-fact': f.key }, inside);
}

/** A titled sideways row. `kind` names it for the styles and the tests. */
function Row({ kind, title, count, items, render, extra }: { kind: string; title: any; count?: string; items: any; render: Fn; extra?: any }) {
  const P = window.MapV2Strings.explore.panel;
  return h('section', Object.assign({ 'data-mv2': 'profile-row', 'data-row-kind': kind, 'aria-label': title }, extra),
    h('h3', { 'data-mv2': 'profile-row-title' }, title, count ? h('small', null, count) : null),
    h(window.MapV2Row.Row, {
      items, idPrefix: 'pull-' + kind, nav: 'float', keyOf: (x) => x.id,
      strings: { label: title, scrollLeft: P.scrollLeft, scrollRight: P.scrollRight }, render,
    }));
}

/** The rows, in the order the Contributor chose. shows(part): whether they chose it; order: their choice as a list, or null for the usual one; titles: their own words above a row. */
function Rows({ type, item, own, photos, socials, shows, order, titles, onPick, onPhoto, onPost, now }: { type: any; item: any; own: any; photos: any; socials: any; shows: Fn; order: any; titles: any; onPick: any; onPhoto: Fn; onPost: Fn; now: number }) {
  const Str = S();
  const V = window.MapV2Sheet.videos;
  const Card = window.MapV2Card;
  const out = [];
  if (shows('gallery') && photos.length) {
    out.push(h(Row, {
      key: 'gallery', kind: 'gallery', title: titles.gallery || Str.tabs.gallery, count: Str.pull.photos(photos.length),
      items: photos.map((p, i) => ({ id: 'p' + i, i, url: p.url, caption: p.caption })),
      render: (p) => h('button', {
        type: 'button', 'data-mv2': 'shot', 'aria-label': Str.gallery.photoOf(p.i + 1, photos.length) + (p.caption ? ': ' + p.caption : ''),
        onClick: (e: React.MouseEvent<HTMLButtonElement>) => onPhoto(p.i, e.currentTarget),
      }, h('img', { src: p.url, alt: '', loading: 'lazy', decoding: 'async' })),
    }));
  }
  if (shows('events') && own.events.length) {
    out.push(h(Row, {
      key: 'events', kind: 'events', title: titles.events || Str.pull.events[type], items: own.events,
      render: (e) => h(Card, {
        variant: 'event', item: { type: 'event', category: e.category }, kind: window.MapV2Strings.pin.type.event, title: e.title,
        meta: [T().eventStartsIn(e.startsAt, now, e.endsAt), e.location, e.withHosts ? { text: e.withHosts, host: true } : ''].filter(Boolean),
        date: T().dateParts(e.startsAt), idPrefix: 'pull-ev-' + e.id, onClick: () => onPick(e.id, 'event'),
      }),
    }));
  }
  if (shows('posts') && own.posts.length) {
    out.push(h(Row, {
      key: 'posts', kind: 'posts', title: titles.posts || Str.tabs.posts, items: own.posts,
      render: (p) => {
        const img = window.UI.safeUrl(p.image || p.image_url);
        const ago = T().postedAgo(p.createdAt || p.date, now);
        return h(Card, {
          variant: img ? 'image' : 'text', title: p.title || '', excerpt: p.body || '', meta: ago ? [ago] : [], media: img ? { src: img } : null, tile: !!img,
          moreLabel: Str.news.readMore, idPrefix: 'pull-post-' + p.id, 'data-news': '', 'aria-haspopup': 'dialog', onClick: (e) => onPost(p.id, e.currentTarget),
        });
      },
    }));
  }
  // One row for each chosen account that has something to show; the owner also chooses which items do (migration 213).
  (shows('socials') ? socials : []).forEach((acc) => {
    const words = Str.socials[acc.platform];
    out.push(h(Row, {
      key: acc.platform, kind: acc.platform, title: words.row, items: V.exploreItems(acc), extra: { 'data-videos': '', 'data-social': acc.platform },
      render: (v) => V.card(v, now, 'pull-' + acc.platform + '-', words.source),
    }));
  });
  // an account's row stands where "socials" does in the choice
  const place = (row) => { const i = order.indexOf(row.key); return i === -1 ? order.indexOf('socials') : i; };
  if (order) out.sort((a, b) => place(a) - place(b));
  return out.length ? h('div', { 'data-mv2': 'profile-carousels' }, out) : null;
}

/**
 * An event's Updates: the strip, and the frame it opens under itself. Opening it asks the panel for its full height (onFull)
 * and brings the strip near the top, so the posts have room.
 */
function Updates({ ev, onFull, onPage }: { ev: any; onFull: any; onPage: Fn }) {
  const U = window.EventUpdates;
  const updates = U.useUpdates(ev.id);
  const [open, setOpen] = useState(false);
  const press = (next, el) => {
    setOpen(next);
    if (!next) return;
    if (onFull) onFull();
    const body = el.closest("[data-mv2='pinpeek-body']");
    if (!body || !body.scrollTo) return;
    const calm = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.requestAnimationFrame(() => body.scrollTo({ top: body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top, behavior: calm ? 'auto' : 'smooth' }));
  };
  const frame = 'updates-' + ev.id;
  return h(React.Fragment, null,
    h(U.Strip, { updates, ownerId: ev.organizerId, open, controls: frame, onPress: press }),
    open ? h(U.Feed, { id: frame, frame: true, eventId: ev.id, ownerId: ev.organizerId, updates, onFull: onPage }) : null);
}

// ── the pull-up ───────────────────────────────────────────────────

/**
 * One listing: another one is another PullUp (the caller keys it by type and id).
 * view: where distances are measured from ({ user, centre }); onPick(id, type) opens another listing here; onClose runs after a
 * page has been opened; onFull() gives the panel its full height; nest: Near and now (MapV2Explore.PeekExplore).
 */
function PullUp({ id, type, view, onPick, onClose, onFull, nest }: { id: any; type: any; view: any; onPick: Fn; onClose: Fn; onFull?: any; nest?: any }) {
  const app = window.useApp();
  const { go, contributors, events, places, newsPosts, realUser } = app;
  const Sheet = window.MapV2Sheet;
  const Str = S();
  const contributor = type === 'contributor';
  const heading = useRef(null);
  const [viewer, setViewer] = useState(null);     // { index, from }
  const [reading, setReading] = useState(null);   // { id, from }
  const now = Date.now();

  // A Contributor who is out right now stands at their spot: directions and distance lead there (Catch us here, migration 225).
  const popUp = window.PopUps.useRunning(contributor ? id : '');
  const stored = (type === 'event' ? events : type === 'place' ? places : contributors).find((x) => x.id === id);
  const item = useMemo(() => (popUp && stored ? window.CCPopUps.withSpot(stored, popUp) : stored), [stored, popUp]);
  const owner = !contributor && item && item.organizerId ? contributors.find((c) => c.id === item.organizerId) || null : null;
  const who = contributor ? item : owner;
  const [detail] = Sheet.useDetail(who && who.slug, !!(who && who.slug));
  const waiting = !app.preview && detail.status === 'loading';
  const data = detail.data || null;
  const display = app.previewDisplay || (data ? data.display : null);    // the page editor shows a choice as it is made (studio.tsx)
  const actions = window.ListingActions.useActions({ type, item, owner, display, waiting, onLeave: onClose });
  const says = window.CCDetails.useDetails(type, item);      // cost, booking and good to know (listing-details.tsx)

  const own = useMemo(() => {
    const rows = ownRows(item, type, who ? who.id : item && item.organizerId, events, newsPosts, places, now);
    if (!contributor || !item) return rows;
    // an event two Contributors run together names the other one
    const others = (e) => [e.organizerId].concat(e.coHostIds || []).filter((x, i, all) => x && x !== item.id && all.indexOf(x) === i)
      .map((cid) => (contributors.find((c) => c.id === cid) || {}).name).filter(Boolean).join(', ');
    return { events: rows.events.map((e) => { const names = others(e); return names ? Object.assign({}, e, { withHosts: S().withHosts(names) }) : e; }), posts: rows.posts };
  }, [item, type, who, events, newsPosts, places]);
  const photos = useMemo(() => window.MapV2Gallery.photosOf(item, contributor ? data : null), [item, contributor, data]);
  const socials = useMemo(() => (data ? Sheet.socialsFor(data.socials.filter((a) => Sheet.videos.exploreItems(a).length), display, 'pull_up') : []), [data]);
  const moments = contributor && data && window.CCMoments ? window.CCMoments.live(data.moments, now) : [];

  useEffect(() => { if (heading.current && !app.preview) heading.current.focus({ preventScroll: true }); }, []);
  useEffect(() => { if (stored && window.CCTaps && !app.preview) window.CCTaps.opened(type, id); }, [type, id, !!stored]);
  // Its notes for today are on screen here, so they count as read (the gold ring goes quiet).
  useEffect(() => {
    if (!stored || !window.CCMoments || app.preview) return;
    const by = { sb: window.CC_SUPABASE, viewerId: realUser && realUser.id };
    if (!contributor) window.CCMoments.markListingSeen(id, by);
    else if (moments.length) window.CCMoments.markContributorSeen(id, Object.assign({ ids: moments.map((m) => m.id).filter(Boolean) }, by));
  }, [id, contributor, !!stored, moments.length, realUser && realUser.id]);

  if (!item) return null;

  const name = item.title || item.name || '';
  const cat = window.DATA.getItemCategory(Object.assign({}, item, { type }));
  const group = window.MapV2Explore.groupOf(item);
  const N = window.MapV2Nearby;
  const from = view && (view.user || view.centre);
  const meters = from && N && typeof item.lat === 'number' && typeof item.lng === 'number' ? N.metersBetween(from, item) : NaN;
  const E = window.MapV2Strings.explore;
  const distance = Number.isFinite(meters) ? N.distanceText(meters, view.user ? E : E.centre) : '';
  const openPage = (part: string) => { const t = window.EntityCardUtils.profileTarget({ type, id }); go(t.page, typeof part === 'string' ? Object.assign({ part }, t.params) : t.params); onClose(); };
  const way = window.CCLocation ? window.CCLocation.directionsFor(item).url : '';
  const live = data ? (data.socials.find((a) => a.platform === 'youtube') || { items: [] }).items.find((v) => Sheet.videos.isLiveNow(v, now)) : null;
  const facts = (live && contributor ? [{ key: 'live', icon: 'Radio', title: Str.videos.liveNow, href: live.url }] : [])
    .concat(factsFor({ type, item, own, places, now, way, says, onPick, onPage: openPage }));
  // Updates stand right after what to bring (founder, 2026-12-24); what is good to know and the count of people going follow them
  const lead = type === 'event' ? facts.filter((f) => f.key !== 'know' && f.key !== 'who') : facts;
  const after = facts.slice(lead.length);
  const day = type === 'event' ? T().dateParts(item.startsAt || item.date) : null;
  const words = contributor ? item.bio : item.description;
  const ownerName = owner ? owner.name : (!contributor && item.organizerName) || '';
  const post = reading && (newsPosts || []).find((p) => p.id === reading.id);

  return h('div', { 'data-mv2': 'sheet', 'data-inline': '', 'data-snap': 'full', 'data-listing': type + ':' + id },
    h(Splash, { src: item.coverPhoto || (owner && owner.coverPhoto) || '', group }),
    h('div', { 'data-mv2': 'scroller' },
      h('header', { 'data-mv2': 'xhead', 'data-map-sheet-header': '', 'data-cat': group || undefined },
        h(window.PageHero.Hero, {
          size: 'pull', title: name, titleRef: heading, onTitle: openPage,
          logo: contributor ? { src: item.profilePhoto, name, size: 72, fit: window.UI.logoFit(item.kind) } : null,
          plate: contributor ? null : day ? day : { icon: (cat && cat.icon) || 'MapPin' },
          ring: contributor && item.hasMoment === true && !popUp,
          live: popUp ? { icon: 'Store' } : null,
          verified: contributor ? { label: Str.cp.verified, why: Str.cp.verifiedWhy } : null,
          meta: [
            { id: 'cat', text: cat ? cat.name : window.MapV2Strings.pin.kind[item.kind] || window.MapV2Strings.pin.type[type] },
            { id: 'dist', part: 'distance', text: distance },
          ],
          by: ownerName ? {
            word: Str.by, name: ownerName, src: owner && owner.profilePhoto, fit: owner && window.UI.logoFit(owner.kind),
            label: Str.lp.openOwner(ownerName), owner: owner && owner.id, ring: !!owner && owner.hasMoment === true, onClick: owner ? () => onPick(owner.id, 'contributor') : undefined,
          } : null,
          tiles: h(window.ListingActions.Tiles, { actions, full: { label: Str.pull.fullPage, onClick: openPage } }),
        })),
      popUp ? h(window.PopUps.SpotCard, { popUp, contributor: stored, compact: true }) : null,
      contributor && item.openToCollaborate ? h('span', { 'data-mv2': 'collab-chip' }, Glyph({ name: 'Handshake', size: 14, 'aria-hidden': true }), Str.collaborate) : null,
      words ? h('p', { 'data-mv2': 'pull-words' }, words) : null,
      facts.length || type === 'event' ? h('div', { 'data-mv2': 'pull-facts' }, lead.map((f) => h(Fact, { key: f.key, f })),
        type === 'event' ? h(Updates, { key: 'updates', ev: item, onFull, onPage: () => openPage('socials') }) : null,
        after.map((f) => h(Fact, { key: f.key, f }))) : null,
      moments.length ? h('section', { 'data-mv2': 'profile-row', 'data-row-kind': 'today', 'aria-label': Str.tabs.today },
        h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.today), h(Sheet.Moments, { moments, ownerId: id, now })) : null,
      h(Rows, {
        type, item, own, photos, socials, now, onPick,
        shows: (part) => (waiting ? part === 'gallery' : window.CCPortal.shows(display, type, 'section', part)),
        order: display && display[type] && display[type].section && display[type].section.chosen ? display[type].section.show : null,
        titles: (display && display[type] && display[type].section && display[type].section.titles) || {},
        onPhoto: (index, opener) => setViewer({ index, from: opener }), onPost: (pid, opener) => setReading({ id: pid, from: opener }),
      }),
      h('div', { 'data-mv2': 'sheet-foot' },
        h('button', { type: 'button', 'data-mv2': 'view-full', onClick: openPage }, Str.pull.fullPage),
        window.CCReport ? h('div', { 'data-mv2': 'report-compact' }, h(window.CCReport.Action, {
          key: id, variant: 'sheet', targetType: contributor ? 'user' : type, targetId: id, ownerId: contributor ? id : item.organizerId, strings: window.MapV2Strings.report,
        })) : null),
      // a drawn line, not a separator for a screen reader: what follows has its own heading
      nest ? h('div', { 'data-mv2': 'slogan-rule', 'aria-hidden': 'true' },
        h('span', { 'data-mv2': 'slogan-rule-line' }), h('span', { 'data-mv2': 'slogan-rule-text' }, Str.slogan), h('span', { 'data-mv2': 'slogan-rule-line' })) : null,
      nest ? h(window.MapV2Explore.PeekExplore, nest) : null),
    viewer && photos[viewer.index] ? ReactDOM.createPortal(h(window.MapV2Gallery.Viewer, {
      images: photos, index: viewer.index, strings: Str.gallery, returnFocus: viewer.from,
      onClose: () => setViewer(null), onIndex: (i) => setViewer((v) => ({ index: i, from: v && v.from })),
    }), document.body) : null,
    // a post taken down in the portal while it is open here simply closes
    post ? ReactDOM.createPortal(h(window.MapV2News.Reader, {
      post, sourceName: who ? who.name : name, strings: Str.news, returnFocus: reading.from, onClose: () => setReading(null),
    }), document.body) : null);
}

interface Listed { id: string; name?: string; title?: string; slug?: string; bio?: string; description?: string; organizerId?: string }
interface Post { id: string }
interface Fact1 { key: string }
interface Account { platform: string }
/**
 * Everything an owner chose to add to a listing, for Explore's own sheet (founder, 2026-12-26: "don't leave out the other options
 * orgs can still decide to add"): the words, the facts, what to bring, Updates, today's notes, and the rows they picked in the
 * portal's Preferences. The very same parts as the pull-up above, so the two never drift. What the sheet says itself is left out:
 * when it is or how long it is open, and what is coming up at a place or from a Contributor.
 * says: the facts the sheet already carries; ways: whether an address leads to directions (only over the map).
 */
function More({ id, type, says: said, ways, onPick, onPage }: { id: string; type: string; says: string[]; ways: boolean; onPick: (id: string, type: string) => void; onPage: (part?: string) => void }) {
  const app = window.useApp();
  const { contributors, events, places, newsPosts } = app as unknown as { contributors: Listed[]; events: Listed[]; places: Listed[]; newsPosts: Post[] };
  const Sheet = window.MapV2Sheet;
  const Str = S();
  const contributor = type === 'contributor';
  const [viewer, setViewer] = useState<{ index: number; from?: Element } | null>(null);
  const [reading, setReading] = useState<{ id: string; from: Element } | null>(null);
  const now = Date.now();
  const item = (type === 'event' ? events : type === 'place' ? places : contributors).find((x) => x.id === id);
  const who = contributor ? item : (item && contributors.find((c) => c.id === item.organizerId)) || null;
  const [detail] = Sheet.useDetail(who && who.slug, !!(who && who.slug));
  const waiting = detail.status === 'loading';
  const data = detail.data || null;
  const display = data ? data.display : null;
  const says = window.CCDetails.useDetails(type, item);
  const own = useMemo(() => ownRows(item, type, who ? who.id : item && item.organizerId, events, newsPosts, places, now), [item, type, who, events, newsPosts, places]);
  const photos = useMemo(() => window.MapV2Gallery.photosOf(item, contributor ? data : null), [item, contributor, data]);
  const socials = useMemo(() => (data ? Sheet.socialsFor(data.socials.filter((a: Account) => Sheet.videos.exploreItems(a).length), display, 'pull_up') : []), [data]);
  const moments = contributor && data && window.CCMoments ? window.CCMoments.live(data.moments, now) : [];
  useEffect(() => { if (item && window.CCTaps) window.CCTaps.opened(type, id); }, [type, id, !!item]);
  if (!item) return null;
  const words = contributor ? item.bio : item.description;
  const way = ways && window.CCLocation ? window.CCLocation.directionsFor(item).url : '';
  const facts = factsFor({ type, item, own, places, now, way: way || '', says, onPick, onPage: () => onPage() }).filter((f: Fact1) => said.indexOf(f.key) === -1);
  const lead = type === 'event' ? facts.filter((f: Fact1) => f.key !== 'know' && f.key !== 'who') : facts;
  const post = reading && (newsPosts || []).find((p) => p.id === reading.id);
  const mine = display && display[type] && display[type].section;
  return h('div', { className: 'ex-own', 'data-own': type },
    words ? h('p', { 'data-mv2': 'pull-words' }, words) : null,
    facts.length || type === 'event' ? h('div', { 'data-mv2': 'pull-facts' }, lead.map((f: Fact1) => h(Fact, { key: f.key, f })),
      type === 'event' ? h(Updates, { key: 'updates', ev: item, onFull: null, onPage: () => onPage('socials') }) : null,
      facts.slice(lead.length).map((f: Fact1) => h(Fact, { key: f.key, f }))) : null,
    moments.length ? h('section', { 'data-mv2': 'profile-row', 'data-row-kind': 'today', 'aria-label': Str.tabs.today },
      h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.today), h(Sheet.Moments, { moments, ownerId: id, now })) : null,
    h(Rows, {
      type, item, own: type === 'event' ? own : { events: [], posts: own.posts }, photos, socials, now, onPick,
      shows: (part: string) => (waiting ? part === 'gallery' : window.CCPortal.shows(display, type, 'section', part)),
      order: mine && mine.chosen ? mine.show : null, titles: (mine && mine.titles) || {},
      onPhoto: (index: number, from: Element) => setViewer({ index, from }), onPost: (pid: string, from: Element) => setReading({ id: pid, from }),
    }),
    viewer && photos[viewer.index] ? ReactDOM.createPortal(h(window.MapV2Gallery.Viewer, {
      images: photos, index: viewer.index, strings: Str.gallery, returnFocus: viewer.from,
      onClose: () => setViewer(null), onIndex: (i: number) => setViewer((v) => ({ index: i, from: v ? v.from : undefined })),
    }), document.body) : null,
    post ? ReactDOM.createPortal(h(window.MapV2News.Reader, {
      post, sourceName: who ? who.name : item.title || item.name, strings: Str.news, returnFocus: reading ? reading.from : undefined, onClose: () => setReading(null),
    }), document.body) : null);
}

export const ListingPullUp = { PullUp, More, ownRows, factsFor, Splash };
window.ListingPullUp = ListingPullUp;
