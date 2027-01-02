// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the full Place page and the full Event page
//  ------------------------------------------------------------------
//  What "See full page" opens for a place or an event. Both wear the Contributor page's own top (PageHero: the photo fading into the
//  page, the plate, the name, who runs it, the four buttons of listing-actions.tsx) and a switch under it (founder, 2026-12-23), so
//  the page is short to read and each part has a picture of its own behind it. A part, or a tab, with nothing in it is not drawn.
//
//    Place   Visit: words, round social links, address and open hours, serving, About, photos. What's on: events here, coming and
//            past. Socials: the owner's connected accounts, their posts, and what visitors shared once the owner approved it
//            (place-posts.tsx, migration 223)
//    Event   Details: words, when, where and what for, what to bring, the newest update in one line, who hosts, more dates.
//            Socials: the organiser's updates (event-updates.tsx, migration 226), their connected accounts, where to follow the
//            event. Who's going: the counts, friends who are considering, people attending. Photos
//
//  WHERE IT SHOWS. On a phone (and on any narrow window) the Event is a screen of its own with a way back. On a wide window it is a
//  block pop-up over the blurred map (the same stage and cheap snapshot blur Explore and Me use: shell.tsx MapStage over='event').
//
//  DATA. Everything comes from the store (the listing, its owner, the events and posts) and the owner's one detail fetch, shared with
//  the Contributor page (ContributorProfile.useDetail). Nothing is read from another app's tables. What the data cannot say yet
//  (an event's linked place, its purpose and what to bring, reactions and comments on posts, a place's About sections and services)
//  is simply not drawn: see docs/connect-card-page-review.md.
//
//  SAFETY. Links that leave Connect are https only with rel="noopener noreferrer". Text from a listing is rendered as text.
//  Text: MapV2Strings.sheet.lp. Styles: assets/map-v2.css, "Place and Event pages". Pure helpers are unit-tested in
//  src/__tests__/frontend/listingPages.test.tsx.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';

const h = React.createElement;
const { useState, useEffect, useRef, useMemo } = React;

const L = () => window.MapV2Strings.sheet.lp;
const EVENTS_CAP = 24;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;   // a saved listing; one being written has no such id yet

// ── pure helpers ──────────────────────────────────────────────────

/**
 * A Place's events split into those still to come (or on now) and those done, from its associated event ids, each list in date
 * order (upcoming soonest first, past newest first), at most EVENTS_CAP of each. `isPast` is DATA.isPastEvent.
 */
function eventsHere(place, events, isPast: Fn) {
  const ids = new Set(Array.isArray(place && place.associatedEventIds) ? place.associatedEventIds : []);
  const at = (e) => Date.parse(e.startsAt || e.date || '') || 0;
  const mine = (Array.isArray(events) ? events : []).filter((e) => e && (ids.has(e.id) || (place && e.placeId && e.placeId === place.id)) && e.status !== 'cancelled');
  return {
    upcoming: mine.filter((e) => !isPast(e)).sort((a, b) => at(a) - at(b)).slice(0, EVENTS_CAP),
    past: mine.filter((e) => isPast(e)).sort((a, b) => at(b) - at(a)).slice(0, EVENTS_CAP),
  };
}

/** Is this Place the only one its owner has? (Then the owner's posts are, in effect, this place's posts.) */
function ownersOnlyPlace(place, places) {
  const owner = place && place.organizerId;
  if (!owner) return false;
  return (Array.isArray(places) ? places : []).filter((p) => p && p.organizerId === owner).length === 1;
}

/**
 * The place an event happens at: the one its organiser chose (placeId, migration 212) when it is on the list; else, for an
 * event saved before that, the single place of its owner that lists it. null otherwise.
 */
function placeOfEvent(ev, places) {
  if (ev && ev.placeId) {
    const chosen = (Array.isArray(places) ? places : []).find((p) => p && p.id === ev.placeId);
    if (chosen) return chosen;
  }
  const hits = (Array.isArray(places) ? places : []).filter((p) => p && Array.isArray(p.associatedEventIds) && p.associatedEventIds.indexOf(ev && ev.id) !== -1);
  return hits.length === 1 ? hits[0] : null;
}

