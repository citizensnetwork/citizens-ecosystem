// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Offer services (migration 222)
//  ------------------------------------------------------------------
//  window.CCServices.MyServices    Me: the "Offer services" switch and the list of what this person offers
//  window.CCServices.useMine       that list, for the portal, where each service is a row with a menu; ServiceForm: one of them
//  window.CCServices.Finder        one finder (a sheet): category, then niche, then the people who offer it, nearest first
//  window.CCServices.PlanningCard  Explore: "Planning an event?", which opens the finder
//  window.CCServices.HelpForEvent  event creation: "Need help with this event?", the finder around the event's pin
//  window.CCServices.SearchHint    search: "People on Connect offer PA hire", when the words name a service
//  window.CCServices.AdminReview   Admin overview: Kids & care services that wait for a check
//
//  A provider stays a citizen: offering a service never makes anyone a Contributor (founder, 2026-12-22). People reach a
//  provider by Message only. The data rules live in services-lib.tsx and in the database (RLS); this file only paints.
//  Before migration 222 is applied the tables are missing: the finder says nothing is listed yet and Me says so.
// ════════════════════════════════════════════════════════════════════
const h = React.createElement;
const { useState, useEffect, useCallback } = React;
const L = () => window.CCServicesLib;

const STR = {
  offer: 'Offer services',
  preview: 'A preview: you can fill in the form, but it saves only once Offer services goes live.',
  previewSave: 'Not saved: Offer services is not live yet.',
  loadError: 'Your services could not be loaded.',
  add: 'Add a service',
  category: 'Category',
  niche: 'What exactly',
  pick: 'Choose…',
  headline: 'What do you offer?',
  headlineHint: 'Guitar lessons, a PA, fresh bread\u2026',
  fits: 'Fits under',
  elsewhere: 'Somewhere else',
  whereFits: 'Where does it fit best?',
  details: 'A bit more (optional)',
  area: 'Where you work (optional)',
  areaNone: 'Anywhere',
  save: 'Save service',
  saving: 'Saving…',
  cancel: 'Cancel',
  edit: 'Edit',
  remove: 'Remove',
  removeAsk: 'Remove this service?',
  live: 'Live',
  paused: 'Off',
  review: 'Waiting for a check',
  reviewHint: 'Kids & care services are checked by the Connect team before they show, because they work with children.',
  saved: 'Your service is saved.',
  removed: 'The service is removed.',
  off: 'Your services are hidden until you turn them on again.',
  on: 'Your services show again.',
  failed: 'That did not work. Try again.',
  signIn: 'Sign in to offer your services.',
  max: 'You can list up to 20 services.',
  search: 'Type what you need',
  searchGo: 'Search',
  hintWords: (words: string) => 'People on Connect offer \u201c' + words + '\u201d.',
  findTitle: 'Find help for your event',
  findLead: 'People on Connect who offer services for events, nearest first.',
  allOf: (name: string) => 'All of ' + name,
  back: 'Back',
  close: 'Close',
  loading: 'Loading…',
  none: 'Nobody offers this here yet.',
  noneHint: 'Offer it yourself? Turn on Offer services in Me.',
  message: 'Message',
  ownService: 'This is you',
  signInToMessage: 'Sign in to send a message.',
  away: (km: number) => (km < 1 ? 'under 1 km away' : Math.round(km) + ' km away'),
  planTitle: 'Planning an event?',
  planLead: 'Find sound, food, venues, transport and more, from people on Connect.',
  planOpen: 'Find help',
  helpTitle: 'Need help with this event?',
  helpLead: 'See who on Connect offers sound, food, transport and more near your venue. Nothing is booked.',
  helpOpen: 'Find help near the venue',
  hintLead: (name) => 'People on Connect offer ' + name + '.',
  hintOpen: 'See who',
  adminTitle: 'Services to check',
  adminLead: 'Kids & care services wait here until you approve them.',
  approve: 'Approve',
  approved: 'Approved. It shows now.',
  nothingToCheck: 'Nothing waits for a check.',
};

