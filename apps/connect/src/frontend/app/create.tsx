// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — a new event or a new place: say it once, watch it come together (founder, 2026-12-29, "that's phenomenal")
//  ------------------------------------------------------------------
//  "One singular place to complete the entire job ... as compact, as simple, as illustrative and as automated as possible", with a
//  preview like WhatsApp's: it shows how it will look to other people, right above the keyboard, and answers as they type.
//
//    one sentence      what they are adding, in their own words. The day, the time, the place, the price, what to bring and the tags are
//                      picked out of it (wizard-lib.tsx), and what nobody said is guessed from what they had before. A guess says so
//    what is left      a question only for what the sentence did not settle, then a photo, a few more words, what it is found by, anything
//                      else, and one button. Any of them can be passed over; nothing is demanded but a name, a day, a place and a kind
//    the preview       the real card, pull-up and page of Connect with this listing in it (studio.tsx), or the parts of Explore it will be
//                      in. It follows the question, a press on it opens the question it belongs to. It folds away, and goes all the way up
//
//  Back goes one question at a time, with everything typed still there. Leaving altogether keeps a draft, or asks when there is none to
//  keep. What goes up is exactly what the page editor's form holds (studio-lib.tsx), so a draft, a copy and an edit are one thing.
//
//  An event, a place or the Contributor's own page that is already up opens straight in the page editor. The shell draws this from
//  app.openCreate(kind, record, preset) (store.tsx), and it lives in the later script, so nobody waits for it on the way in.
//  Words: MapV2Strings.wizard and .studio. Styles: assets/create.css. Public surface: window.CreateFlow.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';
import type { Kind, Known, Said, Step } from './wizard-lib';
import type { Words } from './tags-lib';
import type { Row } from './explore-lib';

const h = React.createElement;
const { useState, useRef, useEffect, useMemo, useCallback } = React;
const useBackGuard = window.useBackGuard || function () {};
const K = window.PortalKit;
const L = window.CCStudio;
const Z = window.CCWizard;
const S = window.Studio;
const T = () => window.MapV2Strings.studio;
const W = () => window.MapV2Strings.wizard;
const { Row: Line, Tog, Pull } = K;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

const COPIES = 6;                 // listings offered to copy: the latest ones
const DAYS_SHOWN = 21;            // days side by side; any other is a date field away
const PICS = 5;                   // photos of theirs offered as a cover
const MIN_ROOM = 0.68;            // less of the screen than this left while a field is in use: the keyboard is up
const AFTER_PRESS = 300;          // ms from a press to the moment the layout may answer it
const LOOK_UP_AFTER = 900;        // ms without a letter before an address is looked up

type Item = Parameters<typeof window.ExploreLib.rowFor>[1];
type Form = Record<string, any>;  // the form of studio-lib.tsx, which has a shape for each kind
interface Listed { id: string; name?: string; title?: string; category?: string; address?: string; lat?: number | null; lng?: number | null; coverPhoto?: string; startsAt?: string; createdAt?: string; status?: string }
interface Cohost { id: string; name: string }
interface Org { id: string; name: string; slug?: string; category?: string; coverPhotos?: { url?: string }[] }
/** What the wizard asks of the app's store (store.tsx), which has no type of its own yet. */
interface App {
  listingRole: string | null; isContributor: boolean; realUser: { id: string } | null; user: { id?: string; name?: string } | null;
  activeContributorId: string | null; activeContributor: Org | null; contributors: Org[]; ownEvents: Listed[]; ownPlaces: Listed[]; places: import('./explore-lib').PlaceIn[];
  createPreset: Form | null; nav: { page: string };
  openCreate: (kind: string, item?: unknown, preset?: Form) => void; closeCreate: () => void; go: (page: string, params?: Form) => void; toast: (words: string, tone?: string) => void;
  createEvent: (form: Form, done: (ok: boolean, row?: { id: string }) => void) => void; createPlace: (form: Form, done: (ok: boolean, row?: { id: string }) => void) => void;
  createNewsPost: (post: { title: string; body: string }) => void; findEvent: (id: string) => Listed | null; findPlace: (id: string) => Listed | null; shareLink: (to: { page: string; params: { id: string } }) => void;
}
type View = 'map' | 'pull' | 'page' | 'find';

// ── what it starts from ─────────────────────────────────────────────
/** A draft, another listing, a Let's idea, a day of the calendar, one of their places, or nothing at all. */
function beginning(kind: Kind, preset: Form | null, places: Listed[]): Form {
  const p = preset || {};
  const form: Form = p.draft ? L.fromDraft(kind, p.draft.form) : p.copy ? L.copyOf(kind, p.copy) : L.formOf(kind, null);
  const starter = kind === 'event' && window.LETS ? window.LETS.starterById(p.letsStarter) : null;
  if (starter) Object.assign(form, { letsStarter: starter.id, title: p.title || starter.label, category: starter.category, every: p.every || '' }, p.near ? { lat: p.near.lat, lng: p.near.lng, needsConfirm: true } : null);
  if (p.date) form.date = p.date;
  if (p.words) form.description = p.words;
  const at = p.placeId ? places.find((x) => x.id === p.placeId) : null;
  if (at) Object.assign(form, { placeId: at.id, location: at.name, address: at.address || '', lat: at.lat, lng: at.lng });
  return form;
}
const nameOf = (kind: Kind) => (kind === 'event' ? 'title' : 'name');
const WHERE = ['location', 'address', 'placeId', 'lat', 'lng', 'needsConfirm'];
/** The name a field goes by among what somebody settled by hand (wizard-lib.tsx fillIn). */
const settled = (field: string) => (WHERE.indexOf(field) !== -1 ? 'where' : field === 'gallery' ? 'coverPhoto' : field === 'dates' || field === 'times' ? 'every' : field);
/** What a form that did not start empty already says: a sentence never takes that away again. The name stays open: it is in the sentence. */
function already(kind: Kind, form: Form): Set<string> {
  const empty: Form = L.formOf(kind, null);
  return new Set(Object.keys(form).filter((k) => k !== nameOf(kind) && !L.same(form[k], empty[k])).map(settled));
}
/** The first paragraph is what a card has room for; the rest is for the full page. */
const shortOf = (text: string) => text.split(/\n\s*\n/)[0];
const longOf = (text: string) => text.slice(shortOf(text).length).replace(/^\s*\n\s*\n/, '');
const joined = (short: string, long: string) => [short.replace(/\n\s*\n/g, '\n').trimEnd(), long].filter((x) => x.trim()).join('\n\n');

/** The covers of an organisation's own page. */
const coversOf = (org: { coverPhotos?: { url?: string }[] } | null): string[] => ((org && org.coverPhotos) || []).map((c) => c.url || '').filter(Boolean);

