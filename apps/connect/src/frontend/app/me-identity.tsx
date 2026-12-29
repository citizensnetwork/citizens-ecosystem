// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — who you are here as, and the box you share from (Me; founder, 2026-12-26)
//  ------------------------------------------------------------------
//  A person stays a person. Whatever organisation they run or help, Me opens as themself, and one press makes it that organisation's
//  corner instead: another face, another colour, another way to share. What is shared goes out as whoever is chosen, and says so on
//  the button.
//
//    identitiesOf(app)   the person first, then what they own, then what they help with. Only real seats (team_memberships, store.tsx)
//    kindsOf(who, has)   what this one may share. The database decides again: a Moment is its owner's, a post and an update an editor's too
//    Switch              "You're here as", drawn only when there is somebody else to be
//    ShareBox            one line that opens; the kind decides where it goes. The one box for sharing: Me has it, and the portal's Social
//                        section (founder, 2026-12-29). A post takes several photos, its own date and can be a Moment too; a Moment can be
//                        about one place or event, whose pin then wears the ring
//    NoteSheet           what is up now, opened: where it shows, and what can still be done with it
//    Hero                the picture, the plate and the name of an organisation (the person's own is in connect-me.tsx: theirs can be changed)
//    HeroTools           what stands on either picture: the settings (the crown is the shell's, over every screen: shell.tsx, PhoneChrome)
//    About               a few words about whoever is chosen, right under the switch: the same block for a person and an organisation
//    Organisation        what an organisation, or the team of one, finds under the box, in the order a person's own page has it
//                        (founder, 2026-12-26). Everything else is in its portal
//
//  Two rules keep the voices apart:
//    1. A draft belongs to one identity. It crosses to the person only when they press "or post as yourself".
//    2. Nothing is sent as an organisation until the store acts for that same one (app.activeContributorId), so a slow change of
//       organisation can never publish under the wrong name.
//
//  The look is the founder's drawing of 26 December 2026, measure for measure.
//  Words: MapV2Strings.me. Styles: assets/connect-shell.css, "Me: who you are here as". Public surface: window.MeIdentity.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useRef, useCallback } = React;

type Role = 'me' | 'owner' | 'editor' | 'viewer';
type Kind = 'note' | 'gather' | 'place' | 'moment' | 'post' | 'update' | 'event';
interface Identity { id: string; role: Role; name: string; short: string; photo: string; cover: string; colour: string; bio: string; slug: string; kind: string; area: string; verified: boolean }
interface Listing { id: string; name?: string; profilePhoto?: string; coverPhoto?: string; category?: string; bio?: string; slug?: string; kind?: string; location?: string; noFixedLocation?: boolean; verified?: boolean }
interface Seat { id: string; role: Role; contributor: Listing }
interface EventRow { id: string; title?: string; startsAt?: string; date?: string; status?: string; location?: string; coverPhoto?: string }
interface PlaceRow { id: string; name?: string; address?: string; status?: string; organizerId?: string | null; lat?: number | null; lng?: number | null; category?: string }
interface Note { id: string; body: string; created_at: string; image_url?: string; news_post_id?: string | null }
interface Member { id: string; role: string; status: string; member: MemberName | MemberName[] | null }
interface PopUp { id: string; endsAt: string; hidden: boolean; asked: boolean }
interface MemberName { full_name?: string; avatar_url?: string }
/** What this page asks of the app's store (store.tsx). */
interface App {
  user: { name?: string; profilePhoto?: string } | null;
  realUser: { id: string } | null;
  ownListings: Listing[];
  teamListings: Seat[];
  activeContributor: Listing | null;
  activeContributorId: string;
  listingRole: Role | null;
  isContributor: boolean;
  assistMode: boolean;
  ownEvents: EventRow[];
  ownPlaces?: PlaceRow[];
  places: PlaceRow[];
  volunteerApps: { status: string }[];
  toast: (words: string, tone?: string) => void;
  go: (page: string, params?: Record<string, string>) => void;
  openCreate: (kind: string, record?: Listing | null, preset?: { asMe?: boolean; words?: string; view?: string; letsStarter?: string }) => void;
  noteUpdate: (eventId: string, words: string) => void;
  myDetails: { ready: boolean };
  myProfileMeta?: { handle?: string } | null;
  newsPosts?: { contributorId?: string; body?: string }[];
  shareLink: (to: { page: string; params: Record<string, string> }) => void;
  leaveTeam: (id: string) => Promise<boolean>;
  createNewsPost: (form: { title: string; body: string; image?: string; date?: string; photos?: { file: File; alt: string }[]; asMoment?: boolean; aboutPlaceId?: string | null; aboutEventId?: string | null }, done: (ok: boolean) => void) => void;
}
/** What somebody has begun to share: kept while the app is open, one for each identity. */
interface Draft { kind: Kind | ''; text: string; title: string; photos: Shot[]; place: PlaceRow | null; event: string; gather: string; day: string; also: boolean; about: string }
interface Shot { file: File; alt: string }

const ME = 'me';
const EMPTY: Draft = { kind: '', text: '', title: '', photos: [], place: null, event: '', gather: '', day: '', also: false, about: '' };
const TITLE_MAX = 200;      // news_posts.title
const POST_MAX = 5000;      // news_posts.body
const POST_PHOTOS = 10;     // news_post_media, for one post
const LEFT_FROM = 40;       // the count of characters left appears near the end only
const FOUND = 3;            // places offered at a time
const SOON = 6;             // events on the row under "What's next"
const SHORT = 13;           // letters of a name that fit under a face, three across on a phone
const PHOTOS = 'image/jpeg,image/png,image/webp';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const T = () => window.MapV2Strings.me;
const Glyph = ({ name, size }: { name: string; size: number }) => h(window.Icon, { name, size });
const colourOf = (category?: string) => (window.ConnectChrome && window.ConnectChrome.groupHex(category)) || 'var(--grp-business)';

// ── who ───────────────────────────────────────────────────────────

const JOINS = /\s+(?:of|the|and|for|in|at|&|\+)$/i;
/** As much of a name as fits under its face, in whole words. */
function shortName(name: string): string {
  const words = name.trim().split(/\s+/);
  let out = words[0] || '';
  for (let i = 1; i < words.length && (out + ' ' + words[i]).length <= SHORT; i++) out += ' ' + words[i];
  while (out !== name && JOINS.test(out)) out = out.replace(JOINS, '');
  return out;
}

function asIdentity(c: Listing, role: Role): Identity {
  const name = c.name || window.MapV2Strings.door.mine;
  const area = c.noFixedLocation || !window.ContributorProfile ? '' : window.ContributorProfile.areaOf(c.location) || '';
  return { id: c.id, role, name, short: shortName(name), photo: c.profilePhoto || '', cover: c.coverPhoto || '', colour: colourOf(c.category), bio: c.bio || '', slug: c.slug || '', kind: c.kind || '', area, verified: !!c.verified };
}

