// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — Details: everything people ask about a place or an organisation, on one list (founder, 2026-12-29)
//  ------------------------------------------------------------------
//  "A dynamic and responsive section ... a check list and responsive object more than another wizard." The list says what is answered,
//  what is empty and what may have changed. The listing above it (beside it on a wide screen) is the real page of Connect with the draft in
//  it, so every answer is seen where people will find it, and Explore says where that brings them. A press on the listing, or on one of its
//  empty spots, opens the line it belongs to. How a listing looks is the page editor's (studio.tsx).
//
//    nothing is live by accident     every change waits, has an Undo, and goes up with one button. Leaving asks first
//    nothing is only for show        a line is here when it can be saved and people can see what it says; a count is counted by Explore's own rules
//    paste it once                   an old message or a web page is read on this device (details-read-lib.tsx), checked, then put live
//
//  Opened with app.openCreate(kind, record, { details: true, line }) (create.tsx). Rules: details-lib.tsx. Reading and saving:
//  details-data.tsx. Editors: details-lines.tsx. Words: MapV2Strings.details. Styles: assets/create.css. Tests: details.test.tsx and
//  e2e/details.spec.ts. Public surface: window.DetailsList.
// ════════════════════════════════════════════════════════════════════
import type { Draft, Item, Kind } from './details-lib';
import type { Stored, Who } from './details-data';
import type { Ask, Page } from './details-lines';
import type { Named } from './which-one';

