// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what a person can do with a listing: one list of buttons for Explore's listing and the full pages (founder, 2026-12-23).
//  ------------------------------------------------------------------
//  A full page has four equal buttons under the name: Connect, the two its Contributor chose (the portal's Preferences,
//  contributor_display, migration 225), and More, which holds the rest. A listing in Explore or over the map draws the same list as one
//  row of Explore's buttons that goes on sideways (explore-listing.tsx, founder 2026-12-27), so nothing is lost either way.
//
//    ListingActions.useActions   every button this listing really has, in one shape, and where each one stands. A button with
//                                nothing behind it (no website, no pin, no phone) is not in the list
//    ListingActions.Tiles        the four buttons of a full page, with the dialogs they open
//    ListingActions.Dialogs      only the dialogs: More, Contact, the QR code, Connect's own question
//    ListingActions.Dialog       the centred dialog More and Contact share (docs/DESIGN_SYSTEM.md, "The centred reader"); an update's
//                                menu and its writing form use it too (event-updates.tsx)
//
//  The keys are the ones the database knows (display_options): a new button is a row there, an entry in `make` here, and a word
//  in MapV2Strings. Links that leave Connect are https with rel="noopener noreferrer". Styles: assets/map-v2.css, 4t.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef } = React;
const useBackGuard = window.useBackGuard || function () {};
const Glyph = (props) => (window.Icon ? h(window.Icon, props) : null);
const S = () => window.MapV2Strings.sheet;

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
const pageOf = (type) => (type === 'contributor' ? 'profile' : type);

/** The ways to reach a place, as contact-connect.tsx lists them. */
function contactOf(item, owner, canMessage: boolean) {
  const wa = item.socials && item.socials.whatsapp;
  const platform = wa && window.DATA.getSocialPlatform ? window.DATA.getSocialPlatform('whatsapp') : null;
  const choices = window.ContactConnect.contactChoices({
    tel: telHref(item.phone), mail: mailHref(owner && owner.contactEmail), wa: platform ? webHref(platform.urlFor(wa)) : '', canMessage,
  }, S().lp);
  return { choices, mode: window.ContactConnect.contactMode(choices) };
}

interface Stood { id: string; organizerId?: string; lat?: number; lng?: number; status?: string }
/**
 * owner     the Contributor who runs a place or an event, when there is one in the directory
 * display   what the Contributor chose (display_for), or null; waiting: that answer is still on its way
 * onLeave   runs after a button that opens a page (the pull-up closes itself)
 * page      on the listing's own page: the way there is "Show on map", and Directions stay with the map (founder, 2026-12-26)
 * Returns what Tiles draws: connect, chosen (beside it) and rest (under More). An action: { key, icon, label, on, toggle, href, external, onClick }.
 */