const Icon = (props) => (window.Icon ? h(window.Icon, props) : null);
const toast = (app, text: string, tone?: string) => { if (app && app.toast) app.toast(text, tone || 'gold'); };
const blank = () => ({ categoryId: '', nicheId: '', headline: '', details: '', areaId: '' });

// ── the finder ────────────────────────────────────────────────────

function ProviderRow({ s, app }: { s: any; app: any }) {
  const n = L().niche(s.nicheId);
  const me = app && app.realUser && app.realUser.id === s.providerId;
  const where = [s.areaName, Number.isFinite(s.metres) ? STR.away(s.metres / 1000) : ''].filter(Boolean).join(' \u00b7 ');
  const message = () => {
    if (!app || !app.realUser) { if (app && app.showSignIn) app.showSignIn(); else toast(app, STR.signInToMessage); return; }
    if (app.startConversationWith) app.startConversationWith(s.name, s.photo, false, s.providerId);
  };
  return h('li', { className: 'flex items-start gap-3 p-3 rounded-2xl bg-card border border-border', 'data-svc': 'provider' },
    window.UI && window.UI.Avatar ? h(window.UI.Avatar, { src: s.photo, name: s.name, size: 40 }) : null,
    h('div', { className: 'flex-1 min-w-0' },
      h('p', { className: 'text-sm font-bold text-foreground leading-tight' }, s.name || (n ? n.name : '')),
      h('p', { className: 'text-sm text-foreground/80 mt-0.5' }, s.headline),
      s.details ? h('p', { className: 'text-xs text-muted-foreground mt-1 whitespace-pre-line' }, s.details) : null,
      h('p', { className: 'text-xs text-muted-foreground mt-1' }, [n ? n.name : '', where].filter(Boolean).join(' \u00b7 '))),
    me ? h('span', { className: 'text-xs text-muted-foreground shrink-0' }, STR.ownService)
      : h(window.UI.Button, { type: 'button', size: 'sm', className: 'shrink-0', onClick: message, 'aria-label': STR.message + ' ' + (s.name || '') }, STR.message));
}

/**
 * The finder. `start` opens it at a niche (an id) or a category (an id); `near` ({ lat, lng }) orders the people by how
 * far they work from there.
 */
