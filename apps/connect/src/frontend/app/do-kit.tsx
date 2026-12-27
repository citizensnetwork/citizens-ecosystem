// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what Do's pages are made of (do.tsx, lets.tsx, projects.tsx)
//  ------------------------------------------------------------------
//    Hero, Head, Line, Steps, More, Sheet   the pieces of the founder's drawing of Do (2026-12-26) and of the pages that open from it
//    Blocks                                 what there is to do, one playful block each; a press opens it to say how it works (2026-12-27)
//    Gathering                              a Let's with its day, who is going and "I'm in"
//    NeedCard, Suggest                      an open poll, and the sheet that starts one
//    noteInterest                           "I'd be interested" in an app that is still coming: counted once per device, never who
//
//  Styles: assets/connect-shell.css, "Do". Text: MapV2Strings.lets.
// ════════════════════════════════════════════════════════════════════
import type { Area, Spot, Tier } from './lets-lib';

const h = React.createElement;
const { useState, useEffect, useRef } = React;
const S = () => window.MapV2Strings.lets;
const Glyph = ({ name, size }: { name: string; size: number }) => (window.Icon ? h(window.Icon, { name, size, 'aria-hidden': true }) : null);
export interface Need {
  id: string; title: string; description: string; category: string; votes: number; threshold: number; status: string; votedByMe: boolean;
  tierLabel: string; authorName: string; projectLeadId: string | null; associatedEventId: string | null;
}
/** What Do's pages ask of the store (store.tsx). */
export interface Store {
  authed: boolean;
  isAdmin: boolean;
  realUser: { id: string } | null;
  events: unknown[];
  contributors: { id: string; name: string }[];
  citizenFriends: { id: string; name: string; profilePhoto: string; handle: string }[];
  ideas: Need[];
  connected: Set<string>;
  nav: { page: string; params: Record<string, string> };
  showSignIn: () => void;
  toast: (words: string, tone?: string) => void;
  go: (page: string, params?: Record<string, string>) => void;
  openCreate: (kind: string, id?: string | null, preset?: ReturnType<typeof window.LETS.presetOf>) => void;
  writeMessage: (to: { id: string; name: string; photo: string; isOrg: boolean }, text: string, as: string) => Promise<boolean>;
  shareLink: (to: { page: string; params: Record<string, string> }) => void;
  toggleConnect: (eventId: string) => void;
  toggleIdeaVote: (id: string) => void;
  confirmIdea: (id: string) => void;
  scheduleKingdomProject: (id: string, start: string, end: string | null, location: string | null, done: (ok: boolean) => void) => void;
  submitIdea: (need: { title: string; description: string; category: string; tier: string; tierLabel: string; voteThreshold: number }, done: (ok: boolean) => void) => void;
}
const useApp = (): Store => window.useApp();
const NEED_MIN = 10;         // characters a need takes: what the database asks of its words (suggestions.body)
const NEED_MAX = 200;        // ...and allows as its title
const MORE_MAX = 1500;       // the longer story, when there is one
const FACES = 4;             // who is going: this many pictures

/** Where they are, only when they already let Connect know (the map asked): opening Do never asks. */
function useHere() {
  const [here, setHere] = useState<Spot | null>(null);
  useEffect(() => {
    if (!navigator.permissions || !navigator.geolocation) return undefined;
    let on = true;
    navigator.permissions.query({ name: 'geolocation' }).then((p) => {
      if (!on || p.state !== 'granted') return;
      navigator.geolocation.getCurrentPosition(
        (at) => { if (on) setHere({ lat: at.coords.latitude, lng: at.coords.longitude }); },
        () => { /* no fix: the city stands in */ },
        { enableHighAccuracy: false, timeout: 6000, maximumAge: 300000 },
      );
    }).catch(() => { /* a browser that cannot say: the city stands in */ });
    return () => { on = false; };
  }, []);
  return here;
}