// ── the pieces of a question ────────────────────────────────────────
function Chip({ label, on, icon, guess, go, hook }: { label: string; on?: boolean; icon?: string; guess?: boolean; go: () => void; hook?: Record<string, string> }) {
  return h('button', { type: 'button', 'data-mv2': 'wz-chip', 'aria-pressed': on === undefined ? undefined : on ? 'true' : 'false', 'data-guess': guess ? '' : undefined, onClick: go, ...hook }, icon ? h(Glyph, { name: icon, size: 16 }) : null, label);
}
const Chips = ({ label, children, row }: { label: string; children?: ReactNode; row?: boolean }) => h('div', { 'data-mv2': row ? 'wz-row' : 'wz-chips', role: 'group', 'aria-label': label }, children);
const Head = ({ children }: { children?: ReactNode }) => h('h3', { 'data-mv2': 'wz-h' }, children);
const dayName = (d: Date) => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
type Typed = { target: { value: string } };
/** A text field as tall as what is in it. field-sizing (create.css) does that in Chrome; elsewhere it is measured. */
function Area({ big, field, ...more }: { big?: boolean; field?: { current: HTMLTextAreaElement | null }; rows: number; value: string; maxLength?: number; 'aria-label': string; placeholder?: string; onChange: (e: Typed) => void }) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ref = field || own;
  useEffect(() => {
    const el = ref.current;
    if (!el || !window.CSS || !window.CSS.supports || window.CSS.supports('field-sizing', 'content')) return;
    el.style.height = 'auto';
    el.style.height = el.scrollHeight + 3 + 'px';          // its own borders
  }, [more.value]);     // eslint-disable-line react-hooks/exhaustive-deps
  return h('textarea', { ref, 'data-mv2': 'wz-say', 'data-small': big ? undefined : '', ...more });
}

/** Everything a question can read and change. */
interface Ask {
  kind: Kind; form: Form; set: (patch: Form) => void; text: string; say: (t: string) => void; said: Said; guess: string[]; go: (s: Step) => void; open: (part: string) => void;
  item: Form; groups: Parameters<typeof window.Arrange.live>[0];
  known: Known; app: App; manages: boolean; isOwner: boolean; asMe: boolean; wait: (by: 1 | -1) => void; begin: (preset: Form) => void; turn: (kind: Kind) => void;
}

/** What was picked out of the sentence, and what was guessed. A press opens the question it belongs to. */
function Got({ a }: { a: Ask }) {
  const { form: f, guess, kind } = a;
  const N = W();
  const is = (field: string) => guess.indexOf(field) !== -1;
  const cost = a.known.cost.find((c) => f.details && c.id === f.details.cost);
  const list: { id: string; icon: string; label: string; step: Step; guess?: boolean }[] = [];
  const add = (id: string, icon: string, label: string | false | undefined, step: Step, guessed?: boolean) => { if (label) list.push({ id, icon, label, step, guess: guessed }); };
  if (kind === 'event') {
    add('day', 'CalendarDays', !!f.date && dayName(new Date(f.date + 'T12:00')), 'when');
    add('time', 'Clock', f.time, 'when');
    add('end', 'Clock', !!f.time && !!f.endTime && N.ends(f.endTime), 'when', is('endTime'));
    add('every', 'Repeat', f.every && f.every !== 'dates' && T().repeat.every[f.every as 'week' | 'month'], 'when');
  } else add('hours', 'Clock', f.openHours, 'when', is('openHours'));
  add('where', 'MapPin', [f.location, f.location ? '' : f.address].filter(Boolean).join(', '), 'where', is('where'));
  add('cost', 'Ticket', cost && (f.details.costWords || cost.label), 'words');
  (f.bring || []).forEach((b: string) => add('bring:' + b, 'ShoppingBag', b, 'extras'));
  a.known.know.filter((c) => f.details && f.details.know.indexOf(c.id) !== -1).forEach((c) => add('know:' + c.id, 'Star', c.label, 'words'));
  add('helpers', 'HandHeart', !!f.volunteeringEnabled && window.MapV2Strings.portal.place.helpersOn, 'extras');
  const cat = f.category ? window.DATA.getItemCategory({ type: kind, category: f.category }) : null;
  add('kind', 'LayoutGrid', cat && cat.name, 'find', is('category'));
  if (!f[nameOf(kind)]) return null;
  return h('div', { 'data-mv2': 'wz-row', role: 'group', 'aria-label': N.got }, list.map((g) => h('button', {
    key: g.id, type: 'button', 'data-mv2': 'wz-got', 'data-got': g.id.split(':')[0], 'data-guess': g.guess ? '' : undefined, 'aria-label': g.guess ? N.guessed(g.label) : N.said(g.label), onClick: () => a.go(g.step),
  }, h(Glyph, { name: g.icon, size: 16 }), g.label)));
}

function Say({ a, typing }: { a: Ask; typing: boolean }) {
  const N = W();
  const field = useRef<HTMLTextAreaElement>(null);
  // the keyboard is up at once where opening a field by itself is welcome: not over a page somebody only looks at with a finger
  useEffect(() => { if (field.current && window.matchMedia && window.matchMedia('(pointer: fine)').matches) field.current.focus({ preventScroll: true }); }, []);
  const { app, kind, manages, asMe } = a;
  const had: Listed[] = (asMe ? [] : ((kind === 'event' ? app.ownEvents : []) as Listed[] || [])).slice().sort((x, y) => (Date.parse(y.startsAt || '') || 0) - (Date.parse(x.startsAt || '') || 0)).slice(0, COPIES);
  const empty = !a.text.trim();
  const own = kind === 'event' && a.known.places[0];
  return h(React.Fragment, null,
    h(Area, { big: true, field, rows: 2, value: a.text, maxLength: 400, 'aria-label': N.say, placeholder: kind === 'place' ? N.sayPlace : N.sayEvent(own ? own.name : ''), onChange: (e: Typed) => a.say(e.target.value) }),
    h(Got, { a }),
    typing ? null : h(Chips, { label: N.what },
      h(Chip, { label: N.kinds.event, icon: 'CalendarDays', on: kind === 'event', go: () => a.turn('event') }),
      manages ? h(Chip, { label: N.kinds.place, icon: 'MapPin', on: kind === 'place', go: () => a.turn('place') }) : null),
    empty && !typing && had.length ? h(React.Fragment, null, h(Head, null, T().start.copy), h(Chips, { label: T().start.copy, row: true },
      had.map((e) => h(Chip, { key: e.id, label: e.title || '', icon: 'Copy', go: () => a.begin({ copy: e }), hook: { 'data-copy': e.id } })))) : null,
    empty && !typing && kind === 'event' && window.LETS ? h(React.Fragment, null, h(Head, null, T().start.idea), h(Chips, { label: T().start.idea, row: true },
      window.LETS.STARTERS.map((s: { id: string; label: string }) => h(Chip, { key: s.id, label: s.label, go: () => a.begin({ letsStarter: s.id }), hook: { 'data-choice': s.id } }))),
      manages ? null : h('p', { 'data-mv2': 'wz-fine' }, T().start.ideaWhy)) : null,
    empty && !typing && kind === 'place' ? h('div', { 'data-mv2': 'portal-list' },
      h(Line, { icon: 'Store', title: T().start.moving, sub: T().start.movingWhy, onClick: () => { app.closeCreate(); app.go('dashboard', { tab: 'catch-us-here' }); } }),
      h(Line, { icon: 'Globe', title: T().start.online, sub: T().start.onlineWhy, onClick: () => app.openCreate('contributor', app.activeContributor, { part: 'where' }) })) : null);
}

