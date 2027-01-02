// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what an owner added to a listing: one design for a Contributor, a place and an event (founder, 2026-12-23)
//  ------------------------------------------------------------------
//  Part of the one body a listing has (explore-listing.tsx), on the map and in Explore. Its words stand on its cover photo there.
//
//    Rows   the rows this listing's Contributor chose to show (the portal's Preferences, migration 225): gallery, events, posts, and at
//           most two social accounts, each with its own icon and folded until it is opened (founder, 2026-12-29). A row with nothing in it is
//           not drawn. Photos and accounts come first, right under the buttons (founder, 2026-12-28); the organiser's other events and posts
//           stay last. Where a Contributor chose an order of their own, all of them stand first, in that order
//    EventParts  an event is about when, where and what to bring, so that and its Updates come first, then its rows, its accounts at the very
//           end; each event can have an order of its own (listing_details, migration 237; founder, 2026-12-29)
//    More   everything else of a Contributor or a place, always in this order:
//    1. "Here now until", for a Contributor who is out right now
//    2. the facts a person needs: where, what it costs, what to bring, what is good to know, what is next. An event's Updates follow
//       "What to bring" and open in place (EventUpdates.Strip and Feed; founder, 2026-12-24)
//    3. today's notes, and the rows that stand last
//
//  A place with no photo of its own shows its organisation's. A single photo is the cover, so it gets no row; pressing the cover shows it whole.
//
//  What needs more room lives on the full page: the long description, co-hosts, who is going, visitors' posts, the round links.
//  A photo opens full screen (MapV2Gallery.Viewer), a post opens the news reader, a social item opens on its platform.
//
//  DATA. The listing, the events and the posts come from the store; the Contributor's photos, accounts and choices from their one
//  detail fetch, shared with the map sheet (MapV2Sheet.useDetail). Rows that wait for that answer appear with it, so nothing shows
//  and leaves again. Text: MapV2Strings.sheet and sheet.pull. Styles: assets/map-v2.css, 4t, and explore.css (.ex-own).
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useMemo } = React;
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const S = () => window.MapV2Strings.sheet;
const T = () => window.MapV2Time;
const BRING_CAP = 3;    // things to bring named in the pull-up's one line: the full page lists them all
const ROW_CAP = 8;      // events and posts in one sideways row: the full page has them all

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
    const open = placeWord(T().openState(item.openHours, now, undefined, item.closedOn));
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
    const open = placeWord(T().openState(home[0].openHours, now, undefined, home[0].closedOn));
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
function Row({ kind, title, icon, count, items, render, extra, fold }: { kind: string; title: any; icon?: string; count?: string; items: any; render: Fn; extra?: any; fold?: boolean }) {
  const P = window.MapV2Strings.explore.panel;
  const cards = () => h(window.MapV2Row.Row, {
    items, idPrefix: 'pull-' + kind, nav: 'float', keyOf: (x) => x.id,
    strings: { label: title, scrollLeft: P.scrollLeft, scrollRight: P.scrollRight }, render,
  });
  return h('section', Object.assign({ 'data-mv2': 'profile-row', 'data-row-kind': kind, 'aria-label': title }, extra),
    fold ? h(window.MapV2Row.Fold, { icon, title, children: cards }) : h(React.Fragment, null, h('h3', { 'data-mv2': 'profile-row-title' }, title, count ? h('small', null, count) : null), cards()));
}