/** The city the map last showed, and its suburbs (service_areas, public). */
function useAreas() {
  const seen = window.ConnectChrome.useArea();
  const name = seen || window.CCLocation.CITIES[0].name;
  // The city itself is known at once; its suburbs, and its own id, come with the list.
  const known = (): Area | null => { const c = window.CCLocation.CITIES.find((x) => x.name === name); return c ? { id: 'city', name: c.name, parent_id: null, level: 'place', centroid_lat: c.lat, centroid_lng: c.lng } : null; };
  const [got, setGot] = useState<{ city: Area | null; suburbs: Area[] }>(() => ({ city: known(), suburbs: [] }));
  useEffect(() => {
    let on = true;
    (async () => {
      const all = await window.CCServing.fetchAreas('');
      const city: Area | null = all.areas.find((a: Area) => a.level === 'place' && a.name === name) || null;
      const inside = city ? await window.CCServing.fetchAreas('?parent=' + encodeURIComponent(city.id)) : { areas: [] };
      if (on) setGot({ city: city || known(), suburbs: inside.areas });
    })();
    return () => { on = false; };
  }, [name]);   // eslint-disable-line react-hooks/exhaustive-deps
  return got;
}

// ── the pieces of the drawing ─────────────────────────────────────

function Head({ title, sub, link, onLink, id }: { title: string; sub?: string; link?: string; onLink?: () => void; id: string }) {
  return h('div', { 'data-mv2': 'do-head' },
    h('div', null, h('h2', { id }, title), sub ? h('p', null, sub) : null),
    link ? h('button', { type: 'button', 'data-mv2': 'do-link', onClick: onLink }, link) : null);
}
function Line({ icon, picture, title, sub, onClick, hook }: { icon?: string; picture?: React.ReactNode; title: string; sub?: string; onClick: () => void; hook?: string }) {
  return h('button', { type: 'button', 'data-mv2': 'do-line', 'data-line': hook, onClick },
    picture ? h('span', { 'data-mv2': 'do-pic', 'aria-hidden': 'true' }, picture) : h('span', { 'data-mv2': 'do-ico' }, h(Glyph, { name: icon || '', size: 20 })),
    h('span', { 'data-mv2': 'do-text' }, h('b', null, title), sub ? h('small', null, sub) : null));
}
const TABBABLE = 'a[href],button:not([disabled]),input:not([disabled])';
/** A dialog of our own: focus goes in and stays in, Escape and Back close it, and focus goes back to where it came from. */
function useDialog(card: React.RefObject<HTMLElement | null>, start: React.RefObject<HTMLElement | null>, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  window.useBackGuard(true, onClose);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (start.current) start.current.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.preventDefault(); close.current(); return; }
      if (e.key !== 'Tab' || !card.current) return;
      const all = Array.from(card.current.querySelectorAll<HTMLElement>(TABBABLE));
      const at = all.indexOf(document.activeElement as HTMLElement);
      if (all.length && (e.shiftKey ? at <= 0 : at === all.length - 1 || at === -1)) { e.preventDefault(); all[e.shiftKey ? all.length - 1 : 0].focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); if (from && from.isConnected) from.focus({ preventScroll: true }); };
  }, []);
}
/** The card that comes up from the foot (`side`: in from the right, the whole height): its title, a round close button, and what it holds. */
function Sheet({ title, why, side, onClose, children }: { title: string; why?: string; side?: boolean; onClose: () => void; children?: React.ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const id = React.useId();
  useDialog(card, heading, onClose);
  return ReactDOM.createPortal(h('div', { 'data-mv2': 'do-scrim', 'data-overlay': '', 'data-side': side ? '' : undefined, onClick: (e: React.MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose(); } },
    h('div', { ref: card, 'data-mv2': 'do-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
      h('div', { 'data-mv2': 'do-sheet-bar' },
        h('div', null, h('h2', { id, ref: heading, tabIndex: -1 }, title), why ? h('p', null, why) : null),
        h('button', { type: 'button', 'data-mv2': 'do-round', 'aria-label': S().close, onClick: onClose }, h(Glyph, { name: 'X', size: 20 }))),
      h('div', { 'data-mv2': 'do-sheet-body' }, children))), document.body);
}

/** The top of a page that opens from Do: the way back, its name, what it is, and a verse to start from. */
function Hero({ colour, icon, title, text, verse, from, children }: { colour: string; icon: string; title: string; text: string; verse: string; from: string; children?: React.ReactNode }) {
  const app = useApp();
  const W = S();
  return h('header', { 'data-mv2': 'do-hero', 'data-colour': colour },
    h('span', { 'data-mv2': 'do-hero-glyph', 'aria-hidden': 'true' }, h(Glyph, { name: icon, size: 168 })),
    h('button', { type: 'button', 'data-mv2': 'do-back', onClick: () => app.go('do') }, h(Glyph, { name: 'ChevronLeft', size: 18 }), W.back),
    h('h1', null, title),
    h('p', null, text),
    h('blockquote', null, h('p', null, verse), h('cite', null, from)),
    children);
}
const Steps = ({ list }: { list: string[] }) => h('ol', { 'data-mv2': 'do-steps' }, list.map((words) => h('li', { key: words }, words)));
/** What is good to know but not needed to start: folded away until it is pressed. */
const More = ({ title, children }: { title: string; children?: React.ReactNode }) => h('details', { 'data-mv2': 'do-more' },
  h('summary', null, title, h(Glyph, { name: 'ChevronDown', size: 18 })), h('div', null, children));

// ── the blocks ────────────────────────────────────────────────────

/** One thing there is to do. Its words are MapV2Strings.lets.blocks[id]; `title` is for a name the world gives (engine-world.js); `open` goes there, `quick` is a shorter way in. */
export interface Block { title?: string; id: 'lets' | 'projects' | 'event' | 'help'; icon: string; colour: string; open: () => void; quick?: () => void }
/** Two to a row. The one that is pressed takes a row of its own and says how it works. */
function Blocks({ list }: { list: Block[] }) {
  const W = S();
  const [open, setOpen] = window.useKept('do:block', '');
  const uid = React.useId();
  return h('div', { 'data-mv2': 'do-blocks' }, list.map((b) => {
    const words: { title?: string; line: string; steps: string[]; go: string; quick?: string } = W.blocks[b.id];
    const on = open === b.id;
    return h('article', { key: b.id, 'data-mv2': 'do-block', 'data-block': b.id, 'data-colour': b.colour, 'data-open': on ? '' : undefined },
      h('button', { type: 'button', 'data-mv2': 'do-block-top', 'aria-expanded': on ? 'true' : 'false', 'aria-controls': uid + b.id, onClick: () => setOpen(on ? '' : b.id) },
        h('span', { 'data-mv2': 'do-block-icon' }, h(Glyph, { name: b.icon, size: 26 })),
        h('b', null, b.title || words.title), h('small', null, words.line),
        h('span', { 'data-mv2': 'do-block-turn', 'aria-hidden': 'true' }, h(Glyph, { name: 'Plus', size: 18 }))),
      h('div', { id: uid + b.id, 'data-mv2': 'do-block-more', hidden: !on }, on ? h(React.Fragment, null,
        h(Steps, { list: words.steps }),
        h('div', { 'data-mv2': 'do-block-ways' },
          h('button', { type: 'button', 'data-mv2': 'do-gold', onClick: b.open }, words.go),
          b.quick && words.quick ? h('button', { type: 'button', 'data-mv2': 'do-pill', onClick: b.quick }, words.quick) : null)) : null));
  }));
}

// ── a Let's, and who is going ─────────────────────────────────────

export type Gathering = NonNullable<ReturnType<typeof window.LETS.fromApiRow>>;
function useGatherings() {
  const app = useApp();
  const [remote, setRemote] = useState<Gathering[] | 'error' | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let on = true;
    const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
    fetch(base + window.LETS.letsFeedPath()).then((res) => {
      if (!res.ok) throw new Error('lets');
      return res.json();
    }).then((json) => {
      if (on) setRemote(window.LETS.upcomingLets(((json && json.data) || []).map(window.LETS.fromApiRow).filter(Boolean)));
    }).catch(() => { if (on) setRemote('error'); });
    return () => { on = false; };
  }, [attempt]);
  const list: Gathering[] = window.LETS.mergeActivities(window.LETS.upcomingLets(app.events || []), Array.isArray(remote) ? remote : []);
  return { list, failed: remote === 'error', again: () => { setRemote(null); setAttempt((n) => n + 1); } };
}

