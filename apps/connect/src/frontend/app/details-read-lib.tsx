// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — "Paste it once": what an old message, a flyer or a web page says about a listing (founder, 2026-12-29)
//  ------------------------------------------------------------------
//    read(text, known)          { hours, phone, whatsapp, email, website, accounts, booking, address, know, tags, offers, story, lines }:
//                               only what the text says is there
//    put(found, draft, type)    the draft with that in it, and the lines it changed. What a list holds is added to, never emptied; an
//                               address that already has its pin stays
//
//  Worked out on the person's own device: nothing they paste is sent anywhere, and nothing of it is live before they looked at it and
//  pressed the button. The rules here are how people write hours, numbers and addresses. Everything about Connect itself comes in through
//  `known`: the tags, what is good to know, the lines of this kind and the words that point to each of them (rows of the database).
//  Tests: detailsReadLib.test.ts. Public surface: window.CCDetailsRead.
// ════════════════════════════════════════════════════════════════════
import type { Answer, Time } from './listing-lines';
import type { Book, Draft, Kind } from './details-lib';
import type { Book as Tags } from './tags-lib';

export interface Known { type: Kind; category: string; tags: Tags; know: { id: string; label: string }[]; book: Book; accounts: { key: string; label: string }[] }
export interface Found {
  hours?: string; phone?: string; whatsapp?: string; email?: string; website?: string; accounts?: Record<string, string>; booking?: string; address?: string;
  know?: string[]; tags?: string[]; offers?: string[]; story?: Record<string, string>; lines?: Record<string, Answer>;
}

const DAY = 'mon(?:day)?s?|tue(?:s|sday)?s?|wed(?:nesday)?s?|thu(?:r|rs|rsday)?s?|fri(?:day)?s?|sat(?:urday)?s?|sun(?:day)?s?';
const DAYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const CLOCK = '(\\d{1,2})(?:[:.h](\\d{2}))?\\s?(am|pm|a\\.m\\.|p\\.m\\.)?h?';
const TO = '\\s*(?:-|to|till|until)\\s*';
const TLD = 'co\\.za|org\\.za|web\\.za|net\\.za|ac\\.za|africa|joburg|capetown|com|org|net|church|fm|co|io|tv|me|link|bio|ly|app|site|online|store|info|live|radio|gle|be|page|example';
const FULL_DAY = 'Open 24 hours';

const pad = (n: number) => String(n).padStart(2, '0');
const dayAt = (w: string) => DAYS.indexOf(w.slice(0, 3));
/** 24-hour text, or '' when it is no time. */
function clock(hour: string, min?: string, half?: string) {
  let n = Number(hour);
  const p = (half || '').charAt(0);
  if (p === 'p' && n < 12) n += 12;
  if (p === 'a' && n === 12) n = 0;
  return n < 24 && Number(min || 0) < 60 ? pad(n) + ':' + (min || '00') : '';
}
const from = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const unique = <T, >(list: T[]) => list.filter((x, i) => list.indexOf(x) === i);
/** The days between two of them, across the weekend when it goes that way. */
const between = (a: number, b: number) => { const out = [a]; for (let i = a; i !== b;) { i = (i + 1) % 7; out.push(i); } return out; };

/** One day or several, in one group. */
const days = '(weekdays|week days|weekends?|daily|every day|(?:' + DAY + ')(?:\\s*(?:-|to|,|&|and)\\s*(?:' + DAY + '))*)';
function daysOf(w: string): number[] {
  if (/^week ?days/.test(w)) return [0, 1, 2, 3, 4];
  if (/^weekend/.test(w)) return [5, 6];
  if (/^(?:daily|every)/.test(w)) return between(0, 6);
  const out: number[] = [];
  w.split(/\s*(?:,|&|\band\b)\s*/).forEach((part) => { const ends = part.split(/\s*(?:-|\bto\b)\s*/).filter(Boolean).map(dayAt); if (ends[0] >= 0) out.push(...(ends.length > 1 && ends[1] >= 0 ? between(ends[0], ends[1]) : [ends[0]])); });
  return out;
}