const h = React.createElement;
const { useState, useEffect, useMemo, useRef } = React;
const useBackGuard = window.useBackGuard || function () {};
const L = window.CCDetailsList;
const K = window.PortalKit;
const S = window.Studio;
const C = window.WizardKit;
const F = window.ToolFrame;
const { WhichOne } = window;
const W = () => window.MapV2Strings.details;
const Glyph = (p: { name: string; size: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

const SAID_FOR = 2600;            // ms a word about what just changed stays over the listing
const UNDO_MAX = 60;
const PASTE_MAX = 6000;           // characters of a text that are read
const CHEER_FROM = 3;             // as many changes at once are worth a look at what they made
const FREE = "[role='tab'], summary, [data-mv2='hrow'] [data-dir]";      // what still works in the listing itself (studio.tsx)

/** What the list asks of the app's store (store.tsx), which has no type of its own yet. */
export interface App {
  listingRole: string | null; isContributor: boolean; realUser: { id: string } | null; activeContributorId: string | null; activeContributor: (Item & Page & { slug?: string }) | null;
  contributors: { id: string }[]; ownPlaces: Place[] | null; updatePlace: Who['updatePlace']; updateContributorProfile: Who['updatePage']; readClosedDays: () => void;
  openCreate: (kind: string, item?: unknown, preset?: Record<string, unknown>) => void; toast: (words: string, tone?: string) => void;
}
type Which = '' | 'full' | 'empty' | 'old';
type Place = Item & { status?: string };
interface Props { type: Kind; item: Item; line?: string; onClose: () => void }

/** Where each line is on the page: the parts are studio-lib.tsx's. */
const PART_OF: Record<string, string> = { name: 'name', kind: 'kind', where: 'where', hours: 'hours', book: 'booking', know: 'know', helps: 'guests', story: 'about', offers: 'services', web: 'reach', contact: 'reach' };
const OFFERS_AT = "[data-section='offers'], [data-section='services']";
const CONTACT_AT = "[data-section='contact']";

function lineAt(el: Element, type: Kind): string {
  const gap = el.closest<HTMLElement>('[data-gap]');
  if (gap) return gap.dataset.gap || '';
  const own = el.closest<HTMLElement>('[data-line-of]');
  if (own) return 'x-' + own.dataset.lineOf;
  if (el.closest(OFFERS_AT)) return 'offers';
  if (el.closest(CONTACT_AT)) return 'contact';
  return L.lineOf(type, window.CCStudio.partAt(el, type));
}
/** Where a line is on the page: its empty spot, or what it says. */
function seenAt(line: string): string {
  const own = L.own(line);
  const part = PART_OF[line];
  return ["[data-gap='" + line + "']", own ? "[data-line-of='" + own + "']" : '', line === 'offers' ? OFFERS_AT : '', line === 'contact' ? CONTACT_AT : '', part ? window.CCStudio.seenAs(part) : ''].filter(Boolean).join(', ');
}

// ── the listing ─────────────────────────────────────────────────────
/** The real page with the draft in it. gaps: the lines to show an empty spot for. */
function Stage({ type, item, gaps, open, display, real, onLine }: { type: Kind; item: Item; gaps: { line: string; label: string; icon: string }[]; open: string; display: unknown; real: boolean; onLine: (line: string) => void }) {
  const app = window.useApp();
  const box = useRef<HTMLDivElement>(null);
  S.useSameSpot(box, real);
  const mine = useMemo(() => {
    const one = (g: { line: string; label: string; icon: string }) => h('button', { key: g.line, type: 'button', 'data-mv2': 'dt-gap', 'data-gap': g.line }, Glyph({ name: g.icon, size: 18 }), g.label);
    return Object.assign({}, app, { gap: (at: string): React.ReactNode => { const list = gaps.filter((g) => (at === 'lines' ? L.own(g.line) !== '' : g.line === at)); return list.length ? h(React.Fragment, { key: 'gap-' + at }, list.map(one)) : null; } });
  }, [app, gaps]);
  // what is being answered is in view, and has a line around it
  useEffect(() => {
    const room = box.current;
    if (!room || !open) return undefined;
    const el = Array.from(room.querySelectorAll<HTMLElement>(seenAt(open))).pop();
    if (!el) return undefined;
    el.setAttribute('data-at', '');
    const seat = S.seatOf(el, room);
    const y = seat.top - Math.max(16, (room.clientHeight - seat.tall) / 2.4);
    if (room.scrollTo) room.scrollTo({ top: Math.max(0, y), behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
    return () => el.removeAttribute('data-at');
  }, [open, item]);
  const press = (e: React.MouseEvent<HTMLElement>) => {
    const el = e.target as Element;
    if (el.closest(FREE)) return;
    e.preventDefault();
    e.stopPropagation();
    const line = lineAt(el, type);
    if (line) onLine(line);
  };
  return h('div', { ref: box, 'data-mv2': 'studio-stage', 'data-view': 'page', 'data-preview': '', 'data-change': '', tabIndex: 0, role: 'group', 'aria-label': W().listingLabel, onClickCapture: press },
    h(window.AppContext.Provider, { value: mine }, h(S.Preview, { type, item, display }, h(S.Shown, { type, item, view: 'page' }))));
}

// ── one line ────────────────────────────────────────────────────────
interface LineProps { line: string; ask: Ask; open: boolean; isNew: boolean; old: boolean; oldFrom: string; said: string; name: string; gets: string; skipped: boolean; go: () => void; flip: () => void; skip: () => void; right: () => void }
function Line({ line, ask, open, isNew, old, oldFrom, said, name, gets, skipped, go, flip, skip, right }: LineProps) {
  const N = W();
  const id = React.useId();
  const full = L.filled(line, ask.type, ask.d);
  const sub = skipped ? N.notForUs : old ? N.stillRight(oldFrom) : said || gets;
  const words = [h('span', { key: 'i', 'data-mv2': 'dt-ico', 'aria-hidden': 'true' }, Glyph({ name: L.iconOf(ask.book, line), size: 20 }), full && !old ? h('i', null, Glyph({ name: 'Check', size: 12 })) : null),
    h('span', { key: 'w', 'data-mv2': 'dt-words' }, h('b', { id: id + 'n' }, name), h('small', { id: id + 's' }, sub))];
  const mark = { 'data-mv2': 'dt-line', 'data-line': line, 'data-full': full && !old ? '' : undefined, 'data-old': old ? '' : undefined, 'data-skipped': skipped ? '' : undefined, 'data-open': open ? '' : undefined, 'data-changed': isNew ? '' : undefined };
  if (L.isSwitch(line)) return h('li', mark, h('button', { type: 'button', role: 'switch', 'data-mv2': 'dt-head', 'aria-checked': full ? 'true' : 'false', 'aria-labelledby': id + 'n', 'aria-describedby': id + 's', onClick: flip }, words, h('i', { 'data-mv2': 'dt-switch', 'aria-hidden': 'true' })));
  return h('li', mark,
    h('button', { type: 'button', 'data-mv2': 'dt-head', 'aria-expanded': open ? 'true' : 'false', 'aria-labelledby': id + 'n', 'aria-describedby': id + 's', onClick: go }, words, h('span', { 'data-mv2': 'dt-turn', 'aria-hidden': 'true' }, Glyph({ name: 'ChevronDown', size: 20 }))),
    open ? h('div', { 'data-mv2': 'dt-edit', role: 'group', 'aria-labelledby': id + 'n' },
      old ? h('div', { 'data-mv2': 'wz-chips' }, h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-right': '', onClick: right }, Glyph({ name: 'Check', size: 16 }), N.right)) : null,
      h(window.DetailsLines.Editor, ask),
      !full && !L.isMust(line) && ask.book.live ? h(K.LinkButton, { label: skipped ? N.askAgain : N.notForUs, onClick: skip }) : null) : null);
}

/** What it made, right after it went live: counted, not claimed. */
function Made({ type, item, answered, works, parts, back, close }: { type: Kind; item: Item; answered: number; works: number; parts: number; back: () => void; close: () => void }) {
  const M = W().made;
  const go = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (go.current) go.current.focus({ preventScroll: true }); }, []);
  return h('div', { 'data-mv2': 'dt-made' },
    h('div', { 'data-mv2': 'dt-made-map' }, h(window.ConnectExplore.MapSnapshot), h('div', { 'data-mv2': 'studio-card', inert: true }, h(window.ExploreKit.AsCard, { type, item }))),
    h('div', { 'data-mv2': 'dt-made-end' }, h('h2', { role: 'status' }, M.title),
      h('dl', null, [[answered, M.answered], [works, M.works], [parts, M.parts]].map(([n, words]) => h('div', { key: String(words) }, h('dt', null, words), h('dd', null, n)))),
      h('button', { ref: go, type: 'button', 'data-mv2': 'wz-go', onClick: close }, M.close), h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: back }, M.back)));
}

// ── the whole of it ─────────────────────────────────────────────────
/** Reads it, then draws it: a list that could not be read says so, and can be asked for again. */
function Screen(p: Props) {
  const app: App = window.useApp();
  const book = L.useBook();
  const [stored, setStored] = useState<Stored | null>(null);
  const [state, setState] = useState<'reading' | 'failed' | 'here'>('reading');
  const [again, setAgain] = useState(0);
  const role = app.listingRole || (app.isContributor ? 'owner' : '');
  const manages = role === 'owner' || role === 'editor';
  const display = K.useDisplay(manages ? app.activeContributorId : '');
  const who: Who = {
    type: p.type, item: p.item, uid: (app.realUser && app.realUser.id) || '', slug: (app.activeContributor && app.activeContributor.slug) || '', isOwner: role === 'owner',
    updatePlace: app.updatePlace, updatePage: app.updateContributorProfile, saveButtons: (keys) => display.save('profile', 'button', keys),
  };
  useEffect(() => {
    if (!book) return undefined;
    let on = true;
    setState('reading');
    window.CCDetailsData.read(who, book).then((x) => { if (on) { setStored(x); setState('here'); } }, () => { if (on) setState('failed'); });
    return () => { on = false; };
  }, [book, again]);     // eslint-disable-line react-hooks/exhaustive-deps -- one listing for as long as it is open
  if (state === 'here' && stored && book) return h(List, { ...p, app, book, stored, who, role, manages, display });
  return h(F.Waiting, { title: W().all, about: called(app, p.item), failed: state === 'failed', again: () => { L.forget(); setAgain((n) => n + 1); }, onClose: p.onClose });
}
/** Whose details these are. A place that is called like another one of theirs says where it is. */
const called = (app: App, item: Item) => WhichOne.tellApart(item as Named, (app.activeContributor ? [app.activeContributor as Item] : []).concat(app.ownPlaces || []) as Named[]);

/** Whose list it is, on one line whether there is one place or fifty: a press opens their page and every place, to search once there are many. */
function Whose({ app, on, name, open, setOpen, pick }: { app: App; on: string; name: string; open: boolean; setOpen: (on: boolean) => void; pick: (kind: Kind, id: string) => void }) {
  const N = window.MapV2Strings.which;
  const page = app.activeContributor;
  const places = WhichOne.inOrder((app.ownPlaces || []) as Named[]);
  if (!places.length) return null;
  const go = (kind: Kind, id: string) => { setOpen(false); if (id !== on) pick(kind, id); };
  return h('div', { 'data-mv2': 'wo' },
    h('button', { type: 'button', 'data-mv2': 'wo-open', 'aria-haspopup': 'dialog', 'aria-label': N.label + ' ' + name, onClick: () => setOpen(true) },
      Glyph({ name: page && page.id === on ? 'House' : 'MapPin', size: 18 }), h('span', null, name), Glyph({ name: 'ChevronDown', size: 18 })),
    open ? h(K.Pull, { title: N.label, over: true, onClose: () => setOpen(false) }, h('div', { 'data-mv2': 'wo' },
      page ? h('section', { 'aria-label': N.page }, h('h3', null, N.page), h('div', { 'data-mv2': 'wz-row' }, h(C.Chip, { label: page.name || '', icon: 'House', on: page.id === on, go: () => go('contributor', page.id), hook: { 'data-whose': page.id } }))) : null,
      h('section', { 'aria-label': N.places }, h('h3', null, N.places), h(WhichOne.List, { places, on: [on], pick: (id) => go('place', id) })))) : null);
}

interface ListProps extends Props { app: App; book: NonNullable<ReturnType<typeof L.useBook>>; stored: Stored; who: Who; role: string; manages: boolean; display: ReturnType<typeof K.useDisplay> }
function List({ type, item, line: asked, onClose, app, book, stored, who, role, manages, display }: ListProps) {
  const N = W();
  const [was, setWas] = useState<Draft>(stored.draft);              // as it is live
  const [d, setD] = useState<Draft>(stored.draft);
  const [checked, setChecked] = useState(stored.checked);
  const ids = useRef(stored.ids);
  const [past, setPast] = useState<Draft[]>([]);
  const typing = useRef('');                                         // the field that is being typed in: a whole word is one step back
  const [open, setOpen] = useState('');
  const [which, setWhich] = useState<Which>('');                    // '' is the whole list
  const [face, setFace] = useState<'listing' | 'explore'>('listing');
  const [visitor, setVisitor] = useState(false);
  const [small, setSmall] = useState(false);                         // the list is a strip at the bottom
  const [full, setFull] = useState(false);                           // or the whole screen
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [waits, setWaits] = useState(0);                             // a spot on the map whose address is being read
  const [made, setMade] = useState(false);
  const [choosing, setChoosing] = useState(false);                   // whose list it is
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  const [told, setTold] = useState<{ words: string; n: number } | null>(null);
  const [dark, setDark] = useState(document.documentElement.getAttribute('data-theme') === 'dark');
  const wide = F.useWide();
  const room = F.useRoom();
  const tags = window.CCTags.useBook();
  const choices = window.CCDetails.useChoices(type);
  const list = useRef<HTMLDivElement>(null);
  const now = useRef(Date.now()).current;

  // the buttons on their page are read on their own (portal-kit.tsx); every step back gets them too
  const page = type === 'contributor' && display.value && display.value.profile;
  const shown: string[] | null = page && page.button ? page.button.show : null;
  useEffect(() => {
    if (!shown) return;
    const join = (x: Draft) => (x.buttons ? x : { ...x, buttons: shown });
    setWas(join); setD(join); setPast((l) => l.map(join));
  }, [!!shown]);     // eslint-disable-line react-hooks/exhaustive-deps

  const base = useMemo(() => ((type === 'place' ? app.ownPlaces || [] : [app.activeContributor]) as (Item | null)[]).find((x) => !!x && x.id === item.id) || item, [type, item, app.ownPlaces, app.activeContributor]);
  const since = String(base.createdAt || '');
  const seen = useMemo(() => L.itemOf(type, d, base, book), [type, d, base, book]);
  const partsFor = (x: Draft) => {
    const row = window.ExploreLib.rowFor(type, (x === d ? seen : L.itemOf(type, x, base, book)) as unknown as Parameters<typeof window.ExploreLib.rowFor>[1], now, app.contributors);
    const parts = row ? window.ExploreLib.partsOf(row, now) : [];
    // the owner's own services are found under Find a service, with or without a listing
    return { row, parts: (x.services || []).some((s) => s.status === 'live') && parts.indexOf('service') === -1 ? parts.concat('service') : parts };
  };
  const found = useMemo(() => partsFor(d), [seen, d.services, app.contributors, tags]);     // eslint-disable-line react-hooks/exhaustive-deps

  const lines = useMemo(() => L.linesFor(type, d, book, { kind: role === 'editor' }).filter((l) => (l !== 'tags' || tags.live) && ((l !== 'know' && l !== 'book') || choices.live)), [type, d, book, role, tags.live, choices.live]);
  const isOld = (l: string) => L.stale(l, type, d, book, checked, since, now);
  const skipped = (l: string) => d.skip.indexOf(l) !== -1 && !L.filled(l, type, d);
  const counted = lines.filter((l) => !L.isSwitch(l) && !skipped(l));
  const empty = counted.filter((l) => !L.filled(l, type, d));
  const old = lines.filter(isOld);
  const dirty = L.changed(type, was, d, lines);
  const nameOf = (l: string) => { const k = L.kindOf(book, l); return k ? k.label : N.line[type][l]; };
  const getsOf = (l: string) => { const k = L.kindOf(book, l); return k ? (k.how === 'link' ? N.getsYours.link(k.button) : N.getsYours[k.how]) : N.gets[type][l]; };
  const tell = (words: string) => setTold((t) => ({ words, n: (t ? t.n : 0) + 1 }));
  useEffect(() => { if (!told) return undefined; const t = window.setTimeout(() => setTold(null), SAID_FOR); return () => window.clearTimeout(t); }, [told]);

  // ── changing it ──
  /** What an answer switched on: its button, "open now", or where it is found from now on. */
  const answerBack = (from: Draft, to: Draft, l: string) => {
    const before = L.worksOf(type, from);
    const works = L.worksOf(type, to).filter((x) => before.indexOf(x) === -1);
    const parts = partsFor(from).parts;
    const more = partsFor(to).parts.filter((x) => parts.indexOf(x) === -1);
    if (works.length) tell(N.worksNow(works.map((x) => N.works[x]).join(works.length > 2 ? ', ' : N.and), works.length > 1));
    else if (l === 'hours' && !L.filled(l, type, from) && L.filled(l, type, to) && window.MapV2Time.parseHours(to.form.openHours || '')) tell(N.openNow);
    else if (more.length) tell(more.length === 1 ? N.partNow(window.ExploreLib.partName(more[0])) : N.partsNow(more.length));
    else if (!L.filled(l, type, from) && L.filled(l, type, to)) tell(N.onIt);
  };
  const change = (patch: Partial<Draft>, l: string, typed?: string) => {
    const next = { ...d, ...patch };
    if (l && patch.skip === undefined && L.filled(l, type, next)) next.skip = next.skip.filter((x) => x !== l);
    const key = typed ? l + ':' + typed : '';
    if (!key || typing.current !== key) setPast((p) => p.concat(d).slice(-UNDO_MAX));
    typing.current = key;
    setD(next);
    if (l) answerBack(d, next, l);
    if (l === 'tags' && !wide) setFace('explore'); else if (l) setFace('listing');
  };
  const undo = () => { const last = past[past.length - 1]; if (!last) return; typing.current = ''; setPast(past.slice(0, -1)); setD(last); };
  const flip = (l: string) => {
    if (l === 'collab') change({ form: { ...d.form, openToCollaborate: !d.form.openToCollaborate } }, l);
    else if (type === 'place') change({ form: { ...d.form, volunteeringEnabled: !d.form.volunteeringEnabled } }, l);
    else { const key = l === 'team' ? 'apply' : 'volunteer'; change({ buttons: window.CCPortal.toggled(d.buttons || [], key) }, l); }
  };

  // ── moving about ──
  const into = (l: string) => window.requestAnimationFrame(() => {
    const el = list.current && list.current.querySelector<HTMLElement>("[data-line='" + l + "']");
    if (!el || !list.current) return;
    const y = el.getBoundingClientRect().top - list.current.getBoundingClientRect().top + list.current.scrollTop - 8;
    if (list.current.scrollTo) list.current.scrollTo({ top: y, behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
  });
  const goTo = (l: string, from?: boolean) => {
    if (lines.indexOf(l) === -1) return;
    typing.current = '';
    const next = open === l && !from ? '' : l;
    if (from) { setWhich(''); setSmall(false); setPasting(false); }
    if (L.isSwitch(l)) setOpen(''); else setOpen(next);
    if (next && !wide) setFace(l === 'tags' ? 'explore' : 'listing');
    if (next) into(l);
  };
  useEffect(() => { if (asked) goTo(asked, true); }, []);     // eslint-disable-line react-hooks/exhaustive-deps
  // the keyboard is up: what is being answered stays in sight above it
  useEffect(() => { if (room.typing && open) into(open); }, [room.typing]);     // eslint-disable-line react-hooks/exhaustive-deps

  // ── paste it once ──
  const sort = () => {
    const known = { type, category: d.form.category, tags, know: choices.know, book, accounts: window.DATA.SOCIAL_PLATFORMS };
    const { draft, lines: got } = window.CCDetailsRead.put(window.CCDetailsRead.read(text.slice(0, PASTE_MAX), known), d, type, { tags: tags.most.find });
    const real = got.filter((l) => lines.indexOf(l) !== -1);
    setPasting(false); setOpen(''); setWhich(''); setFull(false);
    if (!real.length) { tell(N.pasteNone); return; }
    typing.current = '';
    setPast((p) => p.concat(d).slice(-UNDO_MAX));
    setD(draft); setText('');
    tell(N.pasteDone(real.length));
    if (list.current) list.current.scrollTop = 0;
  };

  // ── putting it live ──
  const putLive = async (then?: () => void) => {
    if (busy || waits > 0) return;
    if (type === 'place' && !L.filled('name', type, d)) { setLeaving(null); app.toast(N.nameFirst, 'gold'); goTo('name', true); return; }
    if (d.form.needsConfirm) { setLeaving(null); app.toast(N.pin, 'gold'); goTo('where', true); return; }
    const off = L.dayless(d, book, dirty);
    if (off) { setLeaving(null); app.toast(N.dayFirst(off.name), 'gold'); goTo(off.line, true); return; }
    const bad = L.wrongLinks(d, book, dirty)[0];
    if (bad) { setLeaving(null); app.toast(N.fixLink, 'gold'); goTo(bad, true); return; }
    setBusy(true);
    const many = dirty.length;
    const r = await window.CCDetailsData.save(who, book, was, d, dirty, ids.current);
    ids.current = r.ids;
    const day = L.dayOf(Date.now());
    if (book.live) setChecked((c) => ({ ...c, ...Object.fromEntries(dirty.filter((l) => r.failed.indexOf(l) === -1).map((l) => [l, day])) }));
    // what is live now is what there is to go back to; a part that did not go up is still a change
    setWas(r.draft);
    setD(r.failed.length ? { ...d, right: r.draft.right, services: r.failed.indexOf('offers') === -1 ? r.draft.services : d.services } : r.draft);
    setPast([]);
    typing.current = '';
    window.ListingLines.forgetOne(type, item.id);
    if (type === 'place') app.readClosedDays();
    if (who.slug && window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(who.slug);
    setBusy(false); setLeaving(null);
    if (r.failed.length) { app.toast(N.some, 'red'); goTo(r.failed[0], true); return; }
    if (then) then();
    else if (many >= CHEER_FROM) { setOpen(''); setMade(true); }
  };
  /** Changes that are not live are asked about before anything takes their place. */
  const away = (go: () => void) => { if (dirty.length && !busy) setLeaving(() => go); else if (!busy) go(); };
  const pull = F.usePull(N.all, { small, setSmall, full, setFull, wide });
  const inner = pasting || !!open ? 1 : 0;
  const back = () => { if (pasting) { setPasting(false); setFull(false); } else setOpen(''); };
  useBackGuard(true, () => {
    if (leaving) { setLeaving(null); return 'stay'; }
    if (made) { setMade(false); return 'stay'; }
    if (dirty.length || busy) { away(onClose); return 'stay'; }
    return onClose();
  });
  const { card, heading } = K.useDialog({ onClose: () => { if (made) setMade(false); else if (inner) window.history.back(); else away(onClose); }, onBack: () => {}, guarded: false, covered: !!leaving || choosing });
  // the other look, for as long as this is open
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    return () => document.documentElement.setAttribute('data-theme', window.MapV2 ? window.MapV2.resolvedTheme() : 'light');
  }, [dark]);

  // their page and each of their places have a list of their own
  const pick = (kind: Kind, id: string) => {
    const next = kind === 'contributor' ? app.activeContributor : (app.ownPlaces || []).find((x) => x.id === id);
    if (next) away(() => app.openCreate(kind, next, { details: true }));
  };

  const gaps = useMemo(() => (visitor ? [] : lines.filter((l) => !L.filled(l, type, d) && !skipped(l)).map((l) => ({ line: l, label: nameOf(l), icon: L.iconOf(book, l) }))), [visitor, lines, d, type, book]);     // eslint-disable-line react-hooks/exhaustive-deps
  const ask = (l: string): Ask => ({
    line: l, type, d, book, item: seen, own: type === 'place' ? (app.activeContributor as Page | null) : null, isOwner: role === 'owner', know: choices.know, tags,
    ctx: { app, item: seen, places: [], manages }, set: (patch, typed) => change(patch, l, typed), wait: (by) => setWaits((n) => Math.max(0, n + by)), full: tell,
    // a service was given more words in a form that saves on its own: both what is live and the draft follow
    reload: () => { window.CCDetailsData.readServices(who, book.live).then((s) => { if (!s) return; setWas((x) => ({ ...x, services: s })); setD((x) => ({ ...x, services: (x.services || []).map((y) => s.find((z) => z.id === y.id) || y) })); }).catch(() => {}); },
  });

  if (made) return ReactDOM.createPortal(h('div', { ref: card, 'data-mv2': 'dt', 'data-done': '', role: 'dialog', 'aria-modal': 'true', 'aria-label': N.title },
    h(Made, { type, item: seen, answered: lines.filter((l) => L.filled(l, type, d)).length, works: L.worksOf(type, d).length, parts: found.parts.length, back: () => setMade(false), close: onClose })), document.body);

  const done = counted.filter((l) => empty.indexOf(l) === -1);
  const showing = which === 'full' ? lines.filter((l) => done.indexOf(l) !== -1 || l === open) : which === 'empty' ? lines.filter((l) => empty.indexOf(l) !== -1 || l === open) : which === 'old' ? lines.filter((l) => old.indexOf(l) !== -1 || l === open) : lines;
  const groups = Array.from(new Set(showing.map(L.groupOf)));
  const cat = window.DATA.getItemCategory({ type, category: d.form.category });
  const filters: [Which, string, number][] = [['full', N.filter.full(done.length), done.length], ['empty', N.filter.empty(empty.length), empty.length], ['old', N.filter.old(old.length), old.length]];
  const folded = small && !wide;
  const covering = full && !wide;
  const explore = h('div', { 'data-mv2': 'dt-explore', role: 'group', 'aria-label': N.exploreLabel }, h(C.InExplore, found));

  return ReactDOM.createPortal(h('div', {
    ref: card, 'data-mv2': 'dt', 'data-typing': room.typing && !wide ? '' : undefined, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'dt-t',
    style: room.px && !wide ? ({ '--wz-h': room.px + 'px' } as Record<string, string>) : undefined,
  },
    h(window.ExploreKit.Levels, { n: inner, back }),
    h('header', { 'data-mv2': 'dt-top', inert: covering },
      h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': N.close, onClick: () => away(onClose) }, Glyph({ name: 'X', size: 20 })),
      wide ? h('span', { 'data-mv2': 'dt-name' }, called(app, base) || N.title) : h('div', { 'data-mv2': 'dt-faces', role: 'group', 'aria-label': N.faces.label },
        h('button', { type: 'button', 'aria-pressed': face === 'listing' ? 'true' : 'false', onClick: () => setFace('listing') }, N.faces.listing),
        h('button', { type: 'button', 'aria-pressed': face === 'explore' ? 'true' : 'false', onClick: () => setFace('explore') }, N.faces.explore(found.parts.length))),
      h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': N.visitor, 'aria-pressed': visitor ? 'true' : 'false', title: N.visitor, onClick: () => setVisitor(!visitor) }, Glyph({ name: 'Eye', size: 20 })),
      h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': dark ? window.MapV2Strings.studio.theme.toLight : window.MapV2Strings.studio.theme.toDark, onClick: () => setDark(!dark) }, Glyph({ name: dark ? 'Sun' : 'Moon', size: 20 }))),
    h('section', { 'data-mv2': 'dt-stage', 'data-visitor': visitor ? '' : undefined, inert: covering },
      wide || face === 'listing' ? h(Stage, { type, item: seen, gaps, open, display: display.value, real: folded, onLine: (l) => goTo(l, true) }) : null,
      wide || face === 'explore' ? explore : null),
    h('p', { 'data-mv2': 'dt-told', role: 'status' }, told ? h('span', { key: told.n }, Glyph({ name: 'Check', size: 18 }), told.words) : null),
    // while it goes live nothing on it changes: a word typed now would be in neither draft
    h('section', { 'data-mv2': 'dt-list', 'data-small': folded ? '' : undefined, inert: busy, ...pull.seen },
      h('div', { 'data-mv2': 'dt-hed', ...pull.bar }, pull.handle,
        h('div', null, h('h2', { id: 'dt-t', ref: heading, tabIndex: -1 }, pasting ? N.pasteTitle : N.all),
          wide ? null : h('button', { type: 'button', 'data-mv2': 'dt-fold', 'aria-expanded': folded ? 'false' : 'true', 'aria-label': folded ? N.unfold : N.fold, onClick: () => setSmall(!small) }, Glyph({ name: folded ? 'ChevronUp' : 'ChevronDown', size: 20 }))),
        pasting ? null : h('p', { 'data-mv2': 'dt-count' }, h('span', { role: 'status' }, N.done(done.length, counted.length)), h('span', { 'data-mv2': 'dt-bars', 'aria-hidden': 'true' }, lines.filter((l) => !L.isSwitch(l)).map((l) => h('i', { key: l, 'data-full': L.filled(l, type, d) && !isOld(l) ? '' : undefined, 'data-old': isOld(l) ? '' : undefined, 'data-skipped': skipped(l) ? '' : undefined }))))),
      // one row, and only while the list is open: what is pressed shows alone, and pressing it again brings the whole list back
      folded || pasting ? null : h('div', { 'data-mv2': 'dt-nav', role: 'group', 'aria-label': N.filter.label },
        filters.filter(([id, , n]) => n > 0 || which === id).map(([id, label]) => h('button', { key: id, type: 'button', 'data-mv2': 'wz-chip', 'data-which': id, 'aria-pressed': which === id ? 'true' : 'false', onClick: () => { setWhich(which === id ? '' : id); setOpen(''); if (list.current) list.current.scrollTop = 0; } }, label)),
        h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', 'data-paste': '', onClick: () => { setOpen(''); setPasting(true); if (!wide) setFull(true); } }, Glyph({ name: 'ClipboardPaste', size: 16 }), N.paste)),
      folded ? null : pasting ? h('div', { 'data-mv2': 'dt-paste' },
        h(C.Area, { rows: 6, value: text, maxLength: PASTE_MAX, 'aria-label': N.pasteTitle, placeholder: N.pasteHint, onChange: (e) => setText(e.target.value) }),
        h('button', { type: 'button', 'data-mv2': 'wz-go', disabled: !text.trim(), onClick: sort }, N.pasteGo))
        : h('div', { ref: list, 'data-mv2': 'dt-scroll' },
          h(Whose, { app, on: item.id, name: called(app, base), open: choosing, setOpen: setChoosing, pick }),
          groups.map((g) => h(React.Fragment, { key: g }, h('h3', { 'data-mv2': 'wz-h' }, g === 'yours' ? N.yours(cat ? cat.name : '') : N.groups[g as keyof typeof N.groups]),
            h('ul', { 'data-mv2': 'dt-lines', role: 'list' }, showing.filter((l) => L.groupOf(l) === g).map((l) => h(Line, {
              key: l, line: l, ask: ask(l), open: open === l, isNew: dirty.indexOf(l) !== -1, old: isOld(l), oldFrom: checked[l] ? new Date(checked[l] + 'T12:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }) : '',
              said: window.DetailsLines.summary(l, { type, d, book, know: choices.know, tags }), name: nameOf(l), gets: getsOf(l), skipped: skipped(l),
              go: () => goTo(l), flip: () => flip(l), right: () => { change({ right: d.right.concat(l) }, ''); setOpen(''); tell(N.checkedToday); },
              skip: () => { change({ skip: skipped(l) ? d.skip.filter((x) => x !== l) : d.skip.concat(l) }, ''); setOpen(''); },
            })))))),
      // in the strip only while there is something to undo or to put live
      folded && !past.length && !dirty.length ? null : h('footer', { 'data-mv2': 'dt-foot' },
      past.length && !pasting ? h('button', { type: 'button', 'data-mv2': 'wz-round', 'data-undo': '', 'aria-label': N.undo, title: N.undo, disabled: busy, onClick: undo }, Glyph({ name: 'Undo2', size: 20 })) : null,
      pasting ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => { setPasting(false); setFull(false); } }, N.made.back)
        : h('button', { type: 'button', 'data-mv2': 'wz-go', 'data-live': '', disabled: !dirty.length || busy || waits > 0, onClick: () => putLive() }, busy ? N.saving : dirty.length ? N.live(dirty.length) : N.nothing))),
    leaving ? h(K.Pull, { title: window.MapV2Strings.studio.leave.title, over: true, guarded: false, onClose: () => setLeaving(null) }, h('div', { 'data-mv2': 'portal-stack' },
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy, onClick: () => putLive(leaving) }, busy ? N.saving : window.MapV2Strings.studio.leave.yes),
      h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => setLeaving(null) }, window.MapV2Strings.studio.leave.stay),
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: leaving }, window.MapV2Strings.studio.leave.no))) : null), document.body);
}

export const DetailsList = { Screen, lineAt, seenAt };
window.DetailsList = DetailsList;