/** The date line of an event: "Saturday 6 June · 09:00 – 11:00" (the end only when there is one). */
function whenLine(ev) {
  const d = Date.parse(ev && ev.date);
  const day = Number.isFinite(d) ? new Date(d).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }) : '';
  const range = ev && ev.time ? ev.time + (ev.endTime ? ' \u2013 ' + ev.endTime : '') : '';
  return [day, range].filter(Boolean).join(' \u00b7 ');
}

/** The category group a listing belongs to ('worship', 'serve', ...), '' when unknown: it picks the page's accent colour. */
function groupOf(item) {
  return window.MapV2Explore && window.MapV2Explore.groupOf ? window.MapV2Explore.groupOf(item) : '';
}

// ── pieces ────────────────────────────────────────────────────────

function Block({ id, title, children, label }: { id: string; title: string; children?: React.ReactNode; label?: any }) {
  return h('section', { 'data-lp': 'section', 'data-section': id, 'aria-label': title || label },
    title ? h('h2', { 'data-lp': 'h' }, title) : null, children);
}

function Fact({ icon, label, children, part }: { icon: string; label: string; children?: React.ReactNode; part: string }) {
  const Icon = window.Icon;
  return h('div', { 'data-lp': 'fact', 'data-fact': part },
    h('span', { 'data-lp': 'fact-ico', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
    h('div', null, h('small', null, label), h('div', { 'data-lp': 'fact-val' }, children)));
}

/** Cost and the page to book on, among an event's or a place's facts (listing-details.tsx). */
function CostFact({ says, part }: { says: any; part: string }) {
  if (!says.cost && !says.booking) return null;
  const Str = L();
  return h(Fact, { icon: 'Ticket', part, label: says.cost ? Str.cost : Str.booking },
    says.cost ? h('span', null, [says.cost, says.costWords].filter(Boolean).join(' \u00b7 ')) : null,
    says.booking ? h('a', { 'data-lp': 'place-link', 'data-link': '', href: says.booking, target: '_blank', rel: 'noopener noreferrer' }, window.MapV2Strings.sheet.pull.book) : null);
}
const Know = ({ says }: { says: any }) => (says.know.length ? h(Block, { id: 'know', title: L().knowTitle },
  h('ul', { 'data-lp': 'bring' }, says.know.map((k) => h('li', { key: k }, k)))) : null);

/** The circular social and web buttons under the cover (the pull-up's own list, so the two never drift). */
function Circles({ item }: { item: any }) {
  const Icon = window.Icon;
  const links = window.MapV2Sheet && window.MapV2Sheet.circleLinks ? window.MapV2Sheet.circleLinks(item) : [];
  if (!links.length) return null;
  return h('div', { 'data-lp': 'circles', role: 'list', 'aria-label': L().circlesLabel },
    links.map((l) => h('a', {
      key: l.key, role: 'listitem', href: l.href, target: '_blank', rel: 'noopener noreferrer', 'data-lp': 'circle', 'data-platform': l.key,
      'aria-label': l.label, title: l.label,
    }, h(Icon, { name: l.icon, size: 18 }))));
}

function Cancelled({ text }: { text: string }) {
  return h('div', { role: 'status', 'data-lp': 'notice' }, h(window.Icon, { name: 'Ban', size: 16, 'aria-hidden': true }), text);
}

// Demo listings: everything owned by the no-login "Citizens Builder" Contributor (migration 215) is demo data that shows
// how Connect works (supabase/seeds/002_realistic_demo_pretoria.sql). Its page says so in one line and offers no Message
// button, because nobody reads that account's inbox. Pins and cards look like any other listing.
const DEMO_OWNER_ID = '5e1f0000-b017-4de2-8c11-000000000001';
function isDemo(item) {
  return !!item && item.organizerId === DEMO_OWNER_ID;
}

function DemoNote({ text }: { text: string }) {
  return h('p', { role: 'note', 'data-lp': 'notice', 'data-demo': '' }, h(window.Icon, { name: 'Info', size: 16, 'aria-hidden': true }), text);
}

/** The photos of a page, each opening full screen. */
function Photos({ images, title }: { images: any; title: string }) {
  return images.length ? h(Block, { id: 'gallery', title }, h(window.MapV2Gallery.Album, { images })) : null;
}

function Reader({ reading, posts, name, onClose }: { reading: any; posts: any; name: any; onClose: Fn }) {
  if (!reading || !window.MapV2News || !posts.some((p) => p.id === reading.id)) return null;
  return ReactDOM.createPortal(h(window.MapV2News.Reader, {
    post: posts.find((p) => p.id === reading.id), sourceName: name,
    strings: window.MapV2Strings.sheet.news, returnFocus: reading.from, onClose,
  }), document.body);
}

// ── the Place ─────────────────────────────────────────────────────

const page = () => window.MapV2Strings.sheet.lp.parts;
const reportOf = (type, item) => (window.CCReport
  ? h('div', { 'data-lp': 'report' }, h(window.CCReport.Action, { targetType: type, targetId: item.id, ownerId: item.organizerId })) : null);
/** Who runs a place or an event: the Contributor in the directory, or only a name. */
function hostOf(item, contributors) {
  const org = contributors.find((c) => c.id === item.organizerId) || null;
  return { org, name: (org && org.name) || item.organizerName || '' };
}

/**
 * The one page both kinds use: backdrop, hero, switch, panel. `parts`: [{ id, label, body }], already without the empty ones;
 * `plate`, `live`, `note`: see PageHero.Hero. `start`: the part it opens at; `onPart`: a ref that is given the way to open one. A page in the pop-up closes (onClose), any other goes back (onBack).
 */
function Shell({ type, id, item, plate, meta, live, chips, actions, parts, photos, onBack, onClose, start, onPart, toned }: { type: string; id: any; item: any; plate: any; meta: any; live: any; chips?: any; actions: any; parts: any; photos: any; onBack: any; onClose?: any; start?: any; onPart?: any; toned?: import('./look').Toned | null }) {
  const { go, contributors, places, preview } = window.useApp();
  const [at, setAt] = useState(start || '');
  useEffect(() => { if (start) setAt(start); }, [start]);
  if (onPart) onPart.current = setAt;
  const Str = L();
  const Hero = window.PageHero;
  const { org, name } = hostOf(item, contributors);
  // a place wears its own logo, else the picture of whoever runs it (founder, 2026-12-27 and 2026-12-29); an event keeps its day there, and that picture beside "By"
  const logo = type === 'place' && item.logo ? { src: item.logo, name: item.name, fit: 'contain' } : type === 'place' && org && org.profilePhoto ? { src: org.profilePhoto, name, fit: window.UI.logoFit(org.kind) } : null;
  const active = parts.some((p) => p.id === at) ? at : parts[0].id;
  const cat = window.DATA.getCategory(item.category);
  // Each part has a picture of its own while there are enough; the cover stands behind the rest.
  // With no photo of its own, its Contributor's cover stands there, as in the pull-up.
  const src = (i: number) => (photos[i] || photos[0] || {}).url || (org && org.coverPhoto) || '';
  // its own colours (`toned`: an event's, which come with its details), or those of the place an event is at when the same people run both, or of whoever runs it (look.tsx)
  const stands = type === 'event' ? placeOfEvent(item, places) : item;
  const tones = window.CCLook.tonesOf(toned, stands && (type === 'place' || stands.organizerId === item.organizerId) ? stands : null, org);
  const tone = tones.colour;
  const own = { colour: tone, logo: window.UI.safeUrl(item.logo || (org && org.profilePhoto)), whole: !!item.logo || (!!org && window.UI.logoFit(org.kind) === 'contain') };
  const covered = (photos[0] || {}).url ? item : org;
  // somebody chose what matters in the cover: then the cover is what stands there, on every part
  const spot = covered && covered.coverFocus;
  const layers = item.pagePlain && type === 'place' ? [{ src: '', cat, own }]
    : photos.length > 1 && !spot ? parts.map((p, i) => ({ id: p.id, src: src(i), cat })) : [{ src: src(0), cat, focus: spot, own: type === 'place' ? own : undefined }];
  return h('article', { 'data-mv2': 'cp', 'data-lp': 'page', 'data-listing': type + ':' + id, ...window.CCLook.wear(tones), 'data-cat': groupOf(item) || undefined, 'data-atmosphere': active },
    h(Hero.Backdrop, { layers, active }),
    onClose ? h('button', { type: 'button', 'data-lp': 'close', 'aria-label': Str.close, onClick: onClose }, h(window.Icon, { name: 'X', size: 18 })) : null,
    h(Hero.Hero, {
      back: onBack ? { label: Str.back, onClick: onBack } : null, plate: logo ? null : plate, logo, ring: logo ? item.moment : '', live,
      onFace: logo && !preview ? { label: window.MapV2Strings.ex.moment.press(name, item.moment || ''), onClick: () => window.MomentView.face(type as 'place' | 'event', id, item.organizerId || '') } : null, chips, title: item.title || item.name, meta,
      by: name ? {
        word: Str.by, name, src: org && org.profilePhoto, fit: org && window.UI.logoFit(org.kind), label: Str.openOwner(name), ring: logo ? '' : item.moment,
        onClick: org ? () => go('profile', { id: org.id }) : undefined,
      } : null,
      tiles: h(window.ListingActions.Tiles, { actions }),
    }),
    parts.length > 1 ? h(Hero.Switch, {
      items: parts.map((p) => ({ id: p.id, label: p.label })), active, onPick: setAt, label: page().label, idPrefix: 'lp', panelId: 'lp-panel', sticky: true,
    }) : null,
    h('div', {
      key: active, 'data-mv2': 'cp-panel', 'data-lp': 'body', 'data-tab': active, id: 'lp-panel',
      role: parts.length > 1 ? 'tabpanel' : undefined, 'aria-labelledby': parts.length > 1 ? 'lp-tab-' + active : undefined,
    }, (parts.find((p) => p.id === active) || parts[0]).body),
    reportOf(type, item));
}

/** The choice the Contributor behind a place or an event made for its buttons, and their page's own data. */
function useHost(type: string, item) {
  const app = window.useApp();
  const { contributors } = app;
  const org = item ? hostOf(item, contributors).org : null;
  const detail = window.ContributorProfile.useDetail(org && org.slug);
  const event = window.CCDetails.useSetOut(type, item);
  const display = window.CCPortal.withOwn(app.previewDisplay || (detail.data ? detail.data.display : null), type, type === 'place' ? item && item.look : event.own);
  const actions = window.ListingActions.useActions({ type, item, owner: org, display, waiting: event.waiting || (!app.preview && detail.status === 'loading'), page: true });
  return { org, detail: detail.data || {}, actions, display, toned: window.CCLook.ofEvent(event.own) };
}

function PlaceBody({ id, pl, onBack }: { id: any; pl: any; onBack?: any }) {
  const app = window.useApp();
  const { events, places, newsPosts, go } = app;
  const Str = L();
  const CP = window.ContributorProfile;
  const [reading, setReading] = useState(null);
  const { org, detail, actions, display } = useHost('place', pl);
  // the order this one place was given (place_looks): its rows then stand on the first part, as they do on the map
  const order = pl.look && pl.look.sections ? window.CCPortal.chosenOrder(display, 'place') : null;
  const says = window.CCDetails.useDetails('place', pl);
  const X = window.ListingLines;
  const extras = X.useExtras('place', pl);
  const gap = X.useGap();          // the empty spots of the Details list
  const cat = window.DATA.getCategory(pl.category);
  // A post belongs to its owner, not to one of their places (news_posts has no place_id), so a Place shows its owner's
  // posts only when it is the owner's one place; otherwise they stay on the owner's own page (QA review, 2026-12-22).
  const posts = useMemo(() => (org && ownersOnlyPlace(pl, places)
    ? (newsPosts || []).filter((n) => n && n.contributorId === org.id).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 12)
    : []), [newsPosts, org, pl, places]);
  const accounts = useMemo(() => CP.socialGalleryFrom(detail.social), [detail]);
  const photos = window.MapV2Gallery.photosOf(pl);
  const here = eventsHere(pl, events, window.DATA.isPastEvent);
  const demo = isDemo(pl);
  const closed = pl.status === 'cancelled';
  const open = pl.openHours && window.MapV2Time ? window.MapV2Time.openState(pl.openHours, Date.now(), undefined, pl.closedOn) : null;
  const openNow = open && open.status !== 'unknown' ? open : null;
  // the next day it is shut although its week says open, a month ahead at most
  const nextClosed = openNow && (pl.closedOn || []).find((d: string) => { const at = Date.parse(d + 'T10:00:00Z'); return at > Date.now() - 12 * 3600000 && at < Date.now() + 31 * 86400000; });
  const followers = window.UI.followerBucket(pl.followerCount);
  const eventCards = (list) => h('div', { 'data-mv2': 'cp-grid' }, list.map((e) => h(CP.EventTile, { key: e.id, e, go })));

  const said = (key: string, usual: string) => (order && order.titles[key]) || usual;
  const rows: Record<string, ReactNode> = {
    gallery: h(Photos, { key: 'gallery', images: photos, title: said('gallery', Str.gallery) }),
    events: here.upcoming.length ? h(Block, { key: 'events', id: 'events-here', title: said('events', Str.upcoming) }, eventCards(here.upcoming)) : null,
    socials: accounts.length ? h(CP.SocialStrip, { key: 'socials', items: accounts, owner: org ? org.id : undefined, tone: window.CCLook.toneOf(org), title: order ? order.titles.socials : undefined }) : null,
    posts: posts.length ? h(Block, { key: 'posts', id: 'posts', title: '', label: said('posts', Str.posts) }, h(CP.PostStrip, { posts, title: said('posts', Str.posts), id: 'lp-posts', onRead: (pid: string, from: Element) => setReading({ id: pid, from }) })) : null,
  };
  const visit = h(React.Fragment, null,
    closed ? h(Cancelled, { text: Str.cancelledPlace }) : null,
    demo ? h(DemoNote, { text: Str.demoPlace }) : null,
    pl.description ? h('p', { 'data-lp': 'desc' }, pl.description) : null,
    h(X.First, { x: extras }),
    h(Circles, { item: pl }), gap('web'), gap('contact'),
    (pl.address || pl.openHours || says.booking) ? h('div', { 'data-lp': 'facts' },
      pl.address ? h(Fact, { icon: 'MapPin', part: 'where', label: Str.address }, pl.address) : null,
      pl.openHours ? h(Fact, { icon: 'Clock', part: 'hours', label: Str.hours },
        pl.openHours, openNow ? h('span', { 'data-lp': 'open', 'data-open': openNow.status }, ' \u00b7 ' + openNow.text) : null,
        nextClosed ? h('small', { 'data-lp': 'sub' }, Str.lines.closed(new Date(nextClosed + 'T10:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }))) : null) : null,
      h(CostFact, { says, part: 'booking' })) : null,
    gap('where'), gap('hours'), gap('book'),
    h(X.Rest, { x: extras }, gap('lines')),
    h(Know, { says }), gap('know'),
    extras.offers.length ? h(Block, { id: 'offers', title: Str.offersTitle }, h(X.Offers, { list: extras.offers })) : gap('offers'),
    pl.volunteeringEnabled && !closed ? h('div', { 'data-lp': 'serve' },
      h('p', null, Str.servePlace),
      h(window.PageHero.Button, { icon: 'HandHeart', label: Str.volunteer, onClick: () => app.applyToVolunteer('place', id, org && org.slug) })) : null,
    gap('helps'),
    window.AboutSections ? h(window.AboutSections.View, { contributorId: pl.organizerId, placeId: id, said: pl.about, Wrap: Block }) : null, gap('story'),
    order ? order.keys.map((k) => rows[k]) : rows.gallery);
  const on = (here.upcoming.length && !order) || here.past.length ? h(React.Fragment, null,
    here.upcoming.length && !order ? rows.events : null,
    here.past.length ? h(Block, { id: 'events-past', title: Str.past }, eventCards(here.past)) : null) : null;
  const visitors = !!window.CCPlacePosts && !closed;   // visitors can share here, so the part is never empty
  const socials = (!order && (accounts.length || posts.length)) || visitors ? h(React.Fragment, null,
    order ? null : rows.socials, order ? null : rows.posts,
    visitors ? h(window.CCPlacePosts.Section, { placeId: id, ownerId: pl.organizerId, demo, closed, Wrap: Block }) : null) : null;

  return h(React.Fragment, null,
    h(Shell, {
      type: 'place', id, item: pl, actions, photos, onBack, plate: { icon: (cat && cat.icon) || 'MapPin' },
      meta: [{ id: 'kind', text: Str.placeLabel }, { id: 'cat', text: cat ? cat.name : '' }, { id: 'fans', part: 'followers', text: followers ? Str.followersLine(followers) : '' }],
      live: openNow && openNow.status === 'open' ? { text: openNow.text } : null,
      parts: [{ id: 'visit', label: page().visit, body: visit }, on && { id: 'on', label: page().on, body: on },
        socials && { id: 'socials', label: page().socials, body: socials }].filter(Boolean),
    }),
    h(Reader, { reading, posts, name: org ? org.name : pl.name, onClose: () => setReading(null) }));
}

// ── the Event ─────────────────────────────────────────────────────

/** `part`: the part of the page to open at, or 'updates' for those themselves; `update`: the one update someone was sent a link to (it opens Socials). */
function EventBody({ id, ev, onBack, onClose, part, update }: { id: any; ev: any; onBack?: any; onClose?: Fn; part?: any; update?: any }) {
  const app = window.useApp();
  const { contributors, places, startConversationWith, realUser, myProfileMeta, user, toast, go } = app;
  const Str = L();
  const { org, detail, actions, toned } = useHost('event', ev);
  const says = window.CCDetails.useDetails('event', ev);
  const CP = window.ContributorProfile;
  const accounts = useMemo(() => CP.socialGalleryFrom(detail.social), [detail]);
  const updates = window.EventUpdates.useUpdates(id);
  const toPart = useRef(null);
  const cat = window.DATA.getCategory(ev.category);
  const coHosts = (Array.isArray(ev.coHostIds) ? ev.coHostIds : []).map((cid) => contributors.find((c) => c.id === cid)).filter(Boolean);
  const hosts = (org ? [{ c: org, word: Str.host }] : []).concat(coHosts.map((c) => ({ c, word: Str.coHost })));
  const nudgeable = !!realUser && window.CCConvince.eligibleEvent(ev);
  const sharesConsidering = !(myProfileMeta && myProfileMeta.notificationPrefs && myProfileMeta.notificationPrefs.share_considering === false);
  const place = placeOfEvent(ev, places);
  const when = whenLine(ev);
  const placeText = ev.location || '';
  const photos = window.MapV2Gallery.photosOf(ev);
  const real = UUID_RE.test(id);
  const dates = window.CCStudio.otherDates(ev, app.events, Date.now());   // made together with this one (store.tsx addDates)

  const details = h(React.Fragment, null,
    ev.status === 'cancelled' ? h(Cancelled, { text: Str.cancelledEvent }) : null,
    isDemo(ev) ? h(DemoNote, { text: Str.demoEvent }) : null,
    ev.description ? h('p', { 'data-lp': 'desc' }, ev.description) : null,
    (when || placeText || ev.address || ev.purpose || says.cost || says.booking) ? h('div', { 'data-lp': 'facts' },
      when ? h(Fact, { icon: 'Calendar', part: 'when', label: Str.when }, when) : null,
      (placeText || ev.address) ? h(Fact, { icon: ev.isMobile ? 'Route' : 'MapPin', part: 'where', label: ev.isMobile ? Str.route : Str.where },
        place
          ? h('button', { type: 'button', 'data-lp': 'place-link', 'data-link': '', onClick: () => go('place', { id: place.id }) }, place.name)
          : placeText,
        ev.address && ev.address !== placeText ? h('small', { 'data-lp': 'sub' }, ev.address) : null) : null,
      ev.purpose ? h(Fact, { icon: 'Target', part: 'purpose', label: Str.purposeLabel }, ev.purpose) : null,
      h(CostFact, { says, part: 'cost' }),
      says.live && ev.maxGuests ? h(Fact, { icon: 'Users', part: 'room', label: Str.room }, Str.roomFor(Number(ev.maxGuests))) : null) : null,
    Array.isArray(ev.bringItems) && ev.bringItems.length ? h(Block, { id: 'bring', title: Str.bringTitle },
      h('ul', { 'data-lp': 'bring' }, ev.bringItems.map((b, i) => h('li', { key: i }, b))),
      real && window.CCEngagement && h(window.CCEngagement.Engagement, { type: 'event_bring', id: ev.id || id, ownerId: ev.organizerId })) : null,
    h(window.EventUpdates.Strip, { updates, ownerId: ev.organizerId, onPress: () => { if (toPart.current) toPart.current('socials'); setToPosts((n) => n + 1); } }),
    h(Know, { says }),
    // the note over the pin that is not an update: Connect's own line when the time or the place changed
    ev.broadcast && updates.state !== 'loading' && !updates.rows.some((u) => u.body.indexOf(ev.broadcast.message) === 0) ? h('div', { 'data-lp': 'broadcast' },
      h('span', { 'data-lp': 'broadcast-ico', 'aria-hidden': 'true' }, h(window.Icon, { name: 'Megaphone', size: 14 })),
      h('div', null, h('small', null, Str.latestBroadcast), h('p', null, ev.broadcast.message))) : null,
    hosts.length ? h(Block, { id: 'hosts', title: Str.hostedBy }, h('div', { 'data-lp': 'hosts' }, hosts.map(({ c, word }, i) => h('button', {
      key: c.id, type: 'button', 'data-cohost-row': org && !i ? undefined : c.id, 'data-lp': 'host', onClick: () => go('profile', { id: c.id }),
    },
      h(window.UI.Avatar, { src: c.profilePhoto, name: c.name, size: 40, rounded: 'full', fit: window.UI.logoFit(c.kind) }),
      h('span', null, h('b', null, c.name), h('small', null, word)))))) : null,
    dates.length ? h(Block, { id: 'dates', title: Str.upcomingDates },
      h('ul', { 'data-lp': 'dates', role: 'list' }, dates.map((d) => h('li', { key: d.id }, h('button', { type: 'button', onClick: () => go('event', { id: d.id }) }, window.MapV2Time.dateLine(d.startsAt)))))) : null);
  const posts = updates.rows.length > 0 || updates.state === 'error' || window.EventUpdates.roleOn(app, ev.organizerId).runs;
  // somebody who asked for the updates sees them, not the top of the page they are on (founder, 2026-12-29)
  const [toPosts, setToPosts] = useState(part === 'updates' ? 1 : 0);
  const here = posts && updates.state !== 'loading';
  useEffect(() => {
    if (!toPosts || !here) return undefined;
    const frame = window.requestAnimationFrame(() => {
      const el = document.querySelector<HTMLElement>("[data-lp='page'][data-listing='event:" + id + "'] [data-section='updates']");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'start' });
    });
    return () => window.cancelAnimationFrame(frame);
  }, [toPosts, here, id]);
  const links = Object.keys(ev.socials || {}).some((k) => ev.socials[k]);
  const socials = updates.state !== 'loading' && ((posts && updates.state !== 'off') || accounts.length || links) ? h(React.Fragment, null,
    posts ? h(Block, { id: 'updates', title: window.MapV2Strings.sheet.updates.heading }, h(window.EventUpdates.Feed, { eventId: id, ownerId: ev.organizerId, updates, focusId: update })) : null,
    accounts.length ? h(CP.SocialStrip, { items: accounts, owner: org ? org.id : undefined, tone: window.CCLook.toneOf(org) }) : null,
    h(window.UI.SocialLinks, { socials: ev.socials, label: Str.followEvent })) : null;
  const known = window.DATA.eventCounts(ev);
  const people = h(React.Fragment, null,
    known ? h('p', { 'data-lp': 'counts' }, Str.counts(known.connected, known.considering)) : null,
    nudgeable ? h(window.ConsiderNote, { shared: sharesConsidering, onOpenSettings: () => go('settings') }) : null,
    nudgeable ? h(window.FriendsConsidering, { sb: window.CC_SUPABASE, eventId: id, eventTitle: ev.title, me: realUser.id, myName: realUser.nameIsFallback ? '' : (user && user.name) || '', authedFetch: window.authedFetch, toast }) : null,
    real && window.PeopleAttending ? h(window.PeopleAttending, { sb: window.CC_SUPABASE, eventId: id, go, startConversationWith, empty: Str.peopleNone }) : null);

  return h(Shell, {
    type: 'event', id, item: ev, actions, photos, toned, onBack, onClose,
    plate: window.MapV2Time.dateParts(ev.startsAt || ev.date) || { icon: (cat && cat.icon) || 'Calendar' },
    meta: [{ id: 'kind', text: Str.eventLabel }, { id: 'cat', text: cat ? cat.name : '' }],
    live: ev.isLive ? { text: Str.live } : null,
    chips: [ev.isMobile ? { id: 'route', icon: 'Route', label: Str.route } : null],
    start: update || part === 'updates' ? 'socials' : part, onPart: toPart,
    parts: [{ id: 'details', label: page().details, body: details }, socials && { id: 'socials', label: page().socials, body: socials }, { id: 'people', label: page().people, body: people },
      photos.length ? { id: 'photos', label: page().photos, body: h(Photos, { images: photos, title: Str.gallery }) } : null].filter(Boolean),
  });
}

function useEvent(id) {
  const app = window.useApp();
  const ev = app.findEvent(id);
  useEffect(() => { app.trackImpression(id); if (window.CCTaps) window.CCTaps.opened('event', id); }, [id]);
  return { app, ev, loading: !ev && app.entityStatus('event', id) === 'loading' };
}

/** The Event as a screen of its own (a phone, or any narrow window). Back returns to the screen before it. */
function EventPage({ id, part, update }: { id: any; part: any; update: any }) {
  const { app, ev, loading } = useEvent(id);
  const Parts = window.ProfileParts;
  if (!ev) return loading ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'CalendarX', title: L().notFoundEvent });
  return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'event', 'data-lp-screen': '' },
    h(Parts.Scroll, null,
      h(EventBody, { id, ev, part, update, onBack: app.goBack })));
}

