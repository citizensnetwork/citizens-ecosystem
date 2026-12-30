// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — what one sentence says about a new listing (founder, 2026-12-29), with no React and no screen words.
//  ------------------------------------------------------------------
//  "As automated as possible, able to utilize as many assumptions or data possible with what's given."
//
//    read(text, known)     the day, the times, how often, where, what it costs, what to bring, what is good to know, its name and its kind
//    fillIn(...)           the form that makes, with what was not said guessed from what they had before, and what was a guess
//    stepsFor(...)         the questions that are left to ask, in order
//
//  Everything is worked out on the person's own device: nothing they type is sent anywhere to be understood (an address is looked up
//  on the map afterwards, as it always was). The rules here are how people
//  write a day, a time or a price in English. Everything about Connect itself comes in through `known`: the kinds of listing and how
//  long each usually runs (listing_hints), the words of the list (tags), what is good to know and what things cost
//  (listing_detail_options), and the person's own places. What was typed by hand always wins over what a sentence says.
//
//  Used by create.tsx. Unit-tested in wizardLib.test.ts. Public surface: window.CCWizard.
// ════════════════════════════════════════════════════════════════════
import type { Book } from './tags-lib';

export type Kind = 'event' | 'place';
export interface Place { id: string; name: string; address?: string; lat?: number | null; lng?: number | null }
export interface Choice { id: string; label: string }
export interface Known { now: number; book: Book; places: Place[]; cost: Choice[]; know: Choice[]; areas: string[] }
/** What a sentence says. Only what it says is there. */
export interface Said {
  kind?: Kind; name?: string; date?: string; time?: string; endTime?: string; every?: 'week' | 'month'; days?: number[];
  place?: Place; where?: string; street?: string; area?: string; cost?: string; costWords?: string; bring?: string[]; know?: string[]; helpers?: boolean; category?: string; tags?: string[];
}
/** The fields of a form that this fills in. The rest of the form is studio-lib's. */
export interface Filled { [field: string]: unknown }

const DAY = 86400000;
const PAID = 'paid';                 // the choice of listing_detail_options that an amount belongs to
const NAME_MAX = 60;
const BRING_MAX = 4;                 // from one sentence; the list itself takes more
const pad = (n: number) => String(n).padStart(2, '0');
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const safe = (w: string) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Lower case and no accents, with every letter still where it was: a place in this text is the same place in theirs. */
const low = (t: string) => Array.from(t).map((c) => { const f = c.normalize('NFD').charAt(0).toLowerCase(); return f.length === c.length ? f : c; }).join('').replace(/[\u2018\u2019]/g, "'");

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_WORD = 'mon(?:day)?s?|tues?(?:day)?s?|wed(?:nesday)?s?|thu(?:rs)?(?:day)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?';
const MONTH_WORD = 'jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?';

const key = (d: Date) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const noon = (now: number, plus = 0) => { const d = new Date(now); return new Date(d.getFullYear(), d.getMonth(), d.getDate() + plus, 12); };
/** 24-hour text. An hour without am or pm that somebody gives as a start is the afternoon's when it is early: "at 6" is 18:00. */
function clock(hour: string, min: string | undefined, half: string | undefined, guess: boolean) {
  let n = Number(hour);
  if (half === 'pm' && n < 12) n += 12;
  if (half === 'am' && n === 12) n = 0;
  if (!half && guess && n > 0 && n < 7) n += 12;
  return n < 24 && Number(min || 0) < 60 ? pad(n) + ':' + (min || '00') : '';
}