function Finder({ onClose, near, start, words = '' }: { onClose: Fn; near: any; start: string; words?: string }) {
  const app = window.useApp ? window.useApp() : null;
  const Lib = L();
  const startCat = Lib.category(start) ? start : (Lib.categoryOfNiche(start) || {}).id || '';
  const [cat, setCat] = useState(startCat);
  const [nicheIds, setNicheIds] = useState(() => (Lib.niche(start) ? [start] : []));
  const [state, setState] = useState({ busy: false, list: [], missing: false, error: false });
  const [typed, setTyped] = useState(words);
  const [asked, setAsked] = useState(words);      // the words that were searched for; '' while somebody looks through the list

  useEffect(() => {
    let live = true;
    if (!nicheIds.length && !asked) return undefined;
    setState({ busy: true, list: [], missing: false, error: false });
    (asked ? Lib.findLive(window.CC_SUPABASE, asked) : Lib.listLive(window.CC_SUPABASE, nicheIds))
      .then((r) => { if (live) setState({ busy: false, list: Lib.rank(r.list, near), missing: r.missing, error: false }); })
      .catch(() => { if (live) setState({ busy: false, list: [], missing: false, error: true }); });
    return () => { live = false; };
  }, [nicheIds.join('|'), asked]);   // eslint-disable-line react-hooks/exhaustive-deps

  const category = Lib.category(cat);
  const backTo = () => { if (asked) { setAsked(''); setTyped(''); } else if (nicheIds.length) setNicheIds([]); else setCat(''); };
  const tile = (key: string, icon: string, label: string, onClick: Fn) => h('button', {
    key, type: 'button', onClick, 'data-svc': 'tile',
    className: 'flex items-center gap-2.5 px-3 py-3 rounded-2xl bg-card border border-border text-left hover:bg-muted',
  }, h('span', { className: 'w-8 h-8 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: icon || 'Sparkles', size: 16 })),
  h('span', { className: 'text-sm font-semibold text-foreground' }, label));

  let body;
  if (!asked && !category) {
    body = h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2' }, Lib.CATEGORIES.map((c) => tile(c.id, c.icon, c.name, () => setCat(c.id))));
  } else if (!asked && category && !nicheIds.length) {
    body = h('div', { className: 'grid grid-cols-1 sm:grid-cols-2 gap-2' },
      [tile('all', category.icon, STR.allOf(category.name), () => setNicheIds(category.niches.map((n) => n.id)))]
        .concat(category.niches.map((n) => tile(n.id, category.icon, n.name, () => setNicheIds([n.id])))));
  } else if (state.busy) {
    body = h('p', { className: 'text-sm text-muted-foreground', role: 'status' }, STR.loading);
  } else if (state.error) {
    body = h('p', { className: 'text-sm text-muted-foreground', role: 'status' }, STR.failed);
  } else if (!state.list.length) {
    body = h('div', { className: 'space-y-1', role: 'status', 'data-svc': 'none' },
      h('p', { className: 'text-sm font-semibold text-foreground' }, STR.none),
      h('p', { className: 'text-xs text-muted-foreground' }, STR.noneHint));
  } else {
    body = h('ul', { className: 'space-y-2', role: 'list', 'data-svc': 'providers' }, state.list.map((s) => h(ProviderRow, { key: s.id, s, app })));
  }

  const heading = asked || !category ? STR.findTitle : nicheIds.length === 1 ? (Lib.niche(nicheIds[0]) || {}).name : category.name;
  const O = window.UI.Overlay;
  return h(O, { variant: 'sheet', onClose },
    h('div', { className: 'flex flex-col max-h-[88vh]', 'data-svc': 'finder', role: 'dialog', 'aria-label': heading },
      h('div', { className: 'px-5 pt-4 pb-3 border-b border-border shrink-0 flex items-center gap-2' },
        asked || category ? h('button', { type: 'button', onClick: backTo, 'aria-label': STR.back, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'ChevronLeft', size: 18 })) : null,
        h('div', { className: 'flex-1 min-w-0' },
          h('h3', { className: 'text-foreground text-lg leading-tight font-semibold' }, heading),
          !asked && !category ? h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, STR.findLead) : null),
        h('button', { type: 'button', onClick: onClose, 'aria-label': STR.close, className: 'w-8 h-8 rounded-lg hover:bg-accent/60 flex items-center justify-center text-muted-foreground' }, h(Icon, { name: 'X', size: 16 }))),
      h('div', { className: 'flex-1 overflow-y-auto px-5 py-4 space-y-3' },
        asked || !category ? h('form', { className: 'flex gap-2', role: 'search', onSubmit: (e: React.FormEvent) => { e.preventDefault(); setAsked(typed.trim()); } },
          h('input', { type: 'search', value: typed, placeholder: STR.search, 'aria-label': STR.search, 'data-svc': 'search', className: 'flex-1 min-w-0 px-4 py-2.5 rounded-full bg-card border border-border text-sm text-foreground', onChange: (e: React.ChangeEvent<HTMLInputElement>) => setTyped(e.target.value) }),
          h(window.UI.Button, { type: 'submit' }, STR.searchGo)) : null,
        body)));
}

/** A card that opens the finder: one heading, one line, one button. */
function OpenCard({ title, lead, label, near, start, words, cc }: { title: string; lead: string; label: string; near: any; start?: any; words?: string; cc: string }) {
  const [open, setOpen] = useState(false);
  return h('section', { className: 'p-4 rounded-2xl bg-card border border-border space-y-2', 'data-svc': cc },
    h('div', { className: 'flex items-start gap-2.5' },
      h('span', { className: 'w-9 h-9 rounded-xl flex items-center justify-center shrink-0 bg-accent text-gold-dark' }, h(Icon, { name: 'CalendarHeart', size: 17 })),
      h('div', null,
        h('h3', { className: 'text-sm font-bold text-foreground leading-tight' }, title),
        h('p', { className: 'text-xs text-muted-foreground mt-0.5 leading-relaxed' }, lead))),
    h(window.UI.Button, { type: 'button', variant: 'outline', onClick: () => setOpen(true) }, label),
    open ? h(Finder, { onClose: () => setOpen(false), near, start, words }) : null);
}