/**
 * The Event as a block pop-up over the blurred map (a wide window). Escape, the X or a press on the veil close it; focus goes into
 * the pop-up and comes back to where it was.
 */
function EventPopup({ id, part, update }: { id?: any; part?: any; update?: any }) {
  const { app, ev, loading } = useEvent(id);
  const Parts = window.ProfileParts;
  const card = useRef(null);
  const close = () => app.goBack();
  useEffect(() => {
    const from = document.activeElement as HTMLElement;
    if (card.current) card.current.focus({ preventScroll: true });
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); app.goBack(); } };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
    };
  }, []);
  return h('div', { 'data-lp': 'popup-veil', onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) close(); } },
    h('div', {
      ref: card, tabIndex: -1, role: 'dialog', 'aria-modal': 'true', 'aria-label': ev ? ev.title : L().eventLabel,
      'data-lp': 'popup', 'data-screen': 'event', 'data-lp-screen': '',
    },
      !ev
        ? h('div', { 'data-lp': 'popup-empty' },
          loading ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'CalendarX', title: L().notFoundEvent }),
          h('button', { type: 'button', 'data-lp': 'close', 'aria-label': L().close, onClick: close }, h(window.Icon, { name: 'X', size: 18 })))
        : h(EventBody, { id, ev, part, update, onClose: close })));
}

/** The Place as a screen of its own, on every width. Back returns to the screen before it. */
function PlacePage({ id }: { id: any }) {
  const app = window.useApp();
  const Parts = window.ProfileParts;
  useEffect(() => { if (window.CCTaps) window.CCTaps.opened('place', id); }, [id]);
  const pl = app.findPlace(id);
  if (!pl) return app.entityStatus('place', id) === 'loading' ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'MapPinOff', title: L().notFoundPlace });
  return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'place', 'data-lp-screen': '' },
    h(Parts.Scroll, null, h(PlaceBody, { id, pl, onBack: app.goBack })));
}

export const ListingPages = { PlacePage, EventPage, EventPopup, PlaceBody, EventBody, eventsHere, placeOfEvent, ownersOnlyPlace, whenLine, isDemo, DEMO_OWNER_ID };
window.ListingPages = ListingPages;