function When({ a }: { a: Ask }) {
  const { form: f, set, known } = a;
  const days = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => { const d = new Date(known.now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + i, 12); }), [known.now]);
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => { const on = strip.current && strip.current.querySelector<HTMLElement>("[aria-pressed='true']"); if (on && strip.current) strip.current.scrollLeft = on.offsetLeft - strip.current.clientWidth / 2; }, []);
  if (a.kind === 'place') return h(S.HoursEdit, { key: f.openHours ? 'said' : 'none', f, set });
  const key = (d: Date) => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  return h(React.Fragment, null,
    h('div', { ref: strip, 'data-mv2': 'wz-row', 'data-days': '', role: 'group', 'aria-label': W().day }, days.map((d) => h('button', {
      key: key(d), type: 'button', 'data-mv2': 'wz-day', 'aria-pressed': f.date === key(d) ? 'true' : 'false', 'aria-label': dayName(d), onClick: () => set({ date: key(d) }),
    }, h('span', null, d.toLocaleDateString('en-GB', { weekday: 'short' })), h('b', null, d.getDate())))),
    h(S.WhenEdit, { f, set, ctx: { manages: a.manages, saved: false } }));
}

/** One cover: their own photos first, then the ones they used before. */
function Photo({ a }: { a: Ask }) {
  const { form: f, set, app } = a;
  const theirs = useMemo(() => {
    const own: Listed[] = a.asMe ? [] : (app.ownEvents || []).concat(app.ownPlaces || []);
    const covers: string[] = a.manages ? coversOf(app.activeContributor) : [];
    return Array.from(new Set(own.map((x) => x.coverPhoto || '').concat(covers).filter(Boolean))).slice(0, PICS);
  }, [app.ownEvents, app.ownPlaces, app.activeContributor, a.asMe, a.manages]);
  const free = theirs.filter((u) => u !== f.coverPhoto && (f.gallery || []).indexOf(u) === -1);
  return h(React.Fragment, null,
    h(S.Photos, { first: true, most: L.PHOTOS_MAX + 1, scope: a.kind + '-cover', list: L.photosOf(f), onChange: (list: string[]) => set(L.withPhotos(list)), onWait: a.wait }),
    free.length ? h(React.Fragment, null, h(Head, null, W().before), h('div', { 'data-mv2': 'wz-pics', role: 'group', 'aria-label': W().before }, free.map((u, i) => h('button', {
      key: u, type: 'button', 'aria-label': W().use(i + 1), onClick: () => set(L.withPhotos([u].concat(a.guess.indexOf('coverPhoto') !== -1 ? [] : L.photosOf(f)))),
    }, h('img', { src: window.UI.safeUrl(u), alt: '', loading: 'lazy' }))))) : null);
}

/** What they say about it, what it costs and what is good to know, with words of their own beside each. */
function More({ a }: { a: Ask }) {
  const { form: f, set, known } = a;
  const N = W();
  const words: string = f.description || '';
  const d = f.details;
  const put = (patch: Form) => set({ details: { ...d, ...patch } });
  const add = (line: string) => set({ description: joined([shortOf(words).trim(), line].filter(Boolean).join(' '), longOf(words)) });
  return h(React.Fragment, null,
    h(Area, { rows: 3, value: shortOf(words), 'aria-label': N.words, placeholder: T().fields.words, onChange: (e: Typed) => set({ description: joined(e.target.value, longOf(words)) }) }),
    h(Chips, { label: N.lines, row: true }, N.line.filter((x: string) => words.indexOf(x) === -1).map((x: string) => h(Chip, { key: x, label: x, icon: 'Plus', go: () => add(x) }))),
    d && known.know.length ? h(React.Fragment, null, h(Head, null, T().parts.know), h(Chips, { label: T().parts.know },
      known.know.map((c) => h(Chip, { key: c.id, label: c.label, icon: d.know.indexOf(c.id) !== -1 ? 'Check' : 'Plus', on: d.know.indexOf(c.id) !== -1, go: () => put({ know: d.know.indexOf(c.id) === -1 ? d.know.concat(c.id) : d.know.filter((k: string) => k !== c.id) }) }))),
    h(S.OwnKnow, { f, set, type: a.kind })) : null,
    d && known.cost.length ? h(React.Fragment, null, h(Head, null, N.cost), h(Chips, { label: N.cost }, known.cost.map((c) => h(Chip, { key: c.id, label: c.label, on: d.cost === c.id, go: () => put({ cost: d.cost === c.id ? '' : c.id }) }))),
      d.cost ? h('input', { 'data-mv2': 'wz-field', type: 'text', value: d.costWords, maxLength: window.CCDetails.COST_MAX, 'aria-label': T().fields.costWords, placeholder: T().fields.costHint, onChange: (e: Typed) => put({ costWords: e.target.value }) }) : null) : null);
}

/** What kind it is, and the words it is found by. */
function Find({ a }: { a: Ask }) {
  const { form: f, set, kind } = a;
  const cat = f.category ? window.DATA.getItemCategory({ type: kind, category: f.category }) : null;
  return h(React.Fragment, null,
    f.words ? h(window.TagPick.Pick, { kind, text: a.text + '. ' + (f.description || ''), category: f.category, value: f.words.find, guess: a.guess.indexOf('tags') !== -1, change: (list: string[]) => set({ words: window.TagPick.withPart(f.words as Words, 'find', list) }) }) : null,
    h(Head, null, T().parts.kind),
    cat ? h(Chips, { label: T().parts.kind }, h(Chip, { label: cat.name, icon: cat.icon, on: true, guess: a.guess.indexOf('category') !== -1, go: () => a.open('kind') }), h(Chip, { label: W().change, icon: 'Pencil', go: () => a.open('kind') }))
      : h(S.KindEdit, { f, set, type: kind }));
}

/** A switch each, and the parts of the page editor for whoever wants more. */
function Extras({ a }: { a: Ask }) {
  const { form: f, set, kind } = a;
  const N = W();
  const F = T().fields;
  const words: string = f.description || '';
  const [long, setLong] = useState(!!longOf(words));
  const kept = useRef('');                       // switched off by mistake: on again brings it back
  const swap = (on: boolean) => {
    if (!on) kept.current = longOf(words);
    set({ description: joined(shortOf(words), on ? kept.current : '') });
    setLong(on);
  };
  const say = (part: string) => S.summary(part, kind, f, L.itemOf(kind, f, {}), { cost: a.known.cost, know: a.known.know, book: a.known.book });
  const rows: [string, string][] = kind === 'event' ? [['bring', 'ListChecks'], ['cost', 'Ticket'], ['reach', 'Phone'], ['guests', 'Users']] : [['booking', 'Ticket'], ['reach', 'Phone']];
  return h(React.Fragment, null,
    h('div', { 'data-mv2': 'wz-card' },
      h(Tog, { label: N.long, why: N.longWhy, on: long, onChange: swap }),
      long ? h(Area, { rows: 6, value: longOf(words), 'aria-label': N.long, placeholder: N.longHint, onChange: (e: Typed) => set({ description: shortOf(words).trim() ? joined(shortOf(words), e.target.value) : e.target.value }) }) : null),
    h('div', { 'data-mv2': 'wz-card' }, h(Tog, { label: F.helpers, why: F.helpersWhy, on: f.volunteeringEnabled, onChange: (volunteeringEnabled: boolean) => set({ volunteeringEnabled }) })),
    h('div', { 'data-mv2': 'portal-list' }, rows.filter(([p]) => (p !== 'cost' && p !== 'booking') || (a.known.know.length > 0 && !!f.details))
      .map(([p, icon]) => h(Line, { key: p, icon, title: T().parts[p as 'bring'], sub: say(p) || T().add[p as 'bring'] || '', onClick: () => a.open(p), hook: { 'data-part': p } }))));
}

