// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Me, as yourself: everything under the share box (founder, 2026-12-26)
//  ------------------------------------------------------------------
//  Person       the page's parts in their order: what waits, what is coming up, your people, how others see you, what you can help
//               with, what you are looking for, and the quiet corner (settings, saved, an organisation of your own)
//  Panel        a page of its own behind one of them, with one way back
//  People       everyone: friends, who follows you, the Contributors you follow and those nearby
//  Saved        what the person kept. Only they see it
//  Reasons      what they can be looking for. Each stands for real categories, so choosing one always changes what is shown
//
//  Every part shows only what is really there. What needs migration 230 (person_details, app.myDetails) is not offered before it is live.
//  Words: MapV2Strings.me. Styles: assets/connect-shell.css, "Me: as yourself". Public surface: window.MePerson.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useMemo } = React;

interface EventRow { id: string; title?: string; startsAt?: string; date?: string; endsAt?: string; status?: string; location?: string; category?: string; coverPhoto?: string; organizerId?: string; lat?: number; lng?: number }
interface PlaceRow { id: string; name?: string; address?: string; category?: string; status?: string; coverPhoto?: string; lat?: number; lng?: number }
interface Contributor { id: string; name?: string; profilePhoto?: string; location?: string; category?: string }
interface Someone { id: string; name: string; profilePhoto: string; handle: string }
interface Chat { id: string; participantName?: string; participantPhoto?: string; lastMessage?: string; unread?: number }
interface Notice { id: string; title?: string; body?: string; read?: boolean; kind?: string; eventId?: string | null; updateId?: string | null; convId?: string | null; contributorId?: string | null; placeId?: string | null }
interface Details { ready: boolean; homeArea: string; website: string; instagram: string; whatsapp: string; lookingFor: string[] }
interface Meta { handle?: string; discoverable?: boolean; profileVideoUrl?: string }
/** What this page asks of the app's store (store.tsx). */
interface App {
  authed: boolean;
  isAdmin: boolean;
  realUser: { id: string } | null;
  user: { bio?: string } | null;
  myProfileMeta: Meta | null;
  myDetails: Details;
  saveMyDetails: (patch: { lookingFor: string[] }) => Promise<boolean>;
  conversations: Chat[];
  notifications: Notice[];
  events: EventRow[];
  places: PlaceRow[];
  contributors: Contributor[];
  connected: Set<string>;
  citizenFriends: Someone[];
  newFollowers: Someone[];
  followedOrgs: Set<string>;
  savedPlaces: Set<string>;
  savedContributors: Set<string>;
  readNotification: (id: string) => void;
  toggleFollow: (id: string, name: string) => void;
  toggleSave: (kind: string, id: string, name: string) => void;
  startConversationWith: (name: string, photo: string, isOrg: boolean, id: string) => void;
  showSignIn: () => void;
  toast: (words: string, tone?: string) => void;
  go: (page: string, params?: Record<string, string>) => void;
}
interface Point { lat: number; lng: number }

const W = () => window.MapV2Strings.me;
const Glyph = ({ name, size }: { name: string; size: number }) => h(window.Icon, { name, size });
const Face = ({ photo, name, size }: { photo?: string; name?: string; size: number }) => h('span', { className: 'me-pic', 'aria-hidden': 'true' }, h(window.UI.Avatar, { src: window.UI.safeUrl(photo), name, size, rounded: 'full' }));
const byName = (a: { name?: string }, b: { name?: string }) => String(a.name).localeCompare(String(b.name));

const WAITING = 3;      // chats, followers and notices shown at once, each
const SOON = 3;         // events under "Coming up"
const FACES = 12;       // people on the row before "Everyone"
const FOUND = 4;        // what a choice under "I'm looking for" brings up
const NEARBY = 8;