type Part = 'first' | 'last' | 'all';
const LAST = ['events', 'posts'];
/** The rows, in the order the Contributor chose. shows(part): whether they chose it; order: their choice as a list, or null for the usual one; titles: their own words above a row; part: which of them. */
function Rows({ part, covered, type, item, who, own, photos, socials, shows, order, titles, onPick, onPhoto, onPost, now }: { part: Part; covered: boolean; type: any; item: any; who: { id: string; pageColour?: string } | null; own: any; photos: any; socials: any; shows: Fn; order: any; titles: any; onPick: any; onPhoto: Fn; onPost: Fn; now: number }) {
  const Str = S();
  const V = window.MapV2Sheet.videos;
  const Card = window.MapV2Card;
  const out = [];
  if (shows('gallery') && photos.length > (covered ? 1 : 0)) {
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
      key: 'posts', kind: 'posts', title: titles.posts || Str.tabs.posts, icon: 'Newspaper', items: own.posts, fold: true,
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
  (shows('socials') ? socials : []).forEach((acc: Account) => {
    const words = Str.socials[acc.platform];
    out.push(h(Row, {
      key: acc.platform, kind: acc.platform, title: words.row, icon: window.MapV2Sheet.SOCIAL_ICONS[acc.platform], items: V.exploreItems(acc), extra: { 'data-videos': '', 'data-social': acc.platform }, fold: true,
      render: (v) => V.card(v, now, 'pull-' + acc.platform + '-', words.source, acc.platform, who ? { owner: who.id, items: V.exploreItems(acc), tone: window.CCLook.toneOf(who) } : undefined),
    }));
  });
  // an account's row stands where "socials" does in the choice
  const place = (row: { key: React.Key | null }) => { const i = order.indexOf(row.key); return i === -1 ? order.indexOf('socials') : i; };
  if (order) out.sort((a, b) => place(a) - place(b));
  const last = (row: { key: React.Key | null }) => !order && LAST.indexOf(String(row.key)) !== -1;
  const mine = part === 'all' ? out : out.filter((row) => last(row) === (part === 'last'));
  return mine.length ? h('div', { 'data-mv2': 'profile-carousels' }, mine) : null;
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
    const body = el.closest("[data-mv2='pinpeek-body'], .ex-sheet-in");
    if (!body || !body.scrollTo) return;
    const calm = !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.requestAnimationFrame(() => body.scrollTo({ top: body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top, behavior: calm ? 'auto' : 'smooth' }));
  };
  const frame = 'updates-' + ev.id;
  return h(React.Fragment, null,
    h(U.Strip, { updates, ownerId: ev.organizerId, open, controls: frame, onPress: press }),
    open ? h(U.Feed, { id: frame, frame: true, eventId: ev.id, ownerId: ev.organizerId, updates, onFull: onPage }) : null);
}

// ── what the owner added ──────────────────────────────────────────

interface Listed { pageColour?: string; pageAccent?: string; pageGround?: string; placeId?: string; look?: import('./look').PlaceLook | null; details?: unknown; id: string; name?: string; title?: string; slug?: string; bio?: string; description?: string; organizerId?: string; openToCollaborate?: boolean }
interface Post { id: string }
interface Fact1 { key: string }
interface Account { platform: string; items: unknown[] }
interface Store { contributors: Listed[]; events: Listed[]; places: Listed[]; newsPosts: Post[]; preview?: boolean; previewDisplay?: unknown; realUser: { id: string } | null }

/** The listing, who runs it, and what its Contributor chose to show (`waiting` while that is on its way). In the page editor a choice counts as it is made. */
function useOwn(id: string, type: string) {
  const app = window.useApp() as unknown as Store;
  const contributor = type === 'contributor';
  const popUp = window.PopUps.useRunning(contributor ? id : '');
  const stored = (type === 'event' ? app.events : type === 'place' ? app.places : app.contributors).find((o) => o.id === id);
  // A Contributor who is out right now stands at their spot: directions lead there (Catch us here, migration 225).
  const item = useMemo(() => (popUp && stored ? window.CCPopUps.withSpot(stored, popUp) : stored) as Listed | undefined, [stored, popUp]);
  const owner = (!contributor && item && app.contributors.find((c) => c.id === item.organizerId)) || null;
  const who = contributor ? item : owner;
  const [detail] = window.MapV2Sheet.useDetail(who && who.slug, !!(who && who.slug));
  const data = detail.data || null;
  const event = window.CCDetails.useSetOut(type, stored);
  const own = type === 'place' && stored ? stored.look : event.own;
  // whose colours it wears: an event's own, else those of the place it is at when the same people run both, else theirs (look.tsx)
  const spot = type === 'place' ? stored : type === 'event' && stored ? (app.places as Listed[]).find((p) => p.id === stored.placeId && p.organizerId === stored.organizerId) : null;
  const tones = window.CCLook.tonesOf(type === 'event' ? window.CCLook.ofEvent(event.own) : null, spot, who);
  return { app, item, stored, popUp, owner, who, data, display: window.CCPortal.withOwn(app.previewDisplay || (data ? data.display : null), type, own), waiting: event.waiting || (!app.preview && detail.status === 'loading'), preview: !!app.preview, tones, chose: type === 'event' && !!event.own && !!event.own.colour };
}