/** The weekly hours a text says, or '' when it says none. */
function hoursIn(low: string): string {
  if (/\b(?:open )?24\/7\b|\bopen 24 hours\b/.test(low)) return FULL_DAY;
  const week: ([string, string] | null)[] = [null, null, null, null, null, null, null];
  const span = CLOCK + TO + CLOCK;
  const take = (which: number[], m: RegExpExecArray, i: number) => {
    const half = m[i + 5];
    const o = clock(m[i], m[i + 1], m[i + 2] || (half && half.charAt(0) === 'p' && Number(m[i]) < Number(m[i + 3]) && Number(m[i + 3]) !== 12 && Number(m[i]) > 0 && Number(m[i]) < 7 ? 'pm' : undefined));
    let c = clock(m[i + 3], m[i + 4], half);
    if (o && c && !half && from(c) <= from(o) && Number(m[i + 3]) < 12) c = clock(m[i + 3], m[i + 4], 'pm');      // "8 to 5"
    if (o && c && from(c) > from(o)) which.forEach((d) => { week[d] = [o, c]; });
  };
  // "Mon to Fri 7:00 to 15:00, Sat 7 to 1", and the other way round when a text begins with the time
  const before = new RegExp('\\b' + days + '\\b\\.?[\\s,:-]*(?:from |at |open )?' + span, 'g');
  let m: RegExpExecArray | null;
  while ((m = before.exec(low))) take(daysOf(m[1]), m, 2);
  if (!week.some(Boolean)) {
    const after = new RegExp('\\b' + span + '[\\s,:(]*(?:on )?' + days + '\\b', 'g');
    while ((m = after.exec(low))) take(daysOf(m[7]), m, 1);
  }
  return window.CCStudio.hoursOf(week);
}

const PHONE = /(?:\+\d{1,3}[ -]?(?:\(0\))?|\b0)\d{1,2}(?:[ -]?\d){7}\b/g;
/** "7 to 9pm", "22:00 to 02:00", "10 to 2": the start and the end of something that is on. */
function spanOf(m: (string | undefined)[]): [string, string] {
  const [h, min, half, h2, min2, half2] = m;
  const start = clock(h || '', min, half || (half2 && Number(h) !== 12 && Number(h) < Number(h2) ? half2 : undefined));
  if (!h2) return [start, ''];
  const end = clock(h2, min2, half2 || half);
  return [start, start && end && !half && !half2 && !min && !min2 && Number(h2) <= Number(h) && Number(h2) < 12 ? clock(h2, min2, 'pm') : end];
}
/** Names that say when a door is open, not what is on. */
const DOOR = /\b(?:open|opens|opening|hours|office|closed|reception|trading)\b/i;
/**
 * Weekly times with a name: "Family service, Sundays at 09:00", "Sunday school 08:30", "Morning Drive, weekdays 6 to 9am".
 * ends: a time can have an end here (migration 238). Where it can't, one that has an end is opening hours.
 */
function timesIn(text: string, ends: boolean): { times: Time[]; said: string[] } {
  const out: Time[] = [];
  const said: string[] = [];
  const at = ',?\\s*(?:at|@|:|-|from)?\\s*' + CLOCK + '(?!\\d)' + (ends ? '(?:' + TO + CLOCK + '(?!\\d))?' : '(?!' + TO + '\\d)');
  const put = (name: string, day: string, clocks: (string | undefined)[], whole: string) => {
    const [t, end] = spanOf(clocks);
    const n = name.replace(/[\s,:-]+$/, '').replace(/^[\s,:-]+/, '').replace(/^(?:and|our|the|join us for|come to)\s+/i, '').trim();
    if (!t || n.length < 2 || n.length > 60 || (clocks[3] && (!end || end === t || DOOR.test(n)))) return;
    const d = daysOf(day.toLowerCase()).filter((x) => !out.some((o) => o.d.indexOf(x) !== -1 && o.t === t));
    if (!d.length) return;
    out.push({ n: upper(n), d: d.sort(), t, e: end });
    said.push(whole);
  };
  const named = new RegExp('([A-Za-z][A-Za-z\\u00c0-\\u024f\\u2019\' -]{1,48}?),?\\s+(?:on |every (?!day)|each )?' + days + at, 'gi');
  const called = new RegExp('\\b(' + DAY + ')((?:\\s+[a-z][a-z\\u2019\'-]+){1,3})' + at, 'gi');
  const cut = new RegExp('[\\n;|\\u2022]+|\\.(?=\\s|$)|,(?=\\s*(?!(?:' + DAY + '|weekdays|week days|weekends?|daily|every|each|on)\\b)[A-Za-z][a-z]+ [A-Za-z])', 'i');
  text.split(cut).forEach((part) => {
    const was = out.length;
    let m: RegExpExecArray | null;
    named.lastIndex = 0;
    while ((m = named.exec(part))) if (!new RegExp('^(?:(?:open|closed|from|and|to|' + DAY + ')[\\s,&-]*)+$', 'i').test(m[1].trim())) put(m[1], m[2], m.slice(3, 9), m[0]);
    called.lastIndex = 0;
    if (out.length === was) while ((m = called.exec(part))) if (!/^\s*(?:at|from|to|and|open|till|until)\b/i.test(m[2])) put(m[1].replace(/s$/i, '') + m[2], m[1], m.slice(3, 9), m[0]);
  });
  // one name at one time is one thing, on all of its days
  return { times: window.ListingLines.timesOf(window.ListingLines.rowsFrom(out)), said };
}

