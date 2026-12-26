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
//    ShareBox            one box; the kind decides where it goes. Every kind is a real way to share that existed before this page
//    Hero                the picture, the plate and the name of an organisation (the person's own is in connect-me.tsx: theirs can be changed)
//    HeroTools           what stands on either picture: the crown, back to the map (a phone has no rail), and the settings
//    About               a few words about whoever is chosen, right under the switch: the same block for a person and an organisation
//    Organisation        what an organisation, or the team of one, finds under the box, in the order a person's own page has it
//                        (founder, 2026-12-26). Everything else is in its portal
//
//  Two rules keep the voices apart:
//    1. A draft belongs to one identity. It crosses to the person only when they press "Share it as yourself instead".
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
interface PlaceRow { id: string; name?: string; address?: string; status?: string }
interface Note { id: string; body: string; created_at: string; image_url?: string }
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
  places: PlaceRow[];
  volunteerApps: { status: string }[];
  toast: (words: string, tone?: string) => void;
  go: (page: string, params?: Record<string, string>) => void;
  openCreate: (kind: string, record?: Listing | null, preset?: { asMe?: boolean; words?: string; view?: string; letsStarter?: string }) => void;
  noteUpdate: (eventId: string, words: string) => void;
  myDetails: { ready: boolean };
  leaveTeam: (id: string) => Promise<boolean>;
  createNewsPost: (form: { title: string; body: string; photos: { file: File; alt: string }[] }, done: (ok: boolean) => void) => void;
}
/** What somebody has begun to share: kept while the app is open, one for each identity. */
interface Draft { kind: Kind | ''; text: string; title: string; alt: string; photo: File | null; place: PlaceRow | null; event: string; gather: string }

const ME = 'me';
const EMPTY: Draft = { kind: '', text: '', title: '', alt: '', photo: null, place: null, event: '', gather: '' };
const TITLE_MAX = 200;      // news_posts.title
const POST_MAX = 5000;      // news_posts.body
const LEFT_FROM = 40;       // the count of characters left appears near the end only
const FOUND = 5;            // places offered at a time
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
  const name = c.name || window.MapV2Strings.portal.door.mine;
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

/** A photo to send, and its words. Nothing is uploaded before the whole thing is sent. */
function PhotoPart({ draft, set, described, busy, why, onPicking, onProblem }: { draft: Draft; set: (patch: Partial<Draft>) => void; described: boolean; busy: boolean; why: React.ReactNode; onPicking: (on: boolean) => void; onProblem: (words: string) => void }) {
  const W = T();
  const file = useRef<HTMLInputElement>(null);
  const [thumb, setThumb] = useState('');
  useEffect(() => {
    if (!draft.photo || !URL.createObjectURL) { setThumb(''); return undefined; }
    const url = URL.createObjectURL(draft.photo);
    setThumb(url);
    return () => URL.revokeObjectURL(url);
  }, [draft.photo]);
  const choose = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!picked) return;
    onPicking(true);                                    // nothing goes out without the photo that is on its way
    const f = await window.CCPhoto.shrink(picked);      // a phone's photo, small enough to send, before its size is judged
    onPicking(false);
    const bad = window.CCPlacePosts.photoProblem(f);
    onProblem(bad);
    if (!bad) set({ photo: f });
  };
  return h(React.Fragment, null,
    h('input', { ref: file, type: 'file', accept: PHOTOS, hidden: true, 'aria-label': W.photo, onChange: choose }),
    draft.photo ? h('div', { className: 'me-share-photo' },
      thumb ? h('img', { src: thumb, alt: '' }) : null,
      described ? h('label', null, h('span', null, W.photoAlt), h('input', { type: 'text', 'data-gap': 'alt', maxLength: window.EventUpdates.ALT_MAX, value: draft.alt, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ alt: e.target.value }) })) : null) : null,
    h('div', { className: 'me-share-line' }, why, h('button', { type: 'button', className: 'me-share-photo-do', disabled: busy, 'aria-label': draft.photo ? W.photoOff : W.photo, title: draft.photo ? W.photoOff : W.photo, onClick: () => { if (draft.photo) set({ photo: null, alt: '' }); else if (file.current) file.current.click(); } },
      h(Glyph, { name: draft.photo ? 'X' : 'Camera', size: 20 }))));
}