const placeOf = (e: Gathering) => (e.location || '').split(',')[0].trim();
interface Person { id: string; name: string; photo: string }
/** Who is going, as far as they let themselves be seen (people_attending_event decides): faces and first names, never a made-up count. */
function Going({ id, mine }: { id: string; mine: boolean }) {
  const app = useApp();
  const W = S();
  const me = app.realUser ? app.realUser.id : '';
  const [got, setGot] = useState<{ people: Person[]; more: boolean } | null>(null);
  const at = useRef<HTMLSpanElement>(null);
  // asked only once the card comes into view: a long list is one question per card
  useEffect(() => {
    let on = true;
    const ask = () => window.CCPeopleAttending.loadPeople(window.CC_SUPABASE, id, 0).then((r) => { if (on) setGot({ people: r.people, more: r.hasMore }); });
    if (!at.current || typeof IntersectionObserver === 'undefined') { ask(); return () => { on = false; }; }
    const eye = new IntersectionObserver((seen) => { if (seen.some((s) => s.isIntersecting)) { eye.disconnect(); ask(); } }, { rootMargin: '200px' });
    eye.observe(at.current);
    return () => { on = false; eye.disconnect(); };
  }, [id]);
  if (!got) return h('span', { ref: at });
  const others = got.people.filter((p) => p.id !== me);
  const names = (mine ? [W.you] : []).concat(others.map((p) => p.name));
  if (!names.length) return app.authed ? null : h('button', { type: 'button', 'data-mv2': 'do-going-in', onClick: app.showSignIn }, W.seeWho);
  const rest = names.length - 2;
  const words = names.length === 1 ? (mine ? W.youGo : W.goes(names[0]))
    : W.goAll(rest > 0 || got.more ? W.and(names.slice(0, 2).join(', '), got.more ? W.someOthers : W.others(rest)) : W.and(names[0], names[1]));
  return h('div', { 'data-mv2': 'do-going', 'data-going': id },
    others.length ? h('span', { 'data-mv2': 'do-faces', 'aria-hidden': 'true' }, others.slice(0, FACES).map((p) => h(window.UI.Avatar, { key: p.id, src: p.photo, name: p.name, size: 28 }))) : null,
    h('small', null, words));
}
function GatheringCard({ e, here }: { e: Gathering; here: Spot | null }) {
  const app = useApp();
  const W = S();
  const mine = app.connected.has(e.id);
  const km = here && typeof e.lat === 'number' && typeof e.lng === 'number' ? window.CCLocation.haversineKm(here, { lat: e.lat, lng: e.lng }) : null;
  const by = e.contributorId ? app.contributors.find((c) => c.id === e.contributorId) : null;
  return h('li', { 'data-mv2': 'do-card', 'data-gathering': e.id },
    h(Line, {
      hook: e.id, title: e.title, onClick: () => app.go('event', { id: e.id }),
      sub: [W.at(window.MapV2Time.dateLine(e.startsAt || e.date)), placeOf(e), km === null ? '' : W.km(km)].filter(Boolean).join(', '),
      picture: h(window.UI.SmartImage, { src: e.coverPhoto, cat: window.DATA.getEventCategory(e.category), alt: '', className: 'w-full h-full' }),
    }),
    h('div', { 'data-mv2': 'do-tags' }, e.weekly ? h('span', null, W.everyWeek) : null, by ? h('span', null, W.by(by.name)) : e.community ? h('span', null, W.community) : null),
    h('div', { 'data-mv2': 'do-need-foot' }, h(Going, { id: e.id, mine }),
      h('button', { type: 'button', 'data-mv2': 'do-pill', 'aria-pressed': mine ? 'true' : 'false', onClick: () => app.toggleConnect(e.id) }, mine ? W.youreIn : W.imIn)));
}

