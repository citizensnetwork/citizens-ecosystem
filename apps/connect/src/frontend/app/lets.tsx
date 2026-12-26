// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Do: one sentence to start something (founder's drawing "Do: one sentence to start something", 2026-12-26)
//  ------------------------------------------------------------------
//    the sentence            Let's pray / this Saturday / in Hatfield. A press on a word changes it; the button opens the new event
//                            (create.tsx) with the name, the kind, the day and the spot the sentence already said
//    Already happening       public upcoming Let's gatherings (the same published-and-public rule as the map). Not drawn when there are none
//    Projects needing hands  the ideas people can still join. The section stays without any: it is where the first one is suggested
//    See what became of others  Kingdom Projects (pages.tsx, /community): under way, finished, and the long form of a need
//    Planning something bigger  an event of any kind, and the people who offer help with one (services.tsx)
//
//  Its address stays /lets, so old links keep working. The choices come from window.LETS (lets-lib.tsx): nothing here is a sample.
//  Styles: assets/connect-shell.css, "Do". Text: MapV2Strings.lets.
// ════════════════════════════════════════════════════════════════════
import type { Area, Spot, Tier } from './lets-lib';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const S = () => window.MapV2Strings.lets;
const Glyph = ({ name, size }: { name: string; size: number }) => (window.Icon ? h(window.Icon, { name, size, 'aria-hidden': true }) : null);
interface Need { id: string; title: string; description: string; votes: number; threshold: number; status: string; votedByMe: boolean }
/** What this page asks of the store (store.tsx). */
interface Store {
  authed: boolean;
  events: unknown[];
  ideas: Need[];
  showSignIn: () => void;
  go: (page: string, params?: Record<string, string>) => void;
  openCreate: (kind: string, id?: string | null, preset?: ReturnType<typeof window.LETS.presetOf>) => void;
  toggleIdeaVote: (id: string) => void;
  submitIdea: (need: { title: string; description: string; category: string; tier: string; tierLabel: string; voteThreshold: number }, done: (ok: boolean) => void) => void;
}
const useApp = (): Store => window.useApp();
const NEAR_AREA_KM = 6;      // a suburb's middle this close is the suburb they are in
const NEED_MIN = 10;         // characters a need takes: what the database asks of its words (suggestions.body)
const NEED_MAX = 200;        // ...and allows as its title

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
const TABBABLE = 'button:not([disabled]),input:not([disabled])';
/** The card that comes up from the foot: its title, a round close button, and what it holds. */
function Sheet({ title, why, onClose, children }: { title: string; why?: string; onClose: () => void; children?: React.ReactNode }) {
  const card = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const id = React.useId();
  window.useBackGuard(true, onClose);
  useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    if (heading.current) heading.current.focus({ preventScroll: true });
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
  return ReactDOM.createPortal(h('div', { 'data-mv2': 'do-scrim', 'data-overlay': '', onClick: (e: React.MouseEvent<HTMLDivElement>) => { if (e.target === e.currentTarget) onClose(); } },
    h('div', { ref: card, 'data-mv2': 'do-sheet', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': id },
      h('div', { 'data-mv2': 'do-sheet-bar' },
        h('div', null, h('h2', { id, ref: heading, tabIndex: -1 }, title), why ? h('p', null, why) : null),
        h('button', { type: 'button', 'data-mv2': 'do-round', 'aria-label': S().close, onClick: onClose }, h(Glyph, { name: 'X', size: 20 }))),
      h('div', { 'data-mv2': 'do-sheet-body' }, children))), document.body);
}

// ── the sentence ──────────────────────────────────────────────────

type Slot = 'what' | 'when' | 'where';
interface Said { what?: string; when?: string; where?: string }

function Sentence({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const L = window.LETS;
  const { city, suburbs } = useAreas();
  const [said, setSaid] = window.useKept('do:sentence', {} as Said);      // still there after signing in, or a look at the map
  const [open, setOpen] = useState<Slot | ''>('');
  const whens = useMemo(() => L.whenChoices(new Date()), []);   // eslint-disable-line react-hooks/exhaustive-deps
  const wheres = useMemo(() => L.whereChoices(city, suburbs, L.areaAt(suburbs, here, NEAR_AREA_KM)), [city, suburbs, here]);   // eslint-disable-line react-hooks/exhaustive-deps
  const starters = Object.keys(W.what);
  const what = starters.find((id) => id === said.what) || starters[0];
  const when = whens.find((c) => c.id === said.when) || whens[0];
  const where = wheres.find((c) => c.id === said.where) || wheres[0];
  const words = {
    what: starters.map((id) => ({ id, word: W.what[id] })),
    when: whens.map((c) => ({ id: c.id, word: W.when[c.id] })),
    where: wheres.map((c) => ({ id: c.id, word: c.area ? W.inArea(c.area.name) : W.where[c.id] })),
  };
  const now = { what, when: when.id, where: where.id };
  const wordOf = (slot: Slot) => (words[slot].find((x) => x.id === now[slot]) || { word: '' }).word;
  const start = () => {
    if (!app.authed) { app.showSignIn(); return; }
    app.openCreate('event', null, L.presetOf(what, W.named(wordOf('what'), wordOf('where')), when, where));
  };
  const slots: Slot[] = ['what', 'when', 'where'];
  return h('section', { 'data-mv2': 'do-say', 'aria-labelledby': 'do-lets' },
    h('div', { 'data-mv2': 'do-words' },
      h('h1', { id: 'do-lets' }, W.title),
      slots.map((slot) => h('button', {
        key: slot, type: 'button', 'data-slot': slot, 'aria-haspopup': 'dialog', 'aria-label': W.change(wordOf(slot)), onClick: () => setOpen(slot),
      }, wordOf(slot)))),
    h('p', null, W.press),
    h('button', { type: 'button', 'data-mv2': 'do-go', onClick: start }, W.go),
    open ? h(Sheet, { title: W.ask[open], onClose: () => setOpen('') },
      h('div', { 'data-mv2': 'do-chips', role: 'group', 'aria-label': W.choose }, words[open].map((x) => h('button', {
        key: x.id, type: 'button', 'data-mv2': 'do-pill', 'data-choice': x.id, 'aria-pressed': x.id === now[open] ? 'true' : 'false',
        onClick: () => { setSaid(Object.assign({}, said, { [open]: x.id })); setOpen(''); },
      }, x.word)))) : null);
}

// ── already happening ─────────────────────────────────────────────

type Gathering = NonNullable<ReturnType<typeof window.LETS.fromApiRow>>;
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

function Happening({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const { list, failed, again } = useGatherings();
  if (!list.length && !failed) return null;
  const line = (e: Gathering) => {
    const at = { lat: e.lat, lng: e.lng };
    const km = here && typeof e.lat === 'number' && typeof e.lng === 'number' ? window.CCLocation.haversineKm(here, at) : null;
    return h('li', { key: e.id }, h(Line, {
      hook: e.id, title: e.title, onClick: () => app.go('event', { id: e.id }),
      sub: [W.at(window.MapV2Time.dateLine(e.startsAt || e.date)), (e.location || '').split(',')[0].trim(), km === null ? '' : W.km(km)].filter(Boolean).join(', '),
      picture: h(window.UI.SmartImage, { src: e.coverPhoto, cat: window.DATA.getEventCategory(e.category), alt: '', className: 'w-full h-full' }),
    }));
  };
  return h('section', { 'aria-labelledby': 'do-happening', 'data-mv2': 'do-part', 'data-part': 'happening' },
    list.length ? h(Head, { id: 'do-happening', title: W.happening, sub: W.happeningSub, link: W.allEvents, onLink: () => app.go('explore') })
      : h(Head, { id: 'do-happening', title: W.happening, link: W.retry, onLink: again }),
    list.length ? h('ul', { 'data-mv2': 'do-lines' }, list.map(line)) : h('p', { role: 'alert', 'data-mv2': 'do-note' }, W.error));
}

// ── projects needing hands ──────────────────────────────────────

function NeedCard({ need }: { need: Need }) {
  const app = useApp();
  const W = S();
  const full = need.threshold > 0 ? Math.min(100, (need.votes / need.threshold) * 100) : 0;
  const line = W.people(need.votes, need.threshold);
  return h('article', { 'data-mv2': 'do-need', 'data-need': need.id },
    h('div', null, h('h3', null, need.title), need.description && need.description !== need.title ? h('p', null, need.description) : null),
    h('div', { 'data-mv2': 'do-bar', role: 'progressbar', 'aria-label': line, 'aria-valuemin': 0, 'aria-valuemax': need.threshold, 'aria-valuenow': Math.min(need.votes, need.threshold) }, h('i', { style: { width: full + '%' } })),
    h('div', { 'data-mv2': 'do-need-foot' }, h('span', null, line),
      h('button', {
        type: 'button', 'data-mv2': 'do-pill', 'aria-pressed': need.votedByMe ? 'true' : 'false',
        onClick: () => { if (app.authed) app.toggleIdeaVote(need.id); else app.showSignIn(); },
      }, need.votedByMe ? W.youreIn : W.countMeIn)));
}

/** One line and a number: the number says which goal it is, and the line is its words until the long form (Kingdom Projects) says more. */
function Suggest({ onClose }: { onClose: () => void }) {
  const app = useApp();
  const W = S();
  const tiers: Tier[] = (window.WORLD.configuration.ideas || { tiers: [] }).tiers;
  const [f, setF, forget] = window.useKept('do:need', { line: '', people: '' });
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState(false);
  const line = f.line.replace(/\s+/g, ' ').trim();
  const people = Number(f.people.replace(/\s/g, ''));
  const tier = window.LETS.tierFor(tiers, people);
  const wrong = line.length < NEED_MIN ? W.needShort : !tier ? W.needPeople(window.LETS.goalRanges(tiers).map(([from, till]) => [from, till].filter((n, i) => !i || n !== from).map((n) => n.toLocaleString('en-ZA')).join(W.to)).join(W.or)) : '';
  const send = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setAsked(true);
    if (wrong || busy || !tier) return;
    setBusy(true);
    app.submitIdea({ title: line, description: line, category: '', tier: tier.id, tierLabel: tier.label, voteThreshold: people }, (ok) => {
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
      asked && wrong ? h('p', { role: 'alert', 'data-mv2': 'do-note' }, wrong) : null,
      h('button', { type: 'submit', 'data-mv2': 'do-gold', disabled: busy }, busy ? W.sending : W.suggestIt)));
}

function Needs() {
  const app = useApp();
  const W = S();
  const [open, setOpen] = useState(false);
  const list = (app.ideas || []).filter((i) => i.status === 'voting');
  return h('section', { 'aria-labelledby': 'do-needs', 'data-mv2': 'do-part', 'data-part': 'needs' },
    h(Head, { id: 'do-needs', title: W.needs, sub: W.needsSub, link: W.viewAll, onLink: () => app.go('community') }),
    list.length ? h('div', { 'data-mv2': 'do-needs' }, list.map((need) => h(NeedCard, { key: need.id, need }))) : null,
    h('div', { 'data-mv2': 'do-lines' }, h(Line, { hook: 'projects', icon: 'Check', title: W.became, sub: W.becameSub(window.WORLD.term('ideaProject', 'Many')), onClick: () => app.go('community', { tab: 'process' }) })),
    h('button', { type: 'button', 'data-mv2': 'do-link', 'data-centre': '', onClick: () => { if (app.authed) setOpen(true); else app.showSignIn(); } }, W.suggestOne),
    open ? h(Suggest, { onClose: () => setOpen(false) }) : null);
}

function Bigger({ here }: { here: Spot | null }) {
  const app = useApp();
  const W = S();
  const [help, setHelp] = useState(false);
  return h('section', { 'aria-labelledby': 'do-bigger', 'data-mv2': 'do-part', 'data-part': 'bigger' },
    h(Head, { id: 'do-bigger', title: W.bigger }),
    h('div', { 'data-mv2': 'do-lines' },
      h(Line, { hook: 'event', icon: 'CalendarDays', title: W.event, sub: W.eventSub, onClick: () => { if (app.authed) app.openCreate('event'); else app.showSignIn(); } }),
      window.CCServices ? h(Line, { hook: 'help', icon: 'Speaker', title: W.help, sub: W.helpSub, onClick: () => setHelp(true) }) : null),
    help ? h(window.CCServices.Finder, { onClose: () => setHelp(false), near: here, start: '' }) : null);
}

function Page() {
  const here = useHere();
  return h('div', { 'data-screen': 'lets', 'data-mv2': 'do' },
    h('div', { 'data-mv2': 'do-scroll', id: 'main-scroll' },
      h(Sentence, { here }),
      h('div', { 'data-mv2': 'do-under' }, h(Happening, { here }), h(Needs), h(Bigger, { here }))));
}

window.LetsPage = Page;
export { Page };
