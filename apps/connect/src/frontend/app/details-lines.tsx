// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the Details list: what opens under each line (founder, 2026-12-29)
//  ------------------------------------------------------------------
//  One small answer at a time, the most of it pressed and not typed. Each editor gets the whole draft and changes only its own part of it:
//  set(patch, typed) puts a patch on the draft, and typed is the field's name while somebody types, so one Undo takes the whole word back.
//  The lines only some kinds of listing have (migration 236) share four editors, one for each way of answering: a link, a line of words,
//  a few things to pick, weekly times.
//
//    Editor       the editor of a line
//    summary      what a line says of itself on the list: the words themselves, '' when it is empty
//
//  Where the wizard and the page editor already have a piece (the map, the kinds, tags, photos), it is that piece (studio.tsx, tags.tsx).
//  Rules: details-lib.tsx. Words: MapV2Strings.details. Styles: assets/create.css. Public surface: window.DetailsLines.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode } from 'react';
import type { App } from './details';
import type { Answer, Time as Weekly } from './listing-lines';
import type { Book, Draft, Form, HourSet, Item, Kind, LineKind, Service } from './details-lib';
import type { Book as TagBook, Words } from './tags-lib';

const h = React.createElement;
const { useState, useEffect } = React;
const L = window.CCDetailsList;
const K = window.PortalKit;
const W = () => window.MapV2Strings.details;
const Glyph = (p: { name: string; size: number }) => h(window.Icon, { ...p, 'aria-hidden': true });
const HOLIDAYS_SHOWN = 4;             // the next ones; any other day is a date field away
const SETS_MAX = 3;                   // sets of days with times of their own
const USUAL: [string, string] = ['08:00', '17:00'];      // what the two time fields start from; nothing is kept until a day is pressed

export interface Page { socials?: Record<string, string>; website?: string }
export interface Ask {
  line: string; type: Kind; d: Draft; book: Book; item: Item; own: Page | null; isOwner: boolean; know: { id: string; label: string }[]; tags: TagBook;
  /** what the app's other pieces ask for (studio.tsx) */
  ctx: { app: App; item: Item; places: Item[]; manages: boolean };
  set: (patch: Partial<Draft>, typed?: string) => void; wait: (by: 1 | -1) => void; reload: () => void; full: (words: string) => void;
}
type Typed = { target: { value: string } };

// ── small pieces ────────────────────────────────────────────────────
const Word = ({ label, on, go, id }: { label: string; on: boolean; go: () => void; id?: string }) => h(window.TagPick.Chip, { label, on, go, id });
const Chips = ({ label, children }: { label: string; children?: ReactNode }) => h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': label }, children);
const Head = ({ children }: { children?: ReactNode }) => h('h4', { 'data-mv2': 'dt-h' }, children);
function Field({ icon, label, hint, value, change, wrong, ...more }: { icon: string; label: string; hint?: string; value: string; change: (v: string) => void; wrong?: boolean; type?: string; inputMode?: 'url' | 'tel' | 'email'; maxLength?: number }) {
  return h('label', { 'data-mv2': 'dt-field' }, Glyph({ name: icon, size: 20 }),
    h('span', null, h('input', { type: 'text', 'data-mv2': 'wz-field', autoComplete: 'off', ...more, value, placeholder: hint || label, 'aria-label': label, 'aria-invalid': wrong ? 'true' : undefined, onChange: (e: Typed) => change(e.target.value) }),
      wrong ? h('small', { role: 'status' }, W().wrongLink) : null));
}
const wrong = (v: string) => !!v.trim() && !window.CCDetails.bookingUrl(v);
const flip = <T, >(list: T[], v: T) => (list.indexOf(v) === -1 ? list.concat(v) : list.filter((x) => x !== v));
const days = () => window.MapV2Strings.studio.days as string[];
/** Seven days beside each other. */
const Week = ({ label, on, go }: { label: string; on: (i: number) => boolean; go: (i: number) => void }) => h('div', { 'data-mv2': 'dt-week', role: 'group', 'aria-label': label },
  days().map((name, i) => h('button', { key: name, type: 'button', 'aria-pressed': on(i) ? 'true' : 'false', 'aria-label': name, onClick: () => go(i) }, name.slice(0, 2))));
const Time = ({ label, value, change }: { label: string; value: string; change: (v: string) => void }) => h('input', { type: 'time', 'data-mv2': 'wz-field', value, 'aria-label': label, onChange: (e: Typed) => change(e.target.value) });
const Out = ({ label, go }: { label: string; go: () => void }) => h('button', { type: 'button', 'data-mv2': 'wz-round', 'aria-label': label, onClick: go }, Glyph({ name: 'X', size: 18 }));