// ── polls: a need that looks for people ───────────────────────────

/** `full`: on Kingdom Projects, with who asked, which goal it is, and a way to pass it on. */
function NeedCard({ need, full: whole }: { need: Need; full?: boolean }) {
  const app = useApp();
  const W = S();
  const full = need.threshold > 0 ? Math.min(100, (need.votes / need.threshold) * 100) : 0;
  const cat = whole && need.category ? window.DATA.getCategory(need.category) : null;
  const line = W.people(need.votes, need.threshold);
  return h('article', { 'data-mv2': 'do-need', 'data-need': need.id },
    h('div', null, h('h3', null, need.title), need.description && need.description !== need.title ? h('p', null, need.description) : null,
      whole ? h('div', { 'data-mv2': 'do-tags' }, [need.tierLabel, cat ? cat.short : '', need.authorName ? W.askedBy(need.authorName) : ''].filter(Boolean).map((words) => h('span', { key: words }, words))) : null),
    h('div', { 'data-mv2': 'do-bar', role: 'progressbar', 'aria-label': line, 'aria-valuemin': 0, 'aria-valuemax': need.threshold, 'aria-valuenow': Math.min(need.votes, need.threshold) }, h('i', { style: { width: full + '%' } })),
    h('div', { 'data-mv2': 'do-need-foot' }, h('span', null, line),
      whole ? h('button', { type: 'button', 'data-mv2': 'do-round', 'data-small': '', 'aria-label': W.passOn + ': ' + need.title, onClick: () => app.shareLink({ page: 'community', params: {} }) }, h(Glyph, { name: 'Share2', size: 18 })) : null,
      h('button', {
        type: 'button', 'data-mv2': 'do-pill', 'aria-pressed': need.votedByMe ? 'true' : 'false',
        onClick: () => { if (app.authed) app.toggleIdeaVote(need.id); else app.showSignIn(); },
      }, need.votedByMe ? W.youreIn : W.countMeIn)));
}

