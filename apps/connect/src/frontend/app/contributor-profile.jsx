// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Contributor's full profile page
//  ------------------------------------------------------------------
//  THE page every "View Full Profile" opens (the map sheet, the Explore preview and list, a card, a shared /c/<slug> link):
//  profiles.jsx's ContributorProfilePage hands over to Page below, so there is one profile and no second layout to drift.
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
(function () {
  const h = React.createElement;
  const { useState, useEffect, useMemo, useRef } = React;

  const S = () => window.MapV2Strings.sheet.cp;
  const T = () => window.MapV2Time;
  const Words = () => window.MapV2Strings.sheet;
  const GALLERY_CAP = 24;
  const SERVICES_CAP = 24;
  const SOCIAL_PLATFORMS = ['youtube', 'instagram', 'facebook'];
  const KINDS = ['video', 'live_now', 'live_upcoming', 'post'];
  const DETAIL = new Map();   // slug -> { followers, services, social }: one fetch per slug per session

  // ── pure helpers ──────────────────────────────────────────────────

  /** An https address with a host and no user name or password, normalised; '' for anything else. */
  function httpsUrl(u) {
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
    SOCIAL_PLATFORMS.forEach((key) => {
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
    out.sort((a, b) => (b.kind === 'live_now') - (a.kind === 'live_now') || at(b) - at(a));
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

  function useDetail(slug) {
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
          };
          DETAIL.set(slug, data);
          if (live) setSt({ status: 'ok', data });
        })
        .catch(() => { if (live) setSt({ status: 'error', data: null }); });
      return () => { live = false; };
    }, [slug]);
    return st;
  }

  // ── pieces ────────────────────────────────────────────────────────

  function Verified() {
    const Icon = window.Icon;
    const Str = S();
    return h('span', { 'data-mv2': 'cp-tick', role: 'img', 'aria-label': Str.verified, title: Str.verifiedWhy }, h(Icon, { name: 'Check', size: 12, strokeWidth: 3 }));
  }

  function Section({ id, title, children, label }) {
    return h('section', { 'data-mv2': 'cp-section', 'data-section': id, 'aria-label': title || label },
      title ? h('h2', { 'data-mv2': 'cp-h' }, title) : null, children);
  }

  function SocialLogos({ links }) {
    const Icon = window.Icon;
    if (!links.length) return null;
    return h('ul', { 'data-mv2': 'cp-socials', role: 'list', 'aria-label': S().socials },
      links.map((l) => h('li', { key: l.key },
        h('a', {
          href: l.href, target: '_blank', rel: 'noopener noreferrer', 'data-mv2': 'cp-social', 'data-platform': l.key,
          'aria-label': l.text ? l.label + ' — ' + l.text : l.label, title: l.label,
        }, h(Icon, { name: l.icon, size: 20 })))));
  }

  /**
   * The photos and videos of the connected accounts: one sideways row of the sheet's own video cards for each platform, under one
   * heading (each card links out, never embeds). `items` is socialGalleryFrom's list.
   */
  function SocialStrip({ items }) {
    const Str = S();
    const V = window.MapV2Sheet && window.MapV2Sheet.videos;
    if (!items.length || !V || !window.MapV2Row) return null;
    const XP = (window.MapV2Strings.explore && window.MapV2Strings.explore.panel) || {};
    const now = Date.now();
    const platforms = SOCIAL_PLATFORMS.filter((p) => items.some((v) => v.platform === p));
    return h(Section, { id: 'social-posts', title: Str.socialPosts },
      platforms.map((p) => {
        const label = Words().socials[p].source;
        return h('div', { key: p, 'data-mv2': 'cp-strip', 'data-platform': p },
          platforms.length > 1 ? h('h3', { 'data-mv2': 'cp-strip-h' }, label) : null,
          h(window.MapV2Row.Row, {
            items: items.filter((v) => v.platform === p), idPrefix: 'cp-social-' + p, nav: 'float', keyOf: (v) => v.id,
            strings: { label: Str.accountsLabel(label), scrollLeft: XP.scrollLeft || '', scrollRight: XP.scrollRight || '' },
            render: (v) => V.card(v, now, 'cp-social-' + v.platform.charAt(0) + '-', label),
          }));
      }));
  }

  function Row({ icon, label, children }) {
    const Icon = window.Icon;
    return h('div', { 'data-mv2': 'cp-row' },
      h('span', { 'data-mv2': 'cp-row-ico', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
      h('div', null, h('small', null, label), h('div', { 'data-mv2': 'cp-row-val' }, children)));
  }

  function EventTile({ e, go }) {
    const t = Date.parse(e.startsAt || e.date || '');
    return h('button', { type: 'button', 'data-mv2': 'cp-tile', 'data-kind': 'event', onClick: () => go('event', { id: e.id }) },
      h('span', { 'data-mv2': 'cp-tile-media' }, h(window.UI.SmartImage, { src: e.coverPhoto, cat: window.DATA.getCategory(e.category), alt: '', className: 'w-full h-full' })),
      h('span', { 'data-mv2': 'cp-tile-body' },
        h('b', null, e.title),
        Number.isFinite(t) && T() ? h('small', null, T().dateLine(t)) : null));
  }

  function PlaceRow({ p, go, now }) {
    const Icon = window.Icon;
    const o = T() && p.openHours ? T().openState(p.openHours, now) : { status: 'unknown', text: '' };
    return h('button', { type: 'button', 'data-mv2': 'cp-place', onClick: () => go('place', { id: p.id }) },
      h(window.UI.Avatar, { src: p.coverPhoto, name: p.name, size: 48, rounded: 'xl' }),
      h('span', { 'data-mv2': 'cp-place-body' },
        h('b', null, p.name),
        p.address ? h('small', null, p.address) : null,
        o.status !== 'unknown' ? h('span', { 'data-mv2': 'cp-open', 'data-open': o.status }, o.text) : null),
      h(Icon, { name: 'ChevronRight', size: 16, 'aria-hidden': true }));
  }

  // ── the page ──────────────────────────────────────────────────────

  function ServeRow({ s, go, onApply }) {
    const Icon = window.Icon;
    const Str = S();
    return h('div', { 'data-mv2': 'cp-serve' },
      h('button', { type: 'button', 'data-mv2': 'cp-serve-name', onClick: () => go(s.type, { id: s.id }) }, s.name),
      h('button', { type: 'button', 'data-mv2': 'cp-serve-apply', 'aria-label': Str.serveAt(s.name), onClick: () => onApply(s) },
        h(Icon, { name: 'HandHeart', size: 16, 'aria-hidden': true }), Str.volunteer));
  }

  function Page({ id }) {
    const app = window.useApp();
    const { contributors, events, places, newsPosts, createNewsPost, followedOrgs, toggleFollow, go, startConversationWith } = app;
    const Icon = window.Icon;
    const Str = S();
    const Parts = window.ProfileParts;
    const [atmo, setAtmo] = useState('profile');
    const [reading, setReading] = useState(null);
    const [composing, setComposing] = useState(false);
    const tabRefs = useRef({});
    const c = contributors.find((x) => x.id === id);
    const detail = useDetail(c && c.slug);
    const ownId = app.realUser ? app.realUser.id : null;
    const ownPage = !!(c && ownId && c.id === ownId);
    const [earlier, setEarlier] = useState([]);
    useEffect(() => {
      const sb = window.CC_SUPABASE;
      if (!ownPage || !sb || !window.CCMoments) { setEarlier([]); return undefined; }
      let live = true;
      window.CCMoments.listEarlier(sb, ownId).then((rows) => { if (live) setEarlier(rows); }).catch(() => { if (live) setEarlier([]); });
      return () => { live = false; };
    }, [ownPage, ownId]);

    useEffect(() => {
      if (!reading) return undefined;
      const still = (newsPosts || []).some((n) => n.id === reading.id && c && n.contributorId === c.id);
      if (!still) setReading(null);
      return undefined;
    }, [reading, newsPosts, c]);

    const d = detail.data || {};
    const connected = d.social || null;
    const cEvents = c ? events.filter((e) => e.organizerId === c.id) : [];
    const upcoming = cEvents.filter((e) => !window.DATA.isPastEvent(e));
    const past = cEvents.filter((e) => window.DATA.isPastEvent(e));
    const cPlaces = c ? places.filter((p) => p.organizerId === c.id) : [];
    const cNews = c ? (newsPosts || []).filter((n) => n.contributorId === c.id).sort((a, b) => (b.date || '').localeCompare(a.date || '')) : [];
    const photos = c ? (Array.isArray(c.gallery) ? c.gallery : []).map((u) => window.UI.safeUrl(u)).filter(Boolean) : [];
    const stripItems = useMemo(() => socialGalleryFrom(connected), [connected]);
    const links = useMemo(() => (c ? socialLinks(c.socials, connected) : []), [c, connected]);
    const services = d.services || [];
    const moments = useMemo(() => (window.CCMoments ? window.CCMoments.live(d.moments, Date.now()) : []), [d.moments]);
    const serve = useMemo(() => serveFrom(cPlaces, upcoming), [cPlaces, upcoming]);
    // Owner always gets Socials so they can open the Posts composer even with an empty feed.
    const atmos = atmospheresFor({
      notes: moments.length + earlier.length,
      posts: cNews.length + (ownPage ? 1 : 0),
      accounts: stripItems.length,
    });
    const active = atmos.indexOf(atmo) !== -1 ? atmo : 'profile';
    // Opening Socials with live notes marks them read for this viewer (quiets the avatar ring).
    useEffect(() => {
      if (active !== 'socials' || !moments.length || !c || !window.CCMoments || !window.CCMoments.markContributorSeen) return undefined;
      window.CCMoments.markContributorSeen(c.id, {
        ids: moments.map((m) => m && m.id).filter(Boolean),
        sb: window.CC_SUPABASE,
        viewerId: app.realUser && app.realUser.id,
      });
      return undefined;
    }, [active, moments.length, c && c.id, app.realUser && app.realUser.id]);

    if (!c) return app.entityStatus('profile', id) === 'loading' ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'UserX', title: window.WORLD.term('partner', 'One') + ' not found' });

    const W = window.MapV2Strings.sheet;
    const isFollowing = followedOrgs.has(id);
    const isMe = !!(app.realUser && app.realUser.id === c.id);
    const cat = window.DATA.getItemCategory({ type: 'contributor', category: c.category });
    const kindWord = window.MapV2Strings.pin.kind[c.kind] || '';
    const area = c.noFixedLocation ? Str.online : areaOf(c.location);
    const bucket = window.MapV2 ? window.MapV2.countBucket(d.followers != null ? d.followers : c.followerCount) : '';
    const onMap = (!c.noFixedLocation && typeof c.lat === 'number') || cPlaces.some((p) => typeof p.lat === 'number');
    const badges = badgesFor({ openToCollaborate: c.openToCollaborate, events: cEvents.length, onMap: !!onMap, createdAt: c.createdAt });
    const now = Date.now();
    const collabs = (c.collaborators || []).map((cid) => contributors.find((x) => x.id === cid)).filter(Boolean);
    const email = c.contactEmail && /^[^\s@<>"',;?&=]+@[^\s@<>"',;?&=]+\.[^\s@<>"',;?&=]+$/.test(c.contactEmail) ? c.contactEmail : '';
    const website = httpsUrl(c.website);

    const onTabKey = (e) => {
      const i = atmos.indexOf(active);
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % atmos.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + atmos.length) % atmos.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = atmos.length - 1;
      if (n < 0) return;
      e.preventDefault();
      setAtmo(atmos[n]);
      if (tabRefs.current[atmos[n]]) tabRefs.current[atmos[n]].focus();
    };
    const toServe = () => {
      setAtmo('profile');
      window.requestAnimationFrame(() => {
        const el = document.querySelector("[data-section='serve']");
        if (el && el.scrollIntoView) el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
    };

    const facts = [
      bucket ? h('span', { key: 'f', 'data-mv2': 'followers' }, W.followers(bucket)) : null,
      cPlaces.length ? h('span', { key: 'p' }, Str.facts.places(cPlaces.length)) : null,
      upcoming.length ? h('span', { key: 'u' }, Str.facts.upcoming(upcoming.length)) : null,
    ].filter(Boolean);

    const eventGrid = (list) => h('div', { 'data-mv2': 'cp-grid' }, list.map((e) => h(EventTile, { key: e.id, e, go })));
    const profile = [
      links.length ? h(SocialLogos, { key: 'logos', links }) : null,
      cPlaces.length ? h(Section, { key: 'places', id: 'places', title: Str.placesTitle(cPlaces.length) },
        h('div', { 'data-mv2': 'cp-list' }, cPlaces.map((p) => h(PlaceRow, { key: p.id, p, go, now })))) : null,
      upcoming.length ? h(Section, { key: 'up', id: 'upcoming', title: Str.upcomingEvents(upcoming.length) }, eventGrid(upcoming)) : null,
      past.length ? h(Section, { key: 'past', id: 'past', title: Str.pastEvents(past.length) }, eventGrid(past)) : null,
      services.length ? h(Section, { key: 'svc', id: 'services', title: Str.services },
        h('ul', { 'data-mv2': 'cp-chips', role: 'list' }, services.map((s) => h('li', { key: s }, s)))) : null,
      collabs.length ? h(Section, { key: 'collab', id: 'collaborates', title: Str.collaboratesWith },
        h('div', { 'data-mv2': 'cp-people' }, collabs.map((cc) => h('button', { key: cc.id, type: 'button', onClick: () => go('profile', { id: cc.id }) },
          h(window.UI.Avatar, { src: cc.profilePhoto, name: cc.name, size: 28, rounded: 'full', fit: window.UI.logoFit(cc.kind) }), h('span', null, cc.name))))) : null,
      c.members && c.members.length ? h(Section, { key: 'team', id: 'team', title: Str.team },
        h('ul', { 'data-mv2': 'cp-chips', role: 'list' }, c.members.map((m, i) => h('li', { key: i }, m)))) : null,
      badges.length ? h(Section, { key: 'contrib', id: 'contributions', title: Str.activity },
        h('ul', { 'data-mv2': 'cp-badges', role: 'list' }, badges.map((b) => h('li', { key: b.id, 'data-badge': b.id },
          h(window.Icon, { name: b.icon, size: 16, 'aria-hidden': true }), h('span', null, b.label))))) : null,
      window.AboutSections ? h(window.AboutSections.View, { key: 'about', contributorId: c.id, Wrap: Section }) : null,
      serve.length && !isMe ? h(Section, { key: 'serve', id: 'serve', title: Str.serveWhere },
        h('div', { 'data-mv2': 'cp-serves' }, serve.map((sv) => h(ServeRow, { key: sv.type + sv.id, s: sv, go, onApply: (x) => app.applyToVolunteer(x.type, x.id, c.slug) })))) : null,
      (website || email || c.noFixedLocation || c.location) ? h(Section, { key: 'contact', id: 'contact', title: Str.contact },
        h('div', { 'data-mv2': 'cp-card' },
          website ? h(Row, { icon: 'Globe', label: Str.website }, h('a', { href: website, target: '_blank', rel: 'noopener noreferrer' }, website.replace(/^https:\/\//, '').replace(/\/$/, ''))) : null,
          email ? h(Row, { icon: 'Mail', label: Str.email }, h('a', { href: 'mailto:' + encodeURI(email) }, email)) : null,
          c.noFixedLocation ? h(Row, { icon: 'Globe', label: Str.location }, Str.onlineOnly)
            : (c.location ? h(Row, { icon: 'MapPin', label: Str.location }, c.location) : null))) : null,
      photos.length ? h(Section, { key: 'gallery', id: 'gallery', title: Str.photos },
        h('div', { 'data-mv2': 'cp-photos', role: 'list', 'aria-label': Str.galleryLabel },
          photos.map((src, i) => h('div', { key: i, role: 'listitem' }, h('img', { src, alt: '', loading: 'lazy', decoding: 'async' }))))) : null,
    ];

    const postCard = (n) => {
      const media = Array.isArray(n.media) && n.media.length ? n.media : (n.image ? [{ url: n.image, alt: '' }] : []);
      return h('button', {
        key: n.id, type: 'button', 'aria-haspopup': 'dialog', 'data-mv2': 'cp-post-card',
        onClick: (e) => setReading({ id: n.id, from: e.currentTarget }),
      }, [
        h('div', { key: 'h', 'data-mv2': 'cp-post-head' },
          h('p', { 'data-mv2': 'cp-post-title' }, n.title),
          h('span', null, n.date ? new Date(n.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')),
        n.momentLive ? h('span', { key: 'ml', 'data-moment-live': '', className: 'text-[10px] font-bold' }, Str.momentLive) : null,
        media.length === 1 ? h('img', { key: 'i', src: media[0].url, alt: media[0].alt || '', loading: 'lazy' }) : null,
        media.length > 1 ? h('div', { key: 'g', 'data-mv2': 'cp-post-grid' }, media.slice(0, 4).map((m, i) =>
          h('img', { key: i, src: m.url, alt: m.alt || '', loading: 'lazy' }))) : null,
        h('p', { key: 'b', 'data-mv2': 'cp-post-body', className: 'whitespace-pre-line line-clamp-3' }, n.body),
      ]);
    };

    const socials = [
      ownPage && window.PostsComposer ? h(Section, { key: 'compose', id: 'compose', title: Str.posts },
        composing
          ? h(window.PostsComposer.Form, {
              onCancel: () => setComposing(false),
              onSave: (form, cb) => {
                if (!createNewsPost) { cb(false); return; }
                createNewsPost(form, (ok) => {
                  cb(ok);
                  if (ok) {
                    setComposing(false);
                    if (window.MapV2Sheet && window.MapV2Sheet.forgetDetail && c.slug) window.MapV2Sheet.forgetDetail(c.slug);
                  }
                });
              },
            })
          : h('button', {
              type: 'button', 'data-mv2': 'cp-compose', className: 'w-full min-h-[44px] rounded-xl border border-border text-sm font-bold',
              onClick: () => setComposing(true),
            }, '+ Post an update')) : null,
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
      cNews.length ? h(Section, { key: 'blog', id: 'blog', title: Str.posts },
        h('div', { 'data-mv2': 'cp-posts' }, cNews.map(postCard))) : null,
      h(SocialStrip, { key: 'strip', items: stripItems }),
    ];

    return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'profile', 'data-mv2': 'cp-screen' },
      h(Parts.Scroll, null,
        h('article', { 'data-mv2': 'cp', 'data-atmosphere': active },
          h('div', { 'data-mv2': 'cp-bg', 'aria-hidden': 'true' },
            h(window.UI.SmartImage, { src: c.coverPhoto, cat, alt: '', className: 'w-full h-full' })),
          h('button', { type: 'button', 'data-mv2': 'cp-back', 'aria-label': Str.back, onClick: () => go('home') }, h(Icon, { name: 'ArrowLeft', size: 18 })),
          h('header', { 'data-mv2': 'cp-hero' },
            h('div', { 'data-mv2': 'cp-logo' },
              h(window.MapV2Switch.Ring, { on: c.hasMoment === true },
                h(window.UI.Avatar, { src: c.profilePhoto, name: c.name, size: 88, rounded: 'xl', fit: window.UI.logoFit(c.kind) })))),
          h('div', { 'data-mv2': 'cp-head' },
            h('div', { 'data-mv2': 'cp-title' }, h('h1', null, c.name), h(Verified)),
            h('p', { 'data-mv2': 'cp-meta' },
              kindWord ? h('span', { 'data-mv2': 'cp-kind' }, kindWord) : null,
              cat ? h('span', { 'data-mv2': 'cp-cat' }, cat.name) : null,
              area ? h('span', { 'data-mv2': 'cp-area' }, area) : null),
            facts.length ? h('p', { 'data-mv2': 'cp-facts' }, facts) : null,
            c.openToCollaborate ? h('span', { 'data-mv2': 'collab-chip' }, h(Icon, { name: 'Handshake', size: 14, 'aria-hidden': true }), W.collaborate) : null,
            c.bio ? h('p', { 'data-mv2': 'cp-bio' }, c.bio) : null,
            h('div', { 'data-mv2': 'cp-actions' },
              isMe ? null : h('button', { type: 'button', 'data-mv2': 'cp-follow', 'data-primary': '', 'aria-pressed': isFollowing ? 'true' : 'false', onClick: () => toggleFollow(id, c.name) },
                h(Icon, { name: 'Heart', size: 16, fill: isFollowing ? 'currentColor' : 'none' }), isFollowing ? Str.connected : Str.connect),
              isMe ? null : h('button', { type: 'button', 'data-mv2': 'cp-message', onClick: () => startConversationWith(c.name, c.profilePhoto, true, c.id) },
                h(Icon, { name: 'MessageCircle', size: 16 }), Str.message),
              serve.length && !isMe ? h('button', { type: 'button', 'data-mv2': 'cp-volunteer', onClick: toServe },
                h(Icon, { name: 'HandHeart', size: 16 }), Str.volunteer) : null,
              isMe || !window.ApplyTeam ? null : h(window.ApplyTeam.Button, { contributor: { id: c.id, name: c.name, slug: c.slug } }),
              h('button', { type: 'button', 'data-mv2': 'cp-share', 'aria-label': Str.share, title: Str.share, onClick: () => app.shareLink({ page: 'profile', params: { id } }) },
                h(Icon, { name: 'Share2', size: 16 })))),
          atmos.length > 1 ? h('div', { 'data-mv2': 'cp-tabs', role: 'tablist', 'aria-label': Str.atmosphere.label, onKeyDown: onTabKey },
            atmos.map((t) => h('button', {
              key: t, type: 'button', role: 'tab', id: 'cp-tab-' + t, 'aria-selected': t === active ? 'true' : 'false', 'aria-controls': 'cp-panel',
              tabIndex: t === active ? 0 : -1, ref: (el) => { tabRefs.current[t] = el; }, onClick: () => setAtmo(t),
            }, Str.atmosphere[t]))) : null,
          h('div', { 'data-mv2': 'cp-panel', id: 'cp-panel', key: active, role: atmos.length > 1 ? 'tabpanel' : undefined, 'aria-labelledby': atmos.length > 1 ? 'cp-tab-' + active : undefined, 'data-tab': active },
            active === 'socials' ? socials : profile),
          reading && cNews.some((n) => n.id === reading.id) && ReactDOM.createPortal(h(window.MapV2News.Reader, {
            post: cNews.find((n) => n.id === reading.id), sourceName: c.name,
            strings: window.MapV2Strings.sheet.news, returnFocus: reading.from, onClose: () => setReading(null),
          }), document.body),
          window.CCReport && h('div', { 'data-mv2': 'cp-report' }, h(window.CCReport.Action, { targetType: 'user', targetId: c.id, ownerId: c.id })))));
  }

  window.ContributorProfile = { Page, useDetail, Section, EventTile, SocialLogos, SocialStrip, httpsUrl, socialLinks, socialGalleryFrom, servicesFrom, areaOf, badgesFor, atmospheresFor, serveFrom };
})();