interface Going { stop: string; gaps: string[]; busy: boolean; places: number; told: string; setTold: (t: string) => void; telling: boolean; setTelling: (on: boolean) => void; cohost: Cohost | null; publish: () => void; draft: (() => void) | null }
/** What is still needed, who hears of it, and one button. */
function Ready({ a, g }: { a: Ask; g: Going }) {
  const N = W();
  const R = T().ready;
  const { kind, form: f, app, manages } = a;
  const event = kind === 'event';
  const by = !a.asMe && manages ? app.activeContributor && app.activeContributor.name : app.user && app.user.name;
  const STEP: Record<string, Step> = { name: 'say', day: 'when', time: 'when', end: 'when', where: 'where', kind: 'find' };
  const more = (['photos', 'tags', 'words'] as const).filter((p) => (p !== 'tags' || a.known.book.live) && !L.filled(p, kind, f));
  const tells = event ? a.isOwner : manages;
  return h(React.Fragment, null,
    g.gaps.length || g.stop ? h(Chips, { label: N.needed }, g.gaps.map((x) => h(Chip, { key: x, label: N.needs[x as 'name'], icon: 'Plus', go: () => a.go(STEP[x] || 'say') })), g.stop ? h(Chip, { label: g.stop, icon: 'MapPin', go: () => a.go('where') }) : null)
      : h('p', { 'data-mv2': 'wz-places' }, N.places(g.places)),
    more.length ? h(Chips, { label: R.empty }, more.map((p) => h(Chip, { key: p, label: N.addMore[p], icon: 'Plus', go: () => a.go(p === 'photos' ? 'photo' : p === 'tags' ? 'find' : 'words') }))) : null,
    tells ? h('div', { 'data-mv2': 'wz-card' },
      h(Tog, { label: event ? N.update : R.tell, why: event ? N.updateWhy : R.tellWhy, on: g.telling, onChange: g.setTelling }),
      g.telling ? h(Area, { rows: 3, value: g.told, maxLength: 500, 'aria-label': event ? N.updateWords : R.tellWords, placeholder: event ? N.updateHint : '', onChange: (e: Typed) => g.setTold(e.target.value) }) : null) : null,
    g.cohost ? h('p', { 'data-mv2': 'wz-fine' }, R.together(g.cohost.name)) : null,
    h('p', { 'data-mv2': 'wz-fine' }, [by ? R.as(by) : '', event && manages && !a.asMe ? R.followers : ''].filter(Boolean).join(' ')),
    h('button', { type: 'button', 'data-mv2': 'wz-go', disabled: g.busy || g.gaps.length > 0 || !!g.stop || (g.telling && !g.told.trim()), onClick: g.publish }, g.busy ? T().saving : R.now),
    g.draft ? h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: g.busy, onClick: g.draft }, T().draft.keep) : null);
}

/** What stands first in it and its buttons, with the end result right under it (founder, 2026-12-29). */
const Order = ({ a }: { a: Ask }) => h(window.Arrange.Event, { details: a.form.details, groups: a.groups, item: a.item as { id: string }, set: (details) => a.set({ details }) });

const QUESTION: Record<Exclude<Step, 'ready' | 'say' | 'where'>, (p: { a: Ask }) => ReturnType<typeof h> | null> = { when: When, photo: Photo, words: More, find: Find, extras: Extras, arrange: Order };

// ── the preview ─────────────────────────────────────────────────────
const VIEWS: { id: View; icon: string }[] = [{ id: 'map', icon: 'Map' }, { id: 'pull', icon: 'PanelBottom' }, { id: 'page', icon: 'FileText' }, { id: 'find', icon: 'Compass' }];
const VIEW_OF: Record<Step, View> = { say: 'map', when: 'map', where: 'map', photo: 'pull', words: 'pull', find: 'find', extras: 'page', arrange: 'pull', ready: 'pull' };
/** Which part of the page a changed field is on, so the preview goes there. */
const PART_OF: Record<string, string> = { title: 'name', name: 'name', date: 'when', time: 'when', endTime: 'when', location: 'where', address: 'where', openHours: 'hours', coverPhoto: 'photos', gallery: 'photos', description: 'words', details: 'know', words: 'know', bring: 'bring', volunteeringEnabled: 'guests', socials: 'reach', website: 'reach', phone: 'reach' };

/** On the map: its pin with its name, over the map they came from, and the card people see. */
function OnMap({ kind, item, pinned }: { kind: Kind; item: Form; pinned: boolean }) {
  const icon = kind === 'event' ? window.MapV2Pins.eventIcon({ type: 'event', category: item.category }) : null;
  const cat = window.DATA.getItemCategory({ type: kind, category: item.category });
  return h('div', { 'data-mv2': 'wz-map' }, h(window.ConnectExplore.MapSnapshot),
    h('div', { 'data-mv2': 'wz-pin', key: (icon || (cat && cat.id) || '') + pinned, 'data-faint': pinned ? undefined : '' },
      icon ? h('img', { src: icon, alt: '', width: 58, height: 58 }) : h('span', { style: { '--c': cat ? cat.hex : 'var(--accent)' } as Record<string, string> }, h(Glyph, { name: (cat && cat.icon) || 'MapPin', size: 24 })),
      h('b', null, item.title || item.name || '')),
    h('div', { 'data-mv2': 'studio-card' }, h(window.ExploreKit.AsCard, { type: kind, item: item as Item })));
}
/** In Explore: the six rooms, lit where it will be, and every part by name. All of it worked out by Explore's own rules. */
function InExplore({ row, parts }: { row: Row | null; parts: string[] }) {
  const E = window.ExploreLib;
  const lit = (room: { reasons: { id: string }[] }) => room.reasons.some((r) => parts.indexOf(r.id) !== -1);
  return h('div', { 'data-mv2': 'wz-explore' },
    h('div', { 'data-mv2': 'wz-rooms' }, E.ROOMS.map((room) => h('div', { key: room.id, 'data-on': lit(room) ? '' : undefined, 'data-room': room.id },
      h('span', null, lit(room) && row && row.photo ? h(window.ExploreKit.Pic, { src: row.photo, eager: true }) : h(window.ExploreKit.Ico, { n: room.icon as 'users', s: 24 })), room.title))),
    h('p', { 'data-mv2': 'wz-count' }, h('b', { key: parts.length }, parts.length), W().inParts(parts.length)),
    h('div', { 'data-mv2': 'wz-parts' }, parts.map((p) => h('span', { key: p }, E.partName(p)))));
}