function useActions({ type, item, owner, display, waiting, onLeave, page }: { type: any; item: any; owner: any; display: any; waiting: boolean; onLeave?: any; page?: boolean }) {
  const app = window.useApp();
  const question = window.ContactConnect.useConnect();
  const out = window.PopUps.useRunning(page && type === 'contributor' && item ? item.id : '');
  const [open, setOpen] = useState(null);          // { kind: 'more' | 'contact' | 'qr', from }
  useEffect(() => { setOpen(null); }, [item && item.id]);
  if (!item) return null;

  const Str = S();
  const L = Str.lp;
  const id = item.id;
  const name = item.title || item.name || '';
  const contributor = type === 'contributor';
  const cancelled = item.status === 'cancelled';
  const mine = contributor && window.DATA.isMine(app, id);
  const demo = !!(window.ListingPages && window.ListingPages.isDemo(item));   // nobody reads the demo account's messages
  const writeTo = contributor ? (mine ? null : item)
    : demo ? null
    : owner || (type === 'event' && item.organizerId ? { id: item.organizerId, name: item.organizerName || L.organiser, profilePhoto: '' } : null);
  const message = () => app.startConversationWith(writeTo.name, writeTo.profilePhoto, true, writeTo.id);
  const visit = (page: string, params) => { app.go(page, params); if (onLeave) onLeave(); };
  const way = window.CCLocation ? window.CCLocation.directionsFor(item).url : '';
  const pinned = !cancelled && Number.isFinite(item.lat) && Number.isFinite(item.lng) && !(type === 'event' && window.DATA.isPastEvent(item));
  // a Contributor has a pin of their own only while they are out; else the first of their places is where the map has them
  const stand = contributor && !out ? (app as unknown as { places: Stood[] }).places.find((p) => p.organizerId === id && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.status || 'published') === 'published') : item;
  const site = webHref(item.website);
  const contact = type === 'place' ? contactOf(item, owner, !!writeTo) : { choices: [], mode: 'none' };
  const serves = (x) => x.organizerId === id && x.volunteeringEnabled && x.status !== 'cancelled';
  const helps = contributor
    ? app.places.some(serves) || app.events.some((e) => serves(e) && !window.DATA.isPastEvent(e))
    : !!item.volunteeringEnabled && !cancelled;

  const toggle = (on, off: string, yes: string, icon: string, iconOn: string, act: Fn) => ({ icon: on ? iconOn : icon, label: on ? yes : off, on, toggle: true, onClick: act });
  // In the order they stand when nobody chose: what a visitor came for first.
  const make = {
    consider: () => type === 'event' && !cancelled && toggle(app.considering.has(id), Str.consider, Str.considering, 'Star', 'Star', () => app.toggleConsider(id)),
    directions: () => (page ? (contributor ? !!stand : pinned) && { icon: 'MapPin', label: Str.showOnMap, onClick: () => window.ExploreNear.showOnMap(app, (contributor && !out ? 'place' : type) + ':' + stand.id, { page: pageOf(type), params: { id } }) } : !!way && { icon: 'Navigation', label: Str.directions, href: way, external: true }),
    contact: () => (contact.mode === 'direct'
      ? { icon: contact.choices[0].icon, label: L.contact, href: contact.choices[0].href, external: contact.choices[0].external }
      : contact.mode === 'list' && { icon: 'Phone', label: L.contact, dialog: true, onClick: (from) => setOpen({ kind: 'contact', from }) }),
    message: () => writeTo && { icon: 'MessageCircle', label: Str.message, onClick: message },
    volunteer: () => helps && { icon: 'HandHeart', label: L.volunteer,
      onClick: contributor ? () => visit('profile', { id }) : () => app.applyToVolunteer(type, id, owner && owner.slug) },
    apply: () => contributor && !mine && !!window.ApplyTeam && { icon: 'UserPlus', label: Str.apply.apply, onClick: () => visit('profile', { id }) },
    website: () => !!site && { icon: 'Globe', label: Str.website, href: site, external: true },
    email: () => contributor && !!mailHref(item.contactEmail) && { icon: 'Mail', label: Str.email, href: mailHref(item.contactEmail) },
    calendar: () => type === 'event' && !cancelled && !!(item.startsAt || item.date) && { icon: 'CalendarPlus', label: L.addToCalendar,
      onClick: () => window.ContactConnect.addToCalendar(item, app.toast, app.myProfileMeta && app.myProfileMeta.notificationPrefs) },
    save: () => type !== 'event' && !mine && toggle((contributor ? app.savedContributors : app.savedPlaces).has(id), Str.save, Str.saved, 'Bookmark', 'Bookmark',
      () => app.toggleSave(type, id, name)),
    share: () => ({ icon: 'Share2', label: Str.share, onClick: () => app.shareLink({ page: pageOf(type), params: { id } }) }),
    qr: () => contributor && !!window.MapV2QR && window.CC_ROUTES.isSlug(item.slug) && { icon: 'QrCode', label: Str.qr.action, dialog: true,
      onClick: (from) => setOpen({ kind: 'qr', from }) },
  };
  const connect = {
    contributor: () => !mine && toggle(app.followedOrgs.has(id), Str.connect, Str.connected, 'Heart', 'Check', () => app.toggleFollow(id, name)),
    place: () => toggle(app.followedPlaces.has(id), Str.connect, Str.connected, 'Heart', 'Check', () => app.togglePlaceFollow(id, name)),
    event: () => !cancelled && toggle(app.connected.has(id), Str.connect, Str.connected, 'CalendarCheck', 'Check', () => question.connect(item)),
  }[type]();

  const all = {};
  Object.keys(make).forEach((key) => { const a = make[key](); if (a) all[key] = Object.assign({ key }, a); });
  const split = window.CCPortal.buttons(display, type, Object.keys(all));
  return {
    name, listing: type + ':' + id, slug: item.slug, waiting: !!waiting,
    connect: connect ? Object.assign({ key: 'connect' }, connect) : null,
    chosen: split.first.map((k) => all[k]), rest: split.rest.map((k) => all[k]),
    contact, message, question: question.dialog, open, setOpen,
  };
}

// ── what is drawn ─────────────────────────────────────────────────

/** One action as a tile or as a line of a dialog. `after` runs once it has been pressed (a dialog closes). */
function Press({ action, part, primary, after }: { action: any; part: string; primary?: boolean; after?: any }) {
  const inside = [Glyph({ key: 'i', name: action.icon, size: 20, fill: action.on && action.icon !== 'Check' ? 'currentColor' : 'none' }), h('span', { key: 't' }, action.label)];
  const own = {
    'data-mv2': part, 'data-action': action.key, 'data-primary': primary ? '' : undefined, 'data-on': action.on ? '' : undefined,
    'aria-haspopup': action.dialog ? 'dialog' : undefined,
  };
  if (action.href) {
    return h('a', Object.assign({
      href: action.href, target: action.external ? '_blank' : undefined, rel: action.external ? 'noopener noreferrer' : undefined, onClick: after,
    }, own), inside);
  }
  return h('button', Object.assign({
    type: 'button', 'aria-pressed': action.toggle ? String(!!action.on) : undefined,
    onClick: (e) => { action.onClick(e.currentTarget); if (after && !action.toggle && !action.dialog) after(); },
  }, own), inside);
}

