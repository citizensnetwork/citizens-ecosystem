// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — EntityCard: ONE card for a listing, everywhere
//  ------------------------------------------------------------------
//  A Place or an Event used to look like two different things depending on
//  where you found it: the map's pin preview was one design, the Kingdom
//  Exploration list was another, and the two carried DIFFERENT information —
//  the list had distance-from-me but no organiser name and no website; the
//  preview had an organiser row but no distance; NEITHER showed a single
//  social handle. Founder call: "I don't think different cards should be
//  viewed when accessed either from the map, or the Kingdom Exploration area."
//
//  So there is one component with one anatomy:
//
//    band → title → description → meta → stats → organiser → socials → actions
//
//    layout='grid'   compact tile        (Kingdom Exploration list)
//
//  The map's pin preview used to be a second, 'panel' density of this card. The Map v2 sheet
//  has its own card now (map-v2-card.jsx), and the old map's panel went with the old map
//  (issue #179), so 'grid' is the only layout left.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const W = window.WORLD; // words and categories of this world (engine-world.js)
  const F = React.Fragment;
  const { cx, safeUrl, Avatar, logoFit, SmartImage, SocialLinks } = window.UI;
  const Icon = window.Icon;

  // Most Contributors haven't picked a category yet, but nearly all carry a
  // kind — so an uncategorised listing still says what kind of organisation
  // this is instead of showing an empty band.
  // Null-prototype: keyed by a database value, so an unexpected key must miss
  // rather than resolve to something off Object.prototype.
  const KINDS = Object.assign(Object.create(null), {
    ministry: { label: 'Ministry', icon: 'Church' },
    organization: { label: 'Organisation', icon: 'Building2' },
    business: { label: 'Business', icon: 'Store' },
    individual: { label: 'Individual', icon: 'User' },
  });
  const TYPE_ICON = Object.assign(Object.create(null),
    { event: 'CalendarDays', place: 'Landmark', contributor: 'Building2' });

  const fmtDate = (d) => new Date(d).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });

  // Haversine great-circle distance in km — good enough for "how far is this
  // from me" at city scale. Never shown unless BOTH the viewer's location and
  // the item's coordinates are real (no fabricated distances).
  function distanceKm(a, b) {
    const R = 6371;
    const toRad = (d) => d * Math.PI / 180;
    const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
    const s = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  const fmtDistance = (km) => (km < 1 ? Math.round(km * 1000) + ' m' : km.toFixed(km < 10 ? 1 : 0) + ' km');

  // page → nav target. Contributors route to 'profile'; events/places route to
  // their own page key. One mapping, so a card and a map pin can never open
  // different screens for the same listing.
  const navTarget = (type) => (type === 'contributor' ? 'profile' : type);
  /**
   * Where "View Full Profile" goes (founder spec, 2026-12-17): a Contributor opens their own page (contributor-profile.jsx); a Place
   * and an Event open their own full page (listing-pages.jsx), whose cover carries the owner's picture and name as a link to the
   * Contributor's page. Returns { page, params } for app.go.
   */
  const profileTarget = (item) => (item.type === 'contributor'
    ? { page: 'profile', params: { id: item.id } }
    : { page: navTarget(item.type), params: { id: item.id } });

  function EntityCard({ item, myLoc }) {
    const app = window.useApp();
    const {
      go, contributors, connected, considering, followedPlaces, followedOrgs,
      toggleConnect, toggleConsider, togglePlaceFollow, toggleFollow,
      startConversationWith, shareLink,
    } = app;

    const isEvent = item.type === 'event';
    const isPlace = item.type === 'place';
    const isContributor = item.type === 'contributor';

    const cat = window.DATA.getItemCategory(item);
    const hex = cat ? cat.hex : '#F2BD22';
    // A label on the category colour: white or near-black, whichever has the better WORST contrast over the colours it
    // sits on (WCAG relative luminance). Light colours (the crown gold, yellows) get near-black; dark ones keep white.
    const rgb = (() => { const n = parseInt(String(hex).replace('#', '').slice(0, 6), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; })();
    const lum = (a) => {
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * lin(a[0]) + 0.7152 * lin(a[1]) + 0.0722 * lin(a[2]);
    };
    const toward = (p, t) => rgb.map((v) => (v * p + t * (100 - p)) / 100);
    const pickLabel = (lums) => {
      const worst = (l) => Math.min(...lums.map((x) => (Math.max(x, l) + 0.05) / (Math.min(x, l) + 0.05)));
      return worst(0.003) > worst(1) ? '#0A0908' : '#FFFFFF';
    };
    const chipLabel = pickLabel([lum(rgb)]);                                          // the category chip: one colour
    const btnLabel = pickLabel([lum(toward(68, 255)), lum(rgb), lum(toward(86, 0))]); // the Connect button: its three gradient stops
    // Category-adaptive palette. `color-mix` keeps every derived tone in the
    // listing's own colour instead of hard-coding a second palette per state.
    const mix = (a, p, b) => `color-mix(in srgb, ${a} ${p}%, ${b})`;
    const grad = `linear-gradient(135deg, ${mix(hex, 68, '#ffffff')}, ${hex} 52%, ${mix(hex, 86, '#000000')})`; // light, the colour, a deeper tone of it (not near-black: no muddy end stop)
    const ink = mix(hex, 72, '#1a1206');    // readable icon / text accent
    const soft = mix(hex, 13, 'transparent');
    const softInk = mix(hex, 56, '#000000'); // text on the soft tint: 4.5:1 even for the crown gold

    const title = item.title || item.name || '';
    const description = isContributor ? item.bio : item.description;
    // Events/places don't carry their own logo — show the organiser's, the
    // same identity the full profile pages already resolve.
    const org = !isContributor && item.organizerId
      ? contributors.find((c) => c.id === item.organizerId) || null
      : null;
    const orgName = isContributor ? item.name : ((org && org.name) || item.organizerName || '');
    // Whose badge this is. Deliberately NOT falling back to the listing's own
    // title: initials taken from an event name would read as an organisation
    // that doesn't exist.
    const logo = isContributor ? item.profilePhoto : ((org && org.profilePhoto) || '');
    // An organisation's logo is shown whole, on white; an Individual's photo fills the frame.
    const logoKind = isContributor ? item.kind : (org && org.kind);
    const locationText = isEvent ? item.location : isPlace ? item.address
      : (item.noFixedLocation ? 'Online — no fixed location' : item.location);
    const dist = (myLoc && typeof item.lat === 'number' && typeof item.lng === 'number')
      ? fmtDistance(distanceKm(myLoc, item)) : '';
    const photo = item.coverPhoto || '';
    const kind = isContributor ? KINDS[item.kind] : null;
    const bandIcon = (cat && cat.icon) || (kind && kind.icon) || TYPE_ICON[item.type] || 'MapPin';
    // Every entity type now carries socials (migration 172 gave Places the
    // columns they never had) — so this row is unconditional, not a
    // Contributor-only extra.
    const socials = item.socials || null;
    const website = safeUrl(item.website);

    const saved = isEvent ? considering.has(item.id) : isPlace ? followedPlaces.has(item.id) : followedOrgs.has(item.id);
    const isConnected = isEvent && connected.has(item.id);
    const messageTarget = isContributor ? item : org;

    const open = () => go(navTarget(item.type), { id: item.id });
    const stop = (fn) => (e) => { if (e && e.stopPropagation) e.stopPropagation(); fn(); };
    const onSave = stop(() => {
      if (isEvent) toggleConsider(item.id);
      else if (isPlace) togglePlaceFollow(item.id, item.name);
      else toggleFollow(item.id, item.name);
    });
    const onMessage = stop(() => {
      if (!messageTarget) return;
      startConversationWith(messageTarget.name, messageTarget.profilePhoto, true, messageTarget.id);
    });

    // ── band ──────────────────────────────────────────────────────────
    // Almost nothing in the directory carries a cover photo yet, so the media
    // band ADAPTS instead of reserving space for an empty placeholder: a real
    // photo gets the full cover treatment, everything else a slim category
    // ribbon carrying a large low-contrast category glyph. A Contributor's
    // LOGO is deliberately not promoted into the cover slot — it already has
    // its own round badge, and a square logo stretched into a banner looks
    // like a mistake.
    const bandH = photo ? 'h-32 sm:h-36' : 'h-14';
    // Owner avatar: unread Moment gold ring outside overflow-hidden so the stroke is not clipped.
    const ownerUnread = (isContributor ? item.hasMoment : (org && org.hasMoment)) === true;
    const ownerFace = (logo || orgName)
      ? h('div', { className: 'rounded-full ring-2 ring-white shadow-md overflow-hidden bg-white' },
        h(Avatar, { src: logo, name: orgName, size: 36, rounded: 'full', fit: logoFit(logoKind) }))
      : h('span', {
          className: 'flex items-center justify-center rounded-full ring-2 ring-white shadow-md',
          style: { width: 36, height: 36, background: hex + '24', color: ink },
          'aria-label': cat ? cat.name : (kind ? kind.label : 'Listing'),
        }, h(Icon, { name: bandIcon, size: 17 }));
    const Ring = window.MapV2Switch && window.MapV2Switch.Ring;
    const ownerBadge = h('div', { className: 'absolute -bottom-4 left-3' },
      Ring ? h(Ring, { on: ownerUnread }, ownerFace) : ownerFace);
    const band = h('div', {
      className: cx('relative shrink-0', bandH),
      style: photo ? undefined : { background: `linear-gradient(110deg, ${hex}2e, ${hex}10 62%, ${hex}24)` },
    },
      photo
        ? h(F, null,
            h(SmartImage, {
              src: photo, cat, label: isEvent ? 'Event' : isPlace ? 'Place' : W.t('screen.map.type.partner'),
              alt: title, className: 'w-full h-full',
            }),
            h('div', { className: 'absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/40 to-transparent' }))
        : h(Icon, {
            name: bandIcon, size: 42,
            className: 'absolute right-2 -bottom-2 pointer-events-none',
            style: { color: hex, opacity: 0.18 },
          }),
      // category (or, for an uncategorised Contributor, its kind)
      cat
        ? h('span', {
            className: 'absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold shadow',
            style: { background: hex, color: chipLabel },
          }, h(Icon, { name: cat.icon, size: 9 }), cat.short || cat.name)
        : kind && h('span', {
            className: 'absolute top-2 left-2 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold shadow-sm bg-white/85 text-gold-dark border border-gold/30',
          }, h(Icon, { name: kind.icon, size: 9 }), kind.label),
      h('div', { className: 'absolute top-2 right-2 flex items-center gap-1.5' },
        item.isLive && h('span', { className: 'inline-flex items-center gap-1 bg-red-500 px-2 py-0.5 rounded-full text-[9px] font-bold text-white shadow' },
          h('span', { className: 'w-1.5 h-1.5 bg-white rounded-full', style: { animation: 'pinPulse 1.4s infinite' } }), 'LIVE')),
      ownerBadge);

    // ── meta ──────────────────────────────────────────────────────────
    const metaItem = (key, icon, text) => h('span', { key, className: 'flex items-center gap-1 min-w-0 max-w-full' },
      h(Icon, { name: icon, size: 11, className: 'shrink-0', style: { color: ink } }),
      h('span', { className: 'truncate' }, text));
    const meta = [
      locationText && metaItem('loc', item.noFixedLocation ? 'Globe' : 'MapPin', locationText),
      isEvent && item.date && metaItem('date', 'Calendar', fmtDate(item.date) + (item.time ? ' · ' + item.time : '')),
      !isEvent && item.openHours && metaItem('hours', 'Clock', item.openHours),
      dist && metaItem('dist', 'Navigation', dist + ' away'),
    ].filter(Boolean);

    const stat = (icon, value, label) => h('span', { key: label, className: 'flex items-center gap-1' },
      h(Icon, { name: icon, size: 11, style: { color: ink } }),
      h('b', { className: 'text-foreground' }, value), label);
    const known = isEvent ? window.DATA.eventCounts(item) : null;
    const stats = isEvent
      ? (known ? [stat('Users', known.connected.toLocaleString(), ' connected'), stat('Star', known.considering.toLocaleString(), ' considering')] : [])
      : [window.UI.followerBucket(item.followerCount) && stat('Heart', window.UI.followerBucket(item.followerCount), ' followers')].filter(Boolean);

    // ── organiser line ────────────────────────────────────────────────
    //  Tappable when the organiser is a real directory profile; a plain
    //  identity line when we only have a name; omitted entirely when the
    //  listing carries no organiser at all — never a broken nav.
    const organiser = (!isContributor && orgName) ? (() => {
      const inner = [
        h('span', { key: 'l', className: 'text-muted-foreground' }, 'by '),
        h('span', { key: 'n', className: 'font-bold text-foreground truncate' }, orgName),
        org && h(Icon, { key: 'v', name: 'BadgeCheck', size: 12, style: { color: ink }, className: 'shrink-0' }),
        org && h(Icon, { key: 'c', name: 'ChevronRight', size: 13, className: 'text-muted-foreground shrink-0 ml-auto' }),
      ].filter(Boolean);
      return org
        ? h('button', {
            type: 'button', onClick: stop(() => go('profile', { id: org.id })),
            className: 'w-full flex items-center gap-1 text-xs min-w-0 text-left hover:opacity-80 transition-opacity',
          }, inner)
        : h('div', { className: 'flex items-center gap-1 text-xs min-w-0' }, inner);
    })() : null;

    // P2-09: an event two Contributors run together names the others who ACCEPTED the invitation, each a link to their own profile.
    const coHosts = isEvent && Array.isArray(item.coHostIds) ? item.coHostIds.map((cid) => contributors.find((c) => c.id === cid)).filter(Boolean) : [];
    const coHostLine = coHosts.length ? h('div', { 'data-cohosts': '', className: 'flex flex-wrap items-center gap-x-1 gap-y-0.5 text-xs min-w-0' },
      h('span', { className: 'text-muted-foreground' }, 'with '),
      coHosts.map((c, i) => h(F, { key: c.id },
        i > 0 && h('span', { className: 'text-muted-foreground' }, ', '),
        h('button', { type: 'button', 'data-cohost': c.id, onClick: stop(() => go('profile', { id: c.id })), className: 'font-bold text-foreground hover:opacity-80 transition-opacity min-w-0 truncate' }, c.name)))) : null;

    // ── actions ───────────────────────────────────────────────────────
    //  The SAME set, in the same order, everywhere the card appears.
    //  differs. A Place whose organiser isn't in the directory has nobody to
    //  message, so that control is absent rather than permanently disabled
    //  (the majority shape of the real directory).
    const primaryLabel = isEvent ? (isConnected ? 'Connected' : 'Connect')
      : saved ? 'Following' : 'Follow';
    const primaryIcon = isEvent ? (isConnected ? 'Check' : 'CalendarCheck') : 'Heart';
    const onPrimary = stop(() => { if (isEvent) toggleConnect(item.id); else onSave({}); });
    const saveLabel = isEvent
      ? (saved ? 'Remove from considering' : 'Consider')
      : (saved ? 'Unfollow' : 'Follow');

    const iconBtn = (icon, label, onClick, active) => h('button', {
      key: icon, type: 'button', onClick, 'aria-label': label, title: label,
      className: cx('rounded-full flex items-center justify-center shrink-0 border transition-colors',
        'w-8 h-8',
        active ? 'border-transparent' : 'border-border bg-card text-muted-foreground hover:text-foreground hover:bg-accent/60'),
      style: active ? { background: hex + '1f', color: ink, borderColor: hex + '4d' } : undefined,
    }, h(Icon, { name: icon, size: 14 }));

    const secondaryBtns = [
      // Events get a distinct Consider (bookmark) alongside Connect; places and
      // contributors fold saving into the primary Follow button above.
      isEvent && iconBtn('Bookmark', saveLabel, onSave, saved),
      website && iconBtn('Globe', 'Website', stop(() => window.open(website, '_blank', 'noopener,noreferrer'))),
      messageTarget && iconBtn('MessageCircle', 'Message the organiser', onMessage),
      // The same share path as the full profile pages: the phone's share sheet,
      // else the real /c, /p or /e address on the clipboard (C20: this used to
      // toast "copied" and copy nothing).
      iconBtn('Share2', 'Share', stop(() => shareLink({ page: navTarget(item.type), params: { id: item.id } }))),
    ].filter(Boolean);

    const actions = h('div', { className: 'flex items-center gap-2' },
      h('button', {
        type: 'button', onClick: onPrimary,
        className: cx('flex-1 min-w-0 rounded-full font-bold flex items-center justify-center gap-1.5 px-3 transition-transform active:scale-[0.98]',
          'h-8 text-xs',
          (isConnected || (!isEvent && saved)) ? 'bg-accent text-gold-dark' : ''),
        style: (isConnected || (!isEvent && saved)) ? undefined : { background: grad, color: btnLabel, boxShadow: `0 6px 16px ${mix(hex, 38, 'transparent')}` },
      }, h(Icon, { name: primaryIcon, size: 12, fill: (!isEvent && saved) ? 'currentColor' : 'none' }),
         h('span', { className: 'truncate' }, primaryLabel)),
      secondaryBtns);

    const openProfile = () => { const t = profileTarget(item); go(t.page, t.params); };
    const viewBtn = h('button', {
      type: 'button', onClick: stop(openProfile),
      className: 'w-full rounded-full font-bold flex items-center justify-center gap-2 transition-opacity hover:opacity-90 h-8 text-xs',
      style: { background: soft, color: softInk },
    }, h(Icon, { name: 'Eye', size: 12 }), 'View Full Profile');

    // ── assembly ──────────────────────────────────────────────────────
    //  Band + title are one tap target on the grid tile (tapping a card opens
    //  it, as it always has).
    const titleBlock = h('div', { className: 'min-w-0 px-3 pt-6' },
      h('p', { className: 'font-bold text-foreground leading-snug text-sm line-clamp-2' }, title),
      description && h('p', { className: 'text-xs text-muted-foreground leading-snug mt-1 line-clamp-2' }, description));
    const head = h('button', { type: 'button', onClick: stop(open), className: 'block w-full text-left' }, band, titleBlock);

    const body = h('div', { className: 'flex flex-col mt-2 px-3 pb-3 gap-2' },
      meta.length > 0 && h('div', { className: 'flex items-center gap-x-2.5 gap-y-1 text-xs text-muted-foreground flex-wrap' }, meta),
      stats.length > 0 && h('div', { className: 'flex items-center gap-3 text-xs text-foreground/70' }, stats),
      organiser,
      coHostLine,
      socials && h(SocialLinks, { socials, variant: 'compact', accent: ink }),
      h('div', { className: 'flex flex-col mt-auto gap-1.5 pt-0.5' }, actions, viewBtn));

    return h('div', {
      className: 'bg-card overflow-hidden flex flex-col rounded-2xl shadow-sm transition-shadow hover:shadow-md',
      style: { border: '1.5px solid ' + hex + '55' },
      'data-entity-card': item.type,
    }, head, body);
  }

  window.EntityCard = EntityCard;
  window.EntityCardUtils = { distanceKm, fmtDistance, fmtDate, navTarget, profileTarget, KINDS, TYPE_ICON };
})();