interface SeenProps { kind: Kind; item: Form; form: Form; view: View; hold: (v: View) => void; small: boolean; setSmall: (on: boolean) => void; full: boolean; setFull: (on: boolean) => void; parts: string[]; row: Row | null; onPart: (part: string) => void; display: unknown; next: ReactNode; wide: boolean }
function Seen({ kind, item, form, view, hold, small, setSmall, full, setFull, parts, row, onPart, display, next, wide }: SeenProps) {
  const N = W();
  const stage = useRef<HTMLDivElement>(null);
  const was = useRef(form);
  // what has just changed comes into view and lights up once
  useEffect(() => {
    const before = was.current;
    was.current = form;
    const box = stage.current;
    if (before === form || !box || (view !== 'pull' && view !== 'page')) return;
    const field = Object.keys(PART_OF).find((k) => k in form && !L.same(form[k], before[k]));
    const at = field ? L.seenAs(PART_OF[field]) : '';
    const el = at ? box.querySelector<HTMLElement>(at) : null;
    const room = box.querySelector<HTMLElement>("[data-mv2='studio-stage']");
    if (!el || !room) return;
    const calm = window.MapV2.prefersReducedMotion();
    const y = el.getBoundingClientRect().top - room.getBoundingClientRect().top + room.scrollTop - 24;
    if (room.scrollTo) room.scrollTo({ top: Math.max(0, y), behavior: calm ? 'auto' : 'smooth' });
    if (!calm && el.animate) el.animate([{ boxShadow: '0 0 0 0 var(--accent)' }, { boxShadow: '0 0 0 4px var(--accent)', offset: 0.3 }, { boxShadow: '0 0 0 10px transparent' }], { duration: 900, easing: 'ease-out' });
  }, [form, view]);
  const name = item.title || item.name || '';
  const called = (v: View) => N.views[v === 'page' && kind === 'event' ? 'event' : v];
  const folded = small && !wide;
  const pull = usePull({ small, setSmall, full, setFull, wide });
  const sub = [item.startsAt ? window.MapV2Time.dateLine(item.startsAt) : '', form.location || form.address].filter(Boolean).join(', ');
  return h('section', { 'data-mv2': 'wz-seen', 'data-small': folded ? '' : undefined, 'aria-label': N.preview, ...pull.seen },
    h('div', { 'data-mv2': 'wz-bar', ...pull.bar }, pull.handle,
      h('button', { type: 'button', 'data-mv2': 'wz-fold', 'aria-expanded': folded ? 'false' : 'true', 'aria-label': folded ? undefined : N.preview + ', ' + called(view), disabled: wide, onClick: () => setSmall(!small) },
        folded ? h('span', null, h('b', null, name || N.preview), h('small', null, sub || N.unfold)) : h('span', null, called(view)), wide ? null : h(Glyph, { name: folded ? 'ChevronUp' : 'ChevronDown', size: 18 })),
      folded ? null : h('div', { 'data-mv2': 'wz-views', role: 'group', 'aria-label': T().views.label }, VIEWS.map((v) => h('button', { key: v.id, type: 'button', 'aria-pressed': view === v.id ? 'true' : 'false', 'aria-label': called(v.id), title: called(v.id), onClick: () => hold(v.id) }, h(Glyph, { name: v.icon, size: 18 })))),
      next),
    folded ? null : h('div', { ref: stage, 'data-mv2': 'wz-stage', 'data-view': view },
      view === 'map' ? h(OnMap, { kind, item, pinned: typeof form.lat === 'number' }) : view === 'find' ? h(InExplore, { row, parts })
        : h(S.Stage, { key: view, type: kind, item, view, display, onPart })));
}

// ── the wizard ──────────────────────────────────────────────────────
/** The room there is above the keyboard, and whether it is up: --wz-h on the wizard. */
function useRoom() {
  const [room, setRoom] = useState({ px: 0, typing: false });
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return undefined;
    const on = () => {
      const at = document.activeElement;
      const px = Math.round(v.height);
      const typing = !!at && at.matches('textarea, input:not([type=checkbox])') && px < window.screen.height * MIN_ROOM && v.width < v.height * 2;
      setRoom((was) => (was.px === px && was.typing === typing ? was : { px, typing }));
    };
    on();
    v.addEventListener('resize', on);
    // a press on a button takes the field's focus: nothing may move under the finger before that press has landed
    let t = 0;
    const later = () => { window.clearTimeout(t); t = window.setTimeout(on, AFTER_PRESS); };
    document.addEventListener('focusin', later);
    return () => { window.clearTimeout(t); v.removeEventListener('resize', on); document.removeEventListener('focusin', later); };
  }, []);
  return room;
}
/** From 1024 px wide the preview stands beside the question (assets/create.css says the same width as 64rem). */
function useWide() {
  const q = '(min-width: 64rem)';
  const [wide, setWide] = useState(() => !!window.matchMedia && window.matchMedia(q).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(q);
    const on = () => setWide(m.matches);
    m.addEventListener('change', on);
    return () => m.removeEventListener('change', on);
  }, []);
  return wide;
}
let areaNames: Promise<string[]> | null = null;
/** The suburbs and towns Connect knows, so "in Hatfield" is understood. */
function useAreas() {
  const cities = window.CCLocation.CITIES.map((c: { name: string }) => c.name);
  const [list, setList] = useState<string[]>(cities);
  useEffect(() => {
    let here = true;
    if (!areaNames) areaNames = window.CCServing.fetchAreas('').then((r: { ok: boolean; areas: { name?: string; level?: string }[] }) => { if (!r.ok) areaNames = null; return r.areas.filter((x) => x.level !== 'province').map((x) => x.name || ''); }).catch(() => { areaNames = null; return []; });
    areaNames.then((names) => { if (here && names.length) setList(Array.from(new Set(cities.concat(names).filter(Boolean)))); });
    return () => { here = false; };
  }, []);     // eslint-disable-line react-hooks/exhaustive-deps
  return list;
}

const PULLED = 6;                 // px before a finger on the bar means to pull it
const FAR = 56;                   // px of a pull that takes it to the next height
interface Pulling { small: boolean; setSmall: (on: boolean) => void; full: boolean; setFull: (on: boolean) => void; wide: boolean; words?: { whole: string; half: string } }
/**
 * The preview goes all the way up (founder, 2026-12-29): pull its bar, or press the handle on it. Three heights: folded, under the question, and the
 * whole screen. `seen` goes on the section, `bar` on its bar and `handle` first in that. Beside the question on a computer it is always whole.
 */
function usePull({ small, setSmall, full, setFull, wide, words }: Pulling) {
  const box = useRef<HTMLElement>(null);
  const from = useRef<{ y: number; id: number; tall: number; on: boolean } | null>(null);
  const pulled = useRef(false);
  const [px, setPx] = useState(0);
  const up = () => { const at = document.activeElement as HTMLElement | null; if (at && at.blur && box.current && !box.current.contains(at)) at.blur(); setSmall(false); setFull(true); };
  useBackGuard(full && !wide, () => setFull(false));
  const down = (e: React.PointerEvent<HTMLElement>) => {
    pulled.current = false;
    if (wide || !box.current || (e.pointerType === 'mouse' && e.button !== 0)) return;
    from.current = { y: e.clientY, id: e.pointerId, tall: box.current.offsetHeight, on: false };
    // what was pressed keeps the finger, so a quick pull is not lost as it leaves the bar, and a press on a button of it stays one
    const at = e.target as Element;
    if (at.setPointerCapture) at.setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent<HTMLElement>) => {
    const f = from.current;
    if (!f || f.id !== e.pointerId) return;
    const by = f.y - e.clientY;
    if (!f.on) {
      if (Math.abs(by) < PULLED) return;
      f.on = true;
      pulled.current = true;
    }
    setPx(Math.max(64, Math.min((box.current && box.current.parentElement ? box.current.parentElement.clientHeight : window.innerHeight), f.tall + by)));
  };
  const drop = (e: React.PointerEvent<HTMLElement>) => {
    const f = from.current;
    from.current = null;
    setPx(0);
    if (!f || !f.on || e.type === 'pointercancel') return;
    const by = f.y - e.clientY;
    if (by > FAR) { if (small) setSmall(false); else up(); } else if (by < -FAR) { if (full) setFull(false); else setSmall(true); }
  };
  const N = words || W();
  return {
    seen: { ref: box, 'data-full': full && !wide ? '' : undefined, 'data-pulling': px ? '' : undefined, style: px ? { height: px } : undefined },
    // a pull that ends on a button is no press on it
    bar: { onPointerDown: down, onPointerMove: move, onPointerUp: drop, onPointerCancel: drop, onClickCapture: (e: React.MouseEvent) => { if (pulled.current) { pulled.current = false; e.preventDefault(); e.stopPropagation(); } } },
    handle: wide ? null : h('button', { type: 'button', 'data-mv2': 'wz-grab', 'aria-label': full ? N.half : N.whole, 'aria-expanded': full ? 'true' : 'false', onClick: () => (full ? setFull(false) : up()) }, h('i')),
  };
}