/** Which place this is about: typed, then pressed. Only places people can open are offered. */
function PlacePart({ places, picked, onPick }: { places: PlaceRow[]; picked: PlaceRow | null; onPick: (p: PlaceRow | null) => void }) {
  const W = T();
  const [q, setQ] = useState('');
  if (picked) return h('div', { className: 'me-share-picked' }, h(Glyph, { name: 'MapPin', size: 18 }), h('b', null, picked.name), h('button', { type: 'button', className: 'me-link', onClick: () => onPick(null) }, W.change));
  const words = q.trim().toLowerCase();
  const found = words ? places.filter((p) => ((p.name || '') + ' ' + (p.address || '')).toLowerCase().indexOf(words) !== -1).slice(0, FOUND) : [];
  return h('div', { className: 'me-share-place' },
    h('label', null, h('span', null, W.whichPlace), h('input', { type: 'search', value: q, autoComplete: 'off', placeholder: W.placeHint, onChange: (e: React.ChangeEvent<HTMLInputElement>) => setQ(e.target.value) })),
    found.length ? h('ul', null, found.map((p) => h('li', { key: p.id }, h('button', { type: 'button', 'data-place': p.id, onClick: () => onPick(p) }, h('b', null, p.name), p.address ? h('small', null, p.address) : null)))) : null,
    words && !found.length ? h('p', { role: 'status' }, W.noPlace) : null);
}

/** The notes this identity has up now, each with a way to take it down. */
function UpNow({ who, app, version, onUp }: { who: Identity; app: App; version: number; onUp: (id: string, up: boolean) => void }) {
  const W = T();
  const sb = window.CC_SUPABASE;
  const mine = app.realUser ? app.realUser.id : '';
  const [notes, setNotes] = useState<Note[]>([]);
  const [busy, setBusy] = useState('');
  const voice = who.role === 'me' ? mine : { contributorId: who.id };
  const load = useCallback(() => {
    if (!sb || !mine) return Promise.resolve();
    return window.CCMoments.listMine(sb, voice).then((rows: Note[]) => setNotes(window.CCMoments.live(rows, Date.now()))).catch(() => {});
  }, [who.id, mine]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load, version]);
  useEffect(() => { onUp(who.id, notes.length > 0); }, [who.id, notes.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!notes.length) return null;
  const takeDown = async (n: Note) => {
    setBusy(n.id);
    try { await window.CCMoments.takeDown(sb, n.id); app.toast(W.tookDown, 'gold'); forgetPage(who); await load(); } catch (e) { app.toast(W.failed, 'red'); }
    setBusy('');
  };
  return h('div', { className: 'me-up' }, h('h3', null, W.upNow), h('ul', null, notes.map((n) => h('li', { key: n.id, 'data-note': n.id },
    h('p', null, n.body), h('small', null, window.MapV2Time.postedAgo(n.created_at, Date.now())),
    h('button', { type: 'button', className: 'me-link', disabled: busy === n.id, 'aria-label': W.takeDownOne(n.body.slice(0, 40)), onClick: () => takeDown(n) }, W.takeDown)))));
}
// the map keeps an organisation's page for a few minutes: what was just shared on it should be there when they look
const forgetPage = (who: Identity) => { if (who.slug && window.MapV2Sheet) window.MapV2Sheet.forgetDetail(who.slug); };

const limitOf = (kind: Kind) => (kind === 'note' || kind === 'moment' ? window.CCMoments.MAX_CHARS : kind === 'place' ? window.CCPlacePosts.BODY_MAX : kind === 'update' ? window.EventUpdates.UPDATE_MAX : POST_MAX);

