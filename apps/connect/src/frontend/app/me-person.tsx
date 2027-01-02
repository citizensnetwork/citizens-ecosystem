// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Me, as yourself: everything under the share box (founder, 2026-12-26)
//  ------------------------------------------------------------------
//  Person       the page's parts in their order: what waits, what is coming up, your people, how others see you, what you can help
//               with, what you are looking for, and the quiet corner (settings, saved, an organisation of your own)
//  Panel        a sheet over the page for what stands behind one of them, with one way back
//  Looking      choosing what they look for, on its sheet
//  People       everyone: friends, who follows you, the Contributors you follow and those nearby
//  Saved        what the person kept. Only they see it
//  Reasons      what they can be looking for. Each stands for real categories, so choosing one always changes what is shown
//
//  Every part shows only what is really there. What needs migration 230 (person_details, app.myDetails) is not offered before it is live.
//  Words: MapV2Strings.me. Styles: assets/connect-shell.css, "Me: as yourself". Public surface: window.MePerson.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useMemo, useEffect, useRef } = React;

type Learning = import('./series-lib').Mine;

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
const Face = ({ photo, name, size, colour }: { photo?: string; name?: string; size: number; colour?: string }) => h(window.MeIdentity.Pic, { photo, name, size, colour });
const toneOf = (category?: string) => (window.ConnectChrome ? window.ConnectChrome.groupHex(category) : '') || undefined;
const byName = (a: { name?: string }, b: { name?: string }) => String(a.name).localeCompare(String(b.name));

const WAITING = 3;      // chats, followers and notices shown at once, each
const SOON = 6;         // events on the row under "Coming up"
const FACES = 12;       // people on the row before "Everyone"
const FOUND = 4;        // what a choice under "I'm looking for" brings up
const NEARBY = 8;