function New({ kind: asked }: { kind: Kind }) {
  const app: App = window.useApp();
  const { closeCreate, createPreset } = app;
  const preset: Form | null = createPreset;
  const asMe = !!(preset && preset.asMe);          // their own, though they also run or help an organisation
  const role = asMe ? '' : app.listingRole || (app.isContributor ? 'owner' : '');
  const manages = role === 'owner' || role === 'editor';
  const isOwner = role === 'owner';
  const places: Listed[] = useMemo(() => (asMe ? [] : app.ownPlaces || []).filter((p: Listed) => p.status !== 'cancelled'), [asMe, app.ownPlaces]);
  const [kind, setKind] = useState<Kind>(asked);
  const first = useMemo(() => beginning(asked, preset, places), []);     // eslint-disable-line react-hooks/exhaustive-deps -- what it began as
  const [form, setForm] = useState<Form>(first);
  const [text, setText] = useState<string>(first[nameOf(asked)] || '');
  const mine = useRef(already(asked, first));
  const [guess, setGuess] = useState<string[]>([]);
  const [step, setStep] = useState<Step>(() => (preset && preset.draft && !L.missing(asked, first).length ? 'ready' : 'say'));
  const [shown, setShown] = useState<Step[]>([]);
  const [held, setHeld] = useState<View | ''>('');
  const [small, setSmall] = useState(false);
  const [full, setFull] = useState(false);         // the preview is the whole screen
  const [part, setPart] = useState('');            // a part of the page editor, open over this
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(0);       // photos on their way, or a spot whose address is being read
  const [made, setMade] = useState('');
  const [telling, setTelling] = useState(false);
  const [told, setTold] = useState('');
  const [losing, setLosing] = useState(false);     // the question before something that is no draft is given up
  const begunAs = useRef(first);                   // what it started from: more than that is worth keeping
  const now = useRef(Date.now()).current;
  const book = window.CCTags.useBook();
  const choices = window.CCDetails.useChoices(kind);
  const areas = useAreas();
  const room = useRoom();
  const wide = useWide();
  const display = K.useDisplay(manages ? app.activeContributorId : '');
  const known: Known = useMemo(() => ({ now, book, places: places.map((p) => ({ id: p.id, name: p.name || '', address: p.address, lat: p.lat, lng: p.lng })), cost: choices.cost, know: choices.know, areas }), [now, book, places, choices.live, kind, areas]);     // eslint-disable-line react-hooks/exhaustive-deps
  const said = useMemo(() => Z.read(text, known), [text, known]);

  // a copy brings the cost, what is good to know and the words of the one it was copied from, once they are read
  const details = window.CCDetails.useStored(kind, form.copyId || '');
  const words = window.CCTags.useStored(kind, form.copyId || '');
  useEffect(() => { if (details) { mine.current.add('details'); setForm((f) => (f.details ? f : { ...f, details })); } }, [details]);
  useEffect(() => { if (words) { mine.current.add('tags'); setForm((f) => (f.words ? f : { ...f, words })); } }, [words]);

  // what was typed goes into the form as it is typed; what somebody set by hand stays
  const before = useMemo(() => {
    const own: Listed[] = (asMe ? [] : (kind === 'event' ? app.ownEvents : app.ownPlaces) || []).slice().sort((x: Listed, y: Listed) => (Date.parse(y.createdAt || '') || 0) - (Date.parse(x.createdAt || '') || 0));
    const org = manages ? app.activeContributor : null;
    const kinds = own.map((x) => x.category || '').filter(Boolean);
    const place = kind === 'place' && org && window.DATA.getPlaceCategory(org.category) ? org.category || '' : '';
    // the kind they make most often; the photo of their latest one
    return { kind: place || kinds.slice().sort((x, y) => kinds.filter((k) => k === y).length - kinds.filter((k) => k === x).length)[0] || '', photo: (own.find((x) => x.coverPhoto) || { coverPhoto: coversOf(org)[0] || '' }).coverPhoto };
  }, [asMe, manages, kind, app.ownEvents, app.ownPlaces, app.activeContributor]);
  const typed = useRef(false);
  const area = window.ConnectChrome.useArea();
  useEffect(() => {
    if (!typed.current) return;
    const { patch, guess: g } = Z.fillIn({ ...said, kind }, known, mine.current, before, area || '');
    const { tags, ...rest } = patch as Form;
    setForm((f) => {
      const next: Form = { ...f, ...rest };
      if (tags && f.words) next.words = { ...f.words, find: tags };
      // the same words for the place: the pin that was found for them stays
      if ('address' in rest && !rest.placeId && rest.location === f.location && rest.address === f.address && !f.placeId) Object.assign(next, { lat: f.lat, lng: f.lng, needsConfirm: f.needsConfirm });
      else if ('address' in rest && !rest.placeId) Object.assign(next, { lat: null, lng: null, needsConfirm: false });
      if (!mine.current.has('description')) next.description = next[nameOf(kind)] ? W().draft(next[nameOf(kind)], next.location || '', next.bring) : '';
      return L.same(next, f) ? f : next;
    });
    setGuess(g);
  }, [said, kind, known, before]);     // eslint-disable-line react-hooks/exhaustive-deps

  const set = useCallback((patch: Form) => {
    const keys = Object.keys(patch);
    keys.forEach((k) => { mine.current.add(settled(k)); });
    if (patch.words) mine.current.add('tags');
    const own = new Set(keys.map((k) => (k === 'words' ? 'tags' : settled(k))));
    setGuess((g) => g.filter((x) => !own.has(x)));
    setForm((f) => ({ ...f, ...patch }));
  }, []);
  const say = (t: string) => { typed.current = true; setText(t); };
  const turn = (next: Kind) => {
    if (next === kind) return;
    typed.current = true;
    const fresh = L.formOf(next, null) as Form;
    const keep = ['description', 'coverPhoto', 'gallery', 'socials', 'website', 'volunteeringEnabled', 'details', 'words', 'address', 'lat', 'lng', 'needsConfirm'];
    keep.forEach((k) => { if (k in form && k in fresh) fresh[k] = form[k]; });
    mine.current = new Set(Array.from(mine.current).filter((k) => k !== 'category' && k !== 'where'));
    setShown([]);
    setForm(fresh);
    setKind(next);
  };
  // the sentence itself says that it is a place: only for somebody who may make one, and never against a kind they chose or began with
  const begunFrom = !!(preset && (preset.draft || preset.copy || preset.letsStarter || preset.placeId || preset.date));
  const chose = useRef(asked === 'place' || begunFrom);
  useEffect(() => { if (typed.current && !chose.current && manages && said.kind === 'place' && kind === 'event') turn('place'); }, [said.kind]);     // eslint-disable-line react-hooks/exhaustive-deps

  // an address they typed is looked up on the map; one that is certain needs no question, one that is not is asked about
  const query = [form.location, form.address].filter(Boolean).join(', ');
  useEffect(() => {
    if (!query || !form.address || typeof form.lat === 'number' || step === 'where') return undefined;
    let here = true;
    const t = setTimeout(() => {
      window.CCLocation.resolveLocation(query, { near: window.viewCentre ? window.viewCentre() : null }).then((r: { status: string; best?: { lat: number; lng: number } | null }) => {
        if (here && r.best) setForm((f) => (typeof f.lat === 'number' || [f.location, f.address].filter(Boolean).join(', ') !== query ? f : { ...f, lat: r.best?.lat, lng: r.best?.lng, needsConfirm: r.status !== 'ok' }));
      }).catch(() => {});
    }, LOOK_UP_AFTER);
    return () => { here = false; clearTimeout(t); };
  }, [query, form.lat, step]);     // eslint-disable-line react-hooks/exhaustive-deps

  const steps = Z.stepsFor(kind, form, shown, manages && !!form.details && window.Arrange.live(display.groups));
  const at = made ? 0 : Math.max(0, steps.indexOf(step));
  const go = (s: Step) => { setHeld(''); setFull(false); setPart(''); if (s === 'when' || s === 'where') setShown((l) => (l.indexOf(s) === -1 ? l.concat(s) : l)); setStep(s); };
  const next = () => { const s = steps[at + 1]; if (s) go(s); };

  // ── keeping it, and leaving ──
  const draftId = preset && preset.draft ? preset.draft.id : '';
  const slug = app.activeContributor && app.activeContributor.slug;
  const canDraft = isOwner && !!app.realUser && !!slug;
  const nothing = !typed.current && L.same(form, begunAs.current);
  const keep = async () => {
    if (busy) return;
    setLosing(false);
    setBusy(true);
    const ok = await K.Drafts.save(slug, { id: draftId, type: kind, title: String(form[nameOf(kind)] || '').trim() || T().newOne[kind], form });
    setBusy(false);
    app.toast(ok ? T().draft.kept : T().draft.failed, ok ? 'gold' : 'red');
    if (ok) closeCreate();
  };
  // Leaving altogether: nothing typed, nothing to keep; the owner's is kept as a draft; anyone else is asked. 'stay': still open (store.tsx).
  const quit = () => {
    if (busy) return 'stay';
    if (nothing || (!text.trim() && L.same(form, begunAs.current))) { closeCreate(); return undefined; }
    if (canDraft) keep(); else setLosing(true);
    return 'stay';
  };

  // ── putting it up ──
  const cohost: Cohost | null = kind === 'event' && isOwner && preset && preset.cohost ? preset.cohost : null;
  // once it is up: the one they plan it with is invited, and their own page tells about a new place
  const after = async (id: string) => {
    if (cohost) {
      const r = await window.CCCohosts.invite(window.CC_SUPABASE, id, cohost.id).catch(() => null);
      app.toast(r && r.ok ? T().ready.asked(cohost.name) : (r && r.message) || T().ready.notAsked, r && r.ok ? 'gold' : 'red');
    }
    if (kind === 'place' && telling && told.trim()) app.createNewsPost({ title: form.name.trim(), body: told.trim() });
  };
  const publish = () => {
    if (busy) return;
    setBusy(true);
    const send = { ...form, launchBroadcast: kind === 'event' && telling ? told.trim() : '', asMe };
    const done = (ok: boolean, row?: { id: string }) => {
      setBusy(false);
      if (!ok || !row) return;
      if (draftId) K.Drafts.remove(slug, draftId);
      setMade(row.id);
      after(row.id);
    };
    if (kind === 'event') app.createEvent(send, done); else app.createPlace(send, done);
  };
  // from the portal they come back to it; from anywhere else to where the new pin, or the new gathering, can be seen
  const finish = () => { closeCreate(); if (app.nav.page !== 'dashboard') app.go(form.letsStarter ? 'lets' : 'home'); };

  // ── Back: one question at a time, then out ──
  const back = () => {
    if (losing) { setLosing(false); return 'stay'; }
    go(steps[Math.max(0, at - 1)]);
    return undefined;
  };
  useBackGuard(true, () => {
    if (losing) { setLosing(false); return 'stay'; }
    return made ? closeCreate() : quit();
  });
  const { card, heading } = K.useDialog({ onClose: quit, onBack: () => {}, guarded: false, covered: !!part || losing || !!made });
  // each question starts at its top, and says its name to whoever cannot see it
  const asks = useRef<HTMLDivElement>(null);
  const came = useRef(step);
  useEffect(() => {
    if (came.current === step) return;
    came.current = step;
    if (asks.current) asks.current.scrollTop = 0;
    const title: HTMLElement | null = heading.current;
    title?.focus({ preventScroll: true });
  }, [step]);     // eslint-disable-line react-hooks/exhaustive-deps

  // ── what it looks like ──
  const base = useMemo(() => ({ id: L.NEW_ID, organizerId: (!asMe && manages && app.activeContributorId) || (app.realUser && app.realUser.id) || null, organizerName: manages ? '' : (app.user && app.user.name) || '', ...(kind === 'event' ? { connectCount: null, considerCount: null } : {}) }), [asMe, manages, kind, app.activeContributorId, app.realUser, app.user]);
  const item: Form = useMemo(() => L.itemOf(kind, form, base), [kind, form, base]);
  const row: Row | null = useMemo(() => window.ExploreLib.rowFor(kind, item as Item, now, app.contributors, app.places), [kind, item, now, app.contributors, app.places, book]);
  const parts = useMemo(() => (row && form[nameOf(kind)] ? window.ExploreLib.partsOf(row, now, L.datesOf(form).length > 0) : []), [row, form, kind, now]);

  if (made) return h(Made, { kind, id: made, form, app, isOwner, dates: L.datesOf(form).length + 1, onDone: finish });
  const N = W();
  const view: View = held || VIEW_OF[step];
  const pinning = step === 'where' && !held;
  const gaps = L.missing(kind, form);
  const a: Ask = { kind, form, set, item, groups: display.groups, text, say, said, guess, go, open: setPart, known, app, manages, isOwner, asMe, wait: (by) => setWaiting((n) => n + by),
    begin: (own) => { const f = beginning(kind, { ...preset, ...own }, places); begunAs.current = f; mine.current = already(kind, f); chose.current = true; setForm(f); setText(f[nameOf(kind)] || ''); setGuess([]); },
    turn: (k) => { chose.current = true; turn(k); } };
  const g: Going = { gaps, stop: form.needsConfirm ? T().first.pin : '', busy, places: parts.length, told, setTold, telling, setTelling, cohost, publish, draft: canDraft ? keep : null };
  const Q = step === 'say' || step === 'ready' || step === 'where' ? null : QUESTION[step];
  const typing = room.typing && !wide;
  const nextBtn = step === 'ready' ? null : h('button', { type: 'button', 'data-mv2': 'wz-next', 'aria-label': N.next, disabled: !form[nameOf(kind)] || waiting > 0, onClick: next }, h(Glyph, { name: 'ArrowRight', size: 20 }));
  const title = step === 'extras' ? N.q.extras : step === 'when' ? N.q.when[kind] : N.q[step as 'say'];
  const pick = { address: form.address || (kind === 'event' ? form.location : ''), lat: form.lat, lng: form.lng, needsConfirm: form.needsConfirm };

  return ReactDOM.createPortal(h('div', {
    ref: card, 'data-mv2': 'wz', 'data-step': step, 'data-typing': typing ? '' : undefined, 'data-small': small && !wide && !pinning ? '' : undefined, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'wz-t',
    style: room.px ? ({ '--wz-h': room.px + 'px' } as Record<string, string>) : undefined,
  },
    h(window.ExploreKit.Levels, { n: at, back }),
    h('header', { 'data-mv2': 'wz-top', inert: full && !wide },
      h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': at ? N.back : T().close, onClick: () => (at ? window.history.back() : quit()) }, h(Glyph, { name: at ? 'ArrowLeft' : 'X', size: 20 })),
      h('div', { 'data-mv2': 'wz-steps', role: 'group', 'aria-label': N.steps }, steps.map((s, i) => h('button', { key: s, type: 'button', 'aria-label': N.step(i + 1, steps.length, N.names[s]), 'aria-current': i === at ? 'step' : undefined, 'data-done': i < at ? '' : undefined, disabled: i > at && !form[nameOf(kind)], onClick: () => go(s) }, h('i')))),
      at ? h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': T().close, onClick: quit }, h(Glyph, { name: 'X', size: 20 })) : null),
    h('div', { ref: asks, 'data-mv2': 'wz-ask', 'data-question': step, inert: full && !wide && !pinning },
      h('h2', { id: 'wz-t', ref: heading, tabIndex: -1 }, title),
      step === 'say' ? h(Say, { a, typing }) : step === 'where' ? h(S.WhereEdit, { f: form, set, type: kind, ctx: { places, app, manages }, words: true }) : step === 'ready' ? h(Ready, { a, g }) : Q ? h(Q, { key: step, a }) : null),
    pinning ? h('section', { 'data-mv2': 'wz-seen', 'data-pinning': '', 'aria-label': T().parts.where },
      h('div', { 'data-mv2': 'wz-bar' }, h('span', { 'data-mv2': 'wz-fold' }, h('span', null, N.pin)), nextBtn),
      h('div', { 'data-mv2': 'wz-stage', 'data-view': 'where' }, h(window.LocationPicker, { value: pick, onChange: set, onReading: (on: boolean) => setWaiting((n) => Math.max(0, n + (on ? 1 : -1))), confirmMode: true, fill: true })))
      : h(Seen, { kind, item, form, view, hold: setHeld, small, setSmall, full, setFull, parts, row, display: display.value, wide, next: nextBtn,
        onPart: (p: string) => { const s = Z.STEP_OF[p]; if (s && (s === 'when' || s === 'where' || steps.indexOf(s) !== -1)) go(s); } }),
    part ? h(S.Part, { key: part, part, type: kind, form, ctx: { app, item, places, display, manages, isOwner, saved: false, forget: () => {}, detailsLive: choices.live }, view: 'pull',
      onDone: (f: Form) => { const patch: Form = {}; Object.keys(f).forEach((k) => { if (!L.same(f[k], form[k])) patch[k] = f[k]; }); setPart(''); if (Object.keys(patch).length) set(patch); }, onClose: () => setPart('') }) : null,
    losing ? h(Pull, { title: T().leave.loseTitle, over: true, guarded: false, onClose: () => setLosing(false) }, h('div', { 'data-mv2': 'portal-stack' },
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', onClick: () => setLosing(false) }, T().leave.stay),
      h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: closeCreate }, T().leave.lose))) : null), document.body);
}