const GLIMPSE: Partial<Record<Kind, string>> = { gather: 'Users', event: 'CalendarDays', place: 'MapPin', post: 'Newspaper', update: 'Megaphone' };
/**
 * What the chosen kind will look like once it is out, small, over the words (founder's note, 2026-12-26). It is drawn from what is
 * already chosen and typed; what is still missing is a grey line, never a made-up example.
 */
function Glimpse({ who, kind, words, title, icon }: { who: Identity; kind: Kind; words: string; title: string; icon: string }) {
  const ring = kind === 'note' || kind === 'moment';
  const head = ring ? who.short : title;
  const said = words.trim();
  return h('span', { className: 'me-glimpse', 'aria-hidden': 'true', 'data-shape': ring ? 'ring' : kind },
    ring ? h('span', { className: 'me-glimpse-face', 'data-up': '' }, h(Face, { who, size: 40 }))
      : h('span', { className: 'me-glimpse-icon' }, h(Glyph, { name: icon || GLIMPSE[kind] || 'Star', size: 20 })),
    h('span', null, head ? h('b', null, head) : h('i', { 'data-short': '' }), said ? h('small', null, said) : h('i')));
}

function ShareBox({ app, who, me, drafts, setDrafts, onSelf, onUp }: { onUp: (id: string, up: boolean) => void; app: App; who: Identity; me: Identity; drafts: Record<string, Draft>; setDrafts: (next: (was: Record<string, Draft>) => Record<string, Draft>) => void; onSelf: () => void }) {
  const W = T();
  const [busy, setBusy] = useState(false);
  const [picking, setPicking] = useState(false);
  const [note, setNote] = useState('');
  const [sent, setSent] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const isMe = who.role === 'me';
  const ready = isMe || (app.activeContributorId === who.id && !app.assistMode);
  const split = window.CCPortal.splitEvents(isMe || !ready ? [] : app.ownEvents, Date.now());
  const events: EventRow[] = split.upcoming.concat(split.past);
  const kinds = kindsOf(who, { events: events.length > 0 });
  const draft = drafts[who.id] || EMPTY;
  const kind = kinds.indexOf(draft.kind as Kind) !== -1 ? draft.kind as Kind : kinds[0];
  const set = (patch: Partial<Draft>) => { setNote(''); setDrafts((was) => Object.assign({}, was, { [who.id]: Object.assign({}, was[who.id] || EMPTY, patch) })); };

  const self = h('button', { type: 'button', className: 'me-link me-share-self', 'data-share': 'self', onClick: () => {
    // the words come along, unless the person had begun something of their own
    const mine = drafts[ME] || EMPTY;
    if (draft.text.trim() && !mine.text.trim()) setDrafts((was) => Object.assign({}, was, { [ME]: Object.assign({}, EMPTY, { text: draft.text, photo: draft.photo }), [who.id]: EMPTY }));
    onSelf();
  } }, W.asSelf);

  if (!isMe && app.assistMode) return null;      // an admin helping somebody does not speak for them
  if (!kinds.length) return h('section', { className: 'me-share', 'aria-label': W.share }, h('p', null, W.looking(who.name)), self);

  const long = kind === 'note' || kind === 'moment' ? window.CCMoments.size(draft.text) : draft.text.length;
  const left = limitOf(kind) - long;
  const planned = kind === 'event' || kind === 'gather';                                // the form that opens next asks for the rest
  const pictured = !planned && !(kind === 'post' && who.role !== 'owner');     // a post's photos are its owner's to add (migration 219)
  const described = kind === 'post' || kind === 'place' || kind === 'update';          // a note has no place for a photo's words
  const photo = pictured ? draft.photo : null;
  const event = events.find((e) => e.id === draft.event) || events[0];
  const places: PlaceRow[] = (app.places || []).filter((p) => UUID.test(p.id) && p.name && (p.status || 'published') === 'published');
  const starters = window.LETS.STARTERS;
  const starter = starters.find((s) => s.id === draft.gather);
  // what is still to be filled in, in the order it stands: pressing the button goes to the first of them
  const gaps = [
    [!planned && (!draft.text.trim() || left < 0), 'textarea'], [kind === 'post' && !draft.title.trim(), "[data-gap='title']"], [kind === 'gather' && !starters.some((s) => s.id === draft.gather), '[data-starter]'],
    [kind === 'place' && !draft.place, '.me-share-place input'], [!!photo && described && !draft.alt.trim(), "[data-gap='alt']"],
  ].filter((g) => g[0]).map((g) => String(g[1]));
  const full = !gaps.length;

  const finish = (words: string) => {
    if (words) app.toast(words, 'gold');
    setDrafts((was) => Object.assign({}, was, { [who.id]: Object.assign({}, EMPTY, { kind }) }));
    setSent((n) => n + 1);
    forgetPage(who);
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
        const r = await window.CCMoments.post(sb, isMe ? app.realUser.id : { contributorId: who.id }, draft.text, image);
        if (r.status === 'posted') finish(W.done[kind]);
        else setNote(r.status === 'limit' ? W.full(window.CCMoments.MAX_LIVE) : r.status === 'not_allowed' ? W.notAllowed : W.failed);
      } else if (kind === 'place' && draft.place) {
        try {
          const post = await window.CCPlacePosts.send(sb, draft.place.id, app.realUser.id, { body: draft.text, photo, alt: draft.alt });
          finish(post && post.status === 'approved' ? window.CCPlacePosts.STR.posted : window.CCPlacePosts.STR.sent);
        } catch (err) { setNote(window.CCPlacePosts.reasonFor(err)); }
      } else if (kind === 'update' && event) {
        const r = await window.EventUpdates.send(event.id, { text: draft.text, photo, alt: draft.alt });
        app.noteUpdate(event.id, r.words);
        finish(window.MapV2Strings.sheet.updates.posted(r.told));
      } else if (kind === 'post') {
        // the store says how it went
        const ok = await new Promise<boolean>((done) => { app.createNewsPost({ title: draft.title.trim(), body: draft.text.trim(), photos: photo ? [{ file: photo, alt: draft.alt.trim() }] : [] }, done); });
        if (ok) finish('');
      }
    } catch (err) { setNote(W.failed); }
    setBusy(false);
  };

  const why = h('p', { id: 'me-share-why', className: 'me-share-why' }, kind === 'event' && !isMe ? W.whyNewEvent : kind === 'post' && who.role !== 'owner' ? W.whyPostFor(who.short) : W.why[kind]);
  const pills = (label: string, list: React.ReactNode[]) => h('div', { className: 'me-share-kinds me-hs', 'data-hscroll': '', role: 'group', 'aria-label': label }, list);
  return h('form', { ref: form, noValidate: true, className: 'me-share', 'aria-label': W.share, 'data-share-as': who.id, onSubmit: send },
    h('label', { className: 'me-share-words' }, h('span', null, isMe ? W.askMe(who.short) : W.askOrg(who.short)),
      h(Glimpse, { who, kind, words: draft.text, title: kind === 'post' ? draft.title : kind === 'place' ? (draft.place && draft.place.name) || '' : kind === 'update' && event ? event.title || '' : kind === 'gather' ? starter ? starter.label : '' : '', icon: starter ? starter.icon : '' }),
      h('textarea', { rows: 2, value: draft.text, placeholder: isMe ? W.hintMe : W.hintOrg, 'aria-describedby': 'me-share-why', onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => set({ text: e.target.value }) })),
    pills(W.whatKind, kinds.map((k) => h('button', { key: k, type: 'button', 'data-kind': k, 'aria-pressed': k === kind, disabled: busy, onClick: () => set({ kind: k }) }, k === 'event' && !isMe ? W.newEventKind : W.kinds[k]))),
    kind === 'gather' ? pills(W.whichGather, starters.map((s) => h('button', { key: s.id, type: 'button', 'data-starter': s.id, 'aria-pressed': s.id === draft.gather, onClick: () => set({ gather: s.id }) }, s.label))) : null,
    kind === 'post' ? h('label', { className: 'me-share-field' }, h('span', null, W.title), h('input', { type: 'text', 'data-gap': 'title', value: draft.title, maxLength: TITLE_MAX, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ title: e.target.value }) })) : null,
    kind === 'place' ? h(PlacePart, { places, picked: draft.place, onPick: (place) => set({ place }) }) : null,
    kind === 'update' && event ? h('label', { className: 'me-share-field' }, h('span', null, W.whichEvent),
      h('select', { value: event.id, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ event: e.target.value }) }, events.map((e) => h('option', { key: e.id, value: e.id }, [e.title, e.startsAt ? window.MapV2Time.dateLine(e.startsAt) : ''].filter(Boolean).join(', '))))) : null,
    pictured ? h(PhotoPart, { draft, set, described, busy: busy || picking, why, onPicking: setPicking, onProblem: setNote }) : why,
    left <= LEFT_FROM && !planned ? h('p', { className: 'me-share-left', 'data-over': left < 0 ? '' : undefined, 'aria-live': 'polite' }, left < 0 ? W.over(-left) : W.left(left)) : null,
    note ? h('p', { role: 'alert', className: 'me-share-note' }, note) : null,
    h('button', { type: 'submit', className: 'me-share-send', disabled: busy || picking || !ready, 'aria-disabled': full ? undefined : true }, h(Face, { who, size: 28 }), h('span', null, busy ? W.sending : W.send[kind](who.short))),
    isMe ? null : self,
    kinds.indexOf('note') !== -1 || kinds.indexOf('moment') !== -1 ? h(UpNow, { who, app, version: sent, onUp }) : null);
}