// ── what you're looking for ───────────────────────────────────────
// The categories (data.tsx) each reason stands for. The ids are kept in person_details.looking_for: never rename one.
const REASONS: { id: string; cats: string[] }[] = [
  { id: 'friends', cats: ['social-gatherings', 'sport-recreation', 'mens-community', 'womens-community', 'youth-students'] },
  { id: 'community', cats: ['churches-ministries', 'church-services', 'mens-community', 'womens-community', 'youth-students'] },
  { id: 'faith', cats: ['worship-prayer', 'church-services', 'conferences-summits', 'churches-ministries'] },
  { id: 'learn', cats: ['education-equipping', 'education-training', 'conferences-summits'] },
  { id: 'express', cats: ['worship-prayer', 'arts-culture', 'arts-creative'] },
  { id: 'serve', cats: ['outreach-missions', 'community-upliftment'] },
  { id: 'family', cats: ['marriage-family', 'kids'] },
  { id: 'quiet', cats: ['retreat-healing', 'safe-spaces'] },
  { id: 'unwind', cats: ['hospitality-cafes', 'recreation-sport', 'sport-recreation'] },
  { id: 'support', cats: ['care-recovery', 'health-wellness', 'clinic', 'rehab-development'] },
  { id: 'business', cats: ['christian-businesses', 'retail-shopping', 'markets-expos'] },
];
interface Found { id: string; page: 'event' | 'place'; title: string; sub: string; photo: string; category: string }

const whenOf = (e: EventRow) => e.startsAt || e.date || '';
/**
 * What there is for these reasons: events first, soonest first, then places, nearest first when we know where the person is.
 * `near`: how far counts, in kilometres; only asked when `here` is known.
 */
function matches({ events, places, chosen, skip, now, here, near }: { events: EventRow[]; places: PlaceRow[]; chosen: string[]; skip: Set<string>; now: number; here: Point | null; near: number }): Found[] {
  const cats = new Set<string>();
  REASONS.forEach((r) => { if (chosen.indexOf(r.id) !== -1) r.cats.forEach((c) => cats.add(c)); });
  if (!cats.size) return [];
  const far = (x: { lat?: number; lng?: number }) => (here && typeof x.lat === 'number' && typeof x.lng === 'number' ? window.MapV2Nearby.metersBetween(here, { lat: x.lat, lng: x.lng }) : null);
  const wanted = (x: { category?: string; status?: string; lat?: number; lng?: number }) => {
    const m = far(x);
    return cats.has(x.category || '') && (x.status || 'published') === 'published' && (m === null || m <= near * 1000);
  };
  const soon: EventRow[] = window.CCPortal.splitEvents(events.filter((e) => wanted(e) && !skip.has(e.id)), now).upcoming;
  const spots = places.filter((p) => !!p.name && wanted(p)).sort((a, b) => ((far(a) ?? Infinity) - (far(b) ?? Infinity)) || byName(a, b));
  const comma = W().comma;
  return soon.slice(0, FOUND - 1).map((e): Found => ({ id: e.id, page: 'event', title: e.title || '', sub: [whenOf(e) ? window.MapV2Time.dateLine(whenOf(e)) : '', e.location].filter(Boolean).join(comma), photo: e.coverPhoto || '', category: e.category || '' }))
    .concat(spots.map((p): Found => ({ id: p.id, page: 'place', title: p.name || '', sub: p.address || '', photo: p.coverPhoto || '', category: p.category || '' }))).slice(0, FOUND);
}
const whereYouAre = (): Point | null => {
  const x = window.MapV2Explore;
  const v = x && x.lastView ? x.lastView() : null;
  return v && v.user ? v.user : null;
};