/** On the map: what it looks like now, and what to do next. */
function Made({ kind, id, form, app, isOwner, dates, onDone }: { kind: Kind; id: string; form: Form; app: App; isOwner: boolean; dates: number; onDone: () => void }) {
  const M = T().made;
  const own: Listed[] = kind === 'event' ? app.ownEvents : app.ownPlaces;
  const item = own.find((x) => x.id === id) || (kind === 'event' ? app.findEvent(id) : app.findPlace(id)) || L.itemOf(kind, form, { id });
  const pinned = typeof item.lat === 'number';
  return h(Pull, { title: pinned || !app.realUser ? M.title : M.titleNoPin, why: pinned || !app.realUser ? '' : M.noPin, onClose: onDone, guarded: false,
    foot: h(window.PageHero.Button, { primary: true, label: T().done, onClick: onDone }) },
  h('div', { 'data-mv2': 'portal-stack' },
    h('div', { 'data-mv2': 'studio-card', 'data-preview': '', inert: '' }, h(window.ExploreKit.AsCard, { type: kind, item })),
    dates > 1 ? h('p', null, M.dates(dates)) : null,
    h('div', { 'data-mv2': 'portal-list' },
      h(Line, { icon: 'Pencil', title: M.see, onClick: () => app.openCreate(kind, item) }),
      h(Line, { icon: 'Share2', title: M.share, onClick: () => app.shareLink({ page: kind, params: { id } }) }),
      kind === 'event' && isOwner ? h(Line, { icon: 'Handshake', title: M.cohost, onClick: () => app.openCreate('event', item, { part: 'cohosts' }) }) : null,
      kind === 'place' ? h(Line, { icon: 'CalendarPlus', title: M.plan, onClick: () => app.openCreate('event', null, { placeId: id }) }) : null),
    kind === 'event' && isOwner ? h('p', { 'data-mv2': 'wz-fine' }, W().nudge) : null));
}