/** One line and a number: the number says which goal it is, and the line is its words unless they say more. */
function Suggest({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const W = S();
  const tiers: Tier[] = (window.WORLD.configuration.ideas || { tiers: [] }).tiers;
  const [f, setF, forget] = window.useKept('do:need', { line: '', people: '', story: '', category: '' });
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const line = f.line.replace(/\s+/g, ' ').trim();
  const story = f.story.trim();
  const people = Number(f.people.replace(/\s/g, ''));
  const tier = window.LETS.tierFor(tiers, people);
  const wrong = line.length < NEED_MIN || (story && story.length < NEED_MIN) ? W.needShort : !tier ? W.needPeople(window.LETS.goalRanges(tiers).map(([from, till]) => [from, till].filter((n, i) => !i || n !== from).map((n) => n.toLocaleString('en-ZA')).join(W.to)).join(W.or)) : '';
  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAsked(true);
    if (wrong || busy || !tier) return;
    setBusy(true);
    app.submitIdea({ title: line, description: story || line, category: f.category, tier: tier.id, tierLabel: tier.label, voteThreshold: people }, (ok) => {
      setBusy(false);
      if (ok) { forget(); onClose(); }
    });
  };
  const field = (label: string, value: string, hint: string, set: (v: string) => void, own?: React.InputHTMLAttributes<HTMLInputElement>) => h('label', { 'data-mv2': 'do-field' }, label,
    h('input', Object.assign({ type: 'text', placeholder: hint, value, onChange: (e: React.ChangeEvent<HTMLInputElement>) => set(e.target.value) }, own)));
  return h(Sheet, { title: W.suggest, why: W.suggestWhy, onClose },
    h('form', { 'data-mv2': 'do-form', onSubmit: send },
      field(W.needed, f.line, W.neededHint, (v) => setF(Object.assign({}, f, { line: v })), { maxLength: NEED_MAX }),
      field(W.howMany, f.people, W.howManyHint, (v) => setF(Object.assign({}, f, { people: v })), { inputMode: 'numeric' }),
      h(More, { title: W.sayMore },
        h('label', { 'data-mv2': 'do-field' }, W.story,
          h('textarea', { rows: 3, maxLength: MORE_MAX, placeholder: W.storyHint, value: f.story, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => setF(Object.assign({}, f, { story: e.target.value })) })),
        h('div', { 'data-mv2': 'do-chips', role: 'group', 'aria-label': W.kind }, window.DATA.EVENT_CATEGORIES.map((c) => h('button', {
          key: c.id, type: 'button', 'data-mv2': 'do-pill', 'aria-pressed': f.category === c.id ? 'true' : 'false',
          onClick: () => setF(Object.assign({}, f, { category: f.category === c.id ? '' : c.id })),
        }, c.short)))),
      asked && wrong ? h('p', { role: 'alert', 'data-mv2': 'do-note' }, wrong) : null,
      h('button', { type: 'submit', 'data-mv2': 'do-gold', disabled: busy }, busy ? W.sending : W.suggestIt)));
}

// ── interest in an app that is still coming ───────────────────────

const wantKey = (app: string) => 'cn.apps.want.' + app;
function wanted(app: string) {
  try { return window.localStorage.getItem(wantKey(app)) !== null; } catch { return false; }
}
/** Counts one "I'd be interested" (POST /api/app-interest: the app and the time, never who). True once it is really counted; a second press on this device is not sent. */
async function noteInterest(app: string): Promise<boolean> {
  if (wanted(app)) return true;
  const base = (window.__CC_ENV && window.__CC_ENV.API_BASE_URL) || '';
  try {
    const res = await fetch(base + '/api/app-interest', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ app, kind: 'want' }) });
    if (!res.ok) return false;
  } catch { return false; }
  try { window.localStorage.setItem(wantKey(app), '1'); } catch { /* private browsing: counted all the same */ }
  return true;
}

export const DoKit = { useHere, useAreas, useGatherings, Glyph, Head, Line, Sheet, Hero, Steps, More, Blocks, GatheringCard, NeedCard, Suggest, wanted, noteInterest, useDialog };
window.DoKit = DoKit;
