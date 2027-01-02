// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor's full profile page
//  ------------------------------------------------------------------
//  THE page every "View Full Profile" opens (the map sheet, the Explore preview and list, a card, a shared /c/<slug> link):
//  profiles.tsx's ContributorProfilePage hands over to Page below, so there is one profile and no second layout to drift.
//
//  Layout (founder spec, 2026-12-17: "as if the Contributor page is its own web page. Spacious, using fades, light."): the
//  cover photo is the page's backdrop and fades out from the top to the middle of the page, with the logo, the name and its
//  verified tick, kind / category / area, the numbers, the description and the actions (Connect, Message, Volunteer, Share)
//  over it. Under it an Atmosphere switch picks what the page shows: Profile or Socials. A section with nothing in it is not
//  drawn, and the switch itself is not drawn when there is nothing to put under Socials.
//    Profile   social logos first, the places and events they own, services, who they collaborate with, the team, activity in
//              the community (derived from the listing's own data: quiet rows, nothing to press), where you can serve (places
//              and events that are open to volunteers), contact, photos
//    Socials   today's notes (a live Moment), their posts on Connect (the shared news reader), and the photos and videos of their
//              connected accounts, one sideways strip for each platform
//
//  DATA. The listing, its events, places and posts come from the app store. What the store does not carry (the follower bucket,
//  the services, the connected social accounts) comes from GET /api/v1/contributors/<slug>, once per session, behind the page:
//  the page never waits for it. The social strip reads `data.social` of that response (PR #453, migrations 209 and 210:
//  { youtube | instagram | facebook: { title, handle, url, verified, items: [{ id, kind, title, url, thumbnail, published_at,
//  starts_at }] } }). Until that ships the field is absent, the strip has nothing and so is not drawn; nothing else changes.
//
//  SAFETY. A link that leaves Connect is https only, with rel="noopener noreferrer" (never a javascript:, data: or http: address,
//  never a user name in the address). Pictures are https or a path on this site. No embed (no iframe, no script from a platform):
//  a tile is a link to the platform's own page. Text from a platform is rendered as text.
//
//  Pure helpers (httpsUrl, socialLinks, socialGalleryFrom, badgesFor, servicesFrom, areaOf, atmospheresFor, serveFrom) are unit-tested in
//  contributorProfile.test.tsx. Text: MapV2Strings.sheet.cp. Styles: assets/map-v2.css, "Contributor profile page".
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';

const h = React.createElement;
const { useState, useEffect, useMemo } = React;

const S = () => window.MapV2Strings.sheet.cp;
const T = () => window.MapV2Time;
const Words = () => window.MapV2Strings.sheet;
const GALLERY_CAP = 24;
const SERVICES_CAP = 24;
const platformKeys = () => (window.MapV2Sheet && window.MapV2Sheet.videos && window.MapV2Sheet.videos.PLATFORMS) || [];   // one list, the sheet's
const DETAIL = new Map();   // slug -> { followers, services, social }: one fetch per slug per session

// ── pure helpers ──────────────────────────────────────────────────