function identitiesOf(app: App): Identity[] {
  const name = (app.user && app.user.name) || window.WORLD.term('user', 'One');
  const me: Identity = { id: ME, role: 'me', name, short: name.trim().split(/\s+/)[0], photo: (app.user && app.user.profilePhoto) || '', cover: '', colour: 'var(--me-self)', bio: '', slug: '', kind: '', area: '', verified: false };
  const own: Listing[] = app.ownListings || [];
  const team: Seat[] = app.teamListings || [];
  const list = [me].concat(own.map((o) => asIdentity(o, 'owner')), team.map((t) => asIdentity(Object.assign({}, t.contributor, { id: t.id }), t.role)));
  // an admin helping somebody (assist mode), or an organisation whose seat has not been read yet: it is on screen, so it can be chosen
  if (list.length === 1 && (app.isContributor || app.listingRole)) {
    const kept: Listing | null = app.activeContributor;
    list.push(asIdentity(kept && kept.id === app.activeContributorId ? kept : { id: app.activeContributorId }, app.listingRole || 'owner'));
  }
  // two organisations that shorten to the same words keep their whole names
  list.forEach((x) => { if (x.role !== 'me' && list.some((y) => y !== x && y.short === x.short)) x.short = x.name; });
  return list;
}

/** The ways this identity may share. `events`: it has an event an update could be about. */
function kindsOf(who: { role: Role }, has: { events: boolean }): Kind[] {
  if (who.role === 'me') return ['note', 'gather', 'event', 'place'];
  if (who.role === 'viewer') return [];
  const both: Kind[] = has.events ? ['post', 'update', 'event'] : ['post', 'event'];
  return who.role === 'owner' ? (['moment'] as Kind[]).concat(both) : both;
}

function Face({ who, size }: { who: Identity; size: number }) {
  const photo = window.UI.safeUrl(who.photo);
  return h('span', { className: 'me-face', 'data-org': who.role === 'me' ? undefined : '', style: { '--who': who.colour, '--face': size + 'px' } as React.CSSProperties, 'aria-hidden': 'true' },
    photo ? h('img', { src: photo, alt: '' }) : initials(who.name));
}
const TONES = ['var(--grp-worship)', 'var(--grp-learn)', 'var(--grp-culture)', 'var(--grp-serve)', 'var(--grp-business)', 'var(--grp-audiences)'];
/** Somebody's picture, or their letters on a colour that is always theirs. */
function Pic({ photo, name, size, colour }: { photo?: string; name?: string; size: number; colour?: string }) {
  const src = window.UI.safeUrl(photo);
  const words = name || '';
  let n = 0;
  for (let i = 0; i < words.length; i++) n = (n * 31 + words.charCodeAt(i)) % 9973;
  return h('span', { className: 'me-face', style: { '--who': colour || TONES[n % TONES.length], '--face': size + 'px' } as React.CSSProperties, 'aria-hidden': 'true' }, src ? h('img', { src, alt: '', loading: 'lazy' }) : initials(words));
}
function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || 'C')[0] + (parts[1] ? parts[1][0] : '')).toUpperCase();
}

function Switch({ list, who, me, onPick }: { list: Identity[]; who: Identity; me: Identity; onPick: (id: string) => void }) {
  if (list.length < 2) return null;
  const W = T();
  return h('section', { className: 'me-as', 'aria-label': W.as, 'data-count': Math.min(list.length, 3), style: { '--who': who.colour } as React.CSSProperties },
    h('h2', null, W.as),
    h('div', { className: 'me-as-list', role: 'group', 'aria-label': W.as }, list.map((x) => h('button', {
      key: x.id, type: 'button', 'data-as': x.id, 'aria-pressed': x.id === who.id, title: x.name, onClick: () => onPick(x.id),
    },
    h('span', { className: 'me-as-face' }, h(Face, { who: x, size: 60 }), x.id === who.id ? h('i', { 'aria-hidden': 'true' }, h(Glyph, { name: 'Check', size: 12 })) : null),
    h('span', null, h('b', null, x.short), h('small', null, W.role[x.role]))))),
    h('p', { 'aria-live': 'polite' }, who.role === 'me' ? W.promiseMe : who.role === 'owner' ? W.promiseOwner(who.name) : W.promiseTeam(who.name)));
}

// ── sharing ───────────────────────────────────────────────────────