type Own = ReturnType<typeof useOwn>;
interface Photo { url: string; caption: string }
/** A listing's photos, and the one open full screen. A place with none of its own shows its organisation's (founder, 2026-12-28). */
function usePhotos({ item, who, data }: Own, type: string) {
  const [viewer, setViewer] = useState<{ index: number; from?: Element } | null>(null);
  const photos = useMemo(() => {
    const own: Photo[] = window.MapV2Gallery.photosOf(item, type === 'contributor' ? data : null);
    return own.length || type !== 'place' ? own : window.MapV2Gallery.photosOf(who, data) as Photo[];
  }, [item, type, who, data]);
  const node = viewer && photos[viewer.index] ? ReactDOM.createPortal(h(window.MapV2Gallery.Viewer, {
    images: photos, index: viewer.index, strings: S().gallery, returnFocus: viewer.from,
    onClose: () => setViewer(null), onIndex: (i: number) => setViewer((v) => ({ index: i, from: v ? v.from : undefined })),
  }), document.body) : null;
  return { photos, show: (index: number, from?: Element) => setViewer({ index, from }), node };
}

/** The rows of a listing that stand in this part of it, and the post somebody opened from one. `covered`: its first photo is its cover; `only`: these rows, in this order. */
function Block({ own: o, type, part, only, photos, covered, onPhoto, onPick }: { own: Own; type: string; part: Part; only?: string[]; photos: Photo[]; covered: boolean; onPhoto?: (index: number, from: Element) => void; onPick: (id: string, type: string) => void }) {
  const { app, item, who, data, display, waiting } = o;
  const { events, places, newsPosts } = app;
  const Sheet = window.MapV2Sheet;
  const [reading, setReading] = useState<{ id: string; from: Element } | null>(null);
  const now = Date.now();
  const own = useMemo(() => ownRows(item, type, who ? who.id : item && item.organizerId, events, newsPosts, places, now), [item, type, who, events, newsPosts, places]);
  const socials = useMemo(() => (data ? Sheet.socialsFor(data.socials.filter((a: Account) => Sheet.videos.exploreItems(a).length), display, 'pull_up') : []), [data, display]);
  if (!item) return null;
  const post = reading && (newsPosts || []).find((p) => p.id === reading.id);
  const chose = display && display[type] && display[type].section;
  return h('div', { className: 'ex-own', 'data-rows': part, ...window.CCLook.wear(o.tones) },
    h(Rows, {
      part, covered, type, item, who, own: type === 'event' ? own : { events: [], posts: own.posts }, photos, socials, now, onPick,
      shows: (row: string) => (!only || only.indexOf(row) !== -1) && (waiting ? row === 'gallery' : window.CCPortal.shows(display, type, 'section', row)),
      order: only || (chose && chose.chosen ? chose.show : null), titles: (chose && chose.titles) || {},
      onPhoto: onPhoto || (() => {}), onPost: (pid: string, from: Element) => setReading({ id: pid, from }),
    }),
    // a post taken down in the portal while it is open here simply closes
    post ? ReactDOM.createPortal(h(window.MapV2News.Reader, {
      post, sourceName: who ? who.name : item.title || item.name, strings: S().news, returnFocus: reading ? reading.from : undefined, onClose: () => setReading(null),
    }), document.body) : null);
}

/** Counts that this listing was opened: once, and never from a preview. */
function useOpened(type: string, id: string, { item, preview }: Own) {
  useEffect(() => { if (item && window.CCTaps && !preview) window.CCTaps.opened(type, id); }, [type, id, !!item]);
}
const wayTo = (item: Listed) => (window.CCLocation ? window.CCLocation.directionsFor(item).url as string : '');

interface PartsOfEvent { id: string; own: Own; photos: Photo[]; covered: boolean; ways: boolean; host: React.ReactNode; onPhoto: (index: number, from: Element) => void; onPick: (id: string, type: string) => void; onPage: (part?: string) => void; onFull?: () => void }
/**
 * What an event is made of under its buttons and its day, each part where its organiser put it: what people need to know with who runs it, the
 * Updates, the photos, their other events and posts, and their accounts. Updates that follow the facts keep the place they have always had
 * among them, right after what to bring (founder, 2026-12-24).
 */