function LookingFor({ app, mine }: { app: App; mine: EventRow[] }) {
  const T = W();
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const near: number = window.MapV2Nearby.useRadiusKm();
  const chosen = app.myDetails.lookingFor.filter((id) => REASONS.some((r) => r.id === id));
  const found = useMemo(() => matches({ events: app.events || [], places: app.places || [], chosen, skip: new Set(mine.map((e) => e.id)), now: Date.now(), here: whereYouAre(), near }), [app.events, app.places, chosen.join(), mine, near]);   // eslint-disable-line react-hooks/exhaustive-deps
  const flip = async (id: string) => {
    setBusy(true);
    const ok = await app.saveMyDetails({ lookingFor: chosen.indexOf(id) === -1 ? chosen.concat(id) : chosen.filter((x) => x !== id) });
    if (!ok) app.toast(T.notSaved, 'red');
    setBusy(false);
  };
  const shown = choosing ? REASONS : REASONS.filter((r) => chosen.indexOf(r.id) !== -1);
  return h(window.MeIdentity.Part, { title: T.looksFor, why: T.looksForWhy },
    h('div', { className: 'me-chips', role: 'group', 'aria-label': T.looksFor, 'data-me': 'looking-for' },
      shown.map((r) => (choosing
        ? h('button', { key: r.id, type: 'button', 'data-reason': r.id, 'aria-pressed': chosen.indexOf(r.id) !== -1, disabled: busy, onClick: () => flip(r.id) }, T.reasons[r.id as keyof typeof T.reasons])
        : h('span', { key: r.id, 'data-reason': r.id }, T.reasons[r.id as keyof typeof T.reasons]))),
      h('button', { type: 'button', 'data-add': '', 'aria-expanded': choosing, onClick: () => setChoosing(!choosing) }, h(Glyph, { name: choosing ? 'Check' : 'Plus', size: 16 }), choosing ? T.chosen : T.choose)),
    chosen.length && !choosing ? h('div', { className: 'me-found', 'data-me': 'found' },
      found.length ? found.map((f) => h(Pictured, { key: f.page + f.id, item: f, onClick: () => app.go(f.page, { id: f.id }) })) : h('p', null, T.nothingFound)) : null);
}
function Pictured({ item, onClick }: { item: Found; onClick: () => void }) {
  const photo = window.UI.safeUrl(item.photo);
  const colour = window.ConnectChrome ? window.ConnectChrome.groupHex(item.category) : '';
  return h('button', { type: 'button', className: 'me-row', 'data-found': item.page, onClick },
    h('span', { className: 'me-row-pic', 'aria-hidden': 'true', style: colour ? { '--who': colour } as React.CSSProperties : undefined },
      photo ? h('img', { src: photo, alt: '', loading: 'lazy' }) : h(Glyph, { name: item.page === 'event' ? 'CalendarDays' : 'MapPin', size: 20 })),
    h('span', null, h('b', null, item.title), item.sub ? h('small', null, item.sub) : null),
    h(Glyph, { name: 'ChevronRight', size: 18 }));
}

// ── what waits ────────────────────────────────────────────────────

/** Where a notice leads, as on the notifications page (pages.tsx). */
function openNotice(app: App, n: Notice) {
  app.readNotification(n.id);
  if (n.eventId) app.go('event', n.updateId ? { id: n.eventId, update: n.updateId } : { id: n.eventId });
  else if (n.convId) app.go('messages', { convId: n.convId });
  else if (n.contributorId) app.go('profile', { id: n.contributorId });
  else if (n.placeId) app.go('place', { id: n.placeId });
  else app.go('notifications');
}
const openPerson = (app: App, p: Someone) => (p.handle ? app.go('profile', { handle: p.handle }) : app.startConversationWith(p.name, p.profilePhoto, false, p.id));

/** A person or a chat on one line: a face, words, and what can be done. */
function Line({ photo, name, title, sub, onClick, hook, children }: { photo?: string; name?: string; title: string; sub?: string; onClick?: () => void; hook?: Record<string, string>; children?: React.ReactNode }) {
  const inside = [h(Face, { key: 'f', photo, name: name || title, size: 44 }), h('span', { key: 'w' }, h('b', null, title), sub ? h('small', null, sub) : null)];
  return h('div', Object.assign({ className: 'me-line' }, hook), onClick ? h('button', { type: 'button', className: 'me-line-open', onClick }, inside) : h('div', { className: 'me-line-open' }, inside), children);
}
const FollowBack = ({ app, person }: { app: App; person: Someone }) => h(Line, { photo: person.profilePhoto, title: W().followsYou(person.name), name: person.name, sub: W().followsYouWhy, hook: { 'data-follower': person.id }, onClick: person.handle ? () => openPerson(app, person) : undefined },
  h('button', { type: 'button', className: 'me-do', onClick: () => app.toggleFollow(person.id, person.name) }, W().followBack));

function Waiting({ app }: { app: App }) {
  const T = W();
  const chats = (app.conversations || []).filter((c) => !!c.unread).slice(0, WAITING);
  const followers = (app.newFollowers || []).slice(0, WAITING);
  // a message is its chat above, not a second time as a notice
  const notices = (app.notifications || []).filter((n) => !n.read && !n.convId).slice(0, WAITING);
  return h(window.MeIdentity.Part, { title: T.waitingYou, act: T.allNotices, onAct: () => app.go('notifications') },
    chats.map((c) => h(Line, { key: c.id, photo: c.participantPhoto, title: c.participantName || T.aChat, sub: c.lastMessage, hook: { 'data-waiting': 'chat' }, onClick: () => app.go('messages', { convId: c.id }) }, h('i', { className: 'me-count' }, c.unread))),
    followers.map((p) => h(FollowBack, { key: p.id, app, person: p })),
    notices.map((n) => h('div', { key: n.id, className: 'me-line', 'data-waiting': 'notice' },
      h('button', { type: 'button', className: 'me-line-open', onClick: () => openNotice(app, n) }, h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'Bell', size: 20 })), h('span', null, h('b', null, n.title), n.body ? h('small', null, n.body) : null)),
      h('button', { type: 'button', className: 'me-x', 'aria-label': T.dismiss(n.title || ''), onClick: () => app.readNotification(n.id) }, h(Glyph, { name: 'X', size: 18 })))),
    chats.length + followers.length + notices.length ? null : h('p', { 'data-waiting': 'none' }, T.caughtUp));
}