function PlanningCard({ near }: { near: any }) {
  return h(OpenCard, { title: STR.planTitle, lead: STR.planLead, label: STR.planOpen, near, cc: 'planning' });
}
function HelpForEvent({ near }: { near: any }) {
  return h(OpenCard, { title: STR.helpTitle, lead: STR.helpLead, label: STR.helpOpen, near, cc: 'event-help' });
}
/** Only when the words of a search name a service, or somebody typed them into one of theirs: one line and a button into the finder. */
function SearchHint({ query, near }: { query: string; near: any }) {
  const ids = L().matchQuery(query);
  const [theirs, setTheirs] = useState('');      // words no niche knows, that somebody's own service holds
  useEffect(() => {
    let live = true;
    setTheirs('');
    if (ids.length) return undefined;
    const wait = window.setTimeout(() => {
      L().findLive(window.CC_SUPABASE, query).then((r) => { if (live && r.list.length) setTheirs(query.trim()); }).catch(() => {});
    }, 350);
    return () => { live = false; window.clearTimeout(wait); };
  }, [query, ids.length]);
  if (!ids.length) return theirs ? h(OpenCard, { key: theirs, title: STR.hintWords(theirs), lead: STR.planLead, label: STR.hintOpen, near, words: theirs, cc: 'search-hint' }) : null;
  const first = L().niche(ids[0]);
  const cat = L().categoryOfNiche(ids[0]);
  const sameCat = ids.filter((id) => L().categoryOfNiche(id) === cat).length > 1;
  const start = sameCat ? cat.id : ids[0];
  const name = sameCat ? cat.name : first.name;
  return h(OpenCard, { title: STR.hintLead(name), lead: STR.planLead, label: STR.hintOpen, near, start, cc: 'search-hint' });
}

// ── what I offer ──────────────────────────────────────────────────

export interface Service { id: string; nicheId: string; headline: string; details: string; areaId: string; areaName: string; status: string }
interface ServiceWords { categoryId: string; nicheId: string; headline: string; details: string; areaId: string; byHand?: boolean; tapped?: boolean }
interface Area { id: string; name: string; level: string; parent_id: string | null }
type AppNow = ReturnType<typeof window.useApp>;
type Load = 'loading' | 'guest' | 'preview' | 'ready' | 'error';

/**
 * What this person offers, for Me and for the portal (each service there is a row with a menu). A service is a person's, not an
 * organisation's. state: 'guest' (signed out), 'preview' (the table is not live yet: a form shows but does not save), 'ready' or 'error'.
 */