function EventParts({ id, own: mine, photos, covered, ways, host, onPhoto, onPick, onPage, onFull }: PartsOfEvent) {
  const { app, item, display, waiting } = mine;
  const says = window.CCDetails.useDetails('event', item);
  useOpened('event', id, mine);
  if (!item) return null;
  const order: string[] = window.CCPortal.eventParts(display, waiting);
  const facts: Fact1[] = factsFor({ type: 'event', item, own: { events: [], posts: [] }, places: app.places, now: Date.now(), way: ways ? wayTo(item) : '', says, onPick, onPage: () => onPage() }).filter((f: Fact1) => f.key !== 'when');
  const among = order.indexOf('updates') === order.indexOf('details') + 1;
  const updates = h(Updates, { key: 'updates', ev: item, onFull: onFull || null, onPage: () => onPage('updates') });
  const lead = facts.filter((f) => f.key !== 'know' && f.key !== 'who');
  const out: React.ReactNode[] = [];
  let rows: string[] = [];
  const flush = () => {
    if (rows.length) out.push(h(Block, { key: 'rows:' + rows.join(), own: mine, type: 'event', part: 'all', only: rows, photos, covered, onPhoto, onPick }));
    rows = [];
  };
  order.forEach((k) => {
    if (k === 'details') {
      flush();
      out.push(h('div', { key: 'details', className: 'ex-own', 'data-own': 'event' }, h('div', { 'data-mv2': 'pull-facts' }, lead.map((f) => h(Fact, { key: f.key, f })), among ? updates : null, facts.slice(lead.length).map((f) => h(Fact, { key: f.key, f })))), host);
    } else if (k === 'updates') {
      if (!among) { flush(); out.push(h('div', { key: 'updates', className: 'ex-own' }, h('div', { 'data-mv2': 'pull-facts' }, updates))); }
    } else rows.push(k);
  });
  flush();
  return h(React.Fragment, null, out);
}

/**
 * Everything the owner of a Contributor's page or a place chose to add to it (founder, 2026-12-26: "don't leave out the other options orgs can
 * still decide to add"). What the listing's body says itself is left out: how long it is open, and what is coming up there.
 * says: the facts already said; ways: whether an address leads to directions (only over the map).
 */
function More({ id, type, says: said, ways, onPick, onPage }: { id: string; type: string; says: string[]; ways: boolean; onPick: (id: string, type: string) => void; onPage: (part?: string) => void }) {
  const mine = useOwn(id, type);
  const { app, item, stored, popUp, who, data } = mine;
  const { events, places, newsPosts } = app;
  const Sheet = window.MapV2Sheet;
  const Str = S();
  const contributor = type === 'contributor';
  const now = Date.now();
  const says = window.CCDetails.useDetails(type, item);
  const own = useMemo(() => ownRows(item, type, who ? who.id : item && item.organizerId, events, newsPosts, places, now), [item, type, who, events, newsPosts, places]);
  const moments: { id?: string }[] = contributor && data && window.CCMoments ? window.CCMoments.live(data.moments, now) : [];
  useOpened(type, id, mine);
  if (!item) return null;
  const tube: Account | undefined = contributor && data ? data.socials.find((a: Account) => a.platform === 'youtube') : undefined;
  const live = tube ? tube.items.find((v) => Sheet.videos.isLiveNow(v, now)) as { url: string } | undefined : undefined;
  const facts: Fact1[] = (live ? [{ key: 'live', icon: 'Play', title: Str.videos.liveNow, href: live.url }] : [])
    .concat(factsFor({ type, item, own, places, now, way: ways ? wayTo(item) : '', says, onPick, onPage: () => onPage() }).filter((f: Fact1) => said.indexOf(f.key) === -1));
  return h('div', { className: 'ex-own', 'data-own': type, ...window.CCLook.wear(mine.tones) },
    popUp ? h(window.PopUps.SpotCard, { popUp, contributor: stored, compact: true }) : null,
    contributor && item.openToCollaborate ? h('span', { 'data-mv2': 'collab-chip' }, Glyph({ name: 'Handshake', size: 14, 'aria-hidden': true }), Str.collaborate) : null,
    facts.length ? h('div', { 'data-mv2': 'pull-facts' }, facts.map((f) => h(Fact, { key: f.key, f }))) : null,
    moments.length ? h('section', { 'data-mv2': 'profile-row', 'data-row-kind': 'today', 'aria-label': Str.tabs.today },
      h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.today), h(Sheet.Moments, { moments, ownerId: id, now })) : null,
    h(Block, { own: mine, type, part: 'last', photos: [], covered: false, onPick }));
}

export const ListingPullUp = { More, EventParts, Block, usePhotos, useOwn, ownRows, factsFor };
window.ListingPullUp = ListingPullUp;