/** `actions`: the lines it lists; `children`: a form or a few words instead of them. */
function Dialog({ title, listing, actions, onClose, returnFocus, children }: { title: string; listing: string; actions?: any; onClose: Fn; returnFocus: any; children?: React.ReactNode }) {
  const card = useRef(null);
  const head = useRef(null);
  const back = useRef(returnFocus);
  back.current = returnFocus;
  useBackGuard(true, onClose);
  useEffect(() => {
    if (head.current) head.current.focus({ preventScroll: true });
    const hold = window.MapV2.lockBehind();
    const trap = window.MapV2.trapFocus(card.current);
    return () => {
      trap();
      hold();
      if (back.current && back.current.isConnected) back.current.focus({ preventScroll: true });
    };
  }, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); onClose(); } };
    document.addEventListener('keydown', onKey, true);   // before the pull-up's own Escape
    return () => document.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return ReactDOM.createPortal(
    h('div', { 'data-cc': 'veil', 'data-listing': listing, onPointerDown: (e: React.PointerEvent<HTMLDivElement>) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); } },
      h('div', { ref: card, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'la-title', 'data-cc': 'dialog', 'data-mv2': 'la-dialog' },
        h('div', { 'data-mv2': 'la-head' },
          h('h2', { id: 'la-title', tabIndex: -1, ref: head }, title),
          h('button', { type: 'button', 'data-mv2': 'icon-btn', 'aria-label': S().lp.close, onClick: onClose }, Glyph({ name: 'X', size: 20 }))),
        children || h('ul', { 'data-mv2': 'la-list', role: 'list' },
          actions.map((a) => h('li', { key: a.key }, h(Press, { action: a, part: 'la-row', after: onClose })))))),
    document.body);
}

/** What one of its buttons can open: the ways to get hold of them, and their QR code. `opener`: what gets the focus back. */
function Dialogs({ actions, opener }: { actions: any; opener?: any }) {
  const Str = S();
  const { open, setOpen, contact } = actions;
  const shut = () => setOpen(null);
  const from = opener || (open && open.from);
  return h(React.Fragment, null,
    open && open.kind === 'contact' ? h(Dialog, {
      title: Str.lp.contactLabel, listing: actions.listing, returnFocus: from, onClose: shut,
      actions: contact.choices.map((c) => (c.kind === 'message' ? { key: c.key, icon: c.icon, label: c.label, onClick: actions.message } : c)),
    }) : null,
    open && open.kind === 'qr' ? ReactDOM.createPortal(h(window.MapV2QR.Dialog, {
      // always the public site's address: a printed code must never point at a preview; the phone app's build supplies it
      url: window.CC_ROUTES.publicUrl('/c/' + actions.slug, {
        native: !!(window.CapCore && window.CapCore.isNativePlatform && window.CapCore.isNativePlatform()), webOrigin: window.MapV2QR.PUBLIC_ORIGIN,
      }),
      name: actions.name, slug: actions.slug, strings: Str.qr, returnFocus: from, onClose: shut,
    }), document.body) : null,
    actions.question);
}

/** The buttons of a listing's own page. */
function Tiles({ actions }: { actions: any }) {
  const Str = S();
  const more = useRef(null);
  const { open, setOpen } = actions;
  // a dialog opened from a line of More has nothing to give focus back to there: More itself takes it
  const opener = open && (open.from.closest("[data-mv2='la-dialog']") ? more.current : open.from);
  return h(React.Fragment, null,
    h('div', { 'data-mv2': 'hero-tiles', role: 'group', 'aria-label': Str.pull.actions },
      actions.connect ? h(Press, { action: actions.connect, part: 'hero-tile', primary: true }) : null,
      actions.waiting
        ? [1, 2].map((n) => h('span', { key: 'w' + n, 'data-mv2': 'hero-tile', 'data-skeleton': '', 'aria-hidden': 'true' }))
        : actions.chosen.map((a) => h(Press, { key: a.key, action: a, part: 'hero-tile' })),
      actions.rest.length ? h('button', {
        type: 'button', ref: more, 'data-mv2': 'hero-tile', 'data-action': 'more', 'aria-haspopup': 'dialog',
        onClick: (e: React.MouseEvent<HTMLButtonElement>) => setOpen({ kind: 'more', from: e.currentTarget }),
      }, Glyph({ name: 'MoreHorizontal', size: 20 }), h('span', null, Str.pull.more)) : null),
    open && open.kind === 'more' ? h(Dialog, { title: actions.name, listing: actions.listing, actions: actions.rest, returnFocus: opener, onClose: () => setOpen(null) }) : null,
    h(Dialogs, { actions, opener }));
}

export const ListingActions = { useActions, Tiles, Dialogs, Dialog, webHref, telHref, mailHref };
window.ListingActions = ListingActions;