/** A picture that is chosen but not sent, as something an <img> can show. */
function useThumb(photo: File | null): string {
  const [thumb, setThumb] = useState('');
  useEffect(() => {
    if (!photo || !URL.createObjectURL) { setThumb(''); return undefined; }
    const url = URL.createObjectURL(photo);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);
  return thumb;
}

interface Pin { key: string; icon: string }
/** Where an organisation stands on the map: a place of its own, else where it is out today. A Moment rings every one of them. */
function usePin(app: App, who: Identity): Pin | null {
  const out: { id: string } | null = window.PopUps ? window.PopUps.useRunning(who.role === 'me' ? '' : who.id) : null;
  if (who.role === 'me') return null;
  const place = (app.places || []).find((p) => p.organizerId === who.id && Number.isFinite(p.lat) && Number.isFinite(p.lng) && (p.status || 'published') === 'published');
  if (!place) return out ? { key: 'contributor:' + who.id, icon: 'Store' } : null;
  return pinOf('place', place);
}
function pinOf(type: 'place' | 'event', item: { id: string }): Pin {
  const as = Object.assign({}, item, { type });
  const tile = window.MapV2Explore && window.MapV2Explore.tileFor(as);
  const cat = window.DATA.getItemCategory(as);
  return { key: type + ':' + item.id, icon: (tile && tile.icon) || (cat && cat.icon) || 'MapPin' };
}

interface Topic { key: string; type: 'place' | 'event'; id: string; name: string; item: { id: string } }
/** What a Moment of an organisation can be about: its places, and its events still to come. The ring goes round that one. */
function topicsOf(places: PlaceRow[], ahead: EventRow[]): Topic[] {
  return places.filter((p) => (p.status || 'published') === 'published').map((p): Topic => ({ key: 'place:' + p.id, type: 'place', id: p.id, name: p.name || '', item: p }))
    .concat(ahead.map((e): Topic => ({ key: 'event:' + e.id, type: 'event', id: e.id, name: e.title || '', item: e }))).filter((t) => t.name);
}

/** One photo of a post: what it is, what is in it, and a way to leave it out. */
function PostPhoto({ shot, n, onAlt, onOff }: { shot: Shot; n: number; onAlt: (alt: string) => void; onOff: () => void }) {
  const W = T();
  const thumb = useThumb(shot.file);
  return h('li', null, thumb ? h('img', { src: thumb, alt: '', draggable: false }) : h('i'),
    h('input', { type: 'text', className: 'me-share-field', 'data-gap': 'alt', 'aria-label': W.photoAltOf(n), placeholder: W.photoAlt, maxLength: window.EventUpdates.ALT_MAX, value: shot.alt, onChange: (e: React.ChangeEvent<HTMLInputElement>) => onAlt(e.target.value) }),
    h('button', { type: 'button', className: 'me-share-photo-do', 'aria-label': W.photoOffOf(n), onClick: onOff }, h(Glyph, { name: 'X', size: 20 })));
}

/** The organisation's own pin wearing the ring, on plain ground: no made-up streets (founder, 2026-12-27). */
function OnMap({ who, pin, name }: { who: Identity; pin: Pin; name?: string }) {
  return h('span', { className: 'me-onmap', 'aria-hidden': 'true' },
    h('span', null, h('span', { className: 'me-onmap-pin' }, h(Glyph, { name: pin.icon, size: 19 })), h('b', null, name || who.short)));
}

const Said = ({ words }: { words: string }) => (words.trim() ? h('small', null, words.trim()) : h('i'));

/** Which place this is about, looked for inside the example: typed, then pressed. Only places people can open are offered. */
function PlacePart({ places, picked, words, onPick }: { places: PlaceRow[]; picked: PlaceRow | null; words: string; onPick: (p: PlaceRow | null) => void }) {
  const W = T();
  const [q, setQ] = useState('');
  if (picked) {
    return h('div', { className: 'me-example-line' }, h('span', { className: 'me-example-icon', 'aria-hidden': 'true' }, h(Glyph, { name: 'MapPin', size: 22 })),
      h('span', null, h('b', null, picked.name), h(Said, { words })),
      h('button', { type: 'button', className: 'me-example-off', 'aria-label': W.otherPlace, onClick: () => { setQ(''); onPick(null); } }, h(Glyph, { name: 'X', size: 18 })));
  }
  const look = q.trim().toLowerCase();
  const found = look ? places.filter((p) => ((p.name || '') + ' ' + (p.address || '')).toLowerCase().indexOf(look) !== -1).slice(0, FOUND) : [];
  return h('div', { className: 'me-share-place' },
    h('label', null, h(Glyph, { name: 'Search', size: 18 }), h('input', {
      type: 'text', enterKeyHint: 'search', value: q, autoComplete: 'off', 'aria-label': W.whichPlace, placeholder: W.placeHint,
      onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value),
      // Enter looks, it does not send: with one answer left it is that one
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); if (found.length === 1) onPick(found[0]); } },
    })),
    found.length ? h('ul', null, found.map((p) => h('li', { key: p.id }, h('button', { type: 'button', 'data-place': p.id, onClick: () => onPick(p) }, h('b', null, p.name), p.address ? h('small', null, p.address) : null))))
      : h('p', { role: 'status' }, look ? W.noPlace : W.placeHow));
}

const EXAMPLE: Partial<Record<Kind, string>> = { gather: 'Users', event: 'CalendarDays', post: 'Newspaper' };
/**
 * What the chosen kind will look like once it is out (founder, 2026-12-26). It is drawn from what is already chosen and typed;
 * what is still missing is a grey line, never a made-up example. A Moment of somebody with a pin shows the pin wearing the ring.
 */
function Example({ who, kind, words, title, icon, photo, pin, about, event }: { who: Identity; kind: Kind; words: string; title: string; icon: string; photo: string; pin: Pin | null; about?: string; event?: EventRow }) {
  const ring = kind === 'note' || kind === 'moment';
  const day = kind === 'update' && event ? window.MapV2Time.dateParts(event.startsAt || event.date || '') : null;
  const shot = photo ? h('img', { src: photo, alt: '', draggable: false }) : null;
  if (kind === 'moment' && pin) {
    return h(React.Fragment, null, h(OnMap, { who, pin, name: about }), shot,
      h('span', { className: 'me-example-line', 'data-small': '' }, h('span', { className: 'me-ringed' }, h(Face, { who, size: 26 })), h('span', null, h(Said, { words }))));
  }
  const head = ring ? who.short : title;
  return h(React.Fragment, null, shot, h('span', { className: 'me-example-line' },
    ring ? h('span', { className: 'me-ringed' }, h(Face, { who, size: 42 }))
      : day ? h('span', { className: 'me-example-day' }, h('b', null, day.day), h('small', null, day.month))
        : h('span', { className: 'me-example-icon' }, h(Glyph, { name: icon || EXAMPLE[kind] || 'CalendarDays', size: 22 })),
    h('span', null, head ? h('b', null, head) : h('i', { 'data-short': '' }), h(Said, { words }))));
}

const PULL = 72;            // px the example follows a finger, at most
const TURN = 32;            // px that make it the next one
const STILL = 10;           // px a finger may move and still be a press
/** Left or right on the example and the button under it brings the next way to share (data-hscroll there keeps the page's own swipe, back to the map, out of it). A swipe that ends on a button does not press it. */
function useSwipe(onTurn: (by: number) => void) {
  const from = useRef<number | null>(null);
  const swiped = useRef(false);
  const settle = useRef(0);
  const [dx, setDx] = useState(0);
  useEffect(() => () => window.clearTimeout(settle.current), []);
  const turn = (by: number) => {
    onTurn(by);
    setDx(by * PULL);                                       // the new one comes in from the side it was called from
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => setDx(0), 24);
  };
  const end = (e: React.PointerEvent, counts: boolean) => {
    if (from.current === null) return;
    const by = e.clientX - from.current;
    from.current = null;
    setDx(0);
    if (counts && Math.abs(by) > TURN) turn(by < 0 ? 1 : -1);
  };
  const hold = {
    onPointerDown: (e: React.PointerEvent) => {
      swiped.current = false;
      if (e.pointerType === 'mouse' && /^(INPUT|TEXTAREA)$/.test((e.target as HTMLElement).tagName)) return;      // a mouse there selects words
      from.current = e.clientX;
    },
    onPointerMove: (e: React.PointerEvent) => {
      if (from.current === null) return;
      const by = e.clientX - from.current;
      if (Math.abs(by) > STILL) swiped.current = true;
      if (swiped.current) setDx(Math.max(-PULL, Math.min(PULL, by)));
    },
    onPointerUp: (e: React.PointerEvent) => end(e, true),
    onPointerLeave: (e: React.PointerEvent) => end(e, true),
    onPointerCancel: (e: React.PointerEvent) => end(e, false),
    onClickCapture: (e: React.MouseEvent) => { if (!swiped.current) return; swiped.current = false; e.preventDefault(); e.stopPropagation(); },
    'data-moving': dx ? '' : undefined,
    style: { '--dx': dx + 'px' } as React.CSSProperties,
  };
  return { hold, turn };
}