const form = (a: Ask, patch: Partial<Form>, typed?: string) => a.set({ form: { ...a.d.form, ...patch } }, typed);
const social = (a: Ask, key: string, v: string) => form(a, { socials: { ...a.d.form.socials, [key]: v } }, key);

// ── the lines everybody has ─────────────────────────────────────────
const Name = (a: Ask) => h(Field, { icon: L.iconOf(a.book, a.line), label: W().line[a.type].name, maxLength: 200, value: a.d.form.name || '', change: (name) => form(a, { name }, 'name') });
const Kinds = (a: Ask) => h(window.Studio.KindEdit, { f: a.d.form, set: (patch: Partial<Form>) => form(a, patch), type: a.type });
const Where = (a: Ask) => h(window.Studio.WhereEdit, { f: a.d.form, set: (patch: Partial<Form>) => form(a, patch, 'where'), type: a.type, ctx: a.ctx, onWait: a.wait });

const dayWords = (day: string) => new Date(day + 'T12:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function Closed({ d, set, book }: Ask) {
  const N = W();
  const [pick, setPick] = useState(false);
  const today = L.dayOf(Date.now());
  const ahead = book.holidays.filter((x) => x.day >= today);
  const shown = ahead.filter((x, i) => i < HOLIDAYS_SHOWN || d.closed.indexOf(x.day) !== -1);
  const own = d.closed.filter((x) => x >= today && !shown.some((s) => s.day === x)).sort();
  const go = (day: string) => set({ closed: flip(d.closed, day) });
  return h(React.Fragment, null, h(Head, null, N.closedTitle), h(Chips, { label: N.closedTitle },
    shown.map((x) => h(Word, { key: x.day, id: x.day, label: dayWords(x.day) + ', ' + x.name, on: d.closed.indexOf(x.day) !== -1, go: () => go(x.day) })),
    own.map((x) => h(Word, { key: x, id: x, label: dayWords(x), on: true, go: () => go(x) })),
    pick ? h('input', { type: 'date', 'data-mv2': 'wz-field', min: today, 'aria-label': N.closedPick, autoFocus: true, onBlur: () => setPick(false),
      onChange: (e: Typed) => { const v = e.target.value; if (v >= today && d.closed.indexOf(v) === -1) { set({ closed: d.closed.concat(v) }); setPick(false); } } })
      : h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', onClick: () => setPick(true) }, Glyph({ name: 'Plus', size: 16 }), N.closedAdd)));
}
function Hours(a: Ask) {
  const N = W();
  const F = window.MapV2Strings.studio.fields;
  const said = a.d.form.openHours || '';
  const fresh = (): HourSet[] | null => { const s = L.setsOf(said); return s && !s.length ? [{ days: [], from: USUAL[0], to: USUAL[1] }] : s; };
  const [sets, setSets] = useState(fresh);
  // Undo, and what was read from a text, change the hours from outside
  useEffect(() => { if (!sets || L.hoursFrom(sets) !== said) setSets(fresh()); }, [said]);     // eslint-disable-line react-hooks/exhaustive-deps
  if (!sets) return h(React.Fragment, null, h(Field, { icon: 'Clock', label: F.hoursOwn, value: said, change: (v) => form(a, { openHours: v }, 'hours') }),
    h(K.LinkButton, { label: F.hoursDays, onClick: () => form(a, { openHours: '' }) }), a.book.live && said ? h(Closed, a) : null);
  const put = (next: HourSet[], typed?: string) => { setSets(next); const openHours = L.hoursFrom(next); if (openHours !== said) form(a, { openHours }, typed); };
  const some = sets.some((s) => s.days.length);
  const quick: [string, number[]][] = [[N.quick.week, [0, 1, 2, 3, 4]], [N.quick.every, [0, 1, 2, 3, 4, 5, 6]], [N.quick.sunday, [6]]];
  return h(React.Fragment, null,
    sets.map((s, i) => h('div', { key: i, 'data-mv2': 'dt-set' },
      // a day is in one set only
      h(Week, { label: N.openDays, on: (j) => s.days.indexOf(j) !== -1, go: (j) => put(sets.map((x, n) => ({ ...x, days: n === i ? flip(x.days, j).sort() : x.days.filter((y) => y !== j) }))) }),
      h('div', { 'data-mv2': 'dt-times' }, h(Time, { label: N.opens, value: s.from, change: (v) => put(sets.map((x, n) => (n === i ? { ...x, from: v } : x)), 'from' + i) }), h('span', { 'aria-hidden': 'true' }, N.to),
        h(Time, { label: N.closes, value: s.to, change: (v) => put(sets.map((x, n) => (n === i ? { ...x, to: v } : x)), 'to' + i) }),
        i ? h(Out, { label: N.takeOut, go: () => put(sets.filter((_, n) => n !== i)) }) : null))),
    some ? sets.length < SETS_MAX && sets.every((s) => s.days.length) ? h(Chips, { label: N.otherTimes }, h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', onClick: () => setSets(sets.concat({ days: [], from: sets[0].from, to: sets[0].to })) }, Glyph({ name: 'Plus', size: 16 }), N.otherTimes)) : null
      : h(Chips, { label: N.openDays }, quick.map(([label, list]) => h('button', { key: label, type: 'button', 'data-mv2': 'wz-chip', onClick: () => put(sets.map((s, i) => (i ? s : { ...s, days: list }))) }, label))),
    some && a.book.live ? h(Closed, a) : null);
}

/** A place's answer is often its organisation's own: one press brings over what is still empty here. */
function Same({ a, keys }: { a: Ask; keys: string[] }) {
  if (a.type !== 'place' || !a.own) return null;
  const f = a.d.form;
  const theirs = a.own.socials || {};
  const socials = Object.fromEntries(keys.filter((k) => k !== 'website' && String(theirs[k] || '').trim() && !String(f.socials[k] || '').trim()).map((k) => [k, theirs[k]]));
  const website = keys.indexOf('website') !== -1 && !f.website.trim() ? a.own.website || '' : '';
  if (!website && !Object.keys(socials).length) return null;
  return h(Chips, { label: W().same }, h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', 'data-same': '', onClick: () => form(a, { socials: { ...f.socials, ...socials }, ...(website ? { website } : {}) }) }, Glyph({ name: 'Copy', size: 16 }), W().same));
}
function Contact(a: Ask) {
  const N = W();
  const f = a.d.form;
  return h(React.Fragment, null,
    a.type === 'place' ? h(Field, { icon: 'Phone', label: N.phone, hint: N.phoneHint, type: 'tel', maxLength: 40, value: f.phone || '', change: (phone) => form(a, { phone }, 'phone') })
      : h(Field, { icon: 'Mail', label: N.email, hint: N.emailHint, type: 'email', value: f.contactEmail || '', change: (contactEmail) => form(a, { contactEmail }, 'email') }),
    h(Field, { icon: 'MessageCircle', label: N.whatsapp, hint: N.whatsappHint, inputMode: 'tel', value: f.socials.whatsapp || '', change: (v) => social(a, 'whatsapp', v) }),
    h(Same, { a, keys: ['whatsapp'] }));
}
const platforms = () => window.DATA.SOCIAL_PLATFORMS.filter((p: { key: string }) => p.key !== 'whatsapp') as { key: string; label: string; icon: string; placeholder?: string }[];
function Web(a: Ask) {
  const N = W();
  const f = a.d.form;
  return h(React.Fragment, null,
    h(Field, { icon: 'Globe', label: N.website, hint: N.websiteHint, inputMode: 'url', value: f.website, change: (website) => form(a, { website }, 'website') }),
    platforms().map((p) => h(Field, { key: p.key, icon: p.icon, label: p.label, hint: p.placeholder, value: f.socials[p.key] || '', change: (v) => social(a, p.key, v) })),
    h(Same, { a, keys: ['website'].concat(platforms().map((p) => p.key)) }));
}
function Booking(a: Ask) {
  const d = a.d.form.details;
  if (!d) return null;
  return h(Field, { icon: 'Ticket', label: W().booking, hint: W().bookingHint, inputMode: 'url', value: d.booking, wrong: wrong(d.booking), change: (booking) => form(a, { details: { ...d, booking } }, 'booking') });
}
function Know(a: Ask) {
  const d = a.d.form.details;
  if (!d) return null;
  return h(React.Fragment, null, h(Chips, { label: W().line.place.know }, a.know.map((c) => h(Word, { key: c.id, id: c.id, label: c.label, on: d.know.indexOf(c.id) !== -1, go: () => form(a, { details: { ...d, know: flip(d.know, c.id) } }) }))),
    h(window.Studio.OwnKnow, { f: a.d.form, set: (patch: Partial<Form>) => form(a, patch), type: a.type }));
}

/** Things to pick, with words of their own beside them. say: a word as it is kept, '' when it can't be one. */
function Picks({ a, label, ideas, has, most, say, change }: { a: Ask; label: string; ideas: string[]; has: string[]; most: number; say: (t: string) => string; change: (list: string[]) => void }) {
  const go = (v: string) => { if (has.indexOf(v) === -1 && has.length >= most) a.full(W().full(most)); else change(flip(has, v)); };
  return h(Chips, { label }, ideas.concat(has.filter((x) => ideas.indexOf(x) === -1)).map((x) => h(Word, { key: x, id: x, label: x, on: has.indexOf(x) !== -1, go: () => go(x) })),
    has.length < most ? h(window.TagPick.Own, { label: W().ownWord, max: L.OWN_MAX, add: (t: string) => { const v = say(t); if (!v) return false; if (!has.some((x) => x.toLowerCase() === v.toLowerCase())) change(has.concat(v)); return true; } }) : null);
}
const PlaceOffers = (a: Ask) => h(Picks, { a, label: W().line.place.offers, ideas: L.choicesFor(a.book, 'offers', a.d.form.category).map((c) => c.label), has: a.d.offers || [], most: L.OFFERS_MAX, say: L.offerOf, change: (offers) => a.set({ offers }) });

interface Category { id: string; name: string; review?: boolean; niches: { id: string; name: string }[] }
/** The services of its owner: a kind is pressed, its line can be put in their own words, and it can stand on the organisation's page too. */
function Services(a: Ask) {
  const N = W();
  const Lib = window.CCServicesLib;
  const Sv = window.CCServices;
  const Off = window.MapV2Strings.portal.service;
  const mine = Sv.useMine(window.useApp());
  const list = a.d.services || [];
  const [cat, setCat] = useState<string>(() => (Lib.categoryOfNiche(list.length ? list[0].nicheId : '') || Lib.CATEGORIES[0]).id);
  const [more, setMore] = useState('');
  const put = (services: Service[], typed?: string) => a.set({ services }, typed);
  const change = (s: Service, patch: Partial<Service>, typed?: string) => put(list.map((x) => (x.id === s.id ? { ...x, ...patch } : x)), typed);
  const now = (Lib.CATEGORIES as Category[]).find((c) => c.id === cat);
  const name = (id: string) => (Lib.niche(id) || { name: '' }).name as string;
  const add = (id: string) => {
    if (list.length >= Lib.MAX_SERVICES) { a.full(N.full(Lib.MAX_SERVICES)); return; }
    // its first words are the kind's own name; nobody has checked a kids and care one yet
    put(list.concat({ id: L.NEW + id, nicheId: id, headline: name(id), status: now && now.review ? 'review' : 'live', page: a.book.live }));
  };
  const asked = mine.list.find((s) => s.id === more);
  return h(React.Fragment, null,
    list.map((s) => h('div', { key: s.id, 'data-mv2': 'dt-service', 'data-service': s.nicheId },
      h('div', null, h('input', { type: 'text', 'data-mv2': 'wz-field', value: s.headline, maxLength: Lib.HEADLINE_MAX, 'aria-label': name(s.nicheId), onChange: (e: Typed) => change(s, { headline: e.target.value }, 'service:' + s.id) }),
        h(Out, { label: N.remove(s.headline), go: () => put(list.filter((x) => x.id !== s.id)) })),
      s.status === 'live' ? null : h('small', null, s.status === 'paused' ? Sv.statusWord(s) : N.serviceWaits),
      a.book.live ? h(K.Tog, { label: N.servicePage, why: N.servicePageWhy, on: s.page, onChange: (page: boolean) => change(s, { page }) }) : null,
      s.id.indexOf(L.NEW) === 0 ? null : h('div', null, h(K.LinkButton, { label: N.serviceWords, onClick: () => setMore(s.id) }),
        s.status === 'review' ? null : h(K.LinkButton, { label: s.status === 'paused' ? Off.again : Off.pause, onClick: () => change(s, { status: s.status === 'paused' ? 'live' : 'paused' }) })))),
    h(K.Choice, { scroll: true, label: N.serviceKinds, value: cat, onPick: setCat, options: (Lib.CATEGORIES as Category[]).map((c) => ({ id: c.id, label: c.name })) }),
    now ? h(Chips, { label: now.name }, now.niches.filter((n) => !list.some((s) => s.nicheId === n.id)).map((n) => h(Word, { key: n.id, id: n.id, label: n.name, on: false, go: () => add(n.id) }))) : null,
    asked ? h(K.Pull, { title: asked.headline, over: true, onClose: () => setMore('') }, h(Sv.ServiceForm, { was: asked, mine, onDone: () => { setMore(''); a.reload(); } })) : null);
}

const Tags = (a: Ask) => {
  const f = a.d.form;
  const it = a.item as { name?: string; description?: string; bio?: string };
  return f.words ? h(window.TagPick.Pick, { kind: a.type, text: [it.name, it.description, it.bio].filter(Boolean).join('. '), category: f.category, value: f.words.find, change: (list: string[]) => form(a, { words: window.TagPick.withPart(f.words as Words, 'find', list) }) }) : null;
};
function Story(a: Ask) {
  const About = window.AboutSections;
  const T = window.MapV2Strings.sheet.lp.about as { kinds: Record<string, string>; hints: Record<string, string> };
  const said = a.d.story || {};
  const [part, setPart] = useState<string>(() => About.KINDS.find((k: string) => (said[k] || '').trim()) || About.KINDS[0]);
  return h(React.Fragment, null,
    h(K.Choice, { scroll: true, label: W().storyParts, value: part, onPick: setPart, options: About.KINDS.map((k: string) => ({ id: k, label: ((said[k] || '').trim() ? '\u2713 ' : '') + T.kinds[k] })) }),
    h(window.WizardKit.Area, { key: part, rows: 4, value: said[part] || '', maxLength: About.MAX, 'aria-label': T.kinds[part], placeholder: T.hints[part], onChange: (e: Typed) => a.set({ story: { ...said, [part]: e.target.value } }, 'story:' + part) }));
}

// ── the lines of one kind ───────────────────────────────────────────
/** What is on every week: one line for each, and the one that is being changed is open. A show can be on any number of days, and past midnight. */
function Times({ a, k, now, put }: { a: Ask; k: LineKind; now: Answer; put: (x: Partial<Answer>, typed?: string) => void }) {
  const N = W();
  const list = now.times;
  const last = list[list.length - 1];
  const [at, setAt] = useState(list.length === 1 ? 0 : -1);
  const save = (times: Weekly[], typed?: string) => { if (times.length >= list.length && !L.fits(times, k)) { a.full(N.fullWeek); return false; } put({ times }, typed); return true; };
  const change = (i: number, patch: Partial<Weekly>, typed?: string) => save(list.map((x, j) => (j === i ? { ...x, ...patch } : x)), typed);
  // the next one often begins where the last one ends
  const add = () => { if (save(list.concat({ n: '', d: last ? last.d : [], t: last ? last.e || last.t : '09:00', e: '' }))) setAt(list.length); };
  const quick: [string, number[]][] = [[N.quick.week, [0, 1, 2, 3, 4]], [N.quick.every, [0, 1, 2, 3, 4, 5, 6]]];
  return h(React.Fragment, null, list.map((x, i) => (i !== at ? h('button', { key: i, type: 'button', 'data-mv2': 'dt-show', 'aria-expanded': 'false', onClick: () => setAt(i) },
    h('span', null, h('b', null, x.n || N.timeName), h('small', null, x.d.length ? window.ListingLines.whenWords(x) : N.timeDay)), Glyph({ name: 'ChevronDown', size: 18 }))
    : h('div', { key: i, 'data-mv2': 'dt-set', 'data-at': '' },
      h('div', { 'data-mv2': 'dt-named' }, h('input', { type: 'text', 'data-mv2': 'wz-field', value: x.n, maxLength: 60, 'aria-label': N.timeName, placeholder: k.hint || N.timeName, onChange: (e: Typed) => change(i, { n: e.target.value }, 'n' + i) }),
        h(Out, { label: N.remove(x.n), go: () => { save(list.filter((_, j) => j !== i)); setAt(-1); } })),
      h(Week, { label: N.timeDay, on: (j) => x.d.indexOf(j) !== -1, go: (j) => change(i, { d: flip(x.d, j).sort() }) }),
      x.d.length < 2 ? h(Chips, { label: N.timeDay }, quick.map(([label, d]) => h('button', { key: label, type: 'button', 'data-mv2': 'wz-chip', onClick: () => change(i, { d }) }, label))) : null,
      h('div', { 'data-mv2': 'dt-times' }, h(Time, { label: N.timeAt, value: x.t, change: (v) => { if (v) change(i, { t: v }, 't' + i); } }),
        k.ends ? h(React.Fragment, null, h('span', { 'aria-hidden': 'true' }, N.to), h(Time, { label: N.timeEnd, value: x.e, change: (v) => change(i, { e: v }, 'e' + i) })) : null)))),
    h(Chips, { label: k.label }, h('button', { type: 'button', 'data-mv2': 'wz-chip', 'data-own': '', onClick: add }, Glyph({ name: 'Plus', size: 16 }), list.length ? N.timeMore : N.timeAdd)));
}
function Yours(a: Ask) {
  const k = L.kindOf(a.book, a.line);
  if (!k) return null;
  const now = a.d.lines[k.key] || L.EMPTY;
  const put = (x: Partial<Answer>, typed?: string) => a.set({ lines: { ...a.d.lines, [k.key]: { ...now, ...x } } }, typed);
  if (k.how === 'times') return h(Times, { a, k, now, put });
  if (k.how === 'pick') return h(Picks, { a, label: k.label, ideas: L.choicesFor(a.book, k.key, a.d.form.category).map((c) => c.label), has: now.picks, most: L.PICKS_MAX, change: (picks) => put({ picks }),
    say: (t) => { const v = window.CCTags.own(window.CCTags.NO_BOOK, a.type, 'know', t); return v ? v.slice(1) : ''; } });
  const link = k.how === 'link';
  return h(Field, { icon: L.iconOf(a.book, a.line), label: k.label, hint: k.hint, inputMode: link ? 'url' : undefined, maxLength: link ? 500 : L.LINE_MAX, value: now.words, wrong: link && wrong(now.words), change: (words) => put({ words }, 'words') });
}

const EDITORS: Record<string, (a: Ask) => ReturnType<typeof h> | null> = { name: Name, kind: Kinds, where: Where, hours: Hours, contact: Contact, web: Web, book: Booking, know: Know, tags: Tags, story: Story };
const Editor = (a: Ask) => h(L.own(a.line) ? Yours : a.line === 'offers' ? (a.type === 'place' ? PlaceOffers : Services) : EDITORS[a.line], a);

/** What a line says of itself on the list. */
function summary(line: string, a: Pick<Ask, 'type' | 'd' | 'book' | 'know' | 'tags'>): string {
  const N = W();
  const { d, type } = a;
  const f = d.form;
  if (!L.filled(line, type, d)) return '';
  const k = L.kindOf(a.book, line);
  if (k) {
    const x = d.lines[k.key];
    return k.how === 'pick' ? x.picks.join(', ') : k.how === 'times' ? x.times.filter((t) => t.n.trim()).map((t) => [t.n, t.d.length ? window.ListingLines.whenWords(t) : ''].filter(Boolean).join(', ')).join('. ') : x.words;
  }
  const names = (keys: string[]) => platforms().filter((p) => keys.indexOf(p.key) !== -1).map((p) => p.label);
  switch (line) {
    case 'name': return f.name || '';
    case 'kind': { const c = window.DATA.getItemCategory({ type, category: f.category }); return c ? c.name : ''; }
    case 'where': return (type === 'place' ? f.address : f.noFixedLocation ? N.online : f.location) || '';
    case 'hours': return [f.openHours, d.closed.length ? N.closedOn(d.closed.length) : ''].filter(Boolean).join(', ');
    case 'contact': return [type === 'place' ? f.phone : f.contactEmail, f.socials.whatsapp ? N.whatsapp : ''].filter(Boolean).join(', ');
    case 'web': return [f.website].concat(names(Object.keys(f.socials).filter((x) => String(f.socials[x] || '').trim()))).filter(Boolean).join(', ');
    case 'book': return f.details ? f.details.booking : '';
    case 'know': return a.know.filter((c) => !!f.details && f.details.know.indexOf(c.id) !== -1).map((c) => c.label).concat(f.words ? f.words.know.map((v) => v.slice(1)) : []).join(', ');
    case 'offers': return (type === 'place' ? d.offers || [] : (d.services || []).map((s) => s.headline)).join(', ');
    case 'tags': return f.words ? f.words.find.map((v) => window.CCTags.labelOf(a.tags, v)).filter(Boolean).join(', ') : '';
    case 'story': { const T = window.MapV2Strings.sheet.lp.about.kinds as Record<string, string>; return Object.keys(T).filter((x) => ((d.story || {})[x] || '').trim()).map((x) => T[x]).join(', '); }
    default: return N.on[line] || '';
  }
}

export const DetailsLines = { Editor, summary };
window.DetailsLines = DetailsLines;