function ComingUp({ app, mine, onCalendar }: { app: App; mine: EventRow[]; onCalendar: () => void }) {
  const T = W();
  const next: EventRow[] = window.CCPortal.splitEvents(mine, Date.now()).upcoming.slice(0, SOON);
  return h(window.MeIdentity.Part, { title: T.comingUp, act: T.calendar, onAct: onCalendar },
    next.length ? next.map((e) => {
      const d = window.MapV2Time.dateParts(whenOf(e));
      const time = window.MapV2Time.clockTime(whenOf(e));
      return h('button', { key: e.id, type: 'button', className: 'me-row', 'data-coming': e.id, onClick: () => app.go('event', { id: e.id }) },
        h('span', { className: 'me-date', style: { '--who': window.ConnectChrome ? window.ConnectChrome.groupHex(e.category) : undefined } as React.CSSProperties }, h('b', null, d ? d.day : ''), h('small', null, d ? d.month : '')),
        h('span', null, h('b', null, e.title), h('small', null, [time, e.location].filter(Boolean).join(T.comma))),
        h(Glyph, { name: 'ChevronRight', size: 18 }));
    }) : h('p', null, T.nothingComing));
}

function YourPeople({ app, onAll }: { app: App; onAll: () => void }) {
  const T = W();
  const followed = (app.contributors || []).filter((c) => !!c.name && app.followedOrgs.has(c.id)).sort(byName);
  const people = (app.citizenFriends || []).map((p) => ({ id: p.id, name: p.name, photo: p.profilePhoto, role: T.friend, open: () => openPerson(app, p) }))
    .concat(followed.map((c) => ({ id: c.id, name: c.name || '', photo: c.profilePhoto || '', role: T.youFollow, open: () => app.go('profile', { id: c.id }) }))).slice(0, FACES);
  return h(window.MeIdentity.Part, { title: T.people, act: T.messages, onAct: () => app.go('messages') },
    people.length ? null : h('p', null, T.noPeople),
    h('ul', { className: 'me-people', 'data-me': 'people' }, people.map((p) => h('li', { key: p.id }, h('button', { type: 'button', 'data-person': p.id, onClick: p.open }, h(Face, { photo: p.photo, name: p.name, size: 60 }), h('b', null, p.name), h('small', null, p.role)))),
      h('li', null, h('button', { type: 'button', 'data-person': 'all', onClick: onAll }, h('span', { className: 'me-face-all', 'aria-hidden': 'true' }, h(Glyph, { name: 'Users', size: 24 })), h('b', null, people.length ? T.everyone : T.findPeople)))));
}

/** The person's own links, safe to press. { key, label, href, text } */
function linksOf(d: { website?: string | null; instagram?: string | null; whatsapp?: string | null }) {
  const D = window.DATA;
  const out: { key: string; icon: string; href: string; text: string }[] = [];
  const site = window.UI.safeUrl(d.website);
  if (site) out.push({ key: 'website', icon: 'Globe', href: site, text: String(d.website).replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '') });
  (['instagram', 'whatsapp'] as const).forEach((key) => {
    const v = d[key];
    const p = D.getSocialPlatform(key);
    const href = v ? window.UI.safeUrl(p.urlFor(v)) : '';
    if (href) out.push({ key, icon: p.icon, href, text: key === 'instagram' ? '@' + v : D.socialDisplay(key, v) });
  });
  return out;
}
const Links = ({ of }: { of: { website?: string | null; instagram?: string | null; whatsapp?: string | null } }) => {
  const links = linksOf(of);
  return links.length ? h('div', { className: 'me-chips', 'data-me': 'links' }, links.map((l) => h('a', { key: l.key, href: l.href, target: '_blank', rel: 'noopener noreferrer' }, h(Glyph, { name: l.icon, size: 16 }), l.text))) : null;
};