/** What this identity has up now, on a card that looks out from under the box. A press opens it, with everything that can be done with it. */
function UpNow({ who, app, version, onUp, onSee }: { who: Identity; app: App; version: number; onUp: (id: string, notes: Note[]) => void; onSee: (n: Note) => void }) {
  const W = T();
  const sb = window.CC_SUPABASE;
  const mine = app.realUser ? app.realUser.id : '';
  const [notes, setNotes] = useState<Note[]>([]);
  const voice = who.role === 'me' ? mine : { contributorId: who.id };
  const load = useCallback(() => {
    if (!sb || !mine) return Promise.resolve();
    return window.CCMoments.listMine(sb, voice).then((rows: Note[]) => setNotes(window.CCMoments.live(rows, Date.now()))).catch(() => {});
  }, [who.id, mine]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, version]);
  useEffect(() => { onUp(who.id, notes); }, [who.id, notes]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!notes.length) return null;
  return h('section', { className: 'me-up', 'aria-label': W.upNow }, notes.map((n) => h('button', { key: n.id, type: 'button', 'data-note': n.id, 'aria-haspopup': 'dialog', 'aria-label': W.seeUp(n.body), onClick: () => onSee(n) },
    h('i', { 'aria-hidden': 'true' }), h('b', null, W.upNow), h('small', null, n.body), h(Glyph, { name: 'ChevronRight', size: 18 }))));
}
// the map keeps an organisation's page for a few minutes: what was just shared on it should be there when they look
const forgetPage = (who: Identity) => { if (who.slug && window.MapV2Sheet) window.MapV2Sheet.forgetDetail(who.slug); };

/** One note or Moment that is up, on a sheet over Me: how it looks, where it shows, and what can still be done with it. */
function NoteSheet({ app, who, note, onBack, onGone }: { app: App; who: Identity; note: Note; onBack: () => void; onGone: () => void }) {
  const W = T();
  const isMe = who.role === 'me';
  const pin = usePin(app, who);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const handle = (app.myProfileMeta && app.myProfileMeta.handle) || '';
  const page: Record<string, string> | null = !isMe ? { id: who.id } : handle ? { handle } : null;       // without an @name a person has no page to send
  const image = window.UI.safeUrl(note.image_url);
  const kept = !!note.news_post_id || (app.newsPosts || []).some((p) => p.contributorId === who.id && (p.body || '').trim() === note.body.trim());
  const keep = () => {
    if (busy) return;
    setBusy(true);
    app.createNewsPost({ title: window.CCMoments.titleOf(note.body), body: note.body, image: note.image_url || undefined }, (ok) => { setBusy(false); if (ok) forgetPage(who); });
  };
  const down = async () => {
    setBusy(true);
    try { await window.CCMoments.takeDown(window.CC_SUPABASE, note.id); } catch (e) { app.toast(W.failed, 'red'); setBusy(false); return; }
    app.toast(W.tookDown, 'gold');
    forgetPage(who);
    onGone();
  };
  const act = (id: string, icon: string, title: string, sub: string, onClick: () => void) => h('button', { type: 'button', 'data-note-do': id, disabled: busy, onClick },
    h('span', { className: 'me-note-icon', 'aria-hidden': 'true' }, h(Glyph, { name: icon, size: 20 })), h('span', null, h('b', null, title), h('small', null, sub)), h(Glyph, { name: 'ChevronRight', size: 18 }));
  return h(window.MePerson.Panel, { title: isMe ? W.yourNote : W.yourMoment, small: true, tone: who.colour, onBack },
    h('div', { className: 'me-note-card' }, pin ? h(OnMap, { who, pin }) : null, image ? h('img', { src: image, alt: '' }) : null,
      h('div', null, h('span', { className: 'me-ringed' }, h(Face, { who, size: 42 })),
        h('div', null, h('p', null, h('b', null, who.short), h('small', null, window.MapV2Time.postedAgo(note.created_at, Date.now()))), h('p', { 'data-note-words': '' }, note.body)))),
    h('div', { className: 'me-note-acts' },
      page ? act('page', 'User', W.seePage, W.seePageWhy, () => app.go('profile', isMe ? page : Object.assign({ part: 'socials' }, page))) : null,
      pin ? act('map', 'MapPin', W.seeMap, W.seeMapWhy, () => window.ExploreNear.showOnMap(app, pin.key, { page: 'profile', params: {} })) : null,
      page ? act('share', 'Share2', W.shareIt, W.shareItWhy, () => { app.shareLink({ page: 'profile', params: page }); }) : null,
      !isMe && !kept && app.activeContributorId === who.id ? act('keep', 'PenSquare', W.keepIt, W.keepItWhy, keep) : null),
    asking ? h('div', { className: 'me-note-ask', role: 'group', 'aria-label': W.takeDown }, h('p', null, W.takeDownAsk),
      h('div', null, h('button', { type: 'button', disabled: busy, onClick: () => setAsking(false) }, W.takeDownNo), h('button', { type: 'button', 'data-yes': '', disabled: busy, onClick: down }, W.takeDownYes)))
      : h('button', { type: 'button', className: 'me-note-down', 'data-note-do': 'down', disabled: busy, onClick: () => setAsking(true) }, W.takeDown));
}

const limitOf = (kind: Kind) => (kind === 'note' || kind === 'moment' ? window.CCMoments.MAX_CHARS : kind === 'place' ? window.CCPlacePosts.BODY_MAX : kind === 'update' ? window.EventUpdates.UPDATE_MAX : POST_MAX);

/**
 * One line until it is pressed or has something in it. Then the example of what goes out opens under the words, the button stands
 * right under it, and the arrows (or a swipe) change what it will be. The words stay where they are typed.
 */