// ── an organisation's corner ──────────────────────────────────────

/** On either picture: back to the map on the left, where the crown stands on every phone screen, and the person's settings on the right. */
function HeroTools({ app, onSettings }: { app: { go: App['go'] }; onSettings: () => void }) {
  const wide = window.ConnectChrome ? window.ConnectChrome.useWide() : false;
  const W = T();
  return h('div', { className: 'me-hero-tools' },
    wide ? h('span') : h('button', { type: 'button', className: 'me-round', 'data-me': 'crown', 'aria-label': W.crown, onClick: () => app.go('home', {}) }, h(window.CrownMark, { size: 28 })),
    h('button', { type: 'button', className: 'me-round', 'data-me': 'gear', 'aria-label': W.set.title, onClick: onSettings }, h(Glyph, { name: 'Settings', size: 20 })));
}

function Hero({ app, who, up, onSettings }: { app: App; who: Identity; up: boolean; onSettings: () => void }) {
  const W = T();
  const cover = window.UI.safeUrl(who.cover);
  const kind = window.MapV2Strings.pin.kind[who.kind] || '';
  const what = kind && who.area ? W.ofIn(kind, who.area) : kind || who.area;
  return h('header', { className: 'me-hero', 'data-org': '', style: { '--who': who.colour } as React.CSSProperties },
    h('div', { className: 'me-hero-pic', 'aria-hidden': 'true' }, cover ? h('img', { src: cover, alt: '' }) : null),
    h(HeroTools, { app, onSettings }),
    h('div', { className: 'me-hero-plate', 'data-up': up ? '' : undefined }, h(Face, { who, size: 104 })),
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

export const MeIdentity = { ME, identitiesOf, kindsOf, Switch, ShareBox, Hero, HeroTools, About, AboutUs, Organisation, Row, Part, Spot, Dates, Pic };
window.MeIdentity = MeIdentity;