// ── what you're looking for ───────────────────────────────────────
// The categories (data.tsx) each reason stands for. The ids are kept in person_details.looking_for: never rename one.
// `room` is the heading it stands under when somebody chooses.
type Room = 'belong' | 'grow' | 'express' | 'rest' | 'build';
const ROOMS: Room[] = ['belong', 'grow', 'express', 'rest', 'build'];
const REASONS: { id: string; room: Room; cats: string[] }[] = [
  { id: 'friends', room: 'belong', cats: ['social-gatherings'] },
  { id: 'community', room: 'belong', cats: ['churches-ministries', 'community-upliftment', 'social-gatherings'] },
  { id: 'family', room: 'belong', cats: ['marriage-family', 'kids'] },
  { id: 'youth', room: 'belong', cats: ['youth-students'] },
  { id: 'men', room: 'belong', cats: ['mens-community'] },
  { id: 'women', room: 'belong', cats: ['womens-community'] },
  { id: 'faith', room: 'grow', cats: ['church-services', 'churches-ministries', 'conferences-summits'] },
  { id: 'learn', room: 'grow', cats: ['education-equipping', 'education-training', 'conferences-summits'] },
  { id: 'express', room: 'express', cats: ['worship-prayer'] },
  { id: 'arts', room: 'express', cats: ['arts-culture', 'arts-creative'] },
  { id: 'serve', room: 'express', cats: ['outreach-missions', 'community-upliftment'] },
  { id: 'quiet', room: 'rest', cats: ['retreat-healing', 'safe-spaces'] },
  { id: 'unwind', room: 'rest', cats: ['hospitality-cafes'] },
  { id: 'sport', room: 'rest', cats: ['sport-recreation', 'recreation-sport'] },
  { id: 'support', room: 'rest', cats: ['care-recovery', 'health-wellness', 'clinic', 'rehab-development'] },
  { id: 'business', room: 'build', cats: ['christian-businesses', 'retail-shopping'] },
  { id: 'markets', room: 'build', cats: ['markets-expos'] },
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

const chosenOf = (app: App) => app.myDetails.lookingFor.filter((id) => REASONS.some((r) => r.id === id));
function LookingFor({ app, mine, onChoose }: { app: App; mine: EventRow[]; onChoose: () => void }) {
  const T = W();
  const near: number = window.MapV2Nearby.useRadiusKm();
  const chosen = chosenOf(app);
  const found = useMemo(() => matches({ events: app.events || [], places: app.places || [], chosen, skip: new Set(mine.map((e) => e.id)), now: Date.now(), here: whereYouAre(), near }), [app.events, app.places, chosen.join(), mine, near]);   // eslint-disable-line react-hooks/exhaustive-deps
  return h(window.MeIdentity.Part, { title: T.looksFor, why: T.looksForWhy },
    h('div', { className: 'me-chips', role: 'group', 'aria-label': T.looksFor, 'data-me': 'looking-for' },
      REASONS.filter((r) => chosen.indexOf(r.id) !== -1).map((r) => h('span', { key: r.id, 'data-reason': r.id }, T.reasons[r.id as keyof typeof T.reasons])),
      h('button', { type: 'button', 'data-add': '', 'aria-haspopup': 'dialog', onClick: onChoose }, T.choose)),
    chosen.length ? h('div', { className: 'me-found', 'data-me': 'found' },
      found.length ? found.map((f) => h(Pictured, { key: f.page + f.id, item: f, onClick: () => app.go(f.page, { id: f.id }) })) : h('p', null, T.nothingFound)) : null);
}
/** Every reason, under its room. Each press is kept at once. */
function Looking({ app, onDone }: { app: App; onDone: () => void }) {
  const T = W();
  const [busy, setBusy] = useState(false);
  const chosen = chosenOf(app);
  const flip = async (id: string) => {
    setBusy(true);
    const ok = await app.saveMyDetails({ lookingFor: chosen.indexOf(id) === -1 ? chosen.concat(id) : chosen.filter((x) => x !== id) });
    if (!ok) app.toast(T.notSaved, 'red');
    setBusy(false);
  };
  return h('div', { className: 'me-looking' },
    ROOMS.map((room) => h('section', { key: room, className: 'me-part', 'data-tight': '' }, h('div', { className: 'me-part-head' }, h('h2', null, T.rooms[room])),
      h('div', { className: 'me-chips', role: 'group', 'aria-label': T.rooms[room] }, REASONS.filter((r) => r.room === room).map((r) =>
        h('button', { key: r.id, type: 'button', 'data-reason': r.id, 'aria-pressed': chosen.indexOf(r.id) !== -1, disabled: busy, onClick: () => flip(r.id) }, T.reasons[r.id as keyof typeof T.reasons]))))),
    h('button', { type: 'button', className: 'me-spot-do', 'data-lead': '', onClick: onDone }, T.chosen));
}
function Pictured({ item, onClick }: { item: Found; onClick: () => void }) {
  const photo = window.UI.safeUrl(item.photo);
  const colour = window.ConnectChrome ? window.ConnectChrome.groupHex(item.category) : '';
  return h('button', { type: 'button', className: 'me-row', 'data-found': item.page, onClick },
    h('span', { className: 'me-row-pic', 'aria-hidden': 'true', style: colour ? { '--who': colour } as React.CSSProperties : undefined },
      photo ? h('img', { src: photo, alt: '', loading: 'lazy' }) : h(Glyph, { name: item.page === 'event' ? 'CalendarDays' : 'MapPin', size: 20 })),
    h('span', null, h('b', null, item.title), item.sub ? h('small', null, item.sub) : null));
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
function Line({ photo, name, colour, title, sub, onClick, hook, children }: { photo?: string; name?: string; colour?: string; title: string; sub?: string; onClick?: () => void; hook?: Record<string, string>; children?: React.ReactNode }) {
  const inside = [h(Face, { key: 'f', photo, colour, name: name || title, size: 48 }), h('span', { key: 'w' }, h('b', null, title), sub ? h('small', null, sub) : null)];
  return h('div', Object.assign({ className: 'me-line' }, hook), onClick ? h('button', { type: 'button', className: 'me-line-open', onClick }, inside) : h('div', { className: 'me-line-open' }, inside), children);
}
const FollowBack = ({ app, person }: { app: App; person: Someone }) => h(Line, { photo: person.profilePhoto, title: W().followsYou(person.name), name: person.name, sub: W().followsYouWhy, hook: { 'data-follower': person.id }, onClick: person.handle ? () => openPerson(app, person) : undefined },
  h('button', { type: 'button', className: 'me-tag', onClick: () => app.toggleFollow(person.id, person.name) }, W().followBack));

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
      h('button', { type: 'button', className: 'me-line-open', onClick: () => openNotice(app, n) }, h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'Bell', size: 20 })), h('span', null, h('b', null, n.title), n.body ? h('small', null, n.body) : null)))),
    chats.length + followers.length + notices.length ? null : h('p', { 'data-waiting': 'none' }, T.caughtUp));
}