function ShareBox({ app, who, up, version, drafts, setDrafts, onSelf, onUp, onSee, onSent }: { app: App; who: Identity; up: boolean; version?: number; drafts: Record<string, Draft>; setDrafts: (next: (was: Record<string, Draft>) => Record<string, Draft>) => void; onSelf?: () => void; onUp?: (id: string, notes: Note[]) => void; onSee?: (n: Note) => void; onSent?: (kind: Kind) => void }) {
  const W = T();
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const isMe = who.role === 'me';
  const pin = usePin(app, who);
  const ready = isMe || (app.activeContributorId === who.id && !app.assistMode);
  const split = window.CCPortal.splitEvents(isMe || !ready ? [] : app.ownEvents, Date.now());
  const events: EventRow[] = split.upcoming.concat(split.past);
  const kinds = kindsOf(who, { events: events.length > 0 });
  const draft = drafts[who.id] || EMPTY;
  const kind = kinds.indexOf(draft.kind as Kind) !== -1 ? draft.kind as Kind : kinds[0];
  const set = (patch: Partial<Draft>) => { setNote(''); setDrafts((was) => Object.assign({}, was, { [who.id]: Object.assign({}, was[who.id] || EMPTY, patch) })); };
  const next = (by: number) => kinds[(kinds.indexOf(kind) + by + kinds.length) % kinds.length];
  const { hold, turn } = useSwipe((by) => { if (!busy) set({ kind: next(by) }); });
  const day = draft.day || new Date().toLocaleDateString('en-CA');              // YYYY-MM-DD where they are
  const planned = kind === 'event' || kind === 'gather';                       // the form that opens next asks for the rest
  const pictured = !planned && !(kind === 'post' && who.role !== 'owner');     // a post's photos are its owner's to add (migration 219)
  const shots = pictured ? draft.photos : [];
  const photo = shots.length ? shots[0].file : null;                          // every other kind carries one: the first
  const many = kind === 'post';
  const thumb = useThumb(photo);
  const open = touched || !!(draft.text || draft.title || draft.photos.length || draft.place || draft.gather);
  // a browser that cannot size the box to its words is helped along
  useEffect(() => {
    const el = area.current;
    if (!el || !window.CSS || !window.CSS.supports || window.CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 'px';
  }, [draft.text, open]);

  const self = (className: string) => !onSelf ? null : h('button', { type: 'button', className, 'data-share': 'self', onClick: () => {
    // the words come along, unless the person had begun something of their own
    const mine = drafts[ME] || EMPTY;
    if (draft.text.trim() && !mine.text.trim()) setDrafts((was) => Object.assign({}, was, { [ME]: Object.assign({}, EMPTY, { text: draft.text, photos: draft.photos.slice(0, 1) }), [who.id]: EMPTY }));
    onSelf();
  } }, W.asSelf);

  if (!isMe && app.assistMode) return null;      // an admin helping somebody does not speak for them
  if (!kinds.length) return h('section', { className: 'me-share', 'aria-label': W.share }, h('p', null, W.looking(who.name)), self('me-link me-share-self'));

  const long = kind === 'note' || kind === 'moment' ? window.CCMoments.size(draft.text) : draft.text.length;
  const left = limitOf(kind) - long;
  const described = kind === 'post' || kind === 'place' || kind === 'update';          // a note has no place for a photo's words
  const event = events.find((e) => e.id === draft.event) || events[0];
  const places: PlaceRow[] = (app.places || []).filter((p) => UUID.test(p.id) && p.name && (p.status || 'published') === 'published');
  // a Moment is its owner's, so is a post that is a Moment too
  const also = kind === 'post' && who.role === 'owner' && draft.also;
  const topics = kind === 'moment' || also ? topicsOf(app.ownPlaces || [], split.upcoming) : [];
  const topic = topics.find((t) => t.key === draft.about) || null;
  const starters = window.LETS.STARTERS;
  const starter = starters.find((s) => s.id === draft.gather);
  // what is still to be filled in, in the order it stands: pressing the button goes to the first of them
  const gaps = [
    [!planned && (!draft.text.trim() || left < 0), 'textarea'], [kind === 'post' && !draft.title.trim(), "[data-gap='title']"], [kind === 'gather' && !starter, '[data-starter]'],
    [described && (many ? shots : shots.slice(0, 1)).some((x) => !x.alt.trim()), "[data-gap='alt']"], [kind === 'place' && !draft.place, '.me-share-place input'],
  ].filter((g) => g[0]).map((g) => String(g[1]));
  const full = !gaps.length;

  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from<File>(e.target.files || []).slice(0, many ? POST_PHOTOS - draft.photos.length : 1);
    e.target.value = '';
    if (!picked.length) return;
    setPicking(true);                                                    // nothing goes out without the photo that is on its way
    const small = await Promise.all(picked.map((f) => window.CCPhoto.shrink(f)));      // a phone's photo, small enough to send, before its size is judged
    setPicking(false);
    const bad = small.map((f) => window.CCPlacePosts.photoProblem(f)).filter(Boolean)[0];
    const good = small.filter((f) => !window.CCPlacePosts.photoProblem(f)).map((f): Shot => ({ file: f, alt: '' }));
    if (good.length) set({ photos: many ? draft.photos.concat(good) : good });
    if (bad) { setTouched(true); setNote(bad); }
  };
  const finish = (words: string) => {
    if (words) app.toast(words, 'gold');
    setDrafts((was) => Object.assign({}, was, { [who.id]: Object.assign({}, EMPTY, { kind }) }));
    setTouched(false);
    setSent((n) => n + 1);
    forgetPage(who);
    if (onSent) onSent(kind);
    if (form.current) form.current.focus({ preventScroll: true });      // the button that was pressed is gone
  };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || picking || !ready) return;
    if (!full) { const at = form.current && form.current.querySelector<HTMLElement>(gaps[0]); if (at) at.focus(); return; }
    if (planned) { app.openCreate('event', null, Object.assign({ asMe: isMe, words: draft.text.trim() }, kind === 'gather' ? { letsStarter: draft.gather } : {})); return; }
    const sb = window.CC_SUPABASE;
    if (!sb || !app.realUser) { setNote(W.signIn); return; }
    setBusy(true);
    setNote('');
    try {
      if (kind === 'note' || kind === 'moment') {
        const image = photo ? await window.uploadImage(photo, { scope: 'event-cover' }) : '';
        const r = await window.CCMoments.post(sb, isMe ? app.realUser.id : { contributorId: who.id }, draft.text, image, undefined, topic || undefined);
        if (r.status === 'posted') finish(W.done[kind]);
        else setNote(r.status === 'limit' ? W.full(window.CCMoments.MAX_LIVE) : r.status === 'not_allowed' ? W.notAllowed : W.failed);
      } else if (kind === 'place' && draft.place) {
        try {
          const post = await window.CCPlacePosts.send(sb, draft.place.id, app.realUser.id, { body: draft.text, photo, alt: shots.length ? shots[0].alt : '' });
          finish(post && post.status === 'approved' ? window.CCPlacePosts.STR.posted : window.CCPlacePosts.STR.sent);
        } catch (err) { setNote(window.CCPlacePosts.reasonFor(err)); }
      } else if (kind === 'update' && event) {
        const r = await window.EventUpdates.send(event.id, { text: draft.text, photo, alt: shots.length ? shots[0].alt : '' });
        app.noteUpdate(event.id, r.words);
        finish(window.MapV2Strings.sheet.updates.posted(r.told));
      } else if (kind === 'post') {
        // the store says how it went
        const ok = await new Promise<boolean>((done) => { app.createNewsPost({ title: draft.title.trim(), body: draft.text.trim(), date: day, photos: shots.map((x) => ({ file: x.file, alt: x.alt.trim() })),
          asMoment: also, aboutPlaceId: also && topic && topic.type === 'place' ? topic.id : null, aboutEventId: also && topic && topic.type === 'event' ? topic.id : null }, done); });
        if (ok) finish('');
      }
    } catch (err) { setNote(W.failed); }
    setBusy(false);
  };

  const asks = isMe ? W.askMe(who.short) : W.askOrg(who.short);
  const rings = topic ? pinOf(topic.type, topic.item) : pin;
  const why = kind === 'moment' && rings ? W.whyPin : kind === 'post' && who.role !== 'owner' ? W.whyPostFor(who.short)
    : kind === 'place' && draft.place ? (window.CCPlacePosts.looksAfter(app, draft.place.organizerId) ? W.whyPlaceMine : W.whyPlace(draft.place.name || '')) : W.why[kind];
  const camera = pictured ? h('button', { type: 'button', className: 'me-share-photo-do', disabled: busy || picking || (many && shots.length >= POST_PHOTOS), 'aria-label': photo && !many ? W.photoOff : W.photo, title: photo && !many ? W.photoOff : W.photo,
    onClick: () => { if (photo && !many) set({ photos: [] }); else if (file.current) file.current.click(); } }, h(Glyph, { name: photo && !many ? 'X' : 'Camera', size: 20 })) : null;
  const arrow = (by: number) => h('button', { type: 'button', className: 'me-share-turn', 'data-turn': by < 0 ? 'back' : 'on', disabled: busy, 'aria-label': W.turnTo(W.kinds[next(by)]), onClick: () => turn(by) }, h(Glyph, { name: by < 0 ? 'ChevronLeft' : 'ChevronRight', size: 18 }));
  const titled = kind === 'post' ? draft.title.trim() : kind === 'update' && event ? event.title || '' : kind === 'gather' && starter ? starter.label : '';
  return h('div', { className: 'me-share-set' },
    h('form', { ref: form, noValidate: true, tabIndex: -1, className: 'me-share', 'aria-label': W.share, 'data-share-as': who.id, 'data-kind-now': kind, 'data-open': open ? '' : undefined, onSubmit: send },
      h('input', { ref: file, type: 'file', accept: PHOTOS, multiple: many, hidden: true, 'aria-label': W.photo, onChange: choose }),
      h('div', { className: 'me-share-top' }, h('span', { className: 'me-ringed', 'data-off': up ? undefined : '' }, h(Face, { who, size: 42 })),
        h('div', { className: 'me-share-words' }, open ? h('small', { 'aria-hidden': 'true' }, asks) : null,
          h('textarea', { ref: area, rows: 1, value: draft.text, 'aria-label': asks, placeholder: !open ? asks : isMe ? W.hintMe : W.hintOrg, 'aria-describedby': open ? 'me-share-why' : undefined,
            onFocus: () => setTouched(true), onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => set({ text: e.target.value }) })),
        open ? null : camera),
      open && kind === 'post' ? h('input', { type: 'text', className: 'me-share-field', 'data-gap': 'title', 'aria-label': W.title, placeholder: W.titleHint, value: draft.title, maxLength: TITLE_MAX, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ title: e.target.value }) }) : null,
      open && kind === 'gather' ? h('div', { className: 'me-share-lets me-hs', 'data-hscroll': '', role: 'group', 'aria-label': W.whichGather }, starters.map((s) => h('button', { key: s.id, type: 'button', 'data-starter': s.id, 'aria-label': s.label, 'aria-pressed': s.id === draft.gather, onClick: () => set({ gather: s.id }) }, s.label.replace(/^let['\u2019]s\s+/i, '')))) : null,
      open && kind === 'update' && event && events.length > 1 ? h('select', { className: 'me-share-field', 'aria-label': W.whichEvent, value: event.id, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ event: e.target.value }) },
        events.map((e) => h('option', { key: e.id, value: e.id }, [e.title, e.startsAt ? window.MapV2Time.dateLine(e.startsAt) : ''].filter(Boolean).join(W.comma)))) : null,
      open && photo && described && !many ? h('input', { type: 'text', className: 'me-share-field', 'data-gap': 'alt', 'aria-label': W.photoAlt, placeholder: W.photoAlt, maxLength: window.EventUpdates.ALT_MAX, value: shots[0].alt, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ photos: [{ file: photo, alt: e.target.value }] }) }) : null,
      open && many && shots.length ? h('ul', { className: 'me-share-shots', role: 'list' }, shots.map((x, i) => h(PostPhoto, { key: x.file.name + x.file.lastModified + i, shot: x, n: i + 1,
        onAlt: (alt) => set({ photos: shots.map((y, k) => (k === i ? { file: y.file, alt } : y)) }), onOff: () => set({ photos: shots.filter((_, k) => k !== i) }) }))) : null,
      open && kind === 'post' ? h('div', { className: 'me-share-extra' },
        h('label', null, h('span', null, W.day), h('input', { type: 'date', value: day, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ day: e.target.value }) })),
        who.role === 'owner' ? h('button', { type: 'button', 'aria-pressed': also ? 'true' : 'false', onClick: () => set({ also: !also, about: '' }) }, W.also) : null) : null,
      open && topics.length ? h('select', { className: 'me-share-field', 'aria-label': W.about, value: topic ? topic.key : '', onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ about: e.target.value }) },
        h('option', { value: '' }, W.aboutAll), topics.map((t) => h('option', { key: t.key, value: t.key }, W.aboutOne(t.name)))) : null,
      open ? h('div', { className: 'me-share-more' }, h('div', null, h('hr'),
        h('div', { className: 'me-share-act', 'data-hscroll': '' }, arrow(-1),
          h('div', Object.assign({ className: 'me-example', 'data-shape': kind, 'aria-hidden': kind === 'place' ? undefined : true }, hold),
            kind === 'place' ? h(React.Fragment, null, thumb ? h('img', { src: thumb, alt: '', draggable: false }) : null, h(PlacePart, { places, picked: draft.place, words: draft.text, onPick: (place) => set({ place }) }))
              : h(Example, { who, kind, words: draft.text, title: titled, icon: starter && kind === 'gather' ? starter.icon : '', photo: thumb, pin: rings, about: topic ? topic.name : '', event })),
          arrow(1),
          h('div', Object.assign({ className: 'me-share-go' }, hold),
            h('button', { type: 'submit', className: 'me-share-send', disabled: busy || picking || !ready, 'aria-disabled': full ? undefined : true }, busy ? W.sending : W.send[kind]), camera)),
        left <= LEFT_FROM && !planned ? h('p', { className: 'me-share-left', 'data-over': left < 0 ? '' : undefined, 'aria-live': 'polite' }, left < 0 ? W.over(-left) : W.left(left)) : null,
        note ? h('p', { role: 'alert', className: 'me-share-note' }, note) : null,
        h('p', { id: 'me-share-why', className: 'me-share-why', 'aria-live': 'polite' }, why))) : null,
      open && !isMe ? self('me-share-self') : null),
    (kinds.indexOf('note') !== -1 || kinds.indexOf('moment') !== -1) && onUp && onSee ? h(UpNow, { who, app, version: sent + (version || 0), onUp, onSee }) : null);
}