function ThisIsMe({ app, onEdit }: { app: App; onEdit: () => void }) {
  const T = W();
  const meta = app.myProfileMeta || {};
  const bio = app.user && app.user.bio;
  const video = window.UI.safeUrl(meta.profileVideoUrl);
  return h(window.MeIdentity.Part, { title: T.thisIsMe, why: meta.discoverable ? T.seenByAll : app.myDetails.ready ? T.seenByFriends : T.seenByYou, act: T.change, onAct: onEdit },
    h('p', { className: 'me-quote', 'data-me': 'bio' }, bio || T.noWords),
    h(Links, { of: app.myDetails }),
    video ? h('video', { className: 'me-video', 'data-me': 'intro-video-view', 'aria-label': T.intro, src: video, controls: true, playsInline: true, preload: 'metadata' }) : null,
    meta.handle ? h('button', { type: 'button', className: 'me-link', 'data-me': 'my-page', onClick: () => app.go('profile', { handle: meta.handle || '' }) }, h(Glyph, { name: 'Eye', size: 18 }), T.seePage) : null);
}

function CanHelp({ app, onOpen }: { app: App; onOpen: () => void }) {
  const T = W();
  const { list, state } = window.CCServices.useMine(app);
  if (state !== 'ready') return null;
  const live = list.filter((s) => s.status !== 'paused');
  return h(window.MeIdentity.Part, { title: T.canHelp, why: list.length && !live.length ? T.canHelpOff : T.canHelpWhy },
    h('div', { className: 'me-chips', 'data-me': 'can-help' },
      list.map((s) => h('button', { key: s.id, type: 'button', 'data-off': s.status === 'paused' ? '' : undefined, onClick: onOpen }, s.headline)),
      h('button', { type: 'button', 'data-add': '', onClick: onOpen }, h(Glyph, { name: 'Plus', size: 16 }), T.add)));
}

type Space = 'Calendar' | 'People' | 'Saved' | 'Settings' | 'Services';
/** `listing`: the one way to an organisation of their own (connect-me.tsx, ListingDoor). `mine`: their own plans (plansOf). */
function Person({ app, mine, listing, onSpace, onEdit }: { app: App; mine: EventRow[]; listing: React.ReactNode; onSpace: (s: Space) => void; onEdit: () => void }) {
  const T = W();
  const { Row, Part } = window.MeIdentity;
  const kept = app.savedPlaces.size + app.savedContributors.size;
  const to = (s: Space) => () => onSpace(s);
  const quiet = h('section', { className: 'me-quiet', 'aria-label': T.quiet, 'data-me': 'quiet' },
    h(Row, { icon: 'Settings', title: T.settings, sub: T.settingsWhy, onClick: to('Settings'), hook: { 'data-space': 'settings' } }),
    h(Row, { icon: 'Bookmark', title: T.saved, sub: kept ? T.savedCount(kept) : T.savedWhy, onClick: to('Saved'), hook: { 'data-space': 'saved' } }),
    app.isAdmin ? h(Row, { icon: 'ShieldCheck', title: T.admin, sub: T.adminWhy, onClick: () => app.go('admin'), hook: { 'data-door': 'admin' } }) : null,
    listing);
  if (!app.authed) {
    return h('div', { className: 'me-person', 'data-guest': '' }, h('div', null,
      h(Part, { title: T.guest, why: T.guestWhy }, h('button', { type: 'button', className: 'me-do', 'data-lead': '', onClick: () => app.showSignIn() }, T.signInDo)),
      h(YourPeople, { app, onAll: to('People') }), quiet));
  }
  return h('div', { className: 'me-person' },
    h('div', null, h(Waiting, { app }), h(ComingUp, { app, mine, onCalendar: to('Calendar') }), h(YourPeople, { app, onAll: to('People') })),
    h('div', null, h(ThisIsMe, { app, onEdit }), h(CanHelp, { app, onOpen: to('Services') }), app.myDetails.ready ? h(LookingFor, { app, mine }) : null, quiet));
}

// ── the pages behind it ───────────────────────────────────────────

/** `held`: whoever drew it already answers the phone's Back. */
function Panel({ title, why, back, onBack, screen, held, children }: { title: string; why?: string; back?: string; onBack: () => void; screen?: string; held?: boolean; children?: React.ReactNode }) {
  window.useBackGuard(!held, onBack);
  return h('div', { className: 'connect-scroll', 'data-screen': screen || 'profile' },
    h('div', { className: 'cn-page me-page me-panel' },
      h('button', { type: 'button', className: 'me-link', 'data-me': 'back', onClick: onBack }, h(Glyph, { name: 'ArrowLeft', size: 18 }), back || W().backToMe),
      h('h1', null, title), why ? h('p', { className: 'me-panel-why' }, why) : null, children));
}