function CreateFlow({ kind, editing }: { kind: string; editing: { id: string; name: string } | null }) {
  const app: App = window.useApp();
  const preset = app.createPreset || {};
  // everything about a page or a place that is not looks has one home, whoever asks for it
  const line = preset.line || window.CCDetailsList.lineOf(kind, preset.part);
  if (editing && (preset.details || line)) return h(window.DetailsList.Screen, { key: 'details' + kind + editing.id, type: kind === 'place' ? 'place' : 'contributor', item: editing, line, onClose: app.closeCreate });
  // how an organisation or a place looks has an editor of its own: everywhere it is seen, at once
  if (editing && window.PageLook.takes(kind, preset.part)) return h(window.PageLook.Editor, { key: kind + editing.id, kind: kind as 'contributor' | 'place', item: editing, part: preset.part, view: preset.view, onClose: app.closeCreate });
  if (editing) return h(window.Studio.Editor, { key: kind + editing.id, type: kind, item: editing, part: preset.part, view: preset.view, onClose: app.closeCreate });
  return h(New, { kind: kind === 'place' ? 'place' : 'event' });
}

/** What the page's own editor (page-look.tsx) and the Details list (details.tsx) share with the wizard. */
export const WizardKit = { InExplore, useRoom, useWide, usePull, Area, Chip, Chips, Head };
window.WizardKit = WizardKit;
window.CreateFlow = CreateFlow;
export { CreateFlow };