/** One pass over the sentence. Each rule takes what it understood out, and what is left in front of the first of them is the name. */
export function read(text: string, known: Known): Said {
  const T = window.CCTags;
  const t = low(text);
  const out: Said = {};
  const cut: [number, number][] = [];
  const take = (m: RegExpExecArray) => { cut.push([m.index, m.index + m[0].length]); };
  const theirs = (from: number, to: number) => text.slice(from, to).trim();
  let m: RegExpExecArray | null;

  // where: a street and its number, "at Olive Lane", one of their own places by name, and a suburb or a town
  const aside: [number, number][] = [];                     // words that name a spot, so they say nothing about what happens there
  m = /\b(?:at )?(\d{1,5}[a-z]? (?:[a-z][a-z'.-]+ ){1,4}?(?:road|rd|street|str|st|avenue|ave|lane|ln|drive|dr|crescent|cres|close|way|boulevard|blvd|place))\b\.?/.exec(t);
  if (m) { out.street = theirs(m.index + m[0].indexOf(m[1]), m.index + m[0].indexOf(m[1]) + m[1].length); take(m); aside.push([m.index, m.index + m[0].length]); }
  m = new RegExp("\\bat (?!\\d)((?:the |my |our )?[a-z][a-z0-9&' -]*?)(?=[,.\\n]|$| (?:this|next|on|from|every|each|with|bring|free|for|tomorrow|today|tonight|in|until|till|and|tickets?|entry|starts?|" + DAY_WORD + ')\\b| \\d| r ?\\d)').exec(t);
  if (m) {
    const words = theirs(m.index + 3, m.index + m[0].length);
    const w = low(words).replace(/^(?:the|my|our) /, '');
    const own = known.places.find((p) => low(p.name) === w || low(p.name).replace(/^the /, '') === w) || known.places.find((p) => w.length > 3 && low(p.name).indexOf(w) !== -1);
    if (own) out.place = own; else if (words.length > 1) out.where = upper(words);
    if (out.place || out.where) { take(m); aside.push([m.index, m.index + m[0].length]); }
  }
  if (!out.place) {
    const own = known.places.find((p) => p.name.length > 3 && new RegExp('(?:^|[^a-z0-9])' + safe(low(p.name)) + '(?![a-z0-9])').test(t));
    if (own && !out.where) { out.place = own; m = new RegExp('(?:\\b(?:at|in) )?' + safe(low(own.name))).exec(t); if (m) { take(m); aside.push([m.index, m.index + m[0].length]); } }
  }
  const areas = known.areas.filter((a) => a.length > 3).sort((a, b) => b.length - a.length).map((a) => safe(low(a)));
  m = areas.length ? new RegExp('(?:\\bin |\\bat )?\\b(' + areas.join('|') + ')\\b').exec(t) : null;
  if (m && !out.place) {
    const hit = m[1];
    const name = known.areas.find((a) => low(a) === hit) || '';
    if (out.where) out.where = out.where.slice(0, low(out.where).endsWith(hit) ? -hit.length : undefined).replace(/[\s,]+$/, '') || undefined;
    out.area = name;
    take(m);
  }

  // a suburb the list does not have yet, said right after a street: "12 Burnett Street in Hatfield"
  if (out.street && !out.area && !out.place) {
    const end = low(text).indexOf(low(out.street)) + out.street.length;
    const next = /^\.?(?:,| in|, in) (\p{Lu}[\p{L}'-]+(?: \p{Lu}[\p{L}'-]+){0,2})/u.exec(text.slice(end));
    if (next && !new RegExp('^(?:' + DAY_WORD + '|' + MONTH_WORD + ')\\b').test(low(next[1]))) { out.area = next[1]; cut.push([end, end + next[0].length]); }
  }

  // how often, and which day
  m = new RegExp('\\b(?:every|each) (week|month|(?=' + DAY_WORD + '))|\\bweekly\\b|\\bmonthly\\b').exec(t);
  if (m) { out.every = /month/.test(m[0]) ? 'month' : 'week'; take(m); }
  m = new RegExp('\\b(?:on )?(?:the )?(\\d{1,2})(?:st|nd|rd|th)?(?: of)? (' + MONTH_WORD + ')\\b(?:,? (20\\d\\d))?').exec(t);
  const other = m ? null : new RegExp('\\b(?:on )?(' + MONTH_WORD + ') (\\d{1,2})(?:st|nd|rd|th)?\\b(?!:|h\\d)(?:,? (20\\d\\d))?').exec(t);
  const found = m || other;
  if (found) {
    const day = Number(m ? found[1] : found[2]);
    const month = MONTHS.indexOf((m ? found[2] : found[1]).slice(0, 3));
    const today = noon(known.now);
    let d = new Date(Number(found[3]) || today.getFullYear(), month, day, 12);
    if (!found[3] && d.getTime() < today.getTime() - DAY / 2) d = new Date(today.getFullYear() + 1, month, day, 12);
    if (d.getDate() === day) { out.date = key(d); take(found); }
  }
  m = new RegExp('\\b(?:(?:this|next|on|coming) )*(today|tonight|tomorrow|' + DAY_WORD + ')\\b').exec(t);
  if (m) {
    take(m);
    if (!out.date) {
      const w = m[1].slice(0, 3);
      const ahead = w === 'tod' || w === 'ton' ? 0 : w === 'tom' ? 1 : ((DAYS.indexOf(w) - noon(known.now).getDay() + 7) % 7 || 7);
      out.date = key(noon(known.now, ahead));
    }
  }

  // the times: "8 to 11", "08:30-11", "6pm", "at 6"
  const half = ' ?(a\\.?m\\.?|p\\.?m\\.?)?(?![a-z0-9])';
  const said12 = t.replace(/\b(?:mid-?day|noon)\b/g, (x) => '12pm'.padEnd(x.length)).replace(/\bmidnight\b/g, '23:59   ');
  const ap = (v?: string) => (v ? v.replace(/\./g, '') : undefined);
  m = new RegExp('\\b(?:open )?(?:from |at )?(\\d{1,2})(?:[:h.](\\d\\d))?' + half + ' ?(?:to|-|\\u2013|until|till) ?(\\d{1,2})(?:[:h.](\\d\\d))?' + half).exec(said12);
  if (m) {
    const [from, to] = [Number(m[1]), Number(m[4])];
    out.time = clock(m[1], m[2], ap(m[3]) || (ap(m[6]) === 'pm' && from < to && to !== 12 && from > 0 ? 'pm' : undefined), true);
    out.endTime = clock(m[4], m[5], ap(m[6]), false);
    if (out.time && out.endTime && out.endTime <= out.time) out.endTime = clock(m[4], m[5], 'pm', false);
    if (out.endTime && out.time && out.endTime <= out.time) out.endTime = undefined;
    if (out.time) take(m); else { out.time = undefined; out.endTime = undefined; }
  } else {
    m = new RegExp('\\b(?:at |from |open )?(\\d{1,2})(?:[:h.](\\d\\d))? ?(a\\.?m\\.?|p\\.?m\\.?)(?![a-z])|\\b(?:at |from )?(\\d{1,2})[:h](\\d\\d)\\b|\\b(?:at|from) (\\d{1,2})(?![\\d:]| ?(?:st|nd|rd|th|km|k)\\b)').exec(said12);
    if (m) {
      out.time = (m[1] ? clock(m[1], m[2], ap(m[3]), false) : m[4] ? clock(m[4], m[5], undefined, false) : clock(m[6], undefined, undefined, true)) || undefined;
      if (out.time) take(m);
    }
  }
  m = /\b(?:on )?(?:weekdays|week days)\b/.exec(t);
  if (m) { out.days = [0, 1, 2, 3, 4]; take(m); } else { m = /\bevery day\b|\bdaily\b|\b7 days a week\b/.exec(t); if (m) { out.days = [0, 1, 2, 3, 4, 5, 6]; take(m); } }

  // what it costs: an amount, or one of the choices by its own name
  m = /(?:^|[\s,(])(r ?\d{1,5}(?:[.,]\d\d)?)(?: (?:per person|each|pp|at the door))?(?![a-z0-9])/.exec(t);
  if (m && known.cost.some((c) => c.id === PAID)) { out.cost = PAID; out.costWords = upper(theirs(m.index, m.index + m[0].length).replace(/^[\s,(]+/, '').replace(/ (?=\d)/, '')); take(m); } else {
    const named = known.cost.find((c) => new RegExp('\\b' + safe(low(c.label)) + 's?\\b').test(t));
    if (named) { out.cost = named.id; m = new RegExp('\\b(?:it is |it\'s )?' + safe(low(named.label)) + 's?\\b(?: entry| entrance| to come| of charge)?').exec(t); if (m) take(m); }
  }

  // what is good to know, by the choices' own names: "kids are welcome" is "Kids welcome"
  const good = known.know.filter((c) => new RegExp('\\b' + low(c.label).split(/[\s-]+/).map(safe).join('[\\s-]+(?:are |is )?') + '\\b').test(t));
  if (good.length) {
    out.know = good.map((c) => c.id);
    good.forEach((c) => { const g = new RegExp('\\b' + low(c.label).split(/[\s-]+/).map(safe).join('[\\s-]+(?:are |is )?') + '\\b').exec(t); if (g && c.label.indexOf(' ') !== -1) take(g); });
  }

  // what to bring: things, never people ("bring the kids", "bring a friend")
  m = /\bbring (?:along )?(?:your own |your |a |an |some |the )?([a-z0-9 ,&'-]+?)(?=[.\n]|$|,? and come|, ?(?:free|r ?\d|kids|children|every|open|all|we|donation))/.exec(t);
  if (m) {
    const who = known.book.words.filter((w) => w.group === 'for');
    const list = theirs(m.index + m[0].length - m[1].length, m.index + m[0].length).split(/,| and | & /i).map((x) => x.trim().replace(/^(?:your own|your|a|an|some|the) /i, ''))
      .filter((x) => x.length > 1 && !/^(?:friends?|famil(?:y|ies)|someone|everyone|neighbou?rs?)\b/i.test(x) && !who.some((w) => T.says(T.fold(x), w.look)));
    if (list.length) out.bring = list.map(upper).slice(0, BRING_MAX);
    take(m);
  }
  m = /\b(?:we )?(?:need|needs|looking for|want|wanted:?) (?:some |a few |more )?(?:helpers|hands|volunteers)\b|\b(?:helpers|volunteers) (?:needed|wanted|welcome)\b/.exec(t);
  if (m) { out.helpers = true; take(m); }

  // an event has a day; a place is open, or is "our" something, with no day of its own
  const opens = /\b(?:is|we are|we're|now) open\b|\bopen (?:from|weekdays|week days|every|daily|\d)|\bopening hours\b/.test(t);
  out.kind = !found && (opens || (!out.date && /^(?:our|my|a|the) (?:[a-z]+ ){0,2}(?:shop|store|cafe|church|hall|studio|office|farm|centre|center|school|clinic|venue|restaurant|bakery)\b/.test(t))) ? 'place' : 'event';
  if (out.kind === 'place') { out.date = undefined; out.every = undefined; }
  if (out.kind === 'place' && out.days === undefined && /\bevery\b/.test(t) && out.time) out.days = [0, 1, 2, 3, 4, 5, 6];

  // the name: the first words between the things that were understood that say something of their own
  const tidy = (part: string) => {
    let n = part.split(/[.\n!?]/).map((x) => x.replace(/^[\s,:;-]+/, '')).find((x) => /[\p{L}]{2}/u.test(x)) || '';
    n = n.replace(/^(?:(?:we|i)(?:'re|\u2019re| are| am|'m|\u2019m)? (?:having|hosting|holding|planning|running|doing) |we have |come to |come and join (?:us for )?|join us for |hosting |having |there(?:'s|\u2019s| is) |(?:is|it's|it\u2019s) )/i, '')
      .replace(/^(?:an?) (?=\S)/i, '').replace(/^(?:our|my) (?=\S+ \S)/i, '').replace(/[\s,:;(-]+$/, '');
    for (let i = 0; i < 3; i++) n = n.replace(/(?:^|[\s,]+)(?:this|next|on|at|in|from|every|each|for|and|by|the|with|is|open|we're|we\u2019re|we are|we|it's|it is|costs?)$/i, '');
    return n.trim();
  };
  const parts: string[] = [];
  let from = 0;
  cut.sort((x, y) => x[0] - y[0]).forEach(([x, y]) => { if (x > from) parts.push(text.slice(from, x)); from = Math.max(from, y); });
  parts.push(text.slice(from));
  let name = parts.map(tidy).find((x) => x.length > 1) || '';
  const called = /\bcalled ([^,.\n]+)/i.exec(text);
  if (called) name = called[1];
  name = name.trim();
  if (name) out.name = upper(name).slice(0, NAME_MAX).trim();

  const about = aside.reduce((x, [f, to]) => x.slice(0, f) + ' '.repeat(to - f) + x.slice(to), text);
  const hint = known.book.hints.find((x) => x.kind === out.kind && T.says(T.fold(out.name || text), x.look)) || known.book.hints.find((x) => x.kind === out.kind && T.says(T.fold(about), x.look));
  if (hint) out.category = hint.category;
  const tags = T.saidIn(known.book, out.kind, about);
  if (tags.length) out.tags = tags;
  return out;
}

// ── the form a sentence makes ───────────────────────────────────────
/** What they had before, to guess from: their latest first. */
export interface Before { kind?: string; photo?: string }
/** An hour later than `time`, and so on; '' when it would run past midnight. */
export function later(time: string, hours: number) {
  const [h, m] = time.split(':').map(Number);
  const at = h * 60 + m + Math.round(hours * 60);
  return Number.isFinite(at) && at < 1440 ? pad(Math.floor(at / 60)) + ':' + pad(at % 60) : '';
}
/**
 * What the sentence changes in a form: { patch, guess }. `mine`: the fields they set by hand, which a sentence never touches again.
 * guess: the fields nobody said, worked out from the kind of listing and from what they had before.
 */
export function fillIn(said: Said, known: Known, mine: Set<string>, before: Before, area: string): { patch: Filled; guess: string[] } {
  const patch: Filled = {};
  const guess: string[] = [];
  const event = said.kind !== 'place';
  const kind: Kind = event ? 'event' : 'place';
  const put = (field: string, v: unknown, guessed?: boolean) => { if (mine.has(field)) return; patch[field] = v; if (guessed) guess.push(field); };
  put(event ? 'title' : 'name', said.name || '');
  const category = said.category || (said.name ? before.kind || '' : '');
  put('category', category, !said.category && !!category);
  if (event) {
    put('date', said.date || '');
    put('time', said.time || '');
    const hint = known.book.hints.find((x) => x.kind === kind && x.category === category);
    const end = said.endTime || (said.time && hint && hint.hours ? later(said.time, hint.hours) : '');
    put('endTime', end, !said.endTime && !!end);
    put('every', said.every || '');
    put('bring', said.bring || []);
  } else if (said.time && said.endTime) {
    const days = said.days || [0, 1, 2, 3, 4];
    put('openHours', window.CCStudio.hoursOf([0, 1, 2, 3, 4, 5, 6].map((d) => (days.indexOf(d) !== -1 ? [said.time, said.endTime] : null))), !said.days);
  }
  // where: a place of theirs is settled; words of their own still get a pin to look at
  if (!mine.has('where')) {
    const p = said.place || (event && said.name && !said.where && !said.area && !said.street && known.places.length === 1 ? known.places[0] : null);
    if (p && event) {
      Object.assign(patch, { placeId: p.id, location: p.name, address: p.address || '', lat: p.lat ?? null, lng: p.lng ?? null, needsConfirm: false });
      if (!said.place) guess.push('where');
    } else {
      const spot = [said.street, said.area || (said.where || said.street ? area : '')].filter(Boolean).join(', ');
      const address = event ? spot : [said.where, spot].filter(Boolean).join(', ');
      Object.assign(patch, { placeId: '', location: event ? said.where || '' : '', address });
    }
  }
  if (!mine.has('details')) patch.details = { cost: said.cost || '', costWords: said.costWords || '', booking: '', know: said.know || [] };
  put('volunteeringEnabled', !!said.helpers);
  if (known.book.live) put('tags', (said.tags || []).slice(0, known.book.most.find), true);
  if (said.name && before.photo) put('coverPhoto', before.photo, true);
  return { patch, guess };
}

// ── what is left to ask ─────────────────────────────────────────────
export type Step = 'say' | 'when' | 'where' | 'photo' | 'words' | 'find' | 'extras' | 'arrange' | 'ready';
/**
 * The questions, in order. When and where are asked only when the sentence did not settle them; one that was asked stays in the
 * list, so Back finds it again. For a place, where it is always has its pin looked at. `orders`: this event can have an order of its own.
 */
export function stepsFor(kind: Kind, form: { date?: string; time?: string; lat?: unknown; needsConfirm?: boolean; location?: string; address?: string; placeId?: string; openHours?: string }, shown: Step[], orders?: boolean): Step[] {
  const had = (s: Step) => shown.indexOf(s) !== -1;
  const pinned = typeof form.lat === 'number' && !form.needsConfirm;
  const when = kind === 'event' ? !(form.date && form.time) : !form.openHours;
  const out: Step[] = ['say'];
  if (when || had('when')) out.push('when');
  if (kind === 'place' || !pinned || had('where')) out.push('where');
  out.push('photo', 'words', 'find', 'extras');
  if (orders && kind === 'event') out.push('arrange');
  out.push('ready');
  return out;
}
/** The part of the page a step answers for, and the step a press on a part of the page leads to. */
export const STEP_OF: Record<string, Step> = { name: 'say', photos: 'photo', words: 'words', when: 'when', where: 'where', kind: 'find', hours: 'when', cost: 'words', booking: 'extras', bring: 'words', know: 'words', reach: 'extras', guests: 'extras', buttons: 'arrange', rows: 'arrange' };

export const CCWizard = { read, fillIn, later, stepsFor, STEP_OF };
window.CCWizard = CCWizard;