// ── an organisation's corner ──────────────────────────────────────

/** On either picture: the person's settings, at the right, on the same line as the shell's crown at the left. */
function HeroTools({ onSettings }: { onSettings: () => void }) {
  return h('div', { className: 'me-hero-tools' },
    h('button', { type: 'button', className: 'me-round', 'data-me': 'gear', 'aria-label': T().set.title, onClick: onSettings }, h(Glyph, { name: 'Settings', size: 20 })));
}

interface Press { press: () => void; busy: boolean }
/** `face`, `cover`: what a press on either picture does, or nothing for whoever may not. */
function Hero({ app, who, up, face, cover: wide, mayChange, onSettings }: { app: App; who: Identity; up: boolean; face: Press | null; cover: Press | null; mayChange: boolean; onSettings: () => void }) {
  const W = T();
  const cover = window.UI.safeUrl(who.cover);
  const kind = window.MapV2Strings.pin.kind[who.kind] || '';
  const what = kind && who.area ? W.ofIn(kind, who.area) : kind || who.area;
  return h('header', { className: 'me-hero', 'data-org': '', style: { '--who': who.colour } as React.CSSProperties },
    wide ? h('button', { type: 'button', className: 'cn-cover' + (wide.busy ? ' is-uploading' : ''), 'aria-label': cover ? W.face.changeCover : W.face.addCover, 'aria-busy': wide.busy ? 'true' : undefined, disabled: wide.busy, onClick: wide.press }, cover ? h('img', { src: cover, alt: '' }) : null)
      : h('div', { className: 'me-hero-pic', 'aria-hidden': 'true' }, cover ? h('img', { src: cover, alt: '' }) : null),
    h(HeroTools, { onSettings }),
    h('div', { className: 'me-hero-plate', 'data-up': up ? '' : undefined },
      face ? h('button', { type: 'button', className: 'me-hero-face' + (face.busy ? ' is-uploading' : ''), 'aria-label': up ? W.face.theirs(who.name) : mayChange ? W.face.changeLogo : W.face.seeOf(who.name), 'aria-haspopup': up || !mayChange ? 'dialog' : undefined, disabled: face.busy, onClick: face.press }, h(Face, { who, size: 104 })) : h(Face, { who, size: 104 })),
    h('h1', null, who.name),
    h('p', null, who.role === 'editor' || who.role === 'viewer' ? W.youAre[who.role] : [what, who.verified ? W.verified : ''].filter(Boolean).join(W.comma)));
}