export function read(raw: string, known: Known): Found {
  const T = window.CCTags;
  const place = known.type === 'place';
  const text = String(raw || '').replace(/[\u2013\u2014\u2212]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/\u00a0/g, ' ');
  const low = T.fold(text);
  const out: Found = {};
  const lines: Record<string, Answer> = {};
  const kinds = window.CCDetailsList.kindsFor(known.book, known.type, known.category);
  const answer = (key: string, a: Partial<Answer>) => { if (!lines[key]) lines[key] = { words: '', picks: [], times: [], ...a }; };

  // numbers: one beside "WhatsApp" is for that, "call or WhatsApp" is for both
  const numbers = Array.from(text.matchAll(PHONE)).map((m) => {
    const lead = low.slice(Math.max(0, m.index - 32), m.index);
    const tail = low.slice(m.index + m[0].length, m.index + m[0].length + 14);
    const wa = /whats\s?app[^\d]*$/.test(lead) || /^\s*\(?\s*whats\s?app/.test(tail);
    return { n: m[0].trim(), wa, call: !wa || /\b(?:call|phone|tel|cell|ring)\b[^\d]*$/.test(lead) };
  });
  const call = numbers.find((x) => x.call);
  const wa = numbers.find((x) => x.wa);
  if (call && place) out.phone = call.n;
  if (wa) out.whatsapp = wa.n;

  // e-mail, then web addresses: an account, a page to book on, a link this kind of listing has a line for, or the website
  const mail = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/.exec(text);
  if (mail && !place) out.email = mail[0].replace(/\.$/, '').toLowerCase();
  const noMail = text.replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (x) => ' '.repeat(x.length));
  const links = kinds.filter((k) => k.how === 'link');
  const pointers = links.map((k) => ({ key: k.key, words: unique([k.key].concat(T.fold(k.label).split(/[^a-z]+/), T.fold(k.button).split(/[^a-z]+/)).filter((w) => w.length > 3 && w !== 'hear')) }));
  const accounts: Record<string, string> = {};
  const url = new RegExp('(?:https?:\\/\\/)?(?:[a-z0-9-]+\\.)+(?:' + TLD + ')(?![a-z0-9-])(?:\\/[^\\s,;)<>"]*)?', 'gi');
  Array.from(noMail.matchAll(url)).forEach((m) => {
    const u = m[0].replace(/[.!?'")]+$/, '');
    const bare = u.replace(/^https?:\/\//i, '').replace(/^www\./i, '').toLowerCase();
    const host = bare.split('/')[0];
    const path = bare.slice(host.length);
    const lead = low.slice(Math.max(0, m.index - 30), m.index);
    if (host === 'wa.me') { const n = /^\/(\d{9,15})/.exec(path); if (n && !out.whatsapp) out.whatsapp = '+' + n[1]; return; }
    const on = known.accounts.find((a) => host === a.key + '.com' || host.endsWith('.' + a.key + '.com') || (a.key === 'x' && host === 'twitter.com') || (a.key === 'youtube' && host === 'youtu.be') || (a.key === 'facebook' && host === 'fb.com'));
    if (on) { if (path.length > 1 && !accounts[on.key]) accounts[on.key] = u.replace(/^(?:https?:\/\/)?/i, 'https://'); return; }
    const line = pointers.find((p) => p.words.some((w) => path.indexOf(w) !== -1)) || pointers.find((p) => p.words.some((w) => new RegExp('\\b' + w + '\\b[^.\\n]{0,14}$').test(lead)));
    if (line) { answer(line.key, { words: window.CCDetails.bookingUrl(u) }); return; }
    if (place && (/book|reserv|appointment|ticket/.test(path) || /^(?:book|booking|tickets)\./.test(host) || /\bbook(?:ing|ings)?\b[^.\n]{0,14}$/.test(lead))) { if (!out.booking) out.booking = u; return; }
    if (!out.website) out.website = path === '/' ? u.replace(/\/$/, '') : u;
  });
  // "@name": the account that is named beside it, else Instagram, where a bare handle belongs
  Array.from(noMail.matchAll(/(?:^|[\s(:])(@[a-z0-9._]{3,30})/gi)).forEach((m) => {
    const handle = m[1].replace(/\.$/, '');
    const near = low.slice(Math.max(0, m.index - 20), m.index + m[0].length + 18);
    const named = known.accounts.filter((a) => a.key !== 'whatsapp' && a.key.length > 1 && near.indexOf(a.key) !== -1).sort((a, b) => Math.abs(near.indexOf(a.key) - near.indexOf(handle.toLowerCase())) - Math.abs(near.indexOf(b.key) - near.indexOf(handle.toLowerCase())))[0];
    const key = named ? named.key : 'instagram';
    if (!accounts[key]) accounts[key] = handle;
  });
  if (Object.keys(accounts).length) out.accounts = accounts;

  // where: a number, a street and its suburb
  const street = /\b\d{1,5}[a-z]? (?:[A-Z][\w'-]+ ){1,3}(?:Street|Str|St|Road|Rd|Avenue|Ave|Lane|Drive|Dr|Crescent|Cres|Close|Way|Boulevard|Blvd|Place)\b\.?(?:, ?[A-Z][\w'-]+(?: [A-Z][\w'-]+){0,2}){0,2}/.exec(text);
  if (street) out.address = street[0].trim();

  // what is said elsewhere says nothing about what goes on there: "Church Street" is no church
  const blank = (t: string, x: string) => (x ? t.split(x).join(' '.repeat(x.length)) : t);
  const slot = kinds.find((k) => k.how === 'times');
  const { times, said } = timesIn(text, !!slot && slot.ends);
  let rest = blank(noMail, out.address || '').replace(url, (x) => ' '.repeat(x.length)).replace(/@[a-z0-9._]{3,30}/gi, (x) => ' '.repeat(x.length));
  if (slot && slot.ends) said.forEach((x) => { rest = blank(rest, x); });      // when a show is on is not when the door is open
  const hours = place ? hoursIn(T.fold(rest)) : '';
  if (hours) out.hours = hours;

  if (slot && times.length) { answer(slot.key, { times: times.slice(0, window.CCDetailsList.TIMES_MAX) }); times.forEach((t) => { rest = blank(rest, t.n); }); }
  rest = rest.replace(/\bbook(?:ings?)?(?= (?:a|an|at|by|for|here|now|on|online|us|via|with|your)\b)/gi, (x) => ' '.repeat(x.length));      // "book a table" sells no books
  const lowRest = T.fold(rest);
  const has = (label: string, look: string[]) => T.says(lowRest, [T.fold(label)].concat(look));

  kinds.filter((k) => k.how === 'pick').forEach((k) => {
    const picks = window.CCDetailsList.choicesFor(known.book, k.key).filter((c) => has(c.label, c.look)).map((c) => c.label);
    if (picks.length) answer(k.key, { picks });
  });
  // one line of text: "How to tune in: ...", or a frequency where the line's own example is one
  kinds.filter((k) => k.how === 'line').forEach((k) => {
    const said = new RegExp('(?:^|\\n)\\s*' + k.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[:-]\\s*([^\\n]{2,80})', 'i').exec(text);
    const fm = /\bFM\b/.test(k.hint) ? /\b\d{2,3}[.,]\d\s?(?:MHz\s?)?FM\b(?: (?:in|across|around) [A-Z]\w+(?: [A-Z]\w+)?)?/i.exec(text) : null;
    if (said || fm) answer(k.key, { words: (said ? said[1] : (fm as RegExpExecArray)[0]).trim() });
  });

  if (place) {
    const look = window.CCDetailsList.choicesFor(known.book, 'know');
    const know = known.know.filter((c) => has(c.label, (look.find((x) => x.label === c.label) || { look: [] }).look)).map((c) => c.id);
    if (know.length) out.know = know;
    const ideas = window.CCDetailsList.choicesFor(known.book, 'offers', known.category).filter((c) => has(c.label, c.look)).map((c) => c.label);
    const listed = /\b(?:we (?:offer|do|make|bake|sell|serve|provide)|our services(?: are| include)?|services)\b:?\s+([^.\n]{3,160})/i.exec(rest);
    const theirs = listed ? listed[1].split(/,|;| and | & |\u2022/).map((x) => window.CCDetailsList.offerOf(x.trim().replace(/ (?:to order|for you)$/i, ''))).filter((x) => x.length > 2 && x.length <= 40 && x.split(' ').length <= 4) : [];
    const offers = ideas.concat(theirs.filter((t) => !ideas.some((i) => T.fold(i).indexOf(T.fold(t)) !== -1 || T.fold(t).indexOf(T.fold(i)) !== -1)));
    if (offers.length) out.offers = unique(offers).slice(0, window.CCDetailsList.OFFERS_MAX);
  }
  const tags = T.saidIn(known.tags, known.type, rest);
  if (tags.length) out.tags = tags;

  const began = /[^.!?\n]*(?:\b(?:since|established|est\.?) (?:in )?(?:1[89]|20)\d\d\b|\b(?:started|founded|began)\b)[^.!?\n]*[.!?]?/i.exec(text);
  if (began) out.story = { history: began[0].trim() };
  if (Object.keys(lines).length) out.lines = lines;
  return out;
}

/** The draft with what was found in it, and the lines that hold something new. */
export function put(found: Found, was: Draft, type: Kind, most: { tags: number }): { draft: Draft; lines: string[] } {
  const L = window.CCDetailsList;
  const f = { ...was.form, socials: { ...was.form.socials } };
  const d: Draft = { ...was, form: f, lines: { ...was.lines } };
  if (found.hours) f.openHours = found.hours;
  if (found.phone) f.phone = found.phone;
  if (found.email) f.contactEmail = found.email;
  if (found.whatsapp) f.socials.whatsapp = found.whatsapp;
  if (found.website) f.website = found.website;
  Object.keys(found.accounts || {}).forEach((k) => { if (!String(f.socials[k] || '').trim()) f.socials[k] = (found.accounts || {})[k]; });
  if (found.booking && f.details) f.details = { ...f.details, booking: found.booking };
  if (found.address) {
    if (type === 'contributor' && !f.noFixedLocation && !String(f.location || '').trim()) f.location = found.address;
    if (type === 'place' && !String(f.address || '').trim()) { f.address = found.address; f.needsConfirm = true; }
  }
  if (found.know && f.details) f.details = { ...f.details, know: unique(f.details.know.concat(found.know)) };
  if (found.tags && f.words) f.words = { ...f.words, find: unique(f.words.find.concat(found.tags)).slice(0, Math.max(most.tags, f.words.find.length)) };
  if (found.offers && d.offers) d.offers = unique(d.offers.concat(found.offers)).slice(0, L.OFFERS_MAX);
  if (found.story && d.story) { const s = { ...d.story }; Object.keys(found.story).forEach((k) => { if (!String(s[k] || '').trim()) s[k] = (found.story || {})[k]; }); d.story = s; }
  Object.keys(found.lines || {}).forEach((k) => {
    const now = d.lines[k] || L.EMPTY;
    const a = (found.lines || {})[k];
    d.lines[k] = { words: a.words || now.words, picks: unique(now.picks.concat(a.picks)).slice(0, L.PICKS_MAX), times: window.ListingLines.timesOf(window.ListingLines.rowsFrom(now.times).concat(window.ListingLines.rowsFrom(a.times).filter((r) => !now.times.some((x) => x.d.indexOf(r.d) !== -1 && x.t === r.t)))).slice(0, L.TIMES_MAX) };
  });
  const every = Object.keys(d.lines).map((k) => 'x-' + k).concat(['where', 'hours', 'contact', 'web', 'book', 'know', 'offers', 'tags', 'story']);
  const lines = every.filter((l) => !L.same(L.valueOf(l, type, was), L.valueOf(l, type, d)));
  d.skip = d.skip.filter((l) => lines.indexOf(l) === -1);
  return { draft: d, lines };
}

export const CCDetailsRead = { read, put };
window.CCDetailsRead = CCDetailsRead;