/** An https address with a host and no user name or password, normalised; '' for anything else. */
function httpsUrl(u: string) {
  const t = String(u == null ? '' : u).trim();
  if (!/^https:\/\//i.test(t)) return '';
  try {
    const p = new URL(t);
    return p.protocol === 'https:' && p.hostname && !p.username && !p.password ? p.href : '';
  } catch (e) { return ''; }
}
/**
 * The logos for About: every handle the listing stores, in the table's order, then a connected account (PR #453) whose platform
 * is not stored yet. { key, label, icon, href, text }. A value whose link cannot be made safe is dropped.
 */
function socialLinks(socials, connected) {
  const D = window.DATA;
  const out = [];
  if (!D || !D.SOCIAL_PLATFORMS) return out;
  D.SOCIAL_PLATFORMS.forEach((p) => {
    const v = socials && socials[p.key];
    if (!v || !String(v).trim()) return;
    const href = httpsUrl(p.urlFor(v));
    if (href) out.push({ key: p.key, label: p.label, icon: p.icon, href, text: D.socialDisplay(p.key, v) });
  });
  platformKeys().forEach((key) => {
    const a = connected && connected[key];
    if (!a || typeof a !== 'object' || out.some((l) => l.key === key)) return;
    const href = httpsUrl(a.url);
    const p = D.getSocialPlatform(key);
    if (href) out.push({ key, label: p.label, icon: p.icon, href, text: typeof a.handle === 'string' && a.handle ? '@' + a.handle.replace(/^@/, '') : '' });
  });
  return out;
}

/**
 * The photos and videos of the connected accounts (PR #453's `social`) as one list: live now first, then newest. Each item is
 * the sheet's own shape ({ id, kind, title, url, thumbnail, published_at, starts_at }) plus `platform`. The sheet's reader
 * (MapV2Sheet.videos.socialsOf) drops an item with no usable link; this keeps only https links and https pictures on top of that.
 * At most GALLERY_CAP. [] for anything that is not the expected shape, and while the connected accounts are not on this build.
 */
function socialGalleryFrom(social) {
  const V = window.MapV2Sheet && window.MapV2Sheet.videos;
  if (!V || !social || typeof social !== 'object') return [];
  const out = [];
  V.socialsOf(social).forEach((acc) => {
    acc.items.forEach((v) => {
      const url = httpsUrl(v.url);
      if (!url) return;
      out.push(Object.assign({}, v, { id: acc.platform + ':' + v.id, platform: acc.platform, url, thumbnail: httpsUrl(v.thumbnail) || null }));
    });
  });
  const at = (v) => Date.parse(v.published_at || v.starts_at || '') || 0;
  out.sort((a, b) => Number(b.kind === 'live_now') - Number(a.kind === 'live_now') || at(b) - at(a));
  return out.slice(0, GALLERY_CAP);
}

/** The service names: strings only, trimmed, each once (any case), at most SERVICES_CAP. */
function servicesFrom(list) {
  const seen = new Set();
  const out = [];
  (Array.isArray(list) ? list : []).forEach((v) => {
    const t = typeof v === 'string' ? v.trim() : '';
    const k = t.toLowerCase();
    if (!t || t.length > 100 || seen.has(k) || out.length >= SERVICES_CAP) return;
    seen.add(k);
    out.push(t);
  });
  return out;
}

/** The town or suburb of an address: its last comma-separated part, when there is more than one. */
function areaOf(address) {
  const parts = String(address || '').split(',').map((s) => s.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

/**
 * What the listing has earned, derived only from its own data (never a score, never a count of followers). Order is fixed.
 * facts: { openToCollaborate, events (all it hosts), onMap, createdAt }. Returns [{ id, label }].
 */
function badgesFor(facts) {
  const B = S().badges;
  const out = [];
  if (facts.openToCollaborate) out.push({ id: 'collaborate', icon: 'Handshake', label: B.collaborate });
  if (facts.events > 0) out.push({ id: 'hostsEvents', icon: 'CalendarDays', label: B.hostsEvents });
  if (facts.onMap) out.push({ id: 'onMap', icon: 'MapPin', label: B.onMap });
  const year = new Date(facts.createdAt || '').getUTCFullYear();
  if (Number.isFinite(year) && year > 2000) out.push({ id: 'since', icon: 'Sprout', label: B.since(year) });
  return out;
}

/** The atmospheres to offer: Profile always, Socials only when it holds something (notes, posts or a connected account). */
function atmospheresFor(counts) {
  const out = ['profile'];
  if (counts.notes > 0 || counts.posts > 0 || counts.accounts > 0) out.push('socials');
  return out;
}

/**
 * Where a person can serve with this Contributor: their places and upcoming events that are open to volunteers, soonest events
 * after places. Cancelled or past ones never appear. Returns [{ type, id, name }].
 */
function serveFrom(places, events) {
  const out = [];
  (Array.isArray(places) ? places : []).forEach((p) => { if (p && p.volunteeringEnabled && p.status !== 'cancelled') out.push({ type: 'place', id: p.id, name: p.name }); });
  (Array.isArray(events) ? events : []).forEach((e) => { if (e && e.volunteeringEnabled && e.status !== 'cancelled') out.push({ type: 'event', id: e.id, name: e.title }); });
  return out;
}

// ── what the store does not carry ─────────────────────────────────

/** again: a number that goes up when it has to be read once more (after forget). */
function useDetail(slug, again = 0) {
  const [st, setSt] = useState(() => (slug && DETAIL.has(slug) ? { status: 'ok', data: DETAIL.get(slug) } : { status: slug ? 'loading' : 'idle', data: null }));
  useEffect(() => {
    if (!slug) { setSt({ status: 'idle', data: null }); return undefined; }
    if (DETAIL.has(slug)) { setSt({ status: 'ok', data: DETAIL.get(slug) }); return undefined; }
    let live = true;
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    fetch(base + '/api/v1/contributors/' + encodeURIComponent(slug))
      .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
      .then((j) => {
        const d = j && j.data && !Array.isArray(j.data) ? j.data : {};
        const counts = d.counts || {};
        const data = {
          followers: counts.followers == null || !Number.isFinite(Number(counts.followers)) ? null : Number(counts.followers),
          services: servicesFrom(d.services),
          moments: Array.isArray(d.moments) ? d.moments : [],
          social: d.social && typeof d.social === 'object' ? d.social : null,
          display: d.display && typeof d.display === 'object' ? d.display : null,
        };
        DETAIL.set(slug, data);
        if (live) setSt({ status: 'ok', data });
      })
      .catch(() => { if (live) setSt({ status: 'error', data: null }); });
    return () => { live = false; };
  }, [slug, again]);
  return st;
}

// ── pieces ────────────────────────────────────────────────────────

function Section({ id, title, children, label }: { id: string; title: string; children?: React.ReactNode; label?: any }) {
  return h('section', { 'data-mv2': 'cp-section', 'data-section': id, 'aria-label': title || label },
    title ? h('h2', { 'data-mv2': 'cp-h' }, title) : null, children);
}

function SocialLogos({ links }: { links: any }) {
  const Icon = window.Icon;
  if (!links.length) return null;
  return h('ul', { 'data-mv2': 'cp-socials', role: 'list', 'aria-label': S().socials },
    links.map((l) => h('li', { key: l.key },
      h('a', {
        href: l.href, target: '_blank', rel: 'noopener noreferrer', 'data-mv2': 'cp-social', 'data-platform': l.key,
        'aria-label': l.text ? l.label + ' — ' + l.text : l.label, title: l.label,
      }, h(Icon, { name: l.icon, size: 20 })))));
}

/** One of their own posts, as it is written on Connect (store.tsx). */
interface Post { id: string; title?: string; body?: string; date?: string; image?: string | null; media?: { url: string; alt?: string }[] | null; momentLive?: boolean }
/**
 * What they posted themselves: one sideways row, folded until it is opened, as the rows from their social accounts are (founder, 2026-12-29).
 * For their page and for their one place (listing-pages.tsx). A press on a card opens the whole post.
 */
function PostStrip({ posts, title, id, open, onRead }: { posts: Post[]; title: string; id: string; open?: boolean; onRead: (post: string, from: Element) => void }) {
  const XP = window.MapV2Strings.explore.panel;
  const card = (n: Post) => {
    const media = (Array.isArray(n.media) && n.media.length ? n.media : [{ url: n.image || '', alt: '' }]).map((m) => ({ url: window.UI.safeUrl(m.url), alt: m.alt || '' })).filter((m) => m.url).slice(0, 4);
    const pics = media.map((m, i) => h('img', { key: i, src: m.url, alt: m.alt, loading: 'lazy' }));
    return h('button', { type: 'button', 'aria-haspopup': 'dialog', 'data-mv2': 'cp-post-card', onClick: (e: React.MouseEvent<HTMLButtonElement>) => onRead(n.id, e.currentTarget) },
      h('div', { 'data-mv2': 'cp-post-head' },
        h('p', { 'data-mv2': 'cp-post-title' }, n.title),
        h('span', null, n.date ? new Date(n.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')),
      n.momentLive ? h('span', { 'data-moment-live': '', className: 'text-[10px] font-bold' }, S().momentLive) : null,
      pics.length > 1 ? h('div', { 'data-mv2': 'cp-post-grid' }, pics) : pics,
      h('p', { 'data-mv2': 'cp-post-body', className: 'whitespace-pre-line line-clamp-3' }, n.body));
  };
  return h(window.MapV2Row.Fold, { icon: 'Newspaper', title, level: 'h2', begin: open, children: () => h(window.MapV2Row.Row, {
    items: posts, idPrefix: id, nav: 'float', keyOf: (n: Post) => n.id, render: card,
    strings: { label: title, scrollLeft: XP.scrollLeft, scrollRight: XP.scrollRight },
  }) });
}

/**
 * The photos and videos of the connected accounts: one sideways row of the sheet's own video cards for each platform, folded until it is
 * opened, under one heading. `items` is socialGalleryFrom's list; `owner` is whose they are and `tone` their colour: a press then opens one here.
 */
function SocialStrip({ items, title, owner, tone }: { items: any; title?: string; owner?: string; tone?: string }) {
  const Str = S();
  const V = window.MapV2Sheet && window.MapV2Sheet.videos;
  if (!items.length || !V || !window.MapV2Row) return null;
  const XP = (window.MapV2Strings.explore && window.MapV2Strings.explore.panel) || ({} as any);
  const now = Date.now();
  const platforms = platformKeys().filter((p) => items.some((v) => v.platform === p));
  return h(Section, { id: 'social-posts', title: title || Str.socialPosts },
    platforms.map((p) => {
      const label = Words().socials[p].source;
      const row = items.filter((v) => v.platform === p);
      return h('div', { key: p, 'data-mv2': 'cp-strip', 'data-social': p, 'data-platform': p },
        h(window.MapV2Row.Fold, { icon: window.MapV2Sheet.SOCIAL_ICONS[p], title: label, children: () => h(window.MapV2Row.Row, {
          items: row, idPrefix: 'cp-social-' + p, nav: 'float', keyOf: (v) => v.id,
          strings: { label: Str.accountsLabel(label), scrollLeft: XP.scrollLeft || '', scrollRight: XP.scrollRight || '' },
          render: (v) => V.card(v, now, 'cp-social-' + v.platform.charAt(0) + '-', label, p, owner ? { owner, items: row, tone } : undefined),
        }) }));
    }));
}

function Row({ icon, label, children }: { icon: string; label: string; children?: React.ReactNode }) {
  const Icon = window.Icon;
  return h('div', { 'data-mv2': 'cp-row' },
    h('span', { 'data-mv2': 'cp-row-ico', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
    h('div', null, h('small', null, label), h('div', { 'data-mv2': 'cp-row-val' }, children)));
}

function EventTile({ e, go }: { e: any; go: any }) {
  const t = Date.parse(e.startsAt || e.date || '');
  return h('button', { type: 'button', 'data-mv2': 'cp-tile', 'data-kind': 'event', onClick: () => go('event', { id: e.id }) },
    h('span', { 'data-mv2': 'cp-tile-media' }, h(window.UI.SmartImage, { src: e.coverPhoto, cat: window.DATA.getCategory(e.category), alt: '', className: 'w-full h-full' })),
    h('span', { 'data-mv2': 'cp-tile-body' },
      h('b', null, e.title),
      Number.isFinite(t) && T() ? h('small', null, T().dateLine(t)) : null));
}

function PlaceRow({ p, go, now }: { p: any; go: any; now: number }) {
  const Icon = window.Icon;
  const o = T() && p.openHours ? T().openState(p.openHours, now, undefined, p.closedOn) : { status: 'unknown', text: '' };
  return h('button', { type: 'button', 'data-mv2': 'cp-place', onClick: () => go('place', { id: p.id }) },
    h(window.UI.Avatar, { src: p.coverPhoto, name: p.name, size: 48, rounded: 'xl' }),
    h('span', { 'data-mv2': 'cp-place-body' },
      h('b', null, p.name),
      p.address ? h('small', null, p.address) : null,
      o.status !== 'unknown' ? h('span', { 'data-mv2': 'cp-open', 'data-open': o.status }, o.text) : null),
    h(Icon, { name: 'ChevronRight', size: 16, 'aria-hidden': true }));
}

const PLACES_FIRST = 6;           // of theirs, before the rest is folded: an organisation can have fifty
function PlaceList({ list, go, now }: { list: { id: string }[]; go: Fn; now: number }) {
  const rows = (some: { id: string }[]) => h('div', { 'data-mv2': 'cp-list' }, some.map((p) => h(PlaceRow, { key: p.id, p, go, now })));
  if (list.length <= PLACES_FIRST + 1) return rows(list);
  return h(React.Fragment, null, rows(list.slice(0, PLACES_FIRST)),
    h('details', { 'data-mv2': 'line-rest' }, h('summary', null, window.MapV2Strings.sheet.lp.lines.more(list.length - PLACES_FIRST), h(window.Icon, { name: 'ChevronDown', size: 18, 'aria-hidden': true })), rows(list.slice(PLACES_FIRST))));
}

// ── the page ──────────────────────────────────────────────────────

function ServeRow({ s, go, onApply }: { s: any; go: any; onApply: Fn }) {
  const Icon = window.Icon;
  const Str = S();
  return h('div', { 'data-mv2': 'cp-serve' },
    h('button', { type: 'button', 'data-mv2': 'cp-serve-name', onClick: () => go(s.type, { id: s.id }) }, s.name),
    h('button', { type: 'button', 'data-mv2': 'cp-serve-apply', 'aria-label': Str.serveAt(s.name), onClick: () => onApply(s) },
      h(Icon, { name: 'HandHeart', size: 16, 'aria-hidden': true }), Str.volunteer));
}

/** How to reach them: the website, the public e-mail address and where they are. Drawn on the page, and in the portal beside its Edit. */
function Contact({ c, title }: { c: any; title?: string }) {
  const Str = S();
  const email = c.contactEmail && /^[^\s@<>"',;?&=]+@[^\s@<>"',;?&=]+\.[^\s@<>"',;?&=]+$/.test(c.contactEmail) ? c.contactEmail : '';
  const website = httpsUrl(c.website);
  if (!website && !email && !c.noFixedLocation && !c.location) return null;
  return h(Section, { id: 'contact', title: title || Str.contact },
    h('div', { 'data-mv2': 'cp-card' },
      website ? h(Row, { icon: 'Globe', label: Str.website }, h('a', { href: website, target: '_blank', rel: 'noopener noreferrer' }, website.replace(/^https:\/\//, '').replace(/\/$/, ''))) : null,
      email ? h(Row, { icon: 'Mail', label: Str.email }, h('a', { href: 'mailto:' + encodeURI(email) }, email)) : null,
      c.noFixedLocation ? h(Row, { icon: 'Globe', label: Str.location }, Str.onlineOnly)
        : (c.location ? h(Row, { icon: 'MapPin', label: Str.location }, c.location) : null)));
}

function Page({ id }: { id: any }) {
  const app = window.useApp();
  const { contributors, events, places, newsPosts, followedOrgs, toggleFollow, go, startConversationWith } = app;
  const Str = S();
  const Parts = window.ProfileParts;
  const [asked] = useState<string>(app.nav?.params?.part || 'profile');      // a link inside the app can name the part it is about; 'posts': the socials, with their posts open
  const [atmo, setAtmo] = useState(asked === 'posts' ? 'socials' : asked);
  const [reading, setReading] = useState(null);
  const popUpNow = window.PopUps ? window.PopUps.useRunning(id) : null;
  const listed = contributors.find((x) => x.id === id);
  const c = useMemo(() => (listed && popUpNow ? Object.assign({}, listed, { popUp: popUpNow }) : listed), [listed, popUpNow]);
  useEffect(() => { if (listed && window.CCTaps && !app.preview) window.CCTaps.opened('contributor', listed.id); }, [listed && listed.id]);
  const detail = useDetail(c && c.slug);
  const ownPage = !!(c && window.DATA.isMine(app, c.id));
  const [earlier, setEarlier] = useState([]);
  useEffect(() => {
    const sb = window.CC_SUPABASE;
    if (!ownPage || !sb || !window.CCMoments) { setEarlier([]); return undefined; }
    let live = true;
    window.CCMoments.listEarlier(sb, { contributorId: id }).then((rows) => { if (live) setEarlier(rows); }).catch(() => { if (live) setEarlier([]); });
    return () => { live = false; };
  }, [ownPage, id]);

  useEffect(() => {
    if (!reading) return undefined;
    const still = (newsPosts || []).some((n) => n.id === reading.id && c && n.contributorId === c.id);
    if (!still) setReading(null);
    return undefined;
  }, [reading, newsPosts, c]);

  const d = app.previewDisplay ? Object.assign({}, detail.data, { display: app.previewDisplay }) : detail.data || {};   // a choice as it is made (studio.tsx)
  // The platforms the Contributor chose for this page (migration 225); with no choice saved, every connected one.
  const connected = useMemo(() => window.CCPortal.shownSocials(d.social, d.display, 'profile'), [detail.data, app.previewDisplay]);
  const cEvents = c ? events.filter((e) => e.organizerId === c.id) : [];
  const upcoming = cEvents.filter((e) => !window.DATA.isPastEvent(e));
  const past = cEvents.filter((e) => window.DATA.isPastEvent(e));
  const cPlaces = c ? places.filter((p) => p.organizerId === c.id) : [];
  const cNews = c ? (newsPosts || []).filter((n) => n.contributorId === c.id).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
  const photos = c ? (Array.isArray(c.gallery) ? c.gallery : []).map((u) => window.UI.safeUrl(u)).filter(Boolean).map((url) => ({ url })) : [];
  const stripItems = useMemo(() => socialGalleryFrom(connected), [connected]);
  const links = useMemo(() => (c ? socialLinks(c.socials, connected) : []), [c, connected]);
  // what its places offer, and the services its owner shows here (listing-lines.tsx)
  const X = window.ListingLines;
  const extras = X.useExtras('contributor', c || null);
  const services = useMemo(() => servicesFrom(extras.offers.concat(d.services || [])), [extras, d.services]);
  const gap = X.useGap();          // the empty spots of the Details list
  const moments = useMemo(() => (window.CCMoments ? window.CCMoments.live(d.moments, Date.now()) : []), [d.moments]);
  const serve = useMemo(() => serveFrom(cPlaces, upcoming), [cPlaces, upcoming]);
  // Their own order for the page (migration 235), or null for the usual one. With one, posts and social rows stand where they put them, on the page itself.
  const order = window.CCPortal.chosenOrder(d.display, 'page');
  // Owner always gets Socials so they can open the Posts composer even with an empty feed.
  const atmos = atmospheresFor({
    notes: moments.length + earlier.length,
    posts: (order ? 0 : cNews.length) + (ownPage ? 1 : 0),
    accounts: order ? 0 : stripItems.length,
  });
  const active = atmos.indexOf(atmo) !== -1 ? atmo : 'profile';
  // Reading live notes, under Socials, marks them read for this viewer (quiets the avatar ring).
  const read = () => {
    if (app.preview || !moments.length || !c || !window.CCMoments) return;
    window.CCMoments.markSeen(moments.map((m) => m.id), {
      sb: window.CC_SUPABASE,
      viewerId: app.realUser && app.realUser.id,
    });
  };
  useEffect(() => { if (active === 'socials') read(); }, [active, moments.length, c && c.id, app.realUser && app.realUser.id]);   // eslint-disable-line react-hooks/exhaustive-deps

  const shelf = window.CCSeries.useShelf(c ? c.id : null);
  if (!c) return app.entityStatus('profile', id) === 'loading' ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'UserX', title: window.WORLD.term('partner', 'One') + ' not found' });

  const W = window.MapV2Strings.sheet;
  const isFollowing = followedOrgs.has(id);
  const isMe = window.DATA.isMine(app, c.id);
  const cat = window.DATA.getItemCategory({ type: 'contributor', category: c.category });
  const kindWord = window.MapV2Strings.pin.kind[c.kind] || '';
  const area = c.noFixedLocation ? Str.online : areaOf(c.location);
  const bucket = window.MapV2 ? window.MapV2.countBucket(d.followers != null ? d.followers : c.followerCount) : '';
  const onMap = (!c.noFixedLocation && typeof c.lat === 'number') || cPlaces.some((p) => typeof p.lat === 'number');
  const badges = badgesFor({ openToCollaborate: c.openToCollaborate, events: cEvents.length, onMap: !!onMap, createdAt: c.createdAt });
  const now = Date.now();
  const collabs = (c.collaborators || []).map((cid) => contributors.find((x) => x.id === cid)).filter(Boolean);

  const toServe = () => {
    setAtmo('profile');
    window.requestAnimationFrame(() => {
      const el = document.querySelector("[data-section='serve']");
      if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
  };

  const facts = [
    { id: 'f', part: 'followers', text: bucket ? W.followers(bucket) : '' },
    { id: 'p', text: cPlaces.length ? Str.facts.places(cPlaces.length) : '' },
    { id: 'u', text: upcoming.length ? Str.facts.upcoming(upcoming.length) : '' },
  ];
  // The buttons this Contributor chose to show (migration 225); Connect always shows, and with no choice saved so do the rest.
  const shows = (button: string) => window.CCPortal.showsButton(d.display, button);
  const popUp = c.popUp || null;
  const HeroButton = window.PageHero.Button;

  const eventGrid = (list) => h('div', { 'data-mv2': 'cp-grid' }, list.map((e) => h(EventTile, { key: e.id, e, go })));
  const said = (key: string, usual: string) => (order && order.titles[key]) || usual;
  /** Connect first, then the buttons as they put them (their main two first); what they never placed keeps its usual spot. */
  const placed: string[] = (d.display && d.display.profile && d.display.profile.button && d.display.profile.button.chosen && d.display.profile.button.show) || [];
  const inTheirOrder = (list: React.ReactNode[]) => {
    const at = (i: number) => { const k = placed.indexOf(['', 'message', 'volunteer', 'apply', 'share'][i]); return !i ? -1 : k === -1 ? placed.length + i : k; };
    return list.map((x, i) => ({ x, at: at(i) })).sort((a, b) => a.at - b.at).map((o) => o.x);
  };
  const socialStrip = h(SocialStrip, { key: 'strip', items: stripItems, owner: c ? c.id : undefined, tone: c ? c.pageColour : undefined, title: said('socials', Str.socialPosts) });
  const parts: Record<string, ReactNode> = {
    places: cPlaces.length ? h(Section, { key: 'places', id: 'places', title: said('places', Str.placesTitle(cPlaces.length)) },
      h(PlaceList, { list: cPlaces, go, now })) : null,
    events: upcoming.length ? h(Section, { key: 'up', id: 'upcoming', title: said('events', Str.upcomingEvents(upcoming.length)) }, eventGrid(upcoming)) : null,
    past: past.length ? h(Section, { key: 'past', id: 'past', title: said('past', Str.pastEvents(past.length)) }, eventGrid(past)) : null,
    services: services.length ? h(Section, { key: 'svc', id: 'services', title: said('services', Str.services) },
      h('ul', { 'data-mv2': 'cp-chips', role: 'list' }, services.map((s) => h('li', { key: s }, s)))) : gap('offers'),
    activity: badges.length ? h(Section, { key: 'contrib', id: 'contributions', title: said('activity', Str.activity) },
      h('ul', { 'data-mv2': 'cp-badges', role: 'list' }, badges.map((b) => h('li', { key: b.id, 'data-badge': b.id },
        h(window.Icon, { name: b.icon, size: 16, 'aria-hidden': true }), h('span', null, b.label))))) : null,
    about: window.AboutSections ? h(window.AboutSections.View, { key: 'about', contributorId: c.id, said: c.about, Wrap: Section }) : null,
    serve: serve.length && !isMe ? h(Section, { key: 'serve', id: 'serve', title: said('serve', Str.serveWhere) },
      h('div', { 'data-mv2': 'cp-serves' }, serve.map((sv) => h(ServeRow, { key: sv.type + sv.id, s: sv, go, onApply: (x) => app.applyToVolunteer(x.type, x.id, c.slug) })))) : null,
    contact: h(Contact, { key: 'contact', c, title: said('contact', Str.contact) }),
    gallery: photos.length ? h(Section, { key: 'gallery', id: 'gallery', title: said('gallery', Str.photos) },
      h(window.MapV2Gallery.Album, { images: photos })) : null,
  };
  // who they work with is not theirs to put away: after what they chose, and in its usual place without a choice
  const together = [
    collabs.length ? h(Section, { key: 'collab', id: 'collaborates', title: Str.collaboratesWith },
      h('div', { 'data-mv2': 'cp-people' }, collabs.map((cc) => h('button', { key: cc.id, type: 'button', onClick: () => go('profile', { id: cc.id }) },
        h(window.UI.Avatar, { src: cc.profilePhoto, name: cc.name, size: 28, rounded: 'full', fit: window.UI.logoFit(cc.kind) }), h('span', null, cc.name))))) : null,
    c.members && c.members.length ? h(Section, { key: 'team', id: 'team', title: Str.team },
      h('ul', { 'data-mv2': 'cp-chips', role: 'list' }, c.members.map((m, i) => h('li', { key: i }, m)))) : null,
  ];

  const posts = cNews.length ? h(Section, { key: 'blog', id: 'blog', title: '', label: said('posts', Str.posts) },
    h(PostStrip, { posts: cNews, open: asked === 'posts', title: said('posts', Str.posts), id: 'cp-posts', onRead: (post, from) => setReading({ id: post, from }) })) : null;
  if (order) Object.assign(parts, { socials: socialStrip, posts });

  const socials = [
    ownPage ? h(Section, { key: 'compose', id: 'compose', title: Str.posts },
      h('button', {
        type: 'button', 'data-mv2': 'cp-compose', className: 'w-full min-h-[44px] rounded-xl border border-border text-sm font-bold',
        onClick: () => go('dashboard', { tab: 'social' }),
      }, Str.sayIt)) : null,
    moments.length ? h(Section, { key: 'today', id: 'today', title: Str.notes },
      h('ul', { 'data-mv2': 'cp-notes', role: 'list' }, moments.map((m) => {
        const ago = T() ? T().postedAgo(m.created_at, now) : '';
        const img = m.image_url ? httpsUrl(m.image_url) : '';
        return h('li', { key: m.id, 'data-mv2': 'post', 'data-moment': '' },
          img && h('img', { src: img, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', 'data-mv2': 'post-img' }),
          h('span', { 'data-mv2': 'post-body' }, m.body),
          h('div', { 'data-mv2': 'moment-foot' },
            ago && h('span', { 'data-mv2': 'row-meta' }, ago),
            window.CCReport && h(window.CCReport.Action, { variant: 'moment', targetType: 'moment', targetId: m.id, ownerId: c.id, strings: window.MapV2Strings.report })));
      }))) : null,
    earlier.length ? h(Section, { key: 'earlier', id: 'earlier', title: Str.earlier },
      h('p', { 'data-mv2': 'cp-earlier-hint' }, Str.earlierHint),
      h('ul', { 'data-mv2': 'cp-notes', 'data-earlier': '', role: 'list' }, earlier.map((m) => {
        const ago = T() ? T().postedAgo(m.created_at, now) : '';
        const img = m.image_url ? httpsUrl(m.image_url) : '';
        return h('li', { key: m.id, 'data-mv2': 'post', 'data-moment': 'earlier' },
          img && h('img', { src: img, alt: '', loading: 'lazy', decoding: 'async', referrerPolicy: 'no-referrer', 'data-mv2': 'post-img' }),
          h('span', { 'data-mv2': 'post-body' }, m.body),
          ago && h('div', { 'data-mv2': 'moment-foot' }, h('span', { 'data-mv2': 'row-meta' }, ago)));
      }))) : null,
    order ? null : posts, order ? null : socialStrip,
  ];
  const first: ReactNode[] = [
    popUp && window.PopUps ? h(window.PopUps.SpotCard, { key: 'popup', popUp, contributor: c }) : null,
    // their courses, playlists and recordings (migration 240): first, as the founder's drawing has them
    h(window.CCSeries.Spot<object>, { key: 'series', name: 'SeriesShelf', when: shelf.cards.length > 0, props: { name: c.name, cards: shelf.cards, kinds: shelf.kinds } }),
    h(X.First, { key: 'first', x: extras }),
    links.length ? h(SocialLogos, { key: 'logos', links }) : null, gap('web'), gap('contact'), gap('where'),
    h(X.Rest, { key: 'lines', x: extras }, gap('lines')),
  ];
  const profile = first.concat(gap('story'), order ? order.keys.map((k) => parts[k]).concat(together)
    : ['places', 'events', 'past', 'services'].map((k) => parts[k]).concat(together, ['activity', 'about', 'serve', 'contact', 'gallery'].map((k) => parts[k])));

  return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'profile', 'data-mv2': 'cp-screen' },
    h(app.preview ? 'div' : Parts.Scroll, null,
      h('article', { 'data-mv2': 'cp', 'data-atmosphere': active, 'data-listing': 'contributor:' + c.id, 'data-brand': c.pageColour ? '' : undefined, style: window.CCLook.colour(c.pageColour) },
        h(window.PageHero.Backdrop, { layers: [{ src: c.coverPhoto, cat, of: c, focus: c.coverFocus, own: { colour: c.pageColour, logo: window.UI.safeUrl(c.profilePhoto), whole: window.UI.logoFit(c.kind) === 'contain' } }] }),
        h(window.PageHero.Hero, {
          back: { label: Str.back, onClick: app.goBack },
          logo: { src: c.profilePhoto, name: c.name, fit: window.UI.logoFit(c.kind) },
          ring: c.moment,
          onFace: !app.preview && (c.moment || window.UI.safeUrl(c.profilePhoto)) ? { label: window.MapV2Strings.ex.moment.press(c.name, c.moment || ''), onClick: () => window.MomentView.face('contributor', c.id, c.id) } : null,
          live: popUp ? { icon: 'Store', text: window.MapV2Strings.popUp.hereUntil(window.CCPopUps.clock(popUp.endsAt)) } : null,
          title: c.name, verified: { label: Str.verified, why: Str.verifiedWhy },
          meta: [{ id: 'kind', text: kindWord }, { id: 'cat', text: cat ? cat.name : '' }, { id: 'area', text: area }],
          facts,
          chips: [c.openToCollaborate ? { id: 'collab', icon: 'Handshake', label: W.collaborate } : null],
          words: c.bio,
          actions: inTheirOrder([
            isMe ? null : h(HeroButton, { part: 'cp-follow', primary: true, pressed: isFollowing, icon: 'Heart', iconFill: isFollowing ? 'currentColor' : 'none',
              label: isFollowing ? Str.connected : Str.connect, onClick: () => toggleFollow(id, c.name) }),
            isMe || !shows('message') ? null : h(HeroButton, { part: 'cp-message', icon: 'MessageCircle', label: Str.message,
              onClick: () => startConversationWith(c.name, c.profilePhoto, true, c.id) }),
            serve.length && !isMe && shows('volunteer') ? h(HeroButton, { part: 'cp-volunteer', icon: 'HandHeart', label: Str.volunteer, onClick: toServe }) : null,
            isMe || !window.ApplyTeam || !shows('apply') ? null : h(window.ApplyTeam.Button, { contributor: { id: c.id, name: c.name, slug: c.slug } }),
            isMe || shows('share') ? h(HeroButton, { part: 'cp-share', round: true, icon: 'Share2', label: Str.share,
              onClick: () => app.shareLink({ page: 'profile', params: { id } }) }) : null,
          ]),
        }),
        atmos.length > 1 ? h(window.PageHero.Switch, {
          items: atmos.map((t) => ({ id: t, label: Str.atmosphere[t] })), active, onPick: setAtmo,
          label: Str.atmosphere.label, idPrefix: 'cp', panelId: 'cp-panel',
        }) : null,
        h('div', { 'data-mv2': 'cp-panel', id: 'cp-panel', key: active, role: atmos.length > 1 ? 'tabpanel' : undefined, 'aria-labelledby': atmos.length > 1 ? 'cp-tab-' + active : undefined, 'data-tab': active },
          active === 'socials' ? socials : profile),
        reading && cNews.some((n) => n.id === reading.id) && ReactDOM.createPortal(h(window.MapV2News.Reader, {
          post: cNews.find((n) => n.id === reading.id), sourceName: c.name,
          strings: window.MapV2Strings.sheet.news, returnFocus: reading.from, onClose: () => setReading(null),
        }), document.body),
        window.CCReport && h('div', { 'data-mv2': 'cp-report' }, h(window.CCReport.Action, { targetType: 'user', targetId: c.id, ownerId: c.id })))));
}

export const ContributorProfile = { Page, Contact, useDetail, forget: (slug: string) => { DETAIL.delete(slug); }, Section, EventTile, SocialLogos, SocialStrip, PostStrip, httpsUrl, socialLinks, socialGalleryFrom, servicesFrom, areaOf, badgesFor, atmospheresFor, serveFrom };
window.ContributorProfile = ContributorProfile;
