// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the full Place page and the full Event page
//  ------------------------------------------------------------------
//  What "View Full Profile" opens for a Place or an Event (founder spec, 2026-12-17). Both pages share one anatomy: a cover with the
//  poster's picture on it (a link back to the poster's own profile) and the title; the description; the facts; the hero buttons;
//  then the sections that have something in them. A section with nothing behind it is not drawn at all.
//
//    Place   circular social buttons and a Visit website button under the cover, description, address and open hours with
//            Volunteer, the hero buttons (Connect, Directions, Contact, Message, Share, Save), the owner's connected social
//            accounts (collapsible), their posts and updates, what visitors shared here once the owner approved it
//            (place-posts.jsx, migration 223), the events here (current and past), the photos, Report.
//    Event   description, when and where, the hero buttons (Connect, Consider, Share, Visit website, Directions, Volunteer,
//            Message), the broadcast with its reactions, who is considering and attending, the hosts, the photos, more dates, Report.
//
//  WHERE IT SHOWS. On a phone (and on any narrow window) the Event is a screen of its own with a way back. On a wide window it is a
//  block pop-up over the blurred map (the same stage and cheap snapshot blur Explore and Me use: shell.jsx MapStage over='event').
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
(function () {
  const h = React.createElement;
  const { useState, useEffect, useRef, useMemo } = React;

  const L = () => window.MapV2Strings.sheet.lp;
  const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const REACT_EMOJI = ['\u{1F64F}', '\u2764\uFE0F', '\u{1F389}', '\u{1F64C}', '\u{1F525}'];
  const EVENTS_CAP = 24;

  // ── pure helpers ──────────────────────────────────────────────────

  /** An address that is safe to open in a new tab: https only; '' for anything else (a bare host gets https://). */
  function webHref(u) {
    const t = String(u == null ? '' : u).trim();
    if (!t) return '';
    const withScheme = /^https?:\/\//i.test(t) ? t : (/^[a-z][a-z0-9+.-]*:/i.test(t) ? '' : 'https://' + t);
    return window.ContributorProfile ? window.ContributorProfile.httpsUrl(withScheme.replace(/^http:\/\//i, 'https://')) : '';
  }

  /** A phone number as a tel: link (digits, plus and spaces only), '' when it is not one. */
  function telHref(p) {
    const t = String(p == null ? '' : p).replace(/[\s().-]/g, '');
    return /^\+?\d{5,15}$/.test(t) ? 'tel:' + t : '';
  }

  /** An e-mail address as a mailto: link, '' when it is not one. */
  function mailHref(e) {
    const t = String(e == null ? '' : e).trim();
    return /^[^\s@<>"',;?&=]+@[^\s@<>"',;?&=]+\.[^\s@<>"',;?&=]+$/.test(t) ? 'mailto:' + encodeURI(t) : '';
  }

  /**
   * A Place's events split into those still to come (or on now) and those done, from its associated event ids, each list in date
   * order (upcoming soonest first, past newest first), at most EVENTS_CAP of each. `isPast` is DATA.isPastEvent.
   */
  function eventsHere(place, events, isPast) {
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

  function Btn({ icon, label, primary, on, toggle, href, external, onClick, expanded }) {
    const Icon = window.Icon;
    const kids = [h(Icon, { key: 'i', name: icon, size: 16, fill: on ? 'currentColor' : 'none', 'aria-hidden': true }), h('span', { key: 't' }, label)];
    const common = {
      'data-lp': 'btn', 'data-primary': primary ? '' : undefined, 'data-on': on ? '' : undefined,
      'aria-expanded': expanded === undefined ? undefined : String(expanded),
    };
    if (href) return h('a', Object.assign({ href, target: external ? '_blank' : undefined, rel: external ? 'noopener noreferrer' : undefined }, common), kids);
    return h('button', Object.assign({ type: 'button', onClick, 'aria-pressed': toggle ? (on ? 'true' : 'false') : undefined }, common), kids);
  }

  function Block({ id, title, children, label }) {
    return h('section', { 'data-lp': 'section', 'data-section': id, 'aria-label': title || label },
      title ? h('h2', { 'data-lp': 'h' }, title) : null, children);
  }

  function Fact({ icon, label, children }) {
    const Icon = window.Icon;
    return h('div', { 'data-lp': 'fact' },
      h('span', { 'data-lp': 'fact-ico', 'aria-hidden': 'true' }, h(Icon, { name: icon, size: 16 })),
      h('div', null, h('small', null, label), h('div', { 'data-lp': 'fact-val' }, children)));
  }

  /** The circular social and web buttons under the cover (the pull-up's own list, so the two never drift). */
  function Circles({ item }) {
    const Icon = window.Icon;
    const links = window.MapV2Sheet && window.MapV2Sheet.circleLinks ? window.MapV2Sheet.circleLinks(item) : [];
    if (!links.length) return null;
    return h('div', { 'data-lp': 'circles', role: 'list', 'aria-label': L().circlesLabel },
      links.map((l) => h('a', {
        key: l.key, role: 'listitem', href: l.href, target: '_blank', rel: 'noopener noreferrer', 'data-lp': 'circle', 'data-platform': l.key,
        'aria-label': l.label, title: l.label,
      }, h(Icon, { name: l.icon, size: 18 }))));
  }

  /** The cover with the poster's picture (a link to their profile) and the title over it. `onBack` draws the arrow, `onClose` the X. */
  function Hero({ cover, cat, kind, title, org, orgName, go, onBack, onClose, chips }) {
    const Icon = window.Icon;
    const { Avatar, SmartImage, logoFit } = window.UI;
    const Str = L();
    const face = org
      ? h('button', { type: 'button', 'data-lp': 'face', 'data-link': '', 'aria-label': Str.openOwner(org.name), onClick: () => go('profile', { id: org.id }) },
        h(Avatar, { src: org.profilePhoto, name: org.name, size: 56, rounded: 'full', fit: logoFit(org.kind) }))
      : (orgName ? h('span', { 'data-lp': 'face' }, h(Avatar, { src: '', name: orgName, size: 56, rounded: 'full' })) : null);
    const by = orgName
      ? (org
        ? h('button', { type: 'button', 'data-lp': 'by', 'data-link': '', onClick: () => go('profile', { id: org.id }) }, Str.by + ' ' + orgName)
        : h('span', { 'data-lp': 'by' }, Str.by + ' ' + orgName))
      : null;
    return h('header', { 'data-lp': 'hero' },
      h('div', { 'data-lp': 'cover' },
        h(SmartImage, { src: cover, cat, label: kind, alt: '', className: 'w-full h-full' }),
        h('div', { 'data-lp': 'scrim', 'aria-hidden': 'true' })),
      onBack ? h('button', { type: 'button', 'data-lp': 'back', 'aria-label': Str.back, onClick: onBack }, h(Icon, { name: 'ArrowLeft', size: 18 })) : null,
      onClose ? h('button', { type: 'button', 'data-lp': 'close', 'aria-label': Str.close, onClick: onClose }, h(Icon, { name: 'X', size: 18 })) : null,
      h('div', { 'data-lp': 'foot' },
        face,
        h('div', { 'data-lp': 'copy' },
          chips ? h('div', { 'data-lp': 'chips' }, chips) : null,
          h('h1', { 'data-lp': 'title' }, title),
          by)));
  }

  function CatChip({ cat }) {
    if (!cat) return null;
    return h('span', { 'data-lp': 'chip' }, h('span', { 'data-lp': 'chip-dot', 'aria-hidden': 'true' }), cat.name);
  }

  function Cancelled({ text }) {
    return h('div', { role: 'status', 'data-lp': 'notice' }, h(window.Icon, { name: 'Ban', size: 16, 'aria-hidden': true }), text);
  }

  // Demo listings: everything owned by the no-login "Citizens Builder" Contributor (migration 215) is demo data that shows
  // how Connect works (supabase/seeds/002_realistic_demo_pretoria.sql). Its page says so in one line and offers no Message
  // button, because nobody reads that account's inbox. Pins and cards look like any other listing.
  const DEMO_OWNER_ID = '5e1f0000-b017-4de2-8c11-000000000001';
  function isDemo(item) {
    return !!item && item.organizerId === DEMO_OWNER_ID;
  }

  function DemoNote({ text }) {
    return h('p', { role: 'note', 'data-lp': 'notice', 'data-demo': '' }, h(window.Icon, { name: 'Info', size: 16, 'aria-hidden': true }), text);
  }

  /** Reactions on the event's latest broadcast: counts only, no one's identity stored (migration 128). Signed-in taps go through the rate-limited API. */
  function BroadcastReactions({ eventId }) {
    const { realUser, toast } = window.useApp();
    const [bc, setBc] = useState(null);
    const [counts, setCounts] = useState({});
    const [tapped, setTapped] = useState({});
    useEffect(() => {
      let active = true;
      (async () => {
        try {
          const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
          const res = await fetch(base + '/api/contributor/x/broadcasts?entity_type=event&entity_id=' + eventId);
          if (!res.ok) return;
          const json = await res.json();
          const b = (json.broadcasts || [])[0];
          if (!active || !b) return;
          setBc(b);
          const sb = window.CC_SUPABASE;
          if (sb) {
            const { data } = await sb.from('broadcast_reactions').select('emoji, count').eq('broadcast_id', b.id);
            if (active && Array.isArray(data)) setCounts(Object.fromEntries(data.map((r) => [r.emoji, r.count])));
          }
        } catch (e) { /* reactions are optional */ }
      })();
      return () => { active = false; };
    }, [eventId]);
    if (!bc) return null;
    const react = (emoji) => {
      if (!realUser) { toast(window.MapV2Strings.sheet.lp.signInToReact, 'gold'); return; }
      if (tapped[emoji]) return;
      setTapped((t) => Object.assign({}, t, { [emoji]: true }));
      setCounts((c) => Object.assign({}, c, { [emoji]: (c[emoji] || 0) + 1 }));
      (async () => {
        try {
          const res = await window.authedFetch('/api/broadcasts/' + bc.id + '/react', { method: 'POST', body: JSON.stringify({ emoji }) });
          if (!res.ok) throw new Error('react');
        } catch (e) {
          setCounts((c) => Object.assign({}, c, { [emoji]: Math.max(0, (c[emoji] || 1) - 1) }));
          setTapped((t) => Object.assign({}, t, { [emoji]: false }));
        }
      })();
    };
    return h('div', { 'data-lp': 'reactions', role: 'group', 'aria-label': L().reactions },
      REACT_EMOJI.map((e) => h('button', { key: e, type: 'button', 'data-lp': 'react', 'aria-pressed': tapped[e] ? 'true' : 'false', onClick: () => react(e) },
        e, (counts[e] || 0) > 0 ? h('span', null, counts[e]) : null)));
  }

  function Photos({ images, title }) {
    const list = (Array.isArray(images) ? images : []).map((u) => window.UI.safeUrl(u)).filter(Boolean);
    if (!list.length) return null;
    return h(Block, { id: 'gallery', title },
      h('div', { 'data-lp': 'photos', role: 'list', 'aria-label': L().galleryLabel },
        list.map((src, i) => h('div', { key: i, role: 'listitem' }, h('img', { src, alt: '', loading: 'lazy', decoding: 'async' })))));
  }

  function PostCards({ posts, onRead }) {
    return h('div', { 'data-mv2': 'cp-posts' }, posts.map((n) => h('button', {
      key: n.id, type: 'button', 'aria-haspopup': 'dialog', 'data-mv2': 'cp-post-card', onClick: (e) => onRead(n.id, e.currentTarget),
    }, [
      h('div', { key: 'h', 'data-mv2': 'cp-post-head' },
        h('p', { 'data-mv2': 'cp-post-title' }, n.title),
        h('span', null, n.date ? new Date(n.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }) : '')),
      n.image && window.UI.safeUrl(n.image) ? h('img', { key: 'i', src: window.UI.safeUrl(n.image), alt: '', loading: 'lazy' }) : null,
      h('p', { key: 'b', 'data-mv2': 'cp-post-body', className: 'whitespace-pre-line line-clamp-3' }, n.body),
    ])));
  }

  function Reader({ reading, posts, name, onClose }) {
    if (!reading || !window.MapV2News || !posts.some((p) => p.id === reading.id)) return null;
    return ReactDOM.createPortal(h(window.MapV2News.Reader, {
      post: posts.find((p) => p.id === reading.id), sourceName: name,
      strings: window.MapV2Strings.sheet.news, returnFocus: reading.from, onClose,
    }), document.body);
  }

  // ── the Place ─────────────────────────────────────────────────────

  function PlaceBody({ id, pl, go }) {
    const app = window.useApp();
    const { events, places, contributors, newsPosts, followedPlaces, togglePlaceFollow, savedPlaces, toggleSave, startConversationWith } = app;
    const Str = L();
    const Strs = window.MapV2Strings.sheet;
    const [contactOpen, setContactOpen] = useState(false);
    const [stripOpen, setStripOpen] = useState(true);
    const [reading, setReading] = useState(null);
    const org = contributors.find((c) => c.id === pl.organizerId) || null;
    const orgName = (org && org.name) || pl.organizerName || '';
    const CP = window.ContributorProfile;
    const detail = CP.useDetail(org && org.slug);
    const cat = window.DATA.getCategory(pl.category);
    // A post belongs to its owner, not to one of their places (news_posts has no place_id), so a Place shows its owner's
    // posts only when it is the owner's one place; otherwise they stay on the owner's own page (QA review, 2026-12-22).
    const posts = useMemo(() => (org && ownersOnlyPlace(pl, places)
      ? (newsPosts || []).filter((n) => n && n.contributorId === org.id).sort((a, b) => String(b.date || '').localeCompare(String(a.date || ''))).slice(0, 12)
      : []), [newsPosts, org, pl, places]);
    const stripItems = useMemo(() => CP.socialGalleryFrom(detail.data && detail.data.social), [detail.data]);
    const here = eventsHere(pl, events, window.DATA.isPastEvent);
    const dir = window.CCLocation ? window.CCLocation.directionsFor(pl).url : '';
    const tel = telHref(pl.phone);
    const mail = mailHref(org && org.contactEmail);
    const waRaw = pl.socials && pl.socials.whatsapp;
    const waPlat = waRaw && window.DATA.getSocialPlatform ? window.DATA.getSocialPlatform('whatsapp') : null;
    const wa = waRaw && waPlat ? CP.httpsUrl(waPlat.urlFor(waRaw)) : '';
    const CC = window.ContactConnect;
    const demo = isDemo(pl);
    const choices = CC.contactChoices({ tel, mail, wa, canMessage: !!org && !demo }, Str);
    const contactMode = CC.contactMode(choices);
    const messageOwner = () => startConversationWith(org.name, org.profilePhoto, true, org.id);
    const site = webHref(pl.website);
    const following = followedPlaces.has(id);
    const saved = savedPlaces.has(id);
    const fb = window.UI.followerBucket(pl.followerCount);
    const eventCards = (list) => h('div', { 'data-mv2': 'cp-grid' }, list.map((e) => h(CP.EventTile, { key: e.id, e, go })));
    const openState = pl.openHours && window.MapV2Time ? window.MapV2Time.openState(pl.openHours, Date.now()) : null;

    return h(React.Fragment, null,
      pl.status === 'cancelled' ? h(Cancelled, { text: Str.cancelledPlace }) : null,
      demo ? h(DemoNote, { text: Str.demoPlace }) : null,
      h('div', { 'data-lp': 'under-cover' },
        h(Circles, { item: pl }),
        site ? h('a', { 'data-lp': 'visit', href: site, target: '_blank', rel: 'noopener noreferrer' }, h(window.Icon, { name: 'Globe', size: 14, 'aria-hidden': true }), Str.website) : null),
      fb ? h('p', { 'data-lp': 'meta' }, Str.followersLine(fb)) : null,
      pl.description ? h('p', { 'data-lp': 'desc' }, pl.description) : null,
      (pl.address || pl.openHours) ? h('div', { 'data-lp': 'facts' },
        pl.address ? h(Fact, { icon: 'MapPin', label: Str.address }, pl.address) : null,
        pl.openHours ? h(Fact, { icon: 'Clock', label: Str.hours },
          pl.openHours,
          openState && openState.status !== 'unknown' ? h('span', { 'data-lp': 'open', 'data-open': openState.status }, ' \u00b7 ' + openState.text) : null) : null) : null,
      pl.volunteeringEnabled ? h('div', { 'data-lp': 'serve' },
        h('p', null, Str.servePlace),
        h(Btn, { icon: 'HandHeart', label: Str.volunteer, onClick: () => app.applyToVolunteer('place', id, org && org.slug) })) : null,
      h('div', { 'data-lp': 'actions' },
        h(Btn, { icon: 'Heart', label: following ? Str.connected : Str.connect, primary: true, toggle: true, on: following, onClick: () => togglePlaceFollow(id, pl.name) }),
        dir ? h(Btn, { icon: 'Navigation', label: Str.directions, href: dir, external: true }) : null,
        contactMode === 'direct' ? h(Btn, { icon: choices[0].icon, label: Str.contact, href: choices[0].href, external: choices[0].external }) : null,
        contactMode === 'list' ? h(Btn, { icon: 'Phone', label: Str.contact, expanded: contactOpen, onClick: () => setContactOpen((v) => !v) }) : null,
        org && !demo ? h(Btn, { icon: 'MessageCircle', label: Str.message, onClick: messageOwner }) : null,
        h(Btn, { icon: 'Share2', label: Str.share, onClick: () => app.shareLink({ page: 'place', params: { id } }) }),
        h(Btn, { icon: 'Bookmark', label: saved ? Strs.saved : Strs.save, toggle: true, on: saved, onClick: () => toggleSave('place', id, pl.name) })),
      contactOpen && contactMode === 'list' ? h('ul', { 'data-lp': 'contact-list', role: 'list', 'aria-label': Str.contactLabel },
        choices.map((c) => h('li', { key: c.key }, c.kind === 'message'
          ? h(Btn, { icon: c.icon, label: c.label, onClick: messageOwner })
          : h(Btn, { icon: c.icon, label: c.label, href: c.href, external: c.external })))) : null,
      stripItems.length ? h('div', { 'data-lp': 'collapsible' },
        h('button', { type: 'button', 'data-lp': 'collapse', 'aria-expanded': String(stripOpen), 'aria-controls': 'lp-strip', onClick: () => setStripOpen((v) => !v) },
          h(window.Icon, { name: stripOpen ? 'ChevronUp' : 'ChevronDown', size: 16, 'aria-hidden': true }), stripOpen ? Str.accountsHide : Str.accountsShow),
        stripOpen ? h('div', { id: 'lp-strip' }, h(CP.SocialStrip, { items: stripItems })) : null) : null,
      window.AboutSections ? h(window.AboutSections.View, { contributorId: pl.organizerId, placeId: id, Wrap: Block }) : null,
      posts.length ? h(Block, { id: 'posts', title: Str.posts }, h(PostCards, { posts, onRead: (pid, from) => setReading({ id: pid, from }) })) : null,
      window.CCPlacePosts ? h(window.CCPlacePosts.Section, { placeId: id, ownerId: pl.organizerId, demo, closed: pl.status === 'cancelled', Wrap: Block }) : null,
      here.upcoming.length ? h(Block, { id: 'events-here', title: Str.upcoming }, eventCards(here.upcoming)) : null,
      here.past.length ? h(Block, { id: 'events-past', title: Str.past }, eventCards(here.past)) : null,
      h(Photos, { images: pl.gallery, title: Str.gallery }),
      window.CCReport ? h('div', { 'data-lp': 'report' }, h(window.CCReport.Action, { targetType: 'place', targetId: pl.id, ownerId: pl.organizerId })) : null,
      h(Reader, { reading, posts, name: orgName, onClose: () => setReading(null) }));
  }

  // ── the Event ─────────────────────────────────────────────────────

  const UpdatesBlock = ({ children }) => h(Block, { id: 'updates', title: window.MapV2Strings.portal.event.updatesPublic }, children);

  function EventBody({ id, ev, go }) {
    const app = window.useApp();
    const { contributors, places, connected, considering, toggleConsider, startConversationWith, realUser, myProfileMeta, user, toast } = app;
    const Str = L();
    const org = contributors.find((c) => c.id === ev.organizerId) || null;
    const orgName = (org && org.name) || ev.organizerName || '';
    const coHosts = (Array.isArray(ev.coHostIds) ? ev.coHostIds : []).map((cid) => contributors.find((c) => c.id === cid)).filter(Boolean);
    const isC = connected.has(id);
    const isCo = considering.has(id);
    const nudgeable = !!realUser && window.CCConvince.eligibleEvent(ev);
    const sharesConsidering = !(myProfileMeta && myProfileMeta.notificationPrefs && myProfileMeta.notificationPrefs.share_considering === false);
    const connect = window.ContactConnect.useConnect();
    const place = placeOfEvent(ev, places);
    const dir = window.CCLocation ? window.CCLocation.directionsFor(ev).url : '';
    const site = webHref(ev.website);
    const cancelled = ev.status === 'cancelled';
    const demo = isDemo(ev);
    const when = whenLine(ev);
    const placeText = ev.location || '';

    return h(React.Fragment, null,
      cancelled ? h(Cancelled, { text: Str.cancelledEvent }) : null,
      demo ? h(DemoNote, { text: Str.demoEvent }) : null,
      ev.description ? h('p', { 'data-lp': 'desc' }, ev.description) : null,
      (when || placeText || ev.address || ev.purpose) ? h('div', { 'data-lp': 'facts' },
        when ? h(Fact, { icon: 'Calendar', label: Str.when }, when) : null,
        (placeText || ev.address) ? h(Fact, { icon: ev.isMobile ? 'Route' : 'MapPin', label: ev.isMobile ? Str.route : Str.where },
          place
            ? h('button', { type: 'button', 'data-lp': 'place-link', 'data-link': '', onClick: () => go('place', { id: place.id }) }, place.name)
            : placeText,
          ev.address && ev.address !== placeText ? h('small', { 'data-lp': 'sub' }, ev.address) : null) : null,
        ev.purpose ? h(Fact, { icon: 'Target', label: Str.purposeLabel }, ev.purpose) : null) : null,
      Array.isArray(ev.bringItems) && ev.bringItems.length ? h(Block, { id: 'bring', title: Str.bringTitle },
        h('ul', { 'data-lp': 'bring' }, ev.bringItems.map((b, i) => h('li', { key: i }, b))),
        window.CCEngagement && h(window.CCEngagement.Engagement, { type: 'event_bring', id: ev.id || id, ownerId: ev.organizerId })) : null,
      cancelled ? null : h('div', { 'data-lp': 'actions' },
        h(Btn, { icon: isC ? 'Check' : 'CalendarCheck', label: isC ? Str.connected : Str.connect, primary: true, toggle: true, on: isC, onClick: () => connect.connect(ev) }),
        h(Btn, { icon: 'Star', label: isCo ? Str.considering : Str.consider, toggle: true, on: isCo, onClick: () => toggleConsider(id) }),
        h(Btn, { icon: 'Share2', label: Str.share, onClick: () => app.shareLink({ page: 'event', params: { id } }) }),
        site ? h(Btn, { icon: 'Globe', label: Str.website, href: site, external: true }) : null,
        dir ? h(Btn, { icon: 'Navigation', label: Str.directions, href: dir, external: true }) : null,
        ev.startsAt || ev.date ? h(Btn, { icon: 'CalendarPlus', label: Str.addToCalendar, onClick: () => window.ContactConnect.addToCalendar(ev, toast, app.myProfileMeta && app.myProfileMeta.notificationPrefs) }) : null,
        ev.volunteeringEnabled ? h(Btn, { icon: 'HandHeart', label: Str.volunteer, onClick: () => app.applyToVolunteer('event', id, org && org.slug) }) : null,
        (org || ev.organizerId) && !demo ? h(Btn, { icon: 'MessageCircle', label: Str.message, onClick: () => startConversationWith(orgName || Str.organiser, org ? org.profilePhoto : '', true, (org && org.id) || ev.organizerId) }) : null),
      connect.dialog,
      h(window.UI.SocialLinks, { socials: ev.socials, label: Str.followEvent }),
      nudgeable ? h(window.ConsiderNote, { shared: sharesConsidering, onOpenSettings: () => go('settings') }) : null,
      h('p', { 'data-lp': 'counts' }, Str.counts(ev.connectCount || 0, ev.considerCount || 0)),
      ev.broadcast ? h('div', { 'data-lp': 'broadcast' },
        h('span', { 'data-lp': 'broadcast-ico', 'aria-hidden': 'true' }, h(window.Icon, { name: 'Radio', size: 14 })),
        h('div', null, h('small', null, Str.latestBroadcast), h('p', null, ev.broadcast.message))) : null,
      UUID_RE.test(id) ? h(window.EventUpdates, { eventId: id, version: 0, Wrap: UpdatesBlock }) : null,
      UUID_RE.test(id) ? h(BroadcastReactions, { eventId: id }) : null,
      nudgeable ? h(window.FriendsConsidering, { sb: window.CC_SUPABASE, eventId: id, eventTitle: ev.title, me: realUser.id, myName: realUser.nameIsFallback ? '' : (user && user.name) || '', authedFetch: window.authedFetch, toast }) : null,
      window.PeopleAttending ? h(window.PeopleAttending, { sb: window.CC_SUPABASE, eventId: id, go, startConversationWith }) : null,
      coHosts.length ? h('div', { 'data-lp': 'hosts' }, coHosts.map((c) => h('button', { key: c.id, type: 'button', 'data-cohost-row': c.id, 'data-lp': 'host', onClick: () => go('profile', { id: c.id }) },
        h(window.UI.Avatar, { src: c.profilePhoto, name: c.name, size: 40, rounded: 'full', fit: window.UI.logoFit(c.kind) }),
        h('span', null, h('b', null, c.name), h('small', null, Str.coHost))))) : null,
      h(Photos, { images: ev.gallery, title: Str.gallery }),
      ev.upcomingDates && ev.upcomingDates.length > 0 ? h(Block, { id: 'dates', title: Str.upcomingDates },
        h('ul', { 'data-lp': 'dates', role: 'list' }, ev.upcomingDates.map((d, i) => h('li', { key: i }, new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))))) : null,
      window.CCReport ? h('div', { 'data-lp': 'report' }, h(window.CCReport.Action, { targetType: 'event', targetId: ev.id, ownerId: ev.organizerId })) : null);
  }

  function useEvent(id) {
    const app = window.useApp();
    const ev = app.findEvent(id);
    useEffect(() => { app.trackImpression(id); if (window.CCTaps) window.CCTaps.opened('event', id); }, [id]);
    return { app, ev, loading: !ev && app.entityStatus('event', id) === 'loading' };
  }

  function eventHero(ev, app, handlers) {
    const org = app.contributors.find((c) => c.id === ev.organizerId) || null;
    const orgName = (org && org.name) || ev.organizerName || '';
    const cat = window.DATA.getCategory(ev.category);
    const chips = [
      h(CatChip, { key: 'c', cat }),
      ev.isLive ? h('span', { key: 'l', 'data-lp': 'chip', 'data-live': '' }, L().live) : null,
      ev.isMobile ? h('span', { key: 'r', 'data-lp': 'chip' }, h(window.Icon, { name: 'Route', size: 12, 'aria-hidden': true }), L().route) : null,
    ];
    return h(Hero, Object.assign({ cover: ev.coverPhoto, cat, kind: L().eventLabel, title: ev.title, org, orgName, go: app.go, chips }, handlers));
  }

  /** The Event as a screen of its own (a phone, or any narrow window). Back returns to the map. */
  function EventPage({ id }) {
    const { app, ev, loading } = useEvent(id);
    const Parts = window.ProfileParts;
    if (!ev) return loading ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'CalendarX', title: L().notFoundEvent });
    return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'event', 'data-lp-screen': '' },
      h(Parts.Scroll, null,
        h('article', { 'data-lp': 'page', 'data-listing': 'event:' + id, 'data-cat': groupOf(ev) || undefined },
          eventHero(ev, app, { onBack: () => app.go('home') }),
          h('div', { 'data-lp': 'body' }, h(EventBody, { id, ev, go: app.go })))));
  }

  /**
   * The Event as a block pop-up over the blurred map (a wide window). Escape, the X or a press on the veil close it; focus goes into
   * the pop-up and comes back to where it was.
   */
  function EventPopup({ id }) {
    const { app, ev, loading } = useEvent(id);
    const Parts = window.ProfileParts;
    const card = useRef(null);
    const close = () => app.go('home');
    useEffect(() => {
      const from = document.activeElement;
      if (card.current) card.current.focus({ preventScroll: true });
      const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); app.go('home'); } };
      document.addEventListener('keydown', onKey);
      return () => {
        document.removeEventListener('keydown', onKey);
        if (from && from.isConnected && from.focus) from.focus({ preventScroll: true });
      };
    }, []);
    return h('div', { 'data-lp': 'popup-veil', onPointerDown: (e) => { if (e.target === e.currentTarget) close(); } },
      h('div', {
        ref: card, tabIndex: -1, role: 'dialog', 'aria-modal': 'true', 'aria-label': ev ? ev.title : L().eventLabel,
        'data-lp': 'popup', 'data-screen': 'event', 'data-lp-screen': '',
      },
        !ev
          ? h('div', { 'data-lp': 'popup-empty' },
            loading ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'CalendarX', title: L().notFoundEvent }),
            h('button', { type: 'button', 'data-lp': 'close', 'aria-label': L().close, onClick: close }, h(window.Icon, { name: 'X', size: 18 })))
          : h('article', { 'data-lp': 'page', 'data-listing': 'event:' + id, 'data-cat': groupOf(ev) || undefined },
            eventHero(ev, app, { onClose: close }),
            h('div', { 'data-lp': 'body' }, h(EventBody, { id, ev, go: app.go })))));
  }

  /** The Place as a screen of its own, on every width. Back returns to the map. */
  function PlacePage({ id }) {
    const app = window.useApp();
    const Parts = window.ProfileParts;
    useEffect(() => { if (window.CCTaps) window.CCTaps.opened('place', id); }, [id]);
    const pl = app.findPlace(id);
    if (!pl) return app.entityStatus('place', id) === 'loading' ? h(Parts.Loading) : h(window.UI.Empty, { icon: 'MapPinOff', title: L().notFoundPlace });
    const org = app.contributors.find((c) => c.id === pl.organizerId) || null;
    const orgName = (org && org.name) || pl.organizerName || '';
    const cat = window.DATA.getCategory(pl.category);
    return h('div', { className: 'flex-1 flex flex-col min-h-0', 'data-screen': 'place', 'data-lp-screen': '' },
      h(Parts.Scroll, null,
        h('article', { 'data-lp': 'page', 'data-listing': 'place:' + id, 'data-cat': groupOf(pl) || undefined },
          h(Hero, {
            cover: pl.coverPhoto, cat, kind: L().placeLabel, title: pl.name, org, orgName, go: app.go, onBack: () => app.go('home'),
            chips: h(CatChip, { cat }),
          }),
          h('div', { 'data-lp': 'body' }, h(PlaceBody, { id, pl, go: app.go })))));
  }

  window.ListingPages = { PlacePage, EventPage, EventPopup, webHref, telHref, mailHref, eventsHere, placeOfEvent, ownersOnlyPlace, whenLine, isDemo, DEMO_OWNER_ID };
})();
