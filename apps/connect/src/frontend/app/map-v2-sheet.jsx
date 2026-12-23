// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Map v2 bottom sheet (tracker P1-06 to P1-11)
//  ------------------------------------------------------------------
//  ONE sheet for a Contributor, a Place and an Event (founder D9). All three have the same header and the same row
//  of action pills; a Contributor then has Events | News | Gallery, and a Place or an Event has its description and a
//  plain list of facts (ListingBody; founder 2026-10-30: no white box, no second Follow button).
//
//  Three snap states, all `transform: translateY` on a box that is always the
//  full height, so a drag animates nothing but transform:
//    peek  a header strip (avatar, name, category · open state, chevron, close); nothing below it is drawn
//    half  40 % of the viewport (dvh, founder 2026-10-30: a little lower, more map): header, ONE row of actions
//          (it scrolls sideways) and then the tab bar or the facts, at the same height for every listing
//    full  90 % minus the top safe area: the content scrolls, and only here
//  Opens at HALF (the reference's behaviour), drag is 1:1 with the pointer, and on
//  release snaps by velocity (>= 0.5 px/ms) else to the nearest state; a flick down
//  from peek, or a release past it, closes. A wide screen with a fine pointer
//  (>= 768 px and a mouse or trackpad) gets a 380 px side panel (no snap points);
//  a touch screen of ANY width keeps the swipe sheet (founder decision D16, R7).
//
//  SWIPES (R7, real touch): Chrome takes a swipe over for scrolling, and then ends the
//  pointer stream with pointercancel, unless touch-action says the page keeps it. The
//  rule is one CSS variable on the scroller and everything in it (assets/map-v2.css):
//    peek, half   none     the sheet owns every swipe, wherever it starts
//    full, content scrolled   pan-y    the content scrolls, the sheet never moves
//    full, content at the top pan-down an upward swipe (finger up) scrolls the content;
//                                      a downward swipe reaches us as pointer events and
//                                      moves the sheet (the scroll hand-off)
//  touch-action is read when a touch starts, so the scroller carries data-top while its
//  scrollTop is 0 and a scroll listener keeps that current.
//
//  EXPANDED (#210, `expanded`): opened from an Explore card, the sheet opens at FULL and has no half or peek: a
//  swipe down (a flick, or released past a quarter of its height) or X closes it back to the row, where the card
//  is still outlined and gets focus back. The header sits at the top of the content, so it scrolls with the items:
//  a 16:9 cover (a neutral tile with the category icon when there is none), the name, the category chip in its
//  GROUP colour and the distance (`view`, where the map was looking when the card was tapped, with the row's own
//  words, so the sheet says what the card said). A pin on the clean map still opens the half sheet described above.
//
//  TABS: Events, News, Gallery (founder's order, #210), then Today while a Moment is live; only tabs with content.
//  A sideways swipe on the tab block (touch or pen) moves one tab; a swipe that STARTS on a sideways row (News)
//  is the row's, wherever it goes, so the row scrolls. Taps and the arrow keys switch as before.
//
//  BACK (founder D6): one useBackGuard entry, registered by this component's
//  mount (right after the tap or key press that opened it). Back, Escape and the
//  close button all close it at once; moving between snap states never touches
//  history. Navigate first, then close (`go(...); onClose()`) so the guard's
//  entry is replaced instead of left behind (RESUME_HERE §3, Back and history).
//
//  Header facts (name, category, open state) come from data already in memory:
//  no request before the header shows. The Contributor's photos arrive from ONE
//  GET /api/v1/contributors/<slug> (cached for the session) behind a skeleton.
//  Styles: assets/map-v2.css (tokens only). Text: MapV2Strings.sheet.
// ════════════════════════════════════════════════════════════════════
(function () {
  const h = React.createElement;
  const { useState, useEffect, useRef, useMemo, useCallback } = React;
  const useBackGuard = window.useBackGuard || function () {};

    const FLICK = 0.5;          // px/ms: a release faster than this moves one state in its direction
  const DRAG_START_PX = 6;    // travel before a press becomes a drag (so taps and clicks are untouched)
  const DISMISS_PX = 40;      // released this far below the peek position = close
  // The side panel is for a wide screen with a fine pointer; any touch screen keeps the swipe sheet (D16).
  const WIDE_MQ = '(min-width: 768px) and (pointer: fine)';
  const RECENT_MAX = 10;      // past events listed under Recent
  const TOP_PX = 1;           // the content counts as "at the top" below this scrollTop (fractional offsets on dense screens)
  const COLLAPSE_AT = 0.25;   // expanded: released lower than this share of its height = back to the Explore row
  const SWIPE_PX = 48;        // a sideways swipe this long on the tab block moves one tab...
  const SWIPE_RATIO = 1.5;    // ...when it is this much more sideways than vertical
  const ROW_SEL = "[data-mv2='hrow'] [data-layout='row']";   // a sideways row: a swipe that starts on it is the row's

  const S = () => window.MapV2Strings.sheet;
  const T = () => window.MapV2Time;
  const navTarget = (type) => (type === 'contributor' ? 'profile' : type);
  const DETAIL = new Map();   // slug -> { gallery, covers, past, moments, followers }: the per-slug fetch, once per session

  // ── helpers ──────────────────────────────────────────────────────
  // Any CSS length (dvh, calc(), env(), var()) in px, resolved by the browser itself with a throwaway probe.
  function cssLen(expr) {
    const p = document.createElement('div');
    p.style.cssText = 'position:absolute;visibility:hidden;pointer-events:none;width:0;height:' + expr;
    document.body.appendChild(p);
    const v = p.offsetHeight;
    p.remove();
    return v;
  }
  function useWide() {
    const get = () => !!(window.matchMedia && window.matchMedia(WIDE_MQ).matches);
    const [wide, setWide] = useState(get);
    useEffect(() => {
      if (!window.matchMedia) return undefined;
      const mq = window.matchMedia(WIDE_MQ);
      const on = () => setWide(mq.matches);
      mq.addEventListener('change', on);
      return () => mq.removeEventListener('change', on);
    }, []);
    return wide;
  }
  // Fail-safe Directions (location-lib.jsx, QA 2026-11-25): a doubtful pin hands the provider the address text instead.
  const directionsUrl = (it) => window.CCLocation.directionsFor(it).url;
  // A public contact address only becomes a mailto: link when it is one plain address (no spaces, no header tricks).
  const mailUrl = (addr) => (/^[^\s@<>"',;?&=]+@[^\s@<>"',;?&=]+\.[^\s@<>"',;?&=]+$/.test(String(addr || '')) ? 'mailto:' + encodeURI(addr) : '');
  const telUrl = (phone) => {
    const t = String(phone || '').replace(/[^\d+]/g, '');
    return t.replace(/\D/g, '').length >= 6 ? 'tel:' + t : '';
  };
  const initialsOf = (name) => String(name || '').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0)).join('').toUpperCase();

  // Connected accounts (migrations 209, 210): each account the listing connected, with only the items that carry a safe
  // link. `verified` is true only when the owner proved the account is theirs (they logged in to Facebook or TikTok for
  // it). TikTok's videos come without pictures (TikTok's picture links expire within hours), so they show as text cards.
  const SOCIAL_PLATFORMS = ['youtube', 'instagram', 'facebook', 'tiktok'];
  const SOCIAL_ICONS = { youtube: 'BrandYouTube', instagram: 'BrandInstagram', facebook: 'BrandFacebook', tiktok: 'BrandTikTok' };
  function accountOf(social, platform) {
    const a = social && social[platform];
    if (!a || typeof a !== 'object') return null;
    const safe = window.UI && window.UI.safeUrl;
    const items = (Array.isArray(a.items) ? a.items : [])
      .filter((v) => v && typeof v.id === 'string' && typeof v.title === 'string' && safe && safe(v.url))
      .map((v) => Object.assign({}, v, { url: safe(v.url), thumbnail: typeof v.thumbnail === 'string' ? safe(v.thumbnail) || null : null }));
    return { platform: platform, title: String(a.title || ''), url: safe ? safe(a.url) : '', verified: a.verified === true, items: items };
  }
  /** The items of a connected account this pull-up shows: the owner's choice (migration 213); items from before it all show. */
  const chosenItems = (acc) => ((acc && acc.items) || []).filter((v) => v.in_explore !== false);
  /** The same, for the carousel row: at most 8. */
  const exploreItems = (acc) => chosenItems(acc).slice(0, 8);
  const youTubeOf = (social) => accountOf(social, 'youtube');
  /** Every connected account of a listing, YouTube first, as the Socials tab lists them. */
  const socialsOf = (social) => SOCIAL_PLATFORMS.map((p) => accountOf(social, p)).filter(Boolean);

  // The channel is read once a day, so "live" is believed only for a few hours after the stream started: a stream that has
  // ended since then is shown as a plain livestream, never as live.
  const LIVE_FRESH_MS = 6 * 3600 * 1000;
  function isLiveNow(v, now) {
    const t = Date.parse(v && v.starts_at);
    return !!v && v.kind === 'live_now' && Number.isFinite(t) && now - t >= 0 && now - t < LIVE_FRESH_MS;
  }

  /**
   * One video, livestream or post as a card: it opens on its platform, in a new tab. The picture is fetched with no
   * referrer. `source` names the platform under the card (YouTube when left out).
   */
  function videoCard(v, now, prefix, source) {
    const Str = S().videos;
    const meta = [];
    if (v.kind === 'live_upcoming' || (v.kind === 'live_now' && !isLiveNow(v, now))) {
      meta.push(Str.livestream);
      const when = T().eventStartsIn(v.starts_at, now);
      if (when) meta.push(when);
    } else if (v.kind === 'video' || v.kind === 'post') {
      const ago = T().postedAgo(v.published_at, now);
      if (ago) meta.push(ago);
    }
    meta.push(source || Str.source);
    return h(window.MapV2Card, {
      variant: 'video', title: v.title, href: v.url, live: isLiveNow(v, now), meta: meta,
      media: v.thumbnail ? { src: v.thumbnail, noReferrer: true } : null,
      idPrefix: prefix + v.id, 'data-video': v.kind,
    });
  }

  // The Contributor's own photos beyond what the directory list carries.
  function useDetail(slug, enabled) {
    const [st, setSt] = useState(() => (enabled && slug && DETAIL.has(slug) ? { status: 'ok', data: DETAIL.get(slug) } : { status: enabled && slug ? 'loading' : 'idle' }));
    const [attempt, setAttempt] = useState(0);
    useEffect(() => {
      if (!enabled || !slug) { setSt({ status: 'idle' }); return undefined; }
      if (DETAIL.has(slug)) { setSt({ status: 'ok', data: DETAIL.get(slug) }); return undefined; }
      let live = true;
      setSt((prev) => (prev.status === 'loading' ? prev : { status: 'loading' }));
      const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
      fetch(base + '/api/v1/contributors/' + encodeURIComponent(slug))
        .then((r) => { if (!r.ok) throw new Error('http ' + r.status); return r.json(); })
        .then((j) => {
          const p = (j && j.data && j.data.profile) || {};
          const counts = (j && j.data && j.data.counts) || {};
          const data = {
            gallery: Array.isArray(p.gallery_urls) ? p.gallery_urls : [],
            covers: Array.isArray(p.cover_photo_urls) ? p.cover_photo_urls : [],
            past: Array.isArray(j.data.past_events) ? j.data.past_events : [],     // newest first, as the API sorts them
            moments: Array.isArray(j.data.moments) ? j.data.moments : [],          // P2-05: notes still live when the page was served
            followers: counts.followers == null || !Number.isFinite(Number(counts.followers)) ? null : Number(counts.followers),
            display: j.data.display && typeof j.data.display === 'object' ? j.data.display : null,   // migration 225: what this listing chose to show
            socials: socialsOf(j.data.social),                                     // migrations 209, 210: connected accounts
          };
          DETAIL.set(slug, data);
          if (live) setSt({ status: 'ok', data });
        })
        .catch(() => { if (live) setSt({ status: 'error' }); });
      return () => { live = false; };
    }, [slug, enabled, attempt]);
    return [st, useCallback(() => setAttempt((a) => a + 1), [])];
  }

  // ── small pieces ─────────────────────────────────────────────────
  function Avatar({ src, name, hex, glyph, size }) {
    const [bad, setBad] = useState(false);
    useEffect(() => setBad(false), [src]);
    const P = window.MapV2Pins;
    const style = { '--pin-cat': hex, '--pin-glyph': P ? P.glyphColor(hex) : undefined };
    return h('span', { 'data-mv2': 'avatar', 'data-size': size, style, 'aria-hidden': 'true' },
      src && !bad
        ? h('img', { src, alt: '', decoding: 'async', onError: () => setBad(true), 'data-mv2': 'avatar-img' })
        : (initialsOf(name) || glyph));
  }

  // #210: the expanded sheet's 16:9 cover, in the card's own media box; a neutral tile with the category icon when
  // there is no picture or it fails to load (so every expanded sheet starts with the same shape).
  /**
   * Splashes of colour behind a listing opened in the pull-up (founder, 2026-12-23: "more colourful … image-accented
   * splashes"). The listing's own photo, blurred and cut into a few soft splashes, under a veil of the theme's base so the
   * words stay easy to read in light and dark. With no photo (or one that fails), the splashes take the category's colour.
   * Purely decorative: hidden from screen readers, never takes a tap. The photo's pixels are never read (another site's
   * photo could refuse that); the browser only paints it.
   */
  // The colour behind a listing in the pull-up runs from the sheet's top to the "Connecting the Kingdom" rule (founder,
  // 2026-12-23). The rule's place changes as the listing's parts load, so the height is measured again whenever the sheet
  // changes size; with no rule the CSS keeps the whole sheet (bottom: 0).
  function splashHeight(el) {
    const sheet = el && el.parentElement;
    const rule = sheet && sheet.querySelector("[data-mv2='slogan-rule']");
    if (!rule) return null;
    const top = sheet.getBoundingClientRect().top;
    const r = rule.getBoundingClientRect();
    const hgt = Math.round(r.top + r.height / 2 - top);
    return hgt > 0 ? hgt : null;
  }
  function Splash({ src, group }) {
    const [bad, setBad] = useState(false);
    const ref = React.useRef(null);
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
    // The colour carries on above the cover, into the pin carousel's top bar (founder, 2026-12-23: "seep into the area
    // above the cover photo and not stop dead on that top line ... fade into the top bar slightly"). The bar is outside
    // the scrolling body that clips this layer, so the same photo (or the category's colour) is handed to the carousel
    // as two custom properties, and its bar paints a soft glow from them (map-v2.css: pinpeek-bar::before).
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
    return h('div', {
      ref: ref, 'data-mv2': 'sheet-splash', 'data-cat': group || undefined, 'data-fallback': group ? undefined : '',
      'data-photo': photo ? '' : undefined, 'aria-hidden': 'true',
    }, photo ? h('img', { src: url, alt: '', decoding: 'async', onError: () => setBad(true) }) : null);
  }

  function Cover({ src, icon, blank }) {
    const [bad, setBad] = useState(false);
    useEffect(() => setBad(false), [src]);
    const url = window.UI.safeUrl(src);
    const Icon = window.Icon;
    if (url && !bad) {
      return h('span', { 'data-mv2': 'card-media', 'data-cover': '' },
        h('img', { src: url, alt: '', decoding: 'async', onError: () => setBad(true), 'data-mv2': 'card-photo' }));
    }
    // Raised hero: empty 16:9 plane (no category glyph). Expanded sheet still uses the tile icon.
    if (blank) {
      return h('span', { 'data-mv2': 'card-media', 'data-cover': '', 'data-blank': '', 'aria-hidden': 'true' });
    }
    return h('span', { 'data-mv2': 'card-media', 'data-cover': '', 'data-tile': '', 'aria-hidden': 'true' },
      Icon ? h(Icon, { name: icon || 'MapPin', size: 40 }) : null);
  }

  function Action({ icon, label, href, onClick, external, primary, on, expanded }) {
    const Icon = window.Icon;
    const kids = [h(Icon, { key: 'i', name: icon, size: 16, fill: on ? 'currentColor' : 'none' }), h('span', { key: 't' }, label)];
    const common = { 'data-mv2': 'action', 'data-primary': primary ? '' : undefined, 'data-on': on ? '' : undefined, 'aria-expanded': expanded === undefined ? undefined : String(expanded) };
    return href
      ? h('a', Object.assign({ href, target: external ? '_blank' : undefined, rel: external ? 'noopener noreferrer' : undefined }, common), kids)
      : h('button', Object.assign({ type: 'button', onClick }, common), kids);
  }

  function Tabs({ tabs, active, onPick, loadingMore, label }) {
    const refs = useRef({});
    const onKey = (e) => {
      const i = tabs.findIndex((t) => t.id === active);
      let n = -1;
      if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') n = 0;
      else if (e.key === 'End') n = tabs.length - 1;
      if (n < 0) return;
      e.preventDefault();
      onPick(tabs[n].id);
      const el = refs.current[tabs[n].id];
      if (el) el.focus();
    };
    return h('div', { 'data-mv2': 'tabs', role: 'tablist', 'aria-label': label, onKeyDown: onKey },
      tabs.map((t) => h('button', {
        key: t.id, type: 'button', role: 'tab', id: 'mv2-tab-' + t.id, 'aria-selected': t.id === active, 'aria-controls': 'mv2-panel',
        tabIndex: t.id === active ? 0 : -1, 'data-mv2': 'tab', ref: (el) => { refs.current[t.id] = el; }, onClick: () => onPick(t.id),
      }, t.label)),
      // the photos may still be on their way: a placeholder chip, so the row never grows taller when they land
      loadingMore && h('span', { 'data-mv2': 'tab', 'data-skeleton': '', 'aria-hidden': 'true' }, ' '));
  }

  // ── a Place's or an Event's body ─────────────────────────────────
  //  (#210, founder 2026-10-30) A Place and an Event follow the Contributor's rules. Their description reads as a bio does
  //  (three lines, and not at half), their facts are a plain list, and what a person DOES with the listing (Follow, Connect,
  //  Save, Share ...) is the one action row above, in the same pills. No white box, no second Follow button. The organiser
  //  and the co-hosts are links to their own profiles; the socials, the counts and, for an upcoming event, the Convince
  //  note follow. `data-card` and `data-entity-card` keep the hooks the card had.
  // part: 'lead' (description + where, above actions) | 'tail' (hours, organiser, socials) | omit = all
  function ListingBody({ item, type, org, go, onClose, onPick, part, volunteer }) {
    const { realUser, myProfileMeta, user, toast, contributors, startConversationWith } = window.useApp();
    const Str = S();
    const Icon = window.Icon;
    const U = window.EntityCardUtils || {};
    const isEvent = type === 'event';
    const peopleAttending = isEvent && window.PeopleAttending
      ? h(window.PeopleAttending, { sb: window.CC_SUPABASE, eventId: item.id, go, startConversationWith })
      : null;
    const leadFacts = [];
    const tailFacts = [];
    const where = isEvent ? item.location : item.address;
    if (where) leadFacts.push({ key: 'loc', icon: 'MapPin', text: where });
    if (isEvent && item.date && U.fmtDate) leadFacts.push({ key: 'date', icon: 'Calendar', text: U.fmtDate(item.date) + (item.time ? ' · ' + item.time : '') });
    // The raised pull-up keeps a Place's address, open hours and Volunteer together in its lead (founder spec, 2026-12-17).
    if (!isEvent && item.openHours && part !== 'tail') (part === 'lead' ? leadFacts : tailFacts).push({ key: 'hours', icon: 'Clock', text: item.openHours });
    if (isEvent && item.purpose) leadFacts.push({ key: 'purpose', icon: 'Target', text: Str.lp.purposeLabel + ': ' + item.purpose });
    if (isEvent && Array.isArray(item.bringItems) && item.bringItems.length) leadFacts.push({ key: 'bring', icon: 'ListChecks', text: Str.lp.bringTitle + ': ' + item.bringItems.join(', ') });
    if (isEvent) tailFacts.push({ key: 'counts', icon: 'Users', text: Str.counts((item.connectCount || 0).toLocaleString(), (item.considerCount || 0).toLocaleString()) });
    const bucket = !isEvent && window.UI.followerBucket ? window.UI.followerBucket(item.followerCount) : '';
    if (bucket) tailFacts.push({ key: 'fol', icon: 'Heart', text: Str.followers(bucket) });

    const orgName = (org && org.name) || item.organizerName || '';
    // to the organiser's own page: navigate first, then close, so the sheet's history entry is replaced (see BACK, above)
    const toProfile = (pid) => () => { go('profile', { id: pid }); onClose(); };
    // The owner line opens the owner's own sheet in this one (founder, 2026-11-17: a Contributor has no pin and no Explore
    // card, so this line is how the map reaches them), the way a Nearby row does: no new history entry, and the full
    // profile is one tap further, on that sheet. Without a sheet to switch (onPick), it goes to the profile page.
    const toOwner = (pid) => (onPick ? () => onPick(pid, 'contributor') : toProfile(pid));
    const organiser = orgName
      ? h('li', { key: 'org', 'data-mv2': 'fact' },
        org
          ? h('button', { type: 'button', 'data-mv2': 'fact-link', 'data-owner': org.id, onClick: toOwner(org.id) },
            h('span', null, Str.by + ' ', h('b', null, orgName)), h(Icon, { name: 'BadgeCheck', size: 16 }), h(Icon, { name: 'ChevronRight', size: 18 }))
          : h('span', { 'data-mv2': 'fact-line' }, h('span', null, Str.by + ' ', h('b', null, orgName))))
      : null;
    // P2-09: an event two Contributors run together names the others who ACCEPTED the invitation, each a link
    const coHosts = isEvent && Array.isArray(item.coHostIds) ? item.coHostIds.map((cid) => contributors.find((c) => c.id === cid)).filter(Boolean) : [];
    const coHostLine = coHosts.length
      ? h('li', { key: 'co', 'data-mv2': 'fact' },
        h('span', { 'data-cohosts': '', 'data-mv2': 'fact-line' }, Str.with + ' ',
          coHosts.map((c, i) => h(React.Fragment, { key: c.id },
            i > 0 ? ', ' : null,
            h('button', { type: 'button', 'data-cohost': c.id, 'data-mv2': 'fact-inline', onClick: toProfile(c.id) }, c.name)))))
      : null;
    // Convince (FEAT-04): the note under Consider and, when a mutual friend is considering, the Friends considering row.
    // Both need a signed-in person and a real, upcoming event.
    // (their text is drawn for a light surface, so they keep one under them in either look)
    const convince = isEvent && realUser && window.CCConvince && window.CCConvince.eligibleEvent(item)
      ? h('div', { 'data-mv2': 'convince' },
        h(window.ConsiderNote, { shared: !(myProfileMeta && myProfileMeta.notificationPrefs && myProfileMeta.notificationPrefs.share_considering === false), onOpenSettings: () => go('settings') }),
        h(window.FriendsConsidering, { sb: window.CC_SUPABASE, eventId: item.id, eventTitle: item.title, me: realUser.id, myName: realUser.nameIsFallback ? '' : (user && user.name) || '', authedFetch: window.authedFetch, toast }))
      : null;
    // Socials sit under the category chip in the raised profile (HandleRow); keep a compact row in the full sheet only.
    const socials = !part && item.socials ? h('div', { 'data-mv2': 'socials' }, h(window.UI.SocialLinks, { socials: item.socials, variant: 'compact' })) : null;
    const leadRows = leadFacts.map((f) => h('li', { key: f.key, 'data-mv2': 'fact' }, h(Icon, { name: f.icon, size: 16 }), h('span', { 'data-mv2': 'fact-line' }, f.text)));
    const tailRows = tailFacts.map((f) => h('li', { key: f.key, 'data-mv2': 'fact' }, h(Icon, { name: f.icon, size: 16 }), h('span', { 'data-mv2': 'fact-line' }, f.text)));
    const bio = item.description ? h('p', { 'data-mv2': 'bio' }, item.description) : null;
    if (part === 'lead') {
      // One data-entity-card hook for the listing (lead only): the tail is the rest of the same body.
      return h('div', { 'data-mv2': 'card', 'data-entity-card': type, 'data-part': 'lead' },
        bio,
        leadRows.length ? h('ul', { 'data-mv2': 'facts', role: 'list' }, leadRows) : null,
        volunteer || null);
    }
    if (part === 'tail') {
      return h('div', { 'data-mv2': 'card', 'data-part': 'tail' },
        (tailRows.length || organiser || coHostLine) ? h('ul', { 'data-mv2': 'facts', role: 'list' }, tailRows, organiser, coHostLine) : null,
        peopleAttending,
        convince);
    }
    return h('div', { 'data-mv2': 'card', 'data-entity-card': type },
      bio,
      (leadRows.length || tailRows.length || organiser || coHostLine)
        ? h('ul', { 'data-mv2': 'facts', role: 'list' }, leadRows, tailRows, organiser, coHostLine) : null,
      socials,
      peopleAttending,
      convince);
  }

  // The order of the circular buttons under a cover (founder spec, 2026-12-17): WhatsApp, X, LinkedIn and the website first,
  // then every other platform the listing has, so a small listing's Instagram or Facebook link is never lost.
  const CIRCLE_ORDER = ['whatsapp', 'x', 'linkedin'];

  /**
   * The circular buttons under a cover: the listing's WhatsApp, X, LinkedIn, then its website, then its other platforms.
   * Only what the listing actually has; a listing with none draws nothing. Every link is https and opens in a new tab.
   * Returns [{ key, href, icon, label }].
   */
  function circleLinks(item) {
    const D = window.DATA;
    const safe = (window.UI && window.UI.safeUrl) || ((u) => (/^https?:\/\//i.test(u) ? u : ''));
    const raw = (item && item.socials) || {};
    const web = item && item.website ? String(item.website).trim() : '';
    const platforms = D && D.SOCIAL_PLATFORMS ? D.SOCIAL_PLATFORMS : [];
    const by = {};
    platforms.forEach((p) => {
      const v = raw[p.key];
      if (!v) return;
      const href = safe(p.urlFor(v));
      if (href) by[p.key] = { key: p.key, href, icon: p.icon, label: p.label };
    });
    const out = [];
    CIRCLE_ORDER.forEach((k) => { if (by[k]) out.push(by[k]); });
    if (web) {
      const href = safe(web.indexOf('http') === 0 ? web : 'https://' + web);
      if (href) out.push({ key: 'web', href, icon: 'Globe', label: S().website });
    }
    Object.keys(by).forEach((k) => { if (CIRCLE_ORDER.indexOf(k) === -1) out.push(by[k]); });
    return out;
  }

  /** The circular buttons (circleLinks) as one row under the category. */
  function HandleRow({ item }) {
    const Icon = window.Icon;
    const bits = circleLinks(item);
    if (!bits.length) return null;
    return h('div', { 'data-mv2': 'handle-row', 'aria-label': S().lp.circlesLabel },
      bits.map((b) => h('a', {
        key: b.key, href: b.href, target: '_blank', rel: 'noopener noreferrer',
        'aria-label': b.label, title: b.label, 'data-mv2': 'handle-chip',
      }, Icon ? h(Icon, { name: b.icon, size: 14 }) : null)));
  }

  /**
   * The events and posts a listing's raised pull-up shows as its own (QA review, 2026-12-22: a Place showed every event its
   * owner runs, so a trust in Atteridgeville seemed to run a dinner in Waterkloof).
   *   Place: only the events that chose this place (placeId, migration 212). A post has no place of its own (news_posts
   *          carries contributor_id only), so the owner's posts show only when this is the owner's one and only place.
   *   Event: the organiser's other upcoming events and posts, as before. Contributor: theirs.
   * Upcoming events only, soonest first, at most 8 of each. Pure, for the tests.
   */
  function ownRows(item, type, orgId, events, newsPosts, places, now) {
    if (!item) return { events: [], posts: [] };
    const oid = orgId != null ? String(orgId) : '';
    const isPlace = type === 'place';
    const evOk = isPlace ? (e) => e.placeId === item.id : (e) => !!oid && String(e.organizerId || '') === oid;
    const evList = (Array.isArray(events) ? events : [])
      .filter((e) => e && e.id !== item.id && e.status !== 'cancelled' && !window.DATA.isPastEvent(e, now) && evOk(e))
      .sort((a, b) => Date.parse(a.startsAt || 0) - Date.parse(b.startsAt || 0))
      .slice(0, 8);
    const ownerPlaces = isPlace && oid ? (Array.isArray(places) ? places : []).filter((p) => p && String(p.organizerId || '') === oid).length : 0;
    const postsOk = !!oid && (!isPlace || ownerPlaces === 1);
    const posts = (postsOk && Array.isArray(newsPosts))
      ? newsPosts.filter((n) => n && String(n.contributorId || n.contributor_id || '') === oid)
        .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || ''))).slice(0, 8)
      : [];
    return { events: evList, posts };
  }

  /** Gallery / Events / Posts sideways rows for the raised pinpeek (hidden when empty). */
  /** The accounts to draw on a surface, in the order chosen for it. */
  function socialsFor(list, display, surface) {
    const all = list || [];
    return window.CCPortal.pick(display, surface, 'social', all.map((a) => a.platform)).map((p) => all.find((a) => a.platform === p));
  }

  // shows(section): whether this listing chose to show that row (the portal's Preferences)
  function ProfileCarousels({ item, type, org, events, newsPosts, places, socials, shows, onPick, onReadPost }) {
    const Str = S();
    const time = T();
    const now = Date.now();
    const orgId = (org && org.id) || item.organizerId || (type === 'contributor' ? item.id : null);
    const gallery = [];
    const push = (u) => { const s = u && String(u).trim(); if (s && gallery.indexOf(s) === -1) gallery.push(s); };
    if (item.coverPhoto) push(item.coverPhoto);
    (item.gallery || []).forEach(push);
    if (!gallery.length && item.profilePhoto) push(item.profilePhoto);
    const own = ownRows(item, type, orgId, events, newsPosts, places, now);
    const evList = own.events;
    const posts = own.posts;
    const sections = [];
    const XP = (window.MapV2Strings && window.MapV2Strings.explore && window.MapV2Strings.explore.panel) || {};
    const rowStr = {
      label: Str.tabs.posts || Str.tabs.news || '',
      scrollLeft: XP.scrollLeft || '', scrollRight: XP.scrollRight || '',
    };
    const listingName = item.title || item.name || '';
    const safeImg = (u) => (u && window.UI && window.UI.safeUrl ? window.UI.safeUrl(u) : '');
    if (shows('gallery') && gallery.length && window.MapV2Row && window.MapV2Card) {
      sections.push(h('section', { key: 'gal', 'data-mv2': 'profile-row', 'aria-label': Str.tabs.gallery },
        h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.gallery),
        h(window.MapV2Row.Row, {
          items: gallery.map((src, i) => ({ id: 'g' + i, src: src })),
          idPrefix: 'mv2-ig', strings: Object.assign({}, rowStr, { label: Str.tabs.gallery }), nav: 'float', keyOf: (x) => x.id,
          render: (x) => h(window.MapV2Card, {
            variant: 'image', title: listingName, media: { src: x.src }, tile: true, idPrefix: 'mv2-ig-' + x.id,
          }),
        })));
    }
    if (shows('events') && evList.length && window.MapV2Row && window.MapV2Card) {
      sections.push(h('section', { key: 'ev', 'data-mv2': 'profile-row', 'aria-label': Str.tabs.events },
        h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.events),
        h(window.MapV2Row.Row, {
          items: evList, idPrefix: 'mv2-ie', strings: Object.assign({}, rowStr, { label: Str.tabs.events }), nav: 'float', keyOf: (e) => e.id,
          render: (e) => h(window.MapV2Card, {
            variant: 'event',
            item: { type: 'event', category: e.category },
            kind: window.MapV2Strings.pin.type.event,
            title: e.title,
            meta: [time && time.eventStartsIn ? time.eventStartsIn(e.startsAt, now, e.endsAt) : '', e.location].filter(Boolean),
            date: time && time.dateParts ? time.dateParts(e.startsAt) : null,
            idPrefix: 'mv2-ie-' + e.id,
            onClick: () => { if (onPick) onPick(e.id, 'event'); },
          }),
        })));
    }
    if (shows('posts') && posts.length && window.MapV2Row && window.MapV2Card) {
      sections.push(h('section', { key: 'posts', 'data-mv2': 'profile-row', 'aria-label': Str.tabs.posts || Str.tabs.news },
        h('h3', { 'data-mv2': 'profile-row-title' }, Str.tabs.posts || Str.tabs.news),
        h(window.MapV2Row.Row, {
          items: posts, idPrefix: 'mv2-ip', strings: rowStr, nav: 'float', keyOf: (p) => p.id,
          render: (p) => {
            const ago = time && time.postedAgo ? time.postedAgo(p.createdAt || p.date, now) : '';
            const img = safeImg(p.image || p.image_url);
            return h(window.MapV2Card, {
              variant: img ? 'image' : 'text',
              title: p.title || '',
              excerpt: p.body || '',
              meta: ago ? [ago] : [],
              media: img ? { src: img } : null,
              tile: !!img,
              moreLabel: Str.news && Str.news.readMore,
              idPrefix: 'mv2-ip-' + p.id,
              onClick: (e) => { if (onReadPost) onReadPost(p, e && e.currentTarget); },
              'data-news': '',
              'aria-haspopup': 'dialog',
            });
          },
        })));
    }
    // One row per connected account that has something to show: "Latest videos", "On Instagram", "On Facebook".
    // The owner chooses which items show here (migration 213); the Socials tab and the page keep them all.
    (shows('socials') ? socials || [] : []).forEach((acc) => {
      const items = exploreItems(acc);
      if (!items.length || !window.MapV2Row || !window.MapV2Card) return;
      const sStr = Str.socials[acc.platform];
      sections.push(h('section', { key: 'soc-' + acc.platform, 'data-mv2': 'profile-row', 'data-videos': '', 'data-social': acc.platform, 'aria-label': sStr.row },
        h('h3', { 'data-mv2': 'profile-row-title' }, sStr.row),
        h(window.MapV2Row.Row, {
          items: items, idPrefix: 'mv2-i' + acc.platform.charAt(0), strings: Object.assign({}, rowStr, { label: sStr.row }), nav: 'float', keyOf: (v) => v.id,
          render: (v) => videoCard(v, now, 'mv2-i' + acc.platform.charAt(0) + '-', sStr.source),
        })));
    });
    if (!sections.length) return null;
    return h('div', { 'data-mv2': 'profile-carousels' }, sections);
  }

  // ── the sheet ────────────────────────────────────────────────────
  function MapV2Sheet({ id, type, onClose, onOccupy, nearby, onPick, expanded, view, inline, nest }) {
    const app = window.useApp();
    const { go, shareLink, contributors, events, places, newsPosts, followedOrgs, toggleFollow, savedContributors, savedPlaces, toggleSave, realUser } = app;
    // Place and Event actions (#210, founder 2026-10-30): the same pills as a Contributor's, so the sheet speaks one way
    const { followedPlaces, togglePlaceFollow, connected, considering, toggleConsider, startConversationWith } = app;
    const Str = S();
    const connectFlow = window.ContactConnect.useConnect();
    // INLINE (founder, 2026-11-18): the details under the map home's pin carousel (map-v2-explore.jsx PinCarousel). The
    // same header facts, actions and body, laid out in the carousel's own raised panel: no box of its own, no drag, no
    // grab bar or cover (the card above already shows them), and no history entry or Escape key (the carousel's level owns both).
    const wide = useWide() && !inline;
    const root = useRef(null);
    const scroller = useRef(null);
    const tabbed = useRef(null);
    const title = useRef(null);
    const opensAt = expanded || inline ? 'full' : 'half';
    const [snap, setSnap] = useState(opensAt);
    const [tab, setTab] = useState(null);
    const [enter, setEnter] = useState(null);       // 'next' | 'prev': the side a newly chosen tab's panel slides in from
    const [viewer, setViewer] = useState(null);     // { index, from }
    const [evSort, setEvSort] = useState(null);     // 'upcoming' | 'recent' | null (null = Upcoming when there is any, else Recent)
    const [qr, setQr] = useState(null);             // { from }: the QR code dialog (partner listings only)
    const [reading, setReading] = useState(null);   // { id, from }: the news reader (one post, one dialog)
    const [contactOpen, setContactOpen] = useState(false);   // the Contact choices on the raised pull-up (Call, Email, WhatsApp)
    const [announce, setAnnounce] = useState(Str.snapMessage[opensAt]);
    const dragState = useRef(null);
    const swipeState = useRef(null);
    const justDragged = useRef(false);
    const lastPadding = useRef(null);
    const snapRef = useRef(snap);
    snapRef.current = snap;
    const pressedAt = useRef(0);    // when a finger or a mouse last pressed the sheet (see onFocus below)

    // ONE history entry for the whole life of the sheet, registered by this mount.
    useBackGuard(!inline, onClose);

    const isContributor = type === 'contributor';
    // A Contributor who is out right now stands at their spot: directions and distance lead there (Catch us here, migration 225).
    const popUp = window.PopUps.useRunning(isContributor ? id : '');
    const stored = type === 'event' ? events.find((e) => e.id === id)
      : type === 'place' ? places.find((p) => p.id === id)
      : contributors.find((c) => c.id === id);
    const item = useMemo(() => (popUp && stored ? window.CCPopUps.withSpot(stored, popUp) : stored), [stored, popUp]);
    useEffect(() => { if (stored && window.CCTaps) window.CCTaps.opened(type, id); }, [type, id, !!stored]);
    const now = Date.now();
    // Contributor content: events and news from memory, photos from the directory + one detail fetch.
    // (Hooks stay above the early return below, so their order never changes between renders.)
    // On the raised pin pull-up a Place or an Event also shows its owner's connected social accounts (founder spec, 2026-12-17),
    // which come from the owner's one detail fetch (cached for the session).
    const ownerOf = inline && !isContributor && item && item.organizerId ? contributors.find((c) => c.id === item.organizerId) : null;
    const detailSlug = isContributor && item ? item.slug : (ownerOf && ownerOf.slug) || null;
    const [detail, retry] = useDetail(detailSlug, isContributor || !!detailSlug);
    // P2-09: an event this Contributor organised OR co-hosts (an accepted invitation) is on their page; "With X" names the others.
    const isHost = (e, id) => (window.CCCohosts ? window.CCCohosts.isHostOf(e, id) : e.organizerId === id);
    const hostLine = (e) => {
      const names = [e.organizerId].concat(e.coHostIds || []).filter((x, i, all) => x && x !== item.id && all.indexOf(x) === i)
        .map((cid) => { const c = contributors.find((y) => y.id === cid); return c ? c.name : ''; }).filter(Boolean);
      return names.length ? S().withHosts(names.join(', ')) : '';
    };
    const orgEvents = useMemo(() => (isContributor && item
      ? events.filter((e) => isHost(e, item.id) && !window.DATA.isPastEvent(e, now)).sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt))
      : []), [events, item, isContributor]);
    // P2-07 Recent: what already happened, newest first. The ones the app has loaded are links; the API's own list
    // (the per-slug fetch that is already made for the photos) adds the rest as plain rows.
    const recentEvents = useMemo(() => {
      if (!isContributor || !item) return [];
      const byId = new Map();
      events.forEach((e) => { if (isHost(e, item.id) && window.DATA.isPastEvent(e, now)) byId.set(e.id, { id: e.id, title: e.title, when: e.startsAt, location: e.location, category: e.category, known: true, host: hostLine(e) }); });
      ((detail.data && detail.data.past) || []).forEach((r) => {
        if (r && r.id && r.title && !byId.has(r.id)) byId.set(r.id, { id: r.id, title: r.title, when: r.date, location: r.location, known: events.some((e) => e.id === r.id) });
      });
      return [...byId.values()].filter((e) => Number.isFinite(Date.parse(e.when))).sort((a, b) => Date.parse(b.when) - Date.parse(a.when)).slice(0, RECENT_MAX);
    }, [events, item, isContributor, detail.data, contributors]);
    const posts = useMemo(() => (isContributor && item
      ? newsPosts.filter((n) => n && String(n.contributorId || n.contributor_id || '') === String(item.id))
        .sort((a, b) => String(b.date || b.createdAt || '').localeCompare(String(a.date || a.createdAt || '')))
      : []), [newsPosts, item, isContributor]);
    // Close the reader if the post disappeared (Dashboard deletes straight into newsPosts).
    // Check the full feed — place/event peeks open posts via ProfileCarousels while `posts` is
    // contributor-scoped only, so an empty `posts` must not wipe a place owner's article (founder, 2026-11-22).
    useEffect(() => {
      if (!reading) return;
      const still = (Array.isArray(newsPosts) ? newsPosts : []).some((p) => p && p.id === reading.id)
        || posts.some((p) => p && p.id === reading.id);
      if (!still) setReading(null);
    }, [reading, posts, newsPosts]);
    // P2-01 Nearby: the closest listings the map is drawing, nearest first. What is already on this sheet is left out:
    // the listing itself, a Contributor's own upcoming events (its Events tab), and an Event's organiser (its header).
    const near = useMemo(() => {
      const N = window.MapV2Nearby;
      if (!N || !item || !Array.isArray(nearby)) return [];
      const own = isContributor ? new Set(orgEvents.map((e) => e.id)) : null;
      return N.rank(item, nearby, {
        skip: (m) => (m.id === id && m.type === type)
          || (own && m.type === 'event' && own.has(m.id))
          || (type === 'event' && m.type === 'contributor' && m.id === item.organizerId),
      });
    }, [item, nearby, id, type, isContributor, orgEvents]);
    // P2-05 Moments: the short notes that are still live (a cached page can be a few minutes old, so the end time is
    // checked again here). Shown under "Today", with "Posted 3 h ago" and nothing else about time: no countdown.
    // Unread avatar ring (D19 superseded 2026-12-17) is on the Contributor avatar, not beside these rows.
    const moments = useMemo(
      () => (isContributor && detail.data && window.CCMoments ? window.CCMoments.live(detail.data.moments, Date.now()) : []),
      [detail.data, isContributor],
    );
    // Slice C: Event/Place galleries come from item.gallery (v1 gallery_urls /
    // event_photos / place_media). Contributors still merge coverPhotos + detail.
    const images = useMemo(() => {
      if (!item) return [];
      const seen = new Set();
      const out = [];
      const add = (u, caption) => {
        const url = window.UI.safeUrl(typeof u === 'string' ? u : u && u.url);
        if (!url || seen.has(url)) return;
        seen.add(url);
        out.push({ url, caption: (typeof u === 'object' && u && u.caption) || caption || '' });
      };
      if (isContributor) {
        (item.coverPhotos || []).forEach((p) => add(p));
        if (detail.data) { detail.data.covers.forEach((p) => add(p)); detail.data.gallery.forEach((u) => add(u)); }
        (item.gallery || []).forEach((u) => add(u));
      } else {
        if (item.coverPhoto) add(item.coverPhoto);
        (item.gallery || []).forEach((u) => add(u));
      }
      return out;
    }, [item, detail.data, isContributor]);

    // #210: how far the listing is, from where the map was looking when its card was tapped, in the Explore row's words
    const distance = useMemo(() => {
      const N = window.MapV2Nearby;
      const from = view && (view.user || view.centre);
      if (!(expanded || inline) || !N || !from || !item || typeof item.lat !== 'number' || typeof item.lng !== 'number') return '';
      const meters = N.metersBetween(from, item);
      const words = window.MapV2Strings.explore;
      return Number.isFinite(meters) ? N.distanceText(meters, view.user ? words : words.centre) : '';
    }, [expanded, inline, view, item]);

    // A different pin: start again where this sheet opened, on the first tab, scrolled to the top (not on the first
    // mount: nothing to reset, and every state update here is another render on the way to the header).
    const lastId = useRef(id);
    useEffect(() => {
      if (lastId.current === id) return;
      lastId.current = id;
      setSnap(opensAt); setTab(null); setEnter(null); setViewer(null); setEvSort(null); setQr(null); setReading(null); setContactOpen(false);
      if (scroller.current) scroller.current.scrollTop = 0;
    }, [id]);

    // The scroll hand-off (see the header): data-top is on the scroller while its content is at the top, so the
    // stylesheet can let a downward swipe through to us. Set by hand, not through React: a scroll event must not re-render.
    // Inline (raised pinpeek) never: its scroller does not scroll (overflow visible), so scrollTop stays 0 and a
    // sticky data-top would lock --mv2-ta to pan-down and block swiping the profile body (founder, 2026-11-23).
    useEffect(() => {
      const sc = scroller.current;
      if (!sc || inline) {
        if (sc) sc.removeAttribute('data-top');
        return undefined;
      }
      const sync = () => { if (sc.scrollTop < TOP_PX) sc.setAttribute('data-top', ''); else sc.removeAttribute('data-top'); };
      sync();
      sc.addEventListener('scroll', sync, { passive: true });
      return () => sc.removeEventListener('scroll', sync);
    }, [item ? 1 : 0, inline]);
    // Leaving full: the content cannot scroll any more, so show it from the top again.
    useEffect(() => {
      if (snap !== 'full' && scroller.current && scroller.current.scrollTop) scroller.current.scrollTop = 0;
    }, [snap]);

    // Focus moves into the sheet; it goes back to the pin, or the Explore card (#210), that opened it on close (keyboard users).
    const opener = useRef(null);
    useEffect(() => {
      const a = document.activeElement;
      if (a && a.getAttribute && (a.getAttribute('data-cc-id') || (a.closest && a.closest('[data-explore-id]')))) opener.current = a;
      return () => {
        const o = opener.current;
        if (o && o.isConnected) o.focus({ preventScroll: true });
      };
    }, []);
    useEffect(() => { if (title.current) title.current.focus({ preventScroll: true }); }, [id]);

    // A press that is still going when the sheet unmounts must not leave listeners on the document.
    useEffect(() => () => {
      const d = dragState.current; if (d && d.end) d.end();
      const s = swipeState.current; if (s && s.end) s.end();
    }, []);

    // Escape closes at once (an open photo viewer or news reader takes the key first: it listens in the capture phase).
    useEffect(() => {
      if (inline) return undefined;
      const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); onClose(); } };
      document.addEventListener('keydown', onKey);
      return () => document.removeEventListener('keydown', onKey);
    }, [onClose, inline]);

    // Tell the map how much of it the sheet covers, so the selected pin clears it (tracker E5). Not the expanded sheet
    // (#210): it covers the whole map, and the person's map and Explore panel must be exactly as they left them on close.
    useEffect(() => {
      if (!onOccupy || expanded || inline) return undefined;
      let pad;
      if (wide) pad = { top: 0, right: 0, bottom: 0, left: cssLen('calc(var(--sheet-panel-w) + 2 * var(--space-3))') };
      else if (snap === 'peek') pad = { top: 0, right: 0, left: 0, bottom: cssLen('var(--sheet-peek-h)') };
      else if (snap === 'half') pad = { top: 0, right: 0, left: 0, bottom: cssLen('var(--sheet-half-h)') };
      else pad = lastPadding.current || { top: 0, right: 0, left: 0, bottom: cssLen('var(--sheet-half-h)') }; // full covers the map: no re-centre
      lastPadding.current = pad;
      onOccupy(pad);
    }, [snap, wide, id]);
    useEffect(() => () => { if (onOccupy) onOccupy(null); }, []);

    const lastSnap = useRef(opensAt);
    useEffect(() => {
      if (lastSnap.current === snap) return;
      lastSnap.current = snap;
      setAnnounce(Str.snapMessage[snap]);
    }, [snap]);

    // ── drag ────────────────────────────────────────────────────────
    const metrics = () => {
      const fullH = root.current.offsetHeight;
      return { fullH, y: { full: 0, half: fullH - cssLen('var(--sheet-half-h)'), peek: fullH - cssLen('var(--sheet-peek-h)') } };
    };
    const currentY = () => {
      const m = new DOMMatrix(getComputedStyle(root.current).transform);
      return m.m42;
    };
    const finishDrag = (e) => {
      const d = dragState.current;
      dragState.current = null;
      if (!d) return;
      const el = root.current;
      if (!d.active) return;
      try { el.releasePointerCapture(d.id); } catch { /* already released */ }
      const m = d.m;
      const y = Math.max(0, Math.min(m.fullH, d.baseY + (e.clientY - d.startY)));
      // velocity over the last ~120 ms of movement (the release itself is the last sample)
      const last = { t: e.timeStamp, y: e.clientY };
      const first = d.samples.find((s) => last.t - s.t <= 120) || d.samples[0];
      const v = last.t > first.t ? (last.y - first.y) / (last.t - first.t) : 0;
      const order = ['full', 'half', 'peek'];     // top to bottom
      const at = order.indexOf(d.from);
      let target;
      // expanded (#210): full is the only state, so down means back to the Explore row
      if (expanded) target = v >= FLICK || (v > -FLICK && y > m.fullH * COLLAPSE_AT) ? 'close' : 'full';
      else if (Math.abs(v) >= FLICK) {
        const next = at + (v > 0 ? 1 : -1);
        if (next > 2) target = 'close';
        else target = order[Math.max(0, next)];
      } else if (y > m.y.peek + DISMISS_PX) target = 'close';
      else target = order.reduce((best, s) => (Math.abs(m.y[s] - y) < Math.abs(m.y[best] - y) ? s : best), 'half');
      el.style.transition = '';
      el.style.transform = '';
      justDragged.current = true;
      setTimeout(() => { justDragged.current = false; }, 0);
      if (target === 'close') onClose();
      else setSnap(target);
    };
    const onPointerDown = (e) => {
      if (wide || inline || (e.pointerType === 'mouse' && e.button !== 0)) return;
      const t = e.target;
      const inScroller = scroller.current && scroller.current.contains(t);
      // Inside the content at full the content owns the swipe, except for a finger on content that is at its top:
      // a downward move there is the hand-off that collapses the sheet (an upward one scrolls the content, and
      // the stylesheet keeps only that one for the browser). A mouse never hands off: its drag selects text.
      const handoff = !!inScroller && snapRef.current === 'full';
      if (handoff && (e.pointerType === 'mouse' || scroller.current.scrollTop >= TOP_PX)) return;
      // samples are the pointer's own y with its time, from the press on: a fast flick may reach us as one coalesced
      // move, and a speed needs two points in time
      // sideways: a press on the tab block (not on a sideways row) may become a tab swipe; it stops being a drag
      // the moment it moves further sideways than down
      const sideways = !!tabbed.current && tabbed.current.contains(t) && !(t.closest && t.closest(ROW_SEL));
      dragState.current = { id: e.pointerId, startX: e.clientX, startY: e.clientY, baseY: 0, active: false, handoff, sideways, from: snapRef.current, samples: [{ t: e.timeStamp, y: e.clientY }], m: null };
      // The pointer leaves the sheet the moment it moves up past its top edge, so the move / up / cancel
      // events are followed on the document for as long as this press lasts (not on the sheet itself, and
      // not with a pointer capture taken at press time: that would swallow the click on the buttons inside).
      const end = () => {
        document.removeEventListener('pointermove', onPointerMove, true);
        document.removeEventListener('pointerup', onUp, true);
        document.removeEventListener('pointercancel', onCancel, true);
      };
      const onUp = (ev) => { end(); finishDrag(ev); };
      const onCancel = () => { end(); onPointerCancel(); };
      dragState.current.end = end;
      document.addEventListener('pointermove', onPointerMove, true);
      document.addEventListener('pointerup', onUp, true);
      document.addEventListener('pointercancel', onCancel, true);
    };
    const onPointerMove = (e) => {
      const d = dragState.current;
      if (!d || d.id !== e.pointerId) return;
      if (!d.active) {
        const dy = e.clientY - d.startY;
        // an upward move on content at its top belongs to the content (the browser scrolls it): let this press go
        if (d.handoff && dy <= -DRAG_START_PX) { if (d.end) d.end(); dragState.current = null; return; }
        // a sideways move on the tab block belongs to the tab swipe (below)
        const dx = e.clientX - d.startX;
        if (d.sideways && Math.abs(dx) >= DRAG_START_PX && Math.abs(dx) > Math.abs(dy)) { if (d.end) d.end(); dragState.current = null; return; }
        if (Math.abs(dy) < DRAG_START_PX) return;
        d.active = true;
        d.m = metrics();
        d.baseY = currentY();
        // startY stays where the press began: the sheet follows the pointer 1:1 from the very first pixel
        const el = root.current;
        el.style.transition = 'none';
        try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
      }
      const y = Math.max(0, Math.min(d.m.fullH, d.baseY + (e.clientY - d.startY)));
      root.current.style.transform = 'translateY(' + y + 'px)';
      d.samples.push({ t: e.timeStamp, y: e.clientY });
      if (d.samples.length > 12) d.samples.shift();
    };
    const onPointerCancel = () => {
      const d = dragState.current;
      dragState.current = null;
      if (d && d.active && root.current) { root.current.style.transition = ''; root.current.style.transform = ''; }
    };
    const cycle = () => { if (justDragged.current) return; setSnap((s) => (s === 'peek' ? 'half' : s === 'half' ? 'full' : 'half')); };

    if (!item) return null;

    // ── what to show ────────────────────────────────────────────────
    const org = !isContributor && item.organizerId ? contributors.find((c) => c.id === item.organizerId) : null;
    const name = item.title || item.name || '';
    const cat = window.DATA.getItemCategory(Object.assign({}, item, { type }));
    const hex = cat ? cat.hex : '#F2BD22';
    const catLabel = cat ? cat.name : ((isContributor && window.MapV2Strings.pin.kind[item.kind]) || window.MapV2Strings.pin.type[type]);
    const avatarSrc = isContributor ? item.profilePhoto : org && org.profilePhoto;
    const avatarName = isContributor ? name : org && org.name;
    let state = null;     // { status, text } or null
    if (type === 'place') { const o = T().openState(item.openHours, now); state = o.status === 'unknown' ? null : o; }
    if (type === 'event') { const t = T().eventStartsIn(item.startsAt, now, item.endsAt); state = t ? { status: 'info', text: t } : null; }

    const dir = directionsUrl(item);
    const site = window.UI.safeUrl(item.website);
    const tel = type === 'place' ? telUrl(item.phone) : '';
    const email = isContributor ? mailUrl(item.contactEmail) : '';

    // #210: Events, News, Gallery in the founder's order; Today (a live Moment, which is rare and short-lived) follows
    // them, so it never moves the three named tabs
    const tabs = [];
    if (orgEvents.length || recentEvents.length) tabs.push({ id: 'events', label: Str.tabs.events });
    if (posts.length) tabs.push({ id: 'news', label: Str.tabs.news });
    if (images.length) tabs.push({ id: 'gallery', label: Str.tabs.gallery });
    const display = (detail.data && detail.data.display) || null;
    const socials = isContributor && detail.data && detail.data.socials ? socialsFor(detail.data.socials, display, 'profile') : [];
    const youtube = socials.find((a) => a.platform === 'youtube') || null;
    const videos = youtube ? youtube.items : [];
    if (socials.length) tabs.push({ id: 'socials', label: Str.tabs.socials });
    if (moments.length) tabs.push({ id: 'today', label: Str.tabs.today });
    const loadingMore = isContributor && detail.status === 'loading';
    const active = tabs.some((t) => t.id === tab) ? tab : (tabs[0] && tabs[0].id);
    // Viewing Today marks this Contributor's live Moments read for this viewer (quiets the avatar ring).
    useEffect(() => {
      if (active !== 'today' || !isContributor || !item || !moments.length || !window.CCMoments || !window.CCMoments.markContributorSeen) return undefined;
      window.CCMoments.markContributorSeen(item.id, {
        ids: moments.map((m) => m && m.id).filter(Boolean),
        sb: window.CC_SUPABASE,
        viewerId: realUser && realUser.id,
      });
      return undefined;
    }, [active, isContributor, item && item.id, moments.length, realUser && realUser.id]);
    // Opening a Place/Event sheet marks Moments narrowed to that listing (mig 220).
    useEffect(() => {
      if (isContributor || !item || !window.CCMoments || !window.CCMoments.markListingSeen) return undefined;
      window.CCMoments.markListingSeen(item.id, {
        sb: window.CC_SUPABASE,
        viewerId: realUser && realUser.id,
      });
      return undefined;
    }, [isContributor, item && item.id, realUser && realUser.id]);
    const tabAt = (tid) => tabs.findIndex((t) => t.id === tid);
    // A different tab, while the bar is stuck: pull the block back to the top of the scroller before the new
    // panel renders (instant, so a shorter panel cannot leave you looking at what follows). The same tab leaves the scroll.
    const pickTab = (next) => {
      if (next === active) return;
      if (tabbed.current && scroller.current) {
        const d = tabbed.current.getBoundingClientRect().top - scroller.current.getBoundingClientRect().top;
        if (d < 0) scroller.current.scrollTop += d;
      }
      setEnter(tabAt(next) > tabAt(active) ? 'next' : 'prev');
      setTab(next);
    };
    // A sideways swipe on the tab block moves one tab (no wrap). Touch and pen only: a mouse drag selects text.
    // Followed on the document, like the drag, so a finger that leaves the block still counts.
    const onSwipeDown = (e) => {
      if (e.pointerType === 'mouse' || !e.isPrimary || tabs.length < 2) return;
      if (e.target.closest && e.target.closest(ROW_SEL)) return;
      const prev = swipeState.current;
      if (prev && prev.end) prev.end();
      const s = { id: e.pointerId, x: e.clientX, y: e.clientY };
      const end = () => {
        document.removeEventListener('pointerup', onUp, true);
        document.removeEventListener('pointercancel', end, true);
        if (swipeState.current === s) swipeState.current = null;
      };
      const onUp = (ev) => {
        if (ev.pointerId !== s.id) return;
        end();
        const dx = ev.clientX - s.x;
        const dy = ev.clientY - s.y;
        if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) < SWIPE_RATIO * Math.abs(dy)) return;
        const next = tabs[tabAt(active) + (dx < 0 ? 1 : -1)];
        if (next) pickTab(next.id);
      };
      s.end = end;
      swipeState.current = s;
      document.addEventListener('pointerup', onUp, true);
      // a vertical swipe the browser takes over for scrolling ends here: never a tab change
      document.addEventListener('pointercancel', end, true);
    };

    // ── actions ─────────────────────────────────────────────────────
    // One row of the same pills for a Contributor, a Place and an Event (founder, 2026-10-30): Directions first, then the
    // one thing a person does with the listing (Follow, or Connect for an event), then Save (Consider for an event), Share,
    // and the listing's own links. The card's own gradient Follow button and its white box are gone.
    const actions = [];
    // Connected accounts: a stream that is live right now leads the row (it opens on YouTube; see isLiveNow for how long it is believed).
    const liveNow = videos.find((v) => isLiveNow(v, now));
    if (liveNow) actions.push(h(Action, { key: 'live', icon: 'Radio', label: Str.videos.liveNow, href: liveNow.url, external: true, primary: true }));
    if (dir) actions.push(h(Action, { key: 'dir', icon: 'Navigation', label: Str.directions, href: dir, external: true, primary: !liveNow }));
    // P2-04: Follow, for a Contributor that is not you
    const following = isContributor && followedOrgs.has(item.id);
    if (isContributor && !(realUser && realUser.id === item.id)) {
      actions.push(h(Action, { key: 'follow', icon: 'Heart', label: following ? Str.following : Str.follow, on: following, onClick: () => toggleFollow(item.id, name) }));
    }
    // a Place is followed the way it always was (the card's Follow), an Event is Connected to
    if (type === 'place') {
      const on = followedPlaces.has(item.id);
      actions.push(h(Action, { key: 'follow', icon: 'Heart', label: on ? Str.following : Str.follow, on, onClick: () => togglePlaceFollow(item.id, name) }));
    }
    if (type === 'event') {
      const on = connected.has(item.id);
      actions.push(h(Action, { key: 'connect', icon: on ? 'Check' : 'CalendarCheck', label: on ? Str.connected : Str.connect, on, onClick: () => connectFlow.connect(item) }));
    }
    // P2-04: Save, a PRIVATE bookmark for a Contributor (not you) or a Place; an Event keeps its Consider bookmark. Never counted,
    // never shown to the listing: the only trace is the person's own list in Settings.
    const saveKind = isContributor ? 'contributor' : type === 'place' ? 'place' : null;
    if (saveKind && !(isContributor && realUser && realUser.id === item.id)) {
      const saved = (saveKind === 'place' ? savedPlaces : savedContributors).has(item.id);
      actions.push(h(Action, { key: 'save', icon: 'Bookmark', label: saved ? Str.saved : Str.save, on: saved, onClick: () => toggleSave(saveKind, item.id, name) }));
    }
    if (type === 'event') {
      const on = considering.has(item.id);
      actions.push(h(Action, { key: 'consider', icon: 'Bookmark', label: on ? Str.considering : Str.consider, on, onClick: () => toggleConsider(item.id) }));
    }
    actions.push(h(Action, { key: 'share', icon: 'Share2', label: Str.share, onClick: () => shareLink({ page: navTarget(type), params: { id } }) }));
    if (site) actions.push(h(Action, { key: 'web', icon: 'Globe', label: Str.website, href: site, external: true }));
    if (tel) actions.push(h(Action, { key: 'tel', icon: 'Phone', label: Str.call, href: tel }));
    if (email && !site) actions.push(h(Action, { key: 'mail', icon: 'Mail', label: Str.email, href: email }));
    // a Place or an Event can be written to through its organiser, when the organiser is a Contributor in the directory
    if (!isContributor && org) {
      actions.push(h(Action, { key: 'msg', icon: 'MessageCircle', label: Str.message, onClick: () => startConversationWith(org.name, org.profilePhoto, true, org.id) }));
    }
    // A Contributor's own two buttons (the portal's Preferences) follow Follow. They need the choice's own read, so nothing moves before it.
    if (isContributor && display && !(realUser && realUser.id === item.id)) {
      const helps = events.some((e) => e.organizerId === item.id && e.volunteeringEnabled && !window.DATA.isPastEvent(e, now)) || places.some((p) => p.organizerId === item.id && p.volunteeringEnabled);
      const own = {
        message: () => h(Action, { key: 'msg', icon: 'MessageCircle', label: Str.message, onClick: () => startConversationWith(name, item.profilePhoto, true, item.id) }),
        volunteer: () => h(Action, { key: 'volunteer', icon: 'HandHeart', label: Str.lp.volunteer, onClick: () => { go('profile', { id: item.id }); onClose(); } }),
        apply: () => h(Action, { key: 'apply', icon: 'UserPlus', label: Str.apply.apply, onClick: () => { go('profile', { id: item.id }); onClose(); } }),
        website: () => h(Action, { key: 'web', icon: 'Globe', label: Str.website, href: site, external: true }),
      };
      const there = Object.keys(own).filter((k) => (k === 'volunteer' ? helps : k === 'website' ? !!site : true));
      const chosen = window.CCPortal.pick(display, 'contributor', 'button', there);
      if (chosen.indexOf('website') !== -1) { const at = actions.findIndex((a) => a.key === 'web'); if (at !== -1) actions.splice(at, 1); }
      const follow = actions.findIndex((a) => a.key === 'follow');
      actions.splice(follow + 1, 0, ...chosen.map((k) => own[k]()));
    }
    // C41: the chip is a status, not a button. On the pin sheet it leads the action row, which
    // already scrolls sideways at half, so a listing that is open to collaborate is no taller
    // than one that is not. The expanded sheet shows it once, beside the category chip.
    const collabChip = isContributor && item.openToCollaborate
      ? h('span', { key: 'collab', 'data-mv2': 'collab-chip' },
          h(window.Icon, { name: 'Handshake', size: 14, 'aria-hidden': true }),
          Str.collaborate)
      : null;
    if (collabChip && !expanded && !inline) actions.unshift(collabChip);
    // P2-06: the QR code is a tool for printing, not a first-glance action: it sits at the bottom of the content, so the
    // action row stays at the height it had and half still shows the header, the actions and the first tab
    // (only for a slug the router itself would resolve: nothing odd from the data ever reaches a printed code)
    const qrOk = isContributor && window.MapV2QR && window.CC_ROUTES && window.CC_ROUTES.isSlug(item.slug);
    const qrAction = qrOk
      ? h('div', { 'data-mv2': 'actions-end' }, h(Action, { icon: 'QrCode', label: Str.qr.action, onClick: (e) => setQr({ from: e.currentTarget }) }))
      : null;
    const reportOwner = isContributor ? item.id : item.organizerId;
    const reportType = isContributor ? 'user' : type;
    const reportAction = window.CCReport
      ? h(window.CCReport.Action, {
        key: id, variant: 'sheet', targetType: reportType, targetId: id, ownerId: reportOwner,
        strings: window.MapV2Strings.report,
      })
      : null;
    const openProfile = () => {
      const t = window.EntityCardUtils.profileTarget({ type, id: item.id });
      go(t.page, t.params);
      onClose();
    };

    // ── the raised pull-up's hero buttons (founder spec, 2026-12-17) ─────────────────────────────
    //  Place: Connect, Directions, Contact, Message, Share (then Save). Event: Connect, Consider, Share, Visit website,
    //  Directions, Volunteer, Message. A button with nothing behind it is left out. "Connect" on a Place is the same
    //  toggle as its Follow (the half sheet still says Follow). The Contact button opens its choices in place.
    const L = Str.lp;
    const heroOn = inline && !isContributor;
    const waHref = (() => {
      const v = item.socials && item.socials.whatsapp;
      const p = v && window.DATA && window.DATA.getSocialPlatform ? window.DATA.getSocialPlatform('whatsapp') : null;
      return v && p ? window.UI.safeUrl(p.urlFor(v)) : '';
    })();
    const contactChoices = type === 'place'
      ? window.ContactConnect.contactChoices({ tel: telUrl(item.phone), mail: mailUrl(org && org.contactEmail), wa: waHref, canMessage: !!org }, L)
      : [];
    const contactMode = window.ContactConnect.contactMode(contactChoices);
    const messageOwner = () => startConversationWith(org.name, org.profilePhoto, true, org.id);
    const volunteerOn = !!item.volunteeringEnabled && (type === 'place' || type === 'event');
    const doVolunteer = () => app.applyToVolunteer(type, item.id, org && org.slug);
    const heroActions = [];
    if (heroOn) {
      const push = (a) => heroActions.push(a);
      const connectEvent = () => {
        const on = connected.has(item.id);
        return h(Action, { key: 'connect', icon: on ? 'Check' : 'CalendarCheck', label: on ? L.connected : L.connect, on, primary: true, onClick: () => connectFlow.connect(item) });
      };
      const dirAction = dir ? h(Action, { key: 'dir', icon: 'Navigation', label: L.directions, href: dir, external: true }) : null;
      const shareAction = h(Action, { key: 'share', icon: 'Share2', label: L.share, onClick: () => shareLink({ page: navTarget(type), params: { id } }) });
      const msgAction = org ? h(Action, { key: 'msg', icon: 'MessageCircle', label: L.message, onClick: () => startConversationWith(org.name, org.profilePhoto, true, org.id) }) : null;
      if (type === 'place') {
        const on = followedPlaces.has(item.id);
        push(h(Action, { key: 'connect', icon: 'Heart', label: on ? L.connected : L.connect, on, primary: true, onClick: () => togglePlaceFollow(item.id, name) }));
        if (dirAction) push(dirAction);
        if (contactMode === 'direct') push(h(Action, { key: 'contact', icon: contactChoices[0].icon, label: L.contact, href: contactChoices[0].href, external: contactChoices[0].external }));
        else if (contactMode === 'list') push(h(Action, { key: 'contact', icon: 'Phone', label: L.contact, expanded: contactOpen, onClick: () => setContactOpen((v) => !v) }));
        if (msgAction) push(msgAction);
        push(shareAction);
        const saved = savedPlaces.has(item.id);
        push(h(Action, { key: 'save', icon: 'Bookmark', label: saved ? Str.saved : Str.save, on: saved, onClick: () => toggleSave('place', item.id, name) }));
      } else {
        push(connectEvent());
        const on = considering.has(item.id);
        push(h(Action, { key: 'consider', icon: 'Star', label: on ? L.considering : L.consider, on, onClick: () => toggleConsider(item.id) }));
        push(shareAction);
        if (site) push(h(Action, { key: 'web', icon: 'Globe', label: L.website, href: site, external: true }));
        if (dirAction) push(dirAction);
        if (volunteerOn) push(h(Action, { key: 'volunteer', icon: 'HandHeart', label: L.volunteer, onClick: doVolunteer }));
        if (msgAction) push(msgAction);
      }
    }
    // The two buttons this listing's Contributor chose stand right after Connect; the others follow (the portal's Preferences).
    const HERO_KEY = { directions: 'dir', contact: 'contact', message: 'msg', website: 'web', consider: 'consider', volunteer: 'volunteer' };
    if (display && heroActions.length) {
      const there = Object.keys(HERO_KEY).filter((k) => heroActions.some((a) => a.key === HERO_KEY[k]));
      const first = window.CCPortal.pick(display, type, 'button', there).map((k) => HERO_KEY[k]);
      const rank = (a) => (a === heroActions[0] ? -1 : first.indexOf(a.key) === -1 ? first.length : first.indexOf(a.key));
      const order = heroActions.map((a, i) => ({ a, i, r: rank(a) })).sort((x, y) => x.r - y.r || x.i - y.i).map((x) => x.a);
      heroActions.splice(0, heroActions.length, ...order);
    }
    const contactList = heroOn && contactOpen && contactMode === 'list'
      ? h('ul', { 'data-mv2': 'contact-list', role: 'list', 'aria-label': L.contactLabel },
        contactChoices.map((c) => h('li', { key: c.key }, c.kind === 'message'
          ? h(Action, { icon: c.icon, label: c.label, onClick: messageOwner })
          : h(Action, { icon: c.icon, label: c.label, href: c.href, external: c.external }))))
      : null;
    const placeVolunteer = heroOn && type === 'place' && volunteerOn
      ? h('div', { 'data-mv2': 'volunteer-row' }, h(Action, { icon: 'HandHeart', label: L.volunteer, onClick: doVolunteer }))
      : null;

    // ── body ────────────────────────────────────────────────────────
    // Inline profile (raised pin peek): wording/explanations sit above the action pills (founder, 2026-11-22).
    const splitLead = inline && !isContributor;
    let body;
    let leadBody = null;
    if (!isContributor) {
      if (splitLead) {
        leadBody = h(ListingBody, { item, type, org, go, onClose, onPick, part: 'lead', volunteer: placeVolunteer });
        body = h(ListingBody, { item, type, org, go, onClose, onPick, part: 'tail' });
      } else {
        body = h(ListingBody, { item, type, org, go, onClose, onPick });
      }
    } else {
      const bio = item.bio ? h('p', { 'data-mv2': 'bio' }, item.bio) : null;
      // Raised pinpeek: Gallery / Events / Posts carousels (ProfileCarousels) — same as places.
      // Tabs stay for the full / expanded sheet only (founder, 2026-11-22).
      if (inline) {
        leadBody = bio;
        body = null;
      } else {
      let panel = null;
      if (active === 'events') {
        const mode = evSort || (orgEvents.length ? 'upcoming' : 'recent');
        const sortBar = h('div', { key: 'sort', 'data-mv2': 'sort', role: 'group', 'aria-label': Str.eventsSort.label },
          ['upcoming', 'recent'].map((m) => h('button', { key: m, type: 'button', 'data-mv2': 'sort-btn', 'aria-pressed': mode === m, onClick: () => setEvSort(m) }, Str.eventsSort[m])));
        const eventCard = (e, past) => {
          const when = e.startsAt || e.when;
          const timeLabel = past ? T().postedAgo(when, now) : T().eventStartsIn(e.startsAt, now, e.endsAt);
          const host = past ? e.host : hostLine(e);
          const meta = [];
          if (timeLabel) meta.push(timeLabel);
          if (e.location) meta.push(e.location);
          if (host) meta.push({ text: host, host: true });
          const known = !past || e.known === true;
          return h(window.MapV2Card, {
            variant: 'event',
            item: { type: 'event', category: e.category },
            kind: window.MapV2Strings.pin.type.event,
            title: e.title,
            meta: meta,
            date: T().dateParts(when),
            idPrefix: 'mv2-ev-' + e.id,
            onClick: known ? () => { go('event', { id: e.id }); onClose(); } : undefined,
          });
        };
        const list = mode === 'upcoming'
          ? (orgEvents.length ? h('ul', { key: 'list', 'data-mv2': 'list', role: 'list' }, orgEvents.map((e) => h('li', { key: e.id }, eventCard(e, false))))
            : h('p', { key: 'none', 'data-mv2': 'sort-none' }, Str.eventsSort.noneUpcoming))
          : (recentEvents.length ? h('ul', { key: 'list', 'data-mv2': 'list', role: 'list' }, recentEvents.map((e) => h('li', { key: e.id }, eventCard(e, true))))
            : h('p', { key: 'none', 'data-mv2': 'sort-none' }, Str.eventsSort.noneRecent));
        panel = [sortBar, list];
      } else if (active === 'news') {
        // The newest posts in one sideways row; "See all" opens the whole list in place (map-v2-row.jsx). Keyed by listing,
        // so a different Contributor starts again at the first card, collapsed.
        panel = h(window.MapV2Row.Row, {
          key: 'news:' + id,
          items: posts,
          idPrefix: 'mv2-news',
          strings: Str.news.row,
          keyOf: (p) => p.id,
          render: (p) => {
            const ago = T().postedAgo(p.createdAt || p.date, now);
            const img = (p.image || p.image_url) && window.UI && window.UI.safeUrl
              ? window.UI.safeUrl(p.image || p.image_url) : '';
            return h(window.MapV2Card, {
              variant: img ? 'image' : 'text',
              title: p.title || '',
              excerpt: p.body || '',
              meta: ago ? [ago] : [],
              media: img ? { src: img } : null,
              tile: !!img,
              moreLabel: Str.news.readMore,
              idPrefix: 'mv2-post-' + p.id,
              onClick: (e) => setReading({ id: p.id, from: e.currentTarget }),
              'data-news': '',
              'aria-haspopup': 'dialog',
            });
          },
        });
      } else if (active === 'today') {
        panel = h('ul', { 'data-mv2': 'list', role: 'list' }, moments.map((m) => {
          const ago = T().postedAgo(m.created_at, now);
          const Rep = window.CCReport;
          return h('li', { key: m.id, 'data-mv2': 'post', 'data-moment': '' },
            m.image_url && window.UI.safeUrl(m.image_url) && h('img', { src: m.image_url, alt: '', loading: 'lazy', decoding: 'async', 'data-mv2': 'post-img' }),
            h('span', { 'data-mv2': 'post-body' }, m.body),
            h('div', { 'data-mv2': 'moment-foot' },
              ago && h('span', { 'data-mv2': 'row-meta' }, ago),
              Rep && h(Rep.Action, {
                variant: 'moment', targetType: 'moment', targetId: m.id, ownerId: item.id,
                strings: window.MapV2Strings.report,
              })));
        }));
      } else if (active === 'socials') {
        // One block per connected account, YouTube first. A stream that is live now comes first in its row (the server
        // orders them): it carries the Live marker on its card. "Verified" only where the owner proved it is theirs.
        panel = socials.map((acc) => {
          const sStr = Str.socials[acc.platform];
          return h('section', { key: 'soc:' + id + ':' + acc.platform, 'data-mv2': 'social', 'data-social': acc.platform, 'aria-label': sStr.name },
            h('div', { 'data-mv2': 'social-head' },
              window.Icon ? h(window.Icon, { name: SOCIAL_ICONS[acc.platform], size: 16 }) : null,
              h('span', { 'data-mv2': 'social-title' }, acc.title || sStr.name),
              acc.verified && h('span', { 'data-mv2': 'social-verified', title: Str.socials.verifiedWhy }, Str.socials.verified)),
            chosenItems(acc).length > 0 && h(window.MapV2Row.Row, {
              key: 'row', items: chosenItems(acc), idPrefix: 'mv2-s' + acc.platform.charAt(0), strings: Object.assign({}, Str.videos.row, { label: sStr.row }), keyOf: (v) => v.id,
              render: (v) => videoCard(v, now, 'mv2-s' + acc.platform.charAt(0) + '-', sStr.source),
            }),
            acc.url && h('a', { href: acc.url, target: '_blank', rel: 'noopener noreferrer', 'data-mv2': 'action', 'data-channel': acc.platform },
              window.Icon ? h(window.Icon, { name: SOCIAL_ICONS[acc.platform], size: 16 }) : null, h('span', null, sStr.open)));
        });
      } else if (active === 'gallery') {
        panel = h(window.MapV2Gallery.Grid, { images, strings: Str.gallery, onOpen: (i, from) => setViewer({ index: i, from }) });
      }
      const noContent = !tabs.length && !loadingMore;
      // The bar and the panel are one block. The bar sticks inside it; the hairline is the block's end.
      // Bio stays above. A notice or the empty state stays outside, so a listing with no tabs has no hairline.
      const tabBlock = (tabs.length > 0 || loadingMore) && h('div', { 'data-mv2': 'tabbed', ref: tabbed, onPointerDown: onSwipeDown },
        h(Tabs, { tabs, active, onPick: pickTab, loadingMore, label: Str.tabsLabel }),
        // keyed by tab, so a newly chosen panel slides in from the side it was swiped or tapped from (--dur-*: none under reduced motion)
        tabs.length > 0 && h('div', {
          key: active, id: 'mv2-panel', role: 'tabpanel', 'aria-labelledby': 'mv2-tab-' + active, tabIndex: 0, 'data-mv2': 'panel',
          'data-enter': enter || undefined,
        }, panel),
        loadingMore && !tabs.length && h(window.MapV2Gallery.GridSkeleton, { label: Str.gallery.loading }));
      body = h('div', null,
        bio,
        tabBlock,
        detail.status === 'error' && !images.length && h('div', { 'data-mv2': 'notice', role: 'alert' },
          h('p', null, Str.gallery.error),
          h('button', { type: 'button', 'data-mv2': 'action', onClick: retry }, Str.retry)),
        noContent && detail.status !== 'error' && h('div', { 'data-mv2': 'empty' },
          h('p', { 'data-mv2': 'empty-title' }, Str.empty.title(name)),
          h('p', { 'data-mv2': 'empty-hint' }, Str.empty.hint),
          h('div', { 'data-mv2': 'actions' }, dir ? actions.filter((a) => a.key === 'dir') : (site ? actions.filter((a) => a.key === 'web') : (email ? actions.filter((a) => a.key === 'mail') : null)))));
      }
    }

    // P2-01: each nearby listing described the way its own sheet header would be (name, category, how far)
    const N = window.MapV2Nearby;
    const nearRows = N && near.length ? near.map(({ marker: m, meters }) => {
      const mc = window.DATA.getItemCategory(m);
      const kind = (m.type === 'contributor' && window.MapV2Strings.pin.kind[m.kind]) || window.MapV2Strings.pin.type[m.type];
      const label = mc ? mc.name : kind;
      // category alone (no "Place ·" / "Event ·" prefix — founder, 2026-11-22)
      const what = label;
      let openState = null;
      if (m.type === 'place') {
        const pl = places.find((p) => p.id === m.id);
        const o = pl && T().openState(pl.openHours, now);
        if (o && o.status !== 'unknown') openState = { status: o.status, text: o.text };
      }
      return {
        id: m.id, type: m.type, name: m.title || '',
        meta: what + ' · ' + N.distanceText(meters, Str.nearby),
        photo: m.type === 'contributor' ? m.profilePhoto : undefined,
        item: { type: m.type, category: m.category },
        kind: kind,
        openState: openState,
      };
    }) : [];
    const peek = snap === 'peek' && !wide;
    // P2-08: the follower count, only from 100 up and rounded down ("100+"); nothing at all below that, nothing at peek
    const followers = isContributor && !peek && detail.data && detail.data.followers != null ? window.MapV2.countBucket(detail.data.followers) : '';
    const Icon = window.Icon;
    const closeBtn = h('button', { type: 'button', 'data-mv2': 'icon-btn', 'aria-label': Str.close, onClick: onClose }, h(Icon, { name: 'X', size: 20 }));
    const sub = [
      state && h('span', { key: 'state', 'data-mv2': 'state', 'data-status': state.status }, ' · ' + state.text),
      followers && h('span', { key: 'fol', 'data-mv2': 'followers' }, ' · ' + Str.followers(followers)),
    ];
    // #210 expanded: a fixed bar (the grab bar to the eye, X to a thumb), then the header at the top of the content
    const group = (expanded || inline) && window.MapV2Explore ? window.MapV2Explore.groupOf(item) : '';
    const grab = inline ? null : expanded
      ? h('div', { 'data-mv2': 'grab' },
        h('div', { 'data-mv2': 'xbar' }, !wide && h('span', { 'data-mv2': 'handle-bar', 'aria-hidden': 'true' }), closeBtn))
      : h('div', { 'data-mv2': 'grab' },
        !wide && h('button', {
          type: 'button', 'data-mv2': 'handle', 'aria-label': snap === 'full' ? Str.collapse : Str.expand, onClick: cycle,
        }, h('span', { 'data-mv2': 'handle-bar', 'aria-hidden': 'true' })),
        h('div', { 'data-mv2': 'head', 'data-map-sheet-header': '' },
          (window.MapV2Switch && window.MapV2Switch.Ring && !popUp
            ? h(window.MapV2Switch.Ring, { on: isContributor && item.hasMoment === true },
              h(Avatar, { src: avatarSrc, name: avatarName, hex, size: peek ? 'peek' : 'half', glyph: h(Icon, { name: (cat && cat.icon) || 'MapPin', size: peek ? 18 : 24 }) }))
            : h(Avatar, { src: avatarSrc, name: avatarName, hex, size: peek ? 'peek' : 'half', glyph: h(Icon, { name: (cat && cat.icon) || 'MapPin', size: peek ? 18 : 24 }) })),
          h('div', { 'data-mv2': 'titles' },
            h('h2', { 'data-mv2': 'name', tabIndex: -1, ref: title }, name),
            h('p', { 'data-mv2': 'sub' }, catLabel, sub)),
          peek && h('button', { type: 'button', 'data-mv2': 'icon-btn', 'aria-label': Str.expand, onClick: cycle }, h(Icon, { name: 'ChevronUp', size: 20 })),
          closeBtn));
    // the chip is the Explore card's own (map-v2-card.jsx): the group's dot and outline, the category's words.
    // Then the facts: how far, open or starting, followers.
    const facts = [];
    if (expanded || inline) {
      if (distance) facts.push(h('span', { key: 'd', 'data-mv2': 'distance' }, distance));
      // Expanded sheet keeps relative open/starts copy; raised cover uses calendar date·time tiles instead.
      if (state && !inline) facts.push(h('span', { key: 's', 'data-mv2': 'state', 'data-status': state.status }, state.text));
      if (followers) facts.push(h('span', { key: 'f', 'data-mv2': 'followers' }, Str.followers(followers)));
    }
    // Same calendar line as ListingBody lead (cut-and-paste for events on the cover) — founder, 2026-11-22.
    const Ufmt = window.EntityCardUtils || {};
    const eventWhen = type === 'event' && item.date && Ufmt.fmtDate
      ? (Ufmt.fmtDate(item.date) + (item.time ? ' · ' + item.time : ''))
      : '';
    const chipMeta = h('p', { 'data-mv2': 'xmeta' },
      h('span', { 'data-mv2': 'card-chip' },
        h('span', { 'data-mv2': 'card-dot', 'data-cat': group || undefined, 'data-fallback': group ? undefined : '', 'aria-hidden': 'true' }),
        h('span', { 'data-mv2': 'card-chip-label' }, catLabel)),
      type === 'place' && ((org && org.name) || item.organizerName)
        ? h('span', { 'data-mv2': 'xcard-by' }, Str.by + ' ' + ((org && org.name) || item.organizerName))
        : null,
      (expanded || inline) && collabChip,
      facts.length > 0 && h('span', { 'data-mv2': 'sub' },
        facts.reduce((out, f, i) => out.concat(i ? [h('span', { key: 'sep' + i, 'aria-hidden': 'true' }, ' · '), f] : [f]), [])));
    // Raised cover: chip (+ owner) beside the avatar; distance / event when sit bottom-right.
    const ownerBy = (!isContributor && ((org && org.name) || item.organizerName))
      ? (Str.by + ' ' + ((org && org.name) || item.organizerName))
      : '';
    const coverMeta = h('div', { 'data-mv2': 'cover-meta' },
      h('span', { 'data-mv2': 'card-chip' },
        h('span', { 'data-mv2': 'card-dot', 'data-cat': group || undefined, 'data-fallback': group ? undefined : '', 'aria-hidden': 'true' }),
        h('span', { 'data-mv2': 'card-chip-label' }, catLabel)),
      ownerBy
        ? (org && inline
          ? h('button', { type: 'button', 'data-mv2': 'cover-by', 'data-link': '', 'aria-label': Str.lp.openOwner(org.name), onClick: () => { go('profile', { id: org.id }); onClose(); } }, ownerBy)
          : h('span', { 'data-mv2': 'cover-by' }, ownerBy))
        : null);
    const coverRail = (distance || eventWhen)
      ? h('div', { 'data-mv2': 'cover-rail' },
        distance
          ? h('span', { 'data-mv2': 'cover-tile', 'data-kind': 'distance' }, distance)
          : null,
        eventWhen
          ? h('span', { 'data-mv2': 'cover-tile', 'data-kind': 'when' },
            Icon ? h(Icon, { name: 'Calendar', size: 12 }) : null,
            h('span', null, eventWhen))
          : null)
      : null;
    // Raised pinpeek: avatar back at the cover foot (slightly larger than original); copy ~10px up.
    const coverSrc = item.coverPhoto || (org && org.coverPhoto) || '';
    const faceSrc = avatarSrc || item.profilePhoto || (org && org.profilePhoto) || '';
    const xhead = (expanded || inline) && (inline
      ? h('header', { 'data-mv2': 'xhead', 'data-hero': '', 'data-map-sheet-header': '', 'data-cat': group || undefined },
        h('div', { 'data-mv2': 'cover-hero' },
          h(Cover, { src: coverSrc, blank: true }),
          h('div', { 'data-mv2': 'cover-scrim', 'aria-hidden': 'true' }),
          h('div', { 'data-mv2': 'cover-foot' },
            org
              ? h('button', { type: 'button', 'data-mv2': 'cover-avatar', 'data-link': '', 'aria-label': Str.lp.openOwner(org.name), onClick: () => { go('profile', { id: org.id }); onClose(); } },
                h(Avatar, {
                  src: faceSrc, name: avatarName || name, hex, size: 'half',
                  glyph: h(Icon, { name: (cat && cat.icon) || 'MapPin', size: 24 }),
                }))
              : h('div', { 'data-mv2': 'cover-avatar' },
                h(Avatar, {
                  src: faceSrc, name: avatarName || name, hex, size: 'half',
                  glyph: h(Icon, { name: (cat && cat.icon) || 'MapPin', size: 24 }),
                })),
            h('div', { 'data-mv2': 'cover-copy' },
              h('h2', { 'data-mv2': 'name', tabIndex: -1, ref: title }, name),
              coverMeta)),
          coverRail),
        h(HandleRow, { item: item }))
      : h('header', { 'data-mv2': 'xhead', 'data-map-sheet-header': '', 'data-cat': group || undefined },
        h(Cover, { src: item.coverPhoto, icon: (cat && cat.icon) || 'MapPin' }),
        h('h2', { 'data-mv2': 'name', tabIndex: -1, ref: title }, name),
        chipMeta,
        h(HandleRow, { item: item })));
    const footLinks = h('div', { 'data-mv2': 'sheet-foot' },
      reportAction ? h('div', { 'data-mv2': 'report-compact' }, reportAction) : null,
      h('button', { type: 'button', 'data-mv2': 'view-full', onClick: openProfile }, Str.viewFull));
    return h(inline ? 'div' : 'section', {
      ref: root, 'data-mv2': 'sheet', 'data-listing': type + ':' + id, 'data-snap': wide ? 'panel' : snap, 'data-wide': wide ? '1' : undefined,
      'data-expanded': expanded ? '' : undefined, 'data-inline': inline ? '' : undefined,
      role: inline ? undefined : 'dialog', 'aria-label': inline ? undefined : Str.dialogLabel(name), 'aria-modal': inline ? undefined : 'false',
      onPointerDown,
      // The keyboard reaches what the half sheet hides below the screen's edge (the map screen cannot scroll to it:
      // overflow clip): focus there raises the sheet to full, so what has focus is always in view. A finger or a mouse
      // press focuses too, and must never move the sheet: focus that follows a press within the moment is left alone.
      onPointerDownCapture: () => { pressedAt.current = Date.now(); },
      onFocus: (e) => {
        if (wide || inline || snapRef.current === 'full' || !e.target || !e.target.getBoundingClientRect) return;
        // the sheet's own title takes focus as the sheet slides in (tabindex -1: the keyboard never lands there)
        if (e.target.getAttribute && e.target.getAttribute('tabindex') === '-1') return;
        if (Date.now() - pressedAt.current < 600) return;
        // a control (a button, a link, a tab), never a container the size of the sheet (the scroller takes focus too)
        const r = e.target.getBoundingClientRect();
        if (r.height < window.innerHeight / 3 && r.bottom > window.innerHeight) setSnap('full');
      },
    },
      inline ? h(Splash, { src: coverSrc, group: group }) : null,
      grab,
      h('div', { ref: scroller, 'data-mv2': 'scroller' },
        xhead,
        popUp ? h('div', { 'data-mv2': 'sheet-spot' }, h(window.PopUps.SpotCard, { popUp, contributor: stored, compact: true })) : null,
        leadBody,
        h('div', { 'data-mv2': 'actions' }, heroOn ? heroActions : actions),
        contactList,
        connectFlow.dialog,
        body,
        inline ? h(ProfileCarousels, {
          item: item, type: type, org: isContributor ? item : org, events: events, newsPosts: newsPosts, places: places, onPick: onPick,
          // the rows this listing's Contributor chose; the ones that wait for that answer appear with it, so nothing shows and leaves again
          shows: (part) => (detail.status === 'loading' ? part === 'gallery' : window.CCPortal.shows(display, type, 'section', part)),
          socials: detail.data ? socialsFor(detail.data.socials.filter((a) => exploreItems(a).length), display, 'pull_up') : null,
          onReadPost: (p, from) => setReading({ id: p.id, from: from || null }),
        }) : null,
        // Report (compact) + View Full sit above the slogan divider on raised pinpeek (founder, 2026-11-22).
        inline ? footLinks : null,
        // Nested Explore under the slogan replaces the Nearby list on the raised pin peek.
        // Decorative interrupted hairline (not role=separator: the tabbed block's hairline rule in mapV2Tabbed).
        inline && nest && Str.slogan ? h('div', { 'data-mv2': 'slogan-rule', 'aria-hidden': 'true' },
          h('span', { 'data-mv2': 'slogan-rule-line' }),
          h('span', { 'data-mv2': 'slogan-rule-text' }, Str.slogan),
          h('span', { 'data-mv2': 'slogan-rule-line' })) : null,
        inline && nest && window.MapV2Explore && window.MapV2Explore.PeekExplore
          ? h(window.MapV2Explore.PeekExplore, nest) : null,
        !(inline && nest) && N && nearRows.length > 0 && h(N.List, { key: type + ':' + id, rows: nearRows, strings: Str.nearby, onPick: (pid, ptype) => { if (onPick) onPick(pid, ptype); } }),
        qrAction,
        !inline ? footLinks : null),
      !inline && h('div', { 'data-mv2': 'sr', role: 'status', 'aria-live': 'polite' }, announce),
      // the QR code for this listing's public link (always the public site: a printed code must never point at a preview or localhost;
      // the phone app has no web origin of its own, so its build supplies the public site's address, see CC_ROUTES.publicUrl)
      qr && qrOk && ReactDOM.createPortal(h(window.MapV2QR.Dialog, {
        url: window.CC_ROUTES.publicUrl('/c/' + item.slug, { native: !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform()), webOrigin: window.MapV2QR.PUBLIC_ORIGIN }), name, slug: item.slug, strings: Str.qr, returnFocus: qr.from, onClose: () => setQr(null),
      }), document.body),
      // rendered into <body>: a position:fixed box inside the sheet would be fixed to the sheet's own transform
      viewer && images[viewer.index] && ReactDOM.createPortal(h(window.MapV2Gallery.Viewer, {
        images, index: viewer.index, strings: Str.gallery, returnFocus: viewer.from,
        onClose: () => setViewer(null), onIndex: (i) => setViewer((v) => ({ index: i, from: v && v.from })),
      }), document.body),
      // the open news post: soft blurred overlay with Back (place/event posts + contributor news)
      reading && window.MapV2News && (newsPosts || posts || []).some((p) => p.id === reading.id) && ReactDOM.createPortal(h(window.MapV2News.Reader, {
        post: (newsPosts || posts || []).find((p) => p.id === reading.id),
        sourceName: (org && org.name) || name, strings: Str.news,
        returnFocus: reading.from, onClose: () => setReading(null),
      }), document.body));
  }

  // The Dashboard drops the cached copy of a Contributor's page after they post or take down a note, so the map shows it at once.
  MapV2Sheet.forgetDetail = (slug) => { DETAIL.delete(slug); };
  // The connected channel's pure parts, for the tests (mapV2Videos.test.tsx).
  MapV2Sheet.circleLinks = circleLinks;
  MapV2Sheet.ownRows = ownRows;
  MapV2Sheet.videos = { PLATFORMS: SOCIAL_PLATFORMS, youTubeOf, accountOf, socialsOf, exploreItems, chosenItems, isLiveNow, card: videoCard, LIVE_FRESH_MS };
  window.MapV2Sheet = MapV2Sheet;
})();