function useMine(app: AppNow) {
  const Lib = L();
  const sb = window.CC_SUPABASE;
  const uid = app && app.realUser ? app.realUser.id : '';
  const [list, setList] = useState<Service[]>([]);
  const [state, setState] = useState<Load>('loading');
  const [busy, setBusy] = useState(false);
  const reload = useCallback(async () => {
    if (!uid) { setState('guest'); return; }
    if (!sb) { setState('preview'); return; }
    try {
      const r = await Lib.listMine(sb, uid);
      setList(r.list);
      setState(r.missing ? 'preview' : 'ready');
    } catch (e) { setState('error'); }
  }, [uid]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { reload(); }, [reload]);
  /** Run one change, say how it went, and read the list again. True when it worked. */
  const run = async (change: () => Promise<unknown>, done: string) => {
    if (busy) return false;
    setBusy(true);
    let ok = true;
    try { await change(); toast(app, done); } catch (e) { ok = false; toast(app, STR.failed, 'error'); }
    if (ok) await reload();
    setBusy(false);
    return ok;
  };
  return {
    list, state, busy, reload,
    save: async (words: ServiceWords, was?: Service) => { if (state === 'preview') { toast(app, STR.previewSave); return false; } return run(() => Lib.save(sb, uid, words, was || null), STR.saved); },
    remove: (s: Service) => run(() => Lib.remove(sb, s.id), STR.removed),
    /** on: people find them again; off: they are kept, and nobody finds them. */
    show: (some: Service[], on: boolean) => run(() => Lib.setStatus(sb, some.map((s) => s.id), on ? 'live' : 'paused'), on ? STR.on : STR.off),
  };
}
type Mine = ReturnType<typeof useMine>;
const statusWord = (s: Service) => (s.status === 'review' ? STR.review : s.status === 'paused' ? STR.paused : STR.live);
/** What it is and where: 'PA hire, Pretoria'. */
const lineOf = (s: Service) => [(L().niche(s.nicheId) || { name: '' }).name, s.areaName].filter(Boolean).join(', ');
const wordsOf = (s: Service): ServiceWords => ({ categoryId: (L().categoryOfNiche(s.nicheId) || { id: '' }).id, nicheId: s.nicheId, headline: s.headline, details: s.details, areaId: s.areaId, byHand: true });

/** was: the service that is changed; without it a new one. The portal's pieces (assets/map-v2.css, 4p), on Me and in the portal alike. */
function ServiceForm({ was, mine, onDone }: { was?: Service; mine: Mine; onDone: () => void }) {
  const Lib = L();
  const [f, setF, forget] = window.useKept('service:' + (was ? was.id : 'new'), (): ServiceWords => (was ? wordsOf(was) : blank()));   // not lost when the card closes
  const [areas, setAreas] = useState<Area[]>([]);
  useEffect(() => {
    let live = true;
    Lib.listAreas(window.CC_SUPABASE).then((a: Area[]) => { if (live) setAreas(a); });
    return () => { live = false; };
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const up = (patch: Partial<ServiceWords>) => setF((s: ServiceWords) => Object.assign({}, s, patch));
  const category = Lib.category(f.categoryId);
  // what they type says where it fits; they can say otherwise (founder, 2026-12-26: type a service in)
  const guesses: string[] = Lib.matchQuery(f.headline).slice(0, 3);
  const under = (nicheId: string) => ({ nicheId, categoryId: (Lib.categoryOfNiche(nicheId) || { id: '' }).id });
  const type = (headline: string) => {
    const now: string[] = Lib.matchQuery(headline).slice(0, 3);
    up(f.byHand || (f.tapped && now.indexOf(f.nicheId) !== -1) ? { headline } : Object.assign({ headline, tapped: false }, under(now[0] || '')));
  };
  const lost = !f.byHand && !guesses.length && Lib.cleanHeadline(f.headline).length >= 3;
  const label = (text: string, child: React.ReactNode) => h('label', { 'data-mv2': 'portal-field' }, h('span', null, text), child);
  const select = (text: string, value: string, none: string, onPick: (v: string) => void, options: React.ReactNode) => label(text,
    h('select', { value, 'aria-label': text, onChange: (e: React.ChangeEvent<HTMLSelectElement>) => onPick(e.target.value) }, h('option', { value: '' }, none), options));
  // Province, then its cities and towns, then each town's suburbs, as one grouped list
  const inside = (id: string) => areas.filter((a) => a.parent_id === id);
  const areaGroups = areas.filter((a) => a.level === 'province').map((p) => h('optgroup', { key: p.id, label: p.name }, h('option', { value: p.id }, p.name),
    inside(p.id).map((town) => [h('option', { key: town.id, value: town.id }, town.name)]
      .concat(inside(town.id).map((sub) => h('option', { key: sub.id, value: sub.id }, town.name + ' \u00b7 ' + sub.name))))));
  const send = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (Lib.formReady(f) && await mine.save(f, was)) { forget(); onDone(); }
  };
  return h('form', { 'data-mv2': 'portal-stack', 'data-svc': 'form', onSubmit: send },
    label(STR.headline, h('input', { type: 'text', value: f.headline, maxLength: Lib.HEADLINE_MAX, placeholder: STR.headlineHint, 'aria-label': STR.headline, onChange: (e: React.ChangeEvent<HTMLInputElement>) => type(e.target.value) })),
    !f.byHand && guesses.length ? h('div', { className: 'svc-fits', role: 'group', 'aria-label': STR.fits }, h('small', null, STR.fits),
      guesses.map((id) => h('button', { key: id, type: 'button', 'data-niche': id, 'aria-pressed': id === f.nicheId, onClick: () => up(Object.assign({ tapped: true }, under(id))) }, (Lib.niche(id) || { name: '' }).name)),
      h('button', { type: 'button', 'data-niche': '', onClick: () => up({ byHand: true }) }, STR.elsewhere)) : null,
    lost ? h('small', null, STR.whereFits) : null,
    f.byHand || lost || (category && !guesses.length) ? select(STR.category, f.categoryId, STR.pick, (categoryId) => up({ categoryId, nicheId: '', byHand: true }), Lib.CATEGORIES.map((c) => h('option', { key: c.id, value: c.id }, c.name))) : null,
    category && f.byHand ? select(STR.niche, f.nicheId, STR.pick, (nicheId) => up({ nicheId }), category.niches.map((n) => h('option', { key: n.id, value: n.id }, n.name))) : null,
    category && category.review ? h('small', null, STR.reviewHint) : null,
    label(STR.details, h('textarea', { rows: 3, value: f.details, maxLength: Lib.DETAILS_MAX, 'aria-label': STR.details, onChange: (e: React.ChangeEvent<HTMLTextAreaElement>) => up({ details: e.target.value }) })),
    areas.length ? select(STR.area, f.areaId, STR.areaNone, (areaId) => up({ areaId }), areaGroups) : null,
    h('div', { 'data-mv2': 'cp-actions' },
      h('button', { type: 'submit', 'data-mv2': 'cp-action', 'data-primary': '', disabled: mine.busy || !Lib.formReady(f) }, mine.busy ? STR.saving : STR.save),
      h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => { forget(); onDone(); } }, STR.cancel)));
}