function Row({ icon, title, sub, count, onClick, hook }: { icon: string; title: string; sub?: string; count?: number; onClick: () => void; hook?: Record<string, string> }) {
  return h('button', Object.assign({ type: 'button' as const, className: 'me-row', onClick }, hook),
    h('span', { className: 'me-row-icon', 'aria-hidden': 'true' }, h(Glyph, { name: icon, size: 20 })),
    h('span', null, h('b', null, title), sub ? h('small', null, sub) : null),
    count ? h('i', null, count) : null);
}
/** A card with one thing to do. */
function Spot({ title, text, act, lead, busy, hook, onAct }: { title: string; text?: string; act?: string; lead?: boolean; busy?: boolean; hook?: Record<string, string>; onAct?: () => void }) {
  return h('section', { className: 'me-spot' }, h('div', null, h('h3', null, title), text ? h('p', null, text) : null),
    act ? h('button', Object.assign({ type: 'button' as const, className: 'me-spot-do', 'data-lead': lead ? '' : undefined, disabled: busy, onClick: onAct }, hook), act) : null);
}
/** Events side by side, each with its day written large. */
function Dates({ events, onOpen }: { events: EventRow[]; onOpen: (id: string) => void }) {
  const M = window.MapV2Time;
  return h('div', { className: 'me-hs me-dates', 'data-hscroll': '' }, events.map((e) => {
    const at = e.startsAt || e.date || '';
    const d = M.dateParts(at);
    const time = at ? M.clockTime(at) : '';
    return h('button', { key: e.id, type: 'button', 'data-coming': e.id, onClick: () => onOpen(e.id) },
      h('span', { className: 'me-day' }, h('b', null, d ? d.day : ''), h('strong', null, d ? [d.month, M.weekdayShort(at)].filter(Boolean).join(T().comma) : '')),
      h('span', null, h('b', null, e.title), h('small', null, time && e.location ? T().eventIn(time, e.location) : time || e.location || '')));
  }));
}
function Part({ title, why, act, tight, onAct, children }: { title: string; why?: string; act?: string; tight?: boolean; onAct?: () => void; children?: React.ReactNode }) {
  return h('section', { className: 'me-part', 'data-tight': tight ? '' : undefined },
    h('div', { className: 'me-part-head' }, h('div', null, h('h2', null, title), why ? h('p', null, why) : null), act ? h('button', { type: 'button', className: 'me-link', onClick: onAct }, act) : null), children);
}

/** What is written about whoever is chosen, in their own words, right under the switch. `act`: only for whoever may change it. */
function About({ title, words, act, onAct, children }: { title: string; words?: string | null; act?: string; onAct?: () => void; children?: React.ReactNode }) {
  const said = (words || '').trim().replace(/^["\u201c]+|["\u201d]+$/g, '');
  return h('div', { className: 'me-about' }, h(Part, { title, tight: true, act, onAct },
    h('p', { 'data-me': 'bio', 'data-empty': said ? undefined : '' }, said ? T().saidOf(said) : T().noWords), children));
}
function AboutUs({ app, who }: { app: App; who: Identity }) {
  // the form opens on the organisation the store acts for, so it waits until that is this one
  const mayChange = (who.role === 'owner' || who.role === 'editor') && app.activeContributorId === who.id;
  return h(About, { title: T().aboutUs, words: who.bio, act: mayChange ? T().change : '', onAct: () => app.openCreate('contributor', app.activeContributor, { view: 'page' }) });
}