function ComingUp({ app, mine, onCalendar }: { app: App; mine: EventRow[]; onCalendar: () => void }) {
  const T = W();
  const next: EventRow[] = window.CCPortal.splitEvents(mine, Date.now()).upcoming.slice(0, SOON);
  return h(window.MeIdentity.Part, { title: T.comingUp, act: T.calendar, onAct: onCalendar },
    next.length ? h(window.MeIdentity.Dates, { events: next, onOpen: (id) => app.go('event', { id }) }) : h('p', null, T.nothingComing));
}

function YourPeople({ app, onAll }: { app: App; onAll: () => void }) {
  const T = W();
  const followed = (app.contributors || []).filter((c) => !!c.name && app.followedOrgs.has(c.id)).sort(byName);
  const people = (app.citizenFriends || []).map((p) => ({ id: p.id, name: p.name, photo: p.profilePhoto, role: T.friend, tone: undefined as string | undefined, open: () => openPerson(app, p) }))
    .concat(followed.map((c) => ({ id: c.id, name: c.name || '', photo: c.profilePhoto || '', role: T.youFollow, tone: toneOf(c.category), open: () => app.go('profile', { id: c.id }) }))).slice(0, FACES);
  return h(window.MeIdentity.Part, { title: T.people, act: T.messages, onAct: () => app.go('messages') },
    people.length ? null : h('p', null, T.noPeople),
    h('ul', { className: 'me-people me-hs', 'data-hscroll': people.length > 1 ? '' : undefined, 'data-me': 'people' }, people.map((p) => h('li', { key: p.id }, h('button', { type: 'button', 'data-person': p.id, onClick: p.open }, h(Face, { photo: p.photo, name: p.name, size: 68, colour: p.tone }), h('b', null, p.name), h('small', null, p.role)))),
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

/** What the person says about themself, right under who they are here as (founder, 2026-12-26): a line, their links, and Change. */
function AboutMe({ app, onEdit }: { app: App; onEdit: () => void }) {
  const T = W();
  const meta = app.myProfileMeta || {};
  const video = window.UI.safeUrl(meta.profileVideoUrl);
  return h(window.MeIdentity.About, { title: T.aboutMe, words: app.user && app.user.bio, act: T.change, onAct: onEdit },
    h(Links, { of: app.myDetails }),
    video ? h('video', { className: 'me-video', 'data-me': 'intro-video-view', 'aria-label': T.intro, src: video, controls: true, playsInline: true, preload: 'metadata' }) : null);
}

function CanHelp({ app, onOpen }: { app: App; onOpen: () => void }) {
  const T = W();
  const { list, state } = window.CCServices.useMine(app);
  if (state !== 'ready') return null;
  const live = list.filter((s) => s.status !== 'paused');
  return h(window.MeIdentity.Part, { title: T.canHelp, why: list.length && !live.length ? T.canHelpOff : T.canHelpWhy },
    h('div', { className: 'me-chips', 'data-me': 'can-help' },
      list.map((s) => h('button', { key: s.id, type: 'button', 'data-off': s.status === 'paused' ? '' : undefined, onClick: onOpen }, s.headline)),
      h('button', { type: 'button', 'data-add': '', 'aria-haspopup': 'dialog', onClick: onOpen }, T.add)));
}

type Space = 'Calendar' | 'People' | 'Saved' | 'Settings' | 'Services' | 'Looking' | 'Suggest';
/** `listing`: the one way to an organisation of their own (connect-me.tsx, ListingDoor). `mine`: their own plans (plansOf). */
function Person({ app, mine, listing, onSpace }: { app: App; mine: EventRow[]; listing: React.ReactNode; onSpace: (s: Space) => void }) {
  const T = W();
  const { Row, Part } = window.MeIdentity;
  const to = (s: Space) => () => onSpace(s);
  const busy = window.CCSeries.useMine(app.realUser ? app.realUser.id : '');      // what they are learning, hearing, and kept for later
  const quiet = h(window.QuietCorner.Corner, { onSettings: to('Settings'), onSaved: to('Saved'), onSuggest: to('Suggest') },
    app.isAdmin ? h(Row, { icon: 'ShieldCheck', title: T.admin, sub: T.adminWhy, onClick: () => app.go('admin'), hook: { 'data-door': 'admin' } }) : null,
    listing);
  if (!app.authed) {
    return h('div', { className: 'me-person', 'data-guest': '' }, h('div', null,
      h(Part, { title: T.guest, why: T.guestWhy }, h('button', { type: 'button', className: 'me-spot-do', 'data-lead': '', onClick: () => app.showSignIn() }, T.signInDo)),
      h(YourPeople, { app, onAll: to('People') }), quiet));
  }
  return h('div', { className: 'me-person' },
    h('div', null, h(Waiting, { app }), h(window.CCSeries.Spot<Learning>, { name: 'SeriesGoing', when: busy.going.length + busy.kept.length > 0, props: busy }), h(ComingUp, { app, mine, onCalendar: to('Calendar') }), h(YourPeople, { app, onAll: to('People') })),
    h('div', null, h(CanHelp, { app, onOpen: to('Services') }), app.myDetails.ready ? h(LookingFor, { app, mine, onChoose: to('Looking') }) : null, quiet));
}

// ── the sheets over it ───────────────────────────────────────────

/**
 * A sheet over the page: its name, one way back, and a scroller of its own. A press beside it, Escape and the phone's Back all close it.
 * `small`: a quieter head, for one thing. `tone`: the colour of whoever it is about. `held`: whoever drew it already answers the phone's Back. `inner`: it stands on another sheet, so its button says Back.
 */
function Panel({ title, why, inner, small, tone, onBack, screen, held, children }: { title: string; why?: string; inner?: boolean; small?: boolean; tone?: string; onBack: () => void; screen?: string; held?: boolean; children?: React.ReactNode }) {
  window.useBackGuard(!held, onBack);
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onBack);
  close.current = onBack;
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (box.current) box.current.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && !e.defaultPrevented) close.current(); };
    document.addEventListener('keydown', onKey);
    // the page behind can take focus again a moment after the sheet is gone
    return () => { document.removeEventListener('keydown', onKey); window.setTimeout(() => { if (from && from.isConnected && document.activeElement === document.body) from.focus({ preventScroll: true }); }, 0); };
  }, []);
  const T = W();
  return h('div', { className: 'me-sheet', 'data-hscroll': '', 'data-inner': inner ? '' : undefined, 'data-small': small ? '' : undefined, style: tone ? { '--who': tone } as React.CSSProperties : undefined },
    h('div', { className: 'me-sheet-dim', 'aria-hidden': 'true', onClick: onBack }),
    h('div', { ref: box, className: 'me-sheet-box', role: 'dialog', 'aria-modal': true, 'aria-label': title, tabIndex: -1 },
      h('header', null, h('div', null, h('h1', null, title), why ? h('p', null, why) : null),
        h('button', { type: 'button', className: 'me-round', 'data-me': 'back', 'aria-label': inner ? T.back : T.close, onClick: onBack }, h(Glyph, { name: inner ? 'ChevronLeft' : 'X', size: 20 }))),
      h('div', { className: 'me-sheet-scroll', 'data-screen': screen }, children)));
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
  const org = (c: Contributor, on: boolean) => h(Line, { key: c.id, photo: c.profilePhoto, colour: toneOf(c.category), title: c.name || '', sub: c.location, onClick: () => app.go('profile', { id: c.id }) },
    h('button', { type: 'button', className: 'me-tag', 'aria-pressed': on, onClick: () => app.toggleFollow(c.id, c.name || '') }, on ? T.following : T.follow));
  const block = (id: string, title: string, rows: React.ReactNode[], empty: string) => h('div', { 'data-people': id }, h(window.MeIdentity.Part, { title }, rows.length ? rows : h('p', null, empty)));
  return h('div', { className: 'me-everyone' },
    (app.newFollowers || []).length ? block('new', T.newFollowers, app.newFollowers.map((p) => h(FollowBack, { key: p.id, app, person: p })), '') : null,
    block('friends', T.friends, (app.citizenFriends || []).map((p) => h(Line, { key: p.id, photo: p.profilePhoto, title: p.name, sub: p.handle ? '@' + p.handle : '', onClick: p.handle ? () => openPerson(app, p) : undefined },
      h('button', { type: 'button', className: 'me-tag', onClick: () => app.startConversationWith(p.name, p.profilePhoto, false, p.id) }, T.message))), T.noFriends),
    block('following', T.youFollowThem, following.map((c) => org(c, true)), T.noFollowing),
    block('nearby', T.nearby, nearby.map((c) => org(c, false)), here ? T.nobodyWithin(nearKm) : T.nobodyNearby));
}