function MyServices({ app }: { app: AppNow }) {
  const mine = useMine(app);
  const { list, state } = mine;
  const [open, setOpen] = window.useKept('services:open', false);       // the switch, before anything is saved
  const [editing, setEditing] = window.useKept('services:editing', '');  // '' | 'new' | a service's id
  const anyOn = list.some((s) => s.status !== 'paused');
  const on = open || anyOn;
  const usable = state === 'ready' || state === 'preview';

  const flip = () => {
    if (state === 'guest') { if (app && app.showSignIn) app.showSignIn(); else toast(app, STR.signIn); return; }
    if (!list.length) { setOpen(!open); setEditing(open ? '' : 'new'); return; }
    mine.show(list, !anyOn);
  };
  const removeOne = (s: Service) => { if (typeof window.confirm !== 'function' || window.confirm(STR.removeAsk)) mine.remove(s); };

  return h('section', { className: 'me-services cn-glass p-4 rounded-2xl space-y-3', 'data-me': 'services' },
    h('div', { className: 'flex items-center gap-3' },
      h('div', { className: 'flex-1' },
        h('h2', { className: 'text-base font-bold text-foreground' }, STR.offer)),
      usable || state === 'guest' ? h('button', {
        type: 'button', role: 'switch', 'aria-checked': on ? 'true' : 'false', 'aria-label': STR.offer, disabled: mine.busy, onClick: flip,
        'data-mv2': 'portal-toggle', 'data-bare': '',
      }, h('i', { 'aria-hidden': 'true' })) : null),
    state === 'guest' ? h('p', { className: 'text-xs text-muted-foreground' }, STR.signIn) : null,
    state === 'preview' ? h('p', { className: 'text-xs text-muted-foreground', 'data-svc': 'preview' }, STR.preview) : null,
    state === 'error' ? h('p', { className: 'text-xs text-muted-foreground' }, STR.loadError) : null,
    state === 'ready' && list.length ? h('ul', { className: 'space-y-2', role: 'list' }, list.map((s) => (editing === s.id
      ? h('li', { key: s.id }, h(ServiceForm, { was: s, mine, onDone: () => setEditing('') }))
      : h('li', { key: s.id, className: 'p-3 rounded-xl bg-card border border-border', 'data-svc': 'mine' },
        h('div', { className: 'flex items-start gap-2' },
          h('div', { className: 'flex-1 min-w-0' },
            h('p', { className: 'text-sm font-semibold text-foreground' }, s.headline),
            h('p', { className: 'text-xs text-muted-foreground mt-0.5' }, [lineOf(s), statusWord(s)].filter(Boolean).join(' \u00b7 '))),
          h('button', { type: 'button', className: 'min-h-[44px] px-2 text-xs font-semibold text-gold-dark', onClick: () => setEditing(s.id) }, STR.edit),
          h('button', { type: 'button', className: 'min-h-[44px] px-2 text-xs font-semibold text-gold-dark', onClick: () => removeOne(s) }, STR.remove)))))) : null,
    usable && on && editing === 'new' ? h(ServiceForm, { mine, onDone: () => { setEditing(''); if (!list.length) setOpen(false); } }) : null,
    usable && on && !editing ? (list.length >= L().MAX_SERVICES
      ? h('p', { className: 'text-xs text-muted-foreground' }, STR.max)
      : h(window.UI.Button, { type: 'button', variant: 'outline', onClick: () => setEditing('new') }, '+ ' + STR.add)) : null);
}