function People({ app }: { app: App }) {
  const T = W();
  const near = window.MapV2Nearby;
  // Contributors nearby keep to the nearby distance (Settings, Map), measured from where the map last found you.
  // With no location known nothing is measured and the list is as before (the same rule as the map's Explore rows).
  const nearKm: number = near.useRadiusKm();
  const here = whereYouAre();
  const all = (app.contributors || []).filter((c) => !!c.name && !!c.id);
  const following = all.filter((c) => app.followedOrgs.has(c.id)).sort(byName);
  const others = all.filter((c) => !app.followedOrgs.has(c.id));
  const nearby: Contributor[] = near.nearbyPeople(here, others, nearKm, NEARBY);
  const org = (c: Contributor, on: boolean) => h(Line, { key: c.id, photo: c.profilePhoto, title: c.name || '', sub: c.location, onClick: () => app.go('profile', { id: c.id }) },
    h('button', { type: 'button', className: 'me-do', 'aria-pressed': on, onClick: () => app.toggleFollow(c.id, c.name || '') }, on ? T.following : T.follow));
  const block = (id: string, title: string, rows: React.ReactNode[], empty: string) => h('div', { 'data-people': id }, h(window.MeIdentity.Part, { title }, rows.length ? rows : h('p', null, empty)));
  return h('div', { className: 'me-org' },
    (app.newFollowers || []).length ? block('new', T.newFollowers, app.newFollowers.map((p) => h(FollowBack, { key: p.id, app, person: p })), '') : null,
    block('friends', T.friends, (app.citizenFriends || []).map((p) => h(Line, { key: p.id, photo: p.profilePhoto, title: p.name, sub: p.handle ? '@' + p.handle : '', onClick: p.handle ? () => openPerson(app, p) : undefined },
      h('button', { type: 'button', className: 'me-do', onClick: () => app.startConversationWith(p.name, p.profilePhoto, false, p.id) }, T.message))), T.noFriends),
    block('following', T.youFollowThem, following.map((c) => org(c, true)), T.noFollowing),
    block('nearby', T.nearby, nearby.map((c) => org(c, false)), here ? T.nobodyWithin(nearKm) : T.nobodyNearby));
}

function Saved({ app }: { app: App }) {
  const T = W();
  const list = (app.places || []).filter((p) => app.savedPlaces.has(p.id)).map((p) => ({ id: p.id, name: p.name || '', kind: 'place', page: 'place', sub: p.address, category: p.category, photo: p.coverPhoto || '' }))
    .concat((app.contributors || []).filter((c) => app.savedContributors.has(c.id)).map((c) => ({ id: c.id, name: c.name || '', kind: 'contributor', page: 'profile', sub: c.location, category: c.category, photo: c.profilePhoto || '' }))).sort(byName);
  if (!list.length) return h('p', { className: 'me-panel-why', 'data-saved': 'empty' }, T.nothingSaved);
  return h('div', { className: 'me-list' }, list.map((p) => h('div', { key: p.kind + p.id, className: 'me-line', 'data-saved': 'row' },
    h('button', { type: 'button', className: 'me-line-open', 'data-saved': 'open', onClick: () => app.go(p.page, { id: p.id }) },
      h('span', { className: 'me-row-pic', 'aria-hidden': 'true', style: { '--who': window.ConnectChrome ? window.ConnectChrome.groupHex(p.category) : undefined } as React.CSSProperties }, window.UI.safeUrl(p.photo) ? h('img', { src: window.UI.safeUrl(p.photo), alt: '', loading: 'lazy' }) : h(Glyph, { name: p.kind === 'place' ? 'MapPin' : 'User', size: 20 })),
      h('span', null, h('b', { 'data-saved': 'name' }, p.name), p.sub ? h('small', null, p.sub) : null)),
    h('button', { type: 'button', className: 'me-x', 'data-saved': 'remove', 'aria-label': T.unsave(p.name), onClick: () => app.toggleSave(p.kind, p.id, p.name) }, h(Glyph, { name: 'X', size: 18 })))));
}

export const MePerson = { REASONS, matches, linksOf, Links, Person, Panel, People, Saved, Line };
window.MePerson = MePerson;