const nameOf = (m: Member): MemberName => (Array.isArray(m.member) ? m.member[0] : m.member) || {};
function Team({ who, onInvite }: { who: Identity; onInvite?: () => void }) {
  const W = T();
  const [members, setMembers] = useState<Member[]>([]);
  useEffect(() => {
    let on = true;
    setMembers([]);
    if (!who.slug) return undefined;
    window.authedFetch('/api/contributor/' + encodeURIComponent(who.slug) + '/team')
      .then((r: Response) => (r.ok ? r.json() : null))
      .then((j: { members?: Member[] } | null) => { if (on && j && Array.isArray(j.members)) setMembers(j.members); }).catch(() => {});
    return () => { on = false; };
  }, [who.slug]);
  if (!members.length) return null;
  const mine = who.role === 'owner';
  return h(Part, { title: mine ? W.team : W.whoTeam, act: onInvite ? W.invite : '', onAct: onInvite },
    h('ul', { className: 'me-people me-hs', 'data-hscroll': members.length > 2 ? '' : undefined }, members.map((m) => {
      const p = nameOf(m);
      return h('li', { key: m.id }, h(Pic, { photo: p.avatar_url, name: p.full_name, size: 68 }), h('b', null, p.full_name), h('small', null, m.status === 'pending' ? W.invited : W.seat[m.role as keyof typeof W.seat] || ''));
    })));
}

/** A way off the team, asked once more. The seat is taken away by the database (leave_team, migration 230). */
function Leave({ app, who, onSelf }: { app: App; who: Identity; onSelf: () => void }) {
  const W = T();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!asking) return h(Row, { icon: 'LogOut', title: W.leave, sub: W.leaveWhy, onClick: () => setAsking(true), hook: { 'data-door': 'leave' } });
  const leave = async () => {
    setBusy(true);
    if (await app.leaveTeam(who.id)) { app.toast(W.youLeft(who.name), 'gold'); onSelf(); return; }
    app.toast(W.notSaved, 'red');
    setBusy(false);
  };
  return h('div', { className: 'me-ask', role: 'group', 'aria-label': W.leave, 'data-ask': 'leave' }, h('b', null, W.leaveAsk(who.name)), h('p', null, W.leaveMeans),
    h('div', null, h('button', { type: 'button', className: 'me-do', disabled: busy, 'data-lead': '', onClick: leave }, W.leaveYes), h('button', { type: 'button', className: 'me-do', disabled: busy, onClick: () => setAsking(false) }, W.leaveNo)));
}

/** "Catch us here" on one card: put the spot up, or take it down. A question somebody asked about it is answered in the portal. */
function OutToday({ app, who, onOpen }: { app: App; who: Identity; onOpen: () => void }) {
  const W = T();
  const mine: { status: string; popUp: PopUp | null; reload: () => void } = window.PopUps.useMine(who.id);
  const [busy, setBusy] = useState(false);
  const P = window.CCPopUps;
  const up = mine.popUp;
  if (mine.status === 'missing' || mine.status === 'loading') return null;      // nothing is offered that could not be kept
  const packUp = async (id: string) => {
    setBusy(true);
    const r = await P.end(window.CC_SUPABASE, id);
    setBusy(false);
    app.toast(r.ok ? window.MapV2Strings.popUp.off : W.notSaved, r.ok ? 'gold' : 'red');
    mine.reload();
  };
  if (up && (up.hidden || up.asked)) return h(Spot, { title: window.MapV2Strings.popUp.stillHere, text: up.hidden ? window.MapV2Strings.popUp.hiddenWhy : window.MapV2Strings.popUp.askedWhy, act: W.outAsk, onAct: onOpen, hook: { 'data-door': 'spot' } });
  if (up) return h(Spot, { title: W.outOn(P.clock(up.endsAt)), text: W.outOnWhy, act: W.packUp, busy, onAct: () => packUp(up.id), hook: { 'data-door': 'pack-up' } });
  return h(Spot, { title: W.outToday, text: W.outWhy, act: window.MapV2Strings.popUp.putOn, lead: true, onAct: onOpen, hook: { 'data-door': 'spot' } });
}

function Organisation({ app, who, onSelf }: { app: App; who: Identity; onSelf: () => void }) {
  const W = T();
  const here = app.activeContributorId === who.id;
  const posts = window.CCPlacePosts.useWaiting(who.role === 'viewer' ? '' : who.id);
  if (!here) return null;                          // the store is still changing over: nothing of the last one may show under this name
  const isOwner = who.role === 'owner';
  const tab = (id: string) => () => app.go('dashboard', { tab: id });
  const helpers = isOwner && app.realUser ? (app.volunteerApps || []).filter((v) => v.status === 'pending').length : 0;
  const waiting = posts.waiting.length || helpers ? h(Part, { title: W.waiting(who.short) },
    helpers ? h(Row, { icon: 'HandHeart', title: W.helpers, sub: W.helpersWhy, count: helpers, onClick: tab('volunteers') }) : null,
    posts.waiting.length ? h(Row, { icon: 'MapPin', title: W.placePosts, sub: W.placePostsWhy, count: posts.waiting.length, onClick: tab('today') }) : null) : null;
  // the last thing on the page, as on a person's own: the way to the portal, and off the team
  const quiet = h('section', { className: 'quiet-corner' }, h('h2', null, window.MapV2Strings.quietCorner.title),
    h(Row, { icon: 'LayoutDashboard', title: W.portal, sub: W.portalWhy, onClick: () => app.go('dashboard'), hook: { 'data-door': 'portal' } }),
    !isOwner && app.myDetails.ready && !app.assistMode ? h(Leave, { app, who, onSelf }) : null);
  if (!isOwner) {
    return h('div', { className: 'me-person me-org', 'data-org': who.id },
      h('div', null,
        h(Spot, { title: W.canDo, text: W.can[who.role === 'viewer' ? 'viewer' : 'editor'].join(' ') }),
        waiting,
        who.role === 'editor' ? h(Team, { who }) : null),
      h('div', null, quiet));
  }
  const next: EventRow[] = window.CCPortal.splitEvents(app.ownEvents, Date.now()).upcoming.slice(0, SOON);
  return h('div', { className: 'me-person me-org', 'data-org': who.id },
    h('div', null,
      waiting,
      window.PopUps ? h(OutToday, { app, who, onOpen: tab('catch-us-here') }) : null,
      h(Part, { title: W.comingUp, act: W.newEvent, onAct: () => app.openCreate('event') },
        next.length ? h(Dates, { events: next, onOpen: (id) => app.go('event', { id }) }) : h('p', null, W.nothingNext)),
      h(Team, { who, onInvite: tab('team') })),
    h('div', null, quiet));
}

export const MeIdentity = { ME, identitiesOf, kindsOf, Switch, ShareBox, asIdentity, EMPTY, NoteSheet, Hero, HeroTools, About, AboutUs, Organisation, Row, Part, Spot, Dates, Pic };
window.MeIdentity = MeIdentity;