// ── Admin: Kids & care services that wait for a check ─────────────

function AdminReview() {
  const app = window.useApp ? window.useApp() : null;
  const Lib = L();
  const sb = window.CC_SUPABASE;
  const [list, setList] = useState(null);
  const load = useCallback(async () => {
    try { const r = await Lib.listReview(sb); setList(r.missing ? null : r.list); } catch (e) { setList(null); }
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  if (!list) return null;
  const act = async (fn: Fn, s, ok: string) => {
    try { await fn(sb, s.id); toast(app, ok); await load(); } catch (e) { toast(app, STR.failed, 'error'); }
  };
  return h('section', { className: 'px-4 sm:px-5 py-4 space-y-3', 'data-svc': 'admin-review' },
    h('div', null,
      h('h3', { className: 'text-foreground text-base font-semibold' }, STR.adminTitle),
      h('p', { className: 'text-xs text-muted-foreground' }, STR.adminLead)),
    list.length ? h('ul', { className: 'space-y-2', role: 'list' }, list.map((s) => {
      const n = Lib.niche(s.nicheId);
      return h('li', { key: s.id, className: 'p-3 rounded-xl bg-card border border-border' },
        h('p', { className: 'text-sm font-semibold text-foreground' }, s.name + ': ' + s.headline),
        h('p', { className: 'text-xs text-muted-foreground' }, [n ? n.name : '', s.areaName].filter(Boolean).join(' \u00b7 ')),
        s.details ? h('p', { className: 'text-xs text-muted-foreground mt-1 whitespace-pre-line' }, s.details) : null,
        h('div', { className: 'flex gap-2 mt-2' },
          h(window.UI.Button, { type: 'button', size: 'sm', onClick: () => act(Lib.approve, s, STR.approved) }, STR.approve),
          h(window.UI.Button, { type: 'button', size: 'sm', variant: 'outline', onClick: () => { if (typeof window.confirm !== 'function' || window.confirm(STR.removeAsk)) act(Lib.remove, s, STR.removed); } }, STR.remove)));
    })) : h('p', { className: 'text-xs text-muted-foreground' }, STR.nothingToCheck));
}

export const CCServices = { STR, Finder, PlanningCard, HelpForEvent, SearchHint, MyServices, useMine, ServiceForm, lineOf, statusWord, AdminReview };
window.CCServices = CCServices;