function Saved({ app }: { app: App }) {
  const T = W();
  const list = (app.places || []).filter((p) => app.savedPlaces.has(p.id)).map((p) => ({ id: p.id, name: p.name || '', kind: 'place', page: 'place', sub: p.address, category: p.category, photo: p.coverPhoto || '' }))
    .concat((app.contributors || []).filter((c) => app.savedContributors.has(c.id)).map((c) => ({ id: c.id, name: c.name || '', kind: 'contributor', page: 'profile', sub: c.location, category: c.category, photo: c.profilePhoto || '' }))).sort(byName);
  if (!list.length) return h('p', { 'data-saved': 'empty' }, T.nothingSaved);
  return h('div', { className: 'me-list' }, list.map((p) => h('div', { key: p.kind + p.id, className: 'me-line', 'data-saved': 'row' },
    h('button', { type: 'button', className: 'me-line-open', 'data-saved': 'open', onClick: () => app.go(p.page, { id: p.id }) },
      h('span', { className: 'me-row-pic', 'aria-hidden': 'true', style: { '--who': window.ConnectChrome ? window.ConnectChrome.groupHex(p.category) : undefined } as React.CSSProperties }, window.UI.safeUrl(p.photo) ? h('img', { src: window.UI.safeUrl(p.photo), alt: '', loading: 'lazy' }) : h(Glyph, { name: p.kind === 'place' ? 'MapPin' : 'User', size: 20 })),
      h('span', null, h('b', { 'data-saved': 'name' }, p.name), p.sub ? h('small', null, p.sub) : null)),
    h('button', { type: 'button', className: 'me-x', 'data-saved': 'remove', 'aria-label': T.unsave(p.name), onClick: () => app.toggleSave(p.kind, p.id, p.name) }, h(Glyph, { name: 'X', size: 18 })))));
}

export const MePerson = { REASONS, matches, linksOf, Links, AboutMe, Person, Panel, People, Saved, Looking, Line };
window.MePerson = MePerson;
