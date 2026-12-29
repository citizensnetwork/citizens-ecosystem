// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the rules of making and changing a listing, with no React and no words (studio.tsx and create.tsx draw them).
//  ------------------------------------------------------------------
//    · the form of an event, a place or the Contributor's own page: empty, copied from another one, or as it stands
//    · the listing that form would make, in the shape every page of Connect reads: the editor shows the real pages with it, so what
//      is seen while changing something is what visitors get
//    · what a new listing still needs, and what is still empty
//    · dates that repeat, and opening hours day by day (saved as the plain text places always had)
//    · which part of a page was pressed
//
//  Public surface: window.CCStudio. Unit-tested in studioLib.test.ts.
// ════════════════════════════════════════════════════════════════════
const MOST_DATES = 12;          // of one event, the first included: as many as a year of months
const PHOTOS_MAX = 8;           // the same limit syncListingGallery keeps (store.tsx)
const GUEST_LISTS = ['public', 'authenticated', 'count_only'];
const EVERY = ['', 'week', 'month', 'dates'];
const FREQUENCY = { week: 'weekly', month: 'monthly', dates: 'chosen' };

const NEW_ID = 'new';           // of a listing that is not up yet

const text = (v) => String(v == null ? '' : v);
const pad = (n: number) => String(n).padStart(2, '0');
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// ── the form ──────────────────────────────────────────────────────

/** The pin of a saved listing. One that is far from the city its own words name starts as "check this" (location-lib.tsx). */
function pinOf(item) {
  const lat = item && typeof item.lat === 'number' ? item.lat : null;
  const lng = item && typeof item.lng === 'number' ? item.lng : null;
  const level = lat == null || !window.CCLocation ? 'none' : window.CCLocation.pinTrust(item).level;
  return { lat, lng, needsConfirm: level === 'far' || level === 'outside' };
}
// Cost, booking and good to know (listing-details.tsx). A listing that is not up yet starts empty; a saved one has null until they are
// read, and null is never saved, so an edit made before that cannot empty them.
const detailsOf = (it) => (it.details ? window.CCDetails.clean(it.details) : it.id && it.id !== NEW_ID ? null : window.CCDetails.clean(null));
// The words it carries (tags-lib.tsx): the same rule. null until they are read, and null is never saved.
const wordsOf = (it) => (it.words ? window.CCTags.clean(it.words) : it.id && it.id !== NEW_ID ? null : window.CCTags.clean(null));
const guestList = (v) => (GUEST_LISTS.indexOf(v) !== -1 ? v : 'authenticated');

function eventForm(e) {
  const it = e || {};
  return Object.assign(pinOf(it), {
    title: text(it.title), category: text(it.category), description: text(it.description), purpose: text(it.purpose),
    date: text(it.date), time: text(it.time24), endTime: text(it.endTime24), location: text(it.location), address: '', placeId: text(it.placeId),
    coverPhoto: text(it.coverPhoto), gallery: (it.gallery || []).slice(), socials: Object.assign({}, it.socials), website: text(it.website),
    bring: (it.bringItems || []).slice(), volunteeringEnabled: !!it.volunteeringEnabled, attendeesVisible: guestList(it.attendeesVisible),
    letsStarter: text(it.letsStarter), every: '', times: 4, dates: [], launchBroadcast: '',
    maxGuests: window.EventExtras.guestLimit(it.maxGuests), details: detailsOf(it), words: wordsOf(it),
  });
}
function placeForm(p) {
  const it = p || {};
  return Object.assign(pinOf(it), {
    name: text(it.name), category: text(it.category), description: text(it.description), address: text(it.address), openHours: text(it.openHours),
    phone: text(it.phone), website: text(it.website), coverPhoto: text(it.coverPhoto), gallery: (it.gallery || []).slice(),
    socials: Object.assign({}, it.socials), volunteeringEnabled: !!it.volunteeringEnabled, details: detailsOf(it), words: wordsOf(it),
  });
}
/** The Contributor's own page: the fields the profile save takes, all of them, so saving one never clears another. */
function pageForm(c) {
  const it = c || {};
  return {
    profilePhoto: text(it.profilePhoto), bio: text(it.bio), website: text(it.website), contactEmail: text(it.contactEmail), location: text(it.location),
    noFixedLocation: !!it.noFixedLocation, openToCollaborate: !!it.openToCollaborate, socials: Object.assign({}, it.socials),
    gallery: (it.gallery || []).slice(), category: text(it.category), words: wordsOf(it),
  };
}
const formOf = (type: string, item) => (type === 'event' ? eventForm(item) : type === 'place' ? placeForm(item) : pageForm(item));

/** A new one like `item`: everything but its day, its repeats and its Let's marker (which belongs to that gathering alone). copyId: whose cost and good to know the editor brings along (studio.tsx). */
function copyOf(type, item) {
  return Object.assign(formOf(type, item), { copyId: item.id }, type === 'event' ? { date: '', letsStarter: '' } : {});
}
/** A saved draft back as a form: only the fields a form has, each of the kind it should be. */
function fromDraft(type, data) {
  const form = formOf(type, null);
  const saved = data && typeof data === 'object' ? data : {};
  Object.keys(form).forEach((k) => {
    const v = saved[k];
    if (v === undefined || v === null) return;
    if (k === 'details') { form[k] = window.CCDetails.clean(v); return; }
    if (k === 'words') { form[k] = window.CCTags.clean(v); return; }
    if (k === 'lat' || k === 'lng') { if (Number.isFinite(v)) form[k] = v; return; }
    if (Array.isArray(form[k])) { if (Array.isArray(v)) form[k] = v.filter((x) => typeof x === 'string'); return; }
    if (typeof v === typeof form[k] && !Array.isArray(v)) form[k] = v;
  });
  return form;
}

// ── the listing a form makes ──────────────────────────────────────

const clock = (d) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
function instant(day, time) {
  const d = DAY_RE.test(text(day)) ? new Date(day + 'T' + (time || '00:00')) : null;
  return d && !isNaN(d.getTime()) ? d : null;
}
/** `base` is the listing as it stands ({} for a new one); the answer is a new object in the app's own shape (store.tsx adaptEvent, adaptPlace). */
function itemOf(type, form, base) {
  const was = base || {};
  if (type === 'event') {
    const start = instant(form.date, form.time);
    const end = form.endTime ? instant(form.date, form.endTime) : null;
    const now = Date.now();
    return Object.assign({ id: NEW_ID, status: 'published', visibility: 'public', tags: [], coHostIds: [], seriesId: '', broadcast: null }, was, {
      title: form.title, category: form.category, description: form.description, purpose: window.EventExtras.cleanPurpose(form.purpose),
      bringItems: window.EventExtras.cleanBring(form.bring), date: start ? form.date : '',
      time: start && form.time ? clock(start) : '', endTime: end ? clock(end) : '', time24: form.time, endTime24: form.endTime,
      startsAt: start && form.time ? start.toISOString() : '', endsAt: end ? end.toISOString() : '',
      isLive: !!(start && end && start.getTime() <= now && now <= end.getTime()),
      location: [form.location, form.address].filter(Boolean).join(', '), address: [form.location, form.address].filter(Boolean).join(', '),
      lat: form.lat, lng: form.lng, placeId: form.placeId, coverPhoto: form.coverPhoto, gallery: form.gallery, socials: form.socials, website: form.website,
      volunteeringEnabled: form.volunteeringEnabled, attendeesVisible: form.attendeesVisible, letsStarter: form.letsStarter, maxGuests: window.EventExtras.guestLimit(form.maxGuests), details: form.details, words: form.words,
    });
  }
  if (type === 'place') {
    return Object.assign({ id: NEW_ID, status: 'published', tags: [], associatedEventIds: [], followerCount: 0 }, was, {
      name: form.name, category: form.category, description: form.description, address: form.address, openHours: form.openHours, phone: form.phone,
      website: form.website, lat: form.lat, lng: form.lng, coverPhoto: form.coverPhoto, gallery: form.gallery, socials: form.socials,
      volunteeringEnabled: form.volunteeringEnabled, details: form.details, words: form.words,
    });
  }
  return Object.assign({}, was, form, { location: form.noFixedLocation ? '' : form.location });
}

/** What a new listing cannot do without: the names of the parts, in the order they are asked. */
function missing(type, form) {
  const has = (v) => text(v).trim() !== '';
  const out = [];
  if (type === 'event') {
    if (!has(form.title)) out.push('name');
    if (!has(form.date)) out.push('day');
    if (!has(form.time)) out.push('time');
    if (!has(form.location) && !has(form.address)) out.push('where');
    if (!has(form.category)) out.push('kind');
    if (has(form.endTime) && has(form.time) && form.endTime <= form.time) out.push('end');
  } else if (type === 'place') {
    if (!has(form.name)) out.push('name');
    if (!has(form.address)) out.push('where');
    if (!has(form.category)) out.push('kind');
  }
  return out;
}
/** Is there anything in this part? The parts with nothing in them are offered, never demanded. */
function filled(part, type, form) {
  const has = (v) => text(v).trim() !== '';
  const social = Object.keys(form.socials || {}).some((k) => has(form.socials[k]));
  switch (part) {
    case 'photos': return has(form.coverPhoto) || (form.gallery || []).length > 0 || has(form.profilePhoto);
    case 'words': return has(form.description) || has(form.bio) || has(form.purpose);
    case 'when': return has(form.date);
    case 'where': return has(form.location) || has(form.address) || !!form.noFixedLocation;
    case 'bring': return (form.bring || []).length > 0;
    case 'hours': return has(form.openHours);
    case 'reach': return has(form.phone) || has(form.website) || has(form.contactEmail) || social;
    case 'kind': return has(form.category);
    case 'cost': return !!form.details && (has(form.details.cost) || has(form.details.booking));
    case 'booking': return !!form.details && has(form.details.booking);
    case 'know': return (!!form.details && form.details.know.length > 0) || (!!form.words && form.words.know.length > 0);
    case 'tags': return !!form.words && form.words.find.length > 0;
    default: return true;
  }
}

// ── dates that repeat ─────────────────────────────────────────────

const dayUtc = (key: string) => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const keyOf = (d) => d.toISOString().slice(0, 10);
/** The other days of an event, in order, without the first. A month too short for the day takes its last day (31 January, 28 February, 31 March). */
function datesOf(form) {
  const first = text(form.date);
  if (!DAY_RE.test(first) || !form.every) return [];
  if (form.every === 'dates') {
    return Array.from(new Set((form.dates || []).filter((d) => DAY_RE.test(d) && d !== first))).sort().slice(0, MOST_DATES - 1);
  }
  const n = Math.max(2, Math.min(MOST_DATES, Number(form.times) || 0));
  const start = dayUtc(first);
  const out = [];
  for (let i = 1; i < n; i++) {
    if (form.every === 'week') out.push(keyOf(new Date(start.getTime() + i * 7 * 86400000)));
    else {
      const last = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i + 1, 0));
      last.setUTCDate(Math.min(start.getUTCDate(), last.getUTCDate()));
      out.push(keyOf(last));
    }
  }
  return out;
}
const newId = () => {
  const C = window.crypto || ({} as typeof window.crypto);
  if (C.randomUUID) return C.randomUUID();
  const b = C.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 15) | 64; b[8] = (b[8] & 63) | 128;
  const hex = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join('-');
};
/** What each date of one event carries (events.recurring_pattern, migration 098). `had`: the series an event already belongs to. */
const seriesFor = (form, count: number, had?: any) => ({ series: had || newId(), frequency: FREQUENCY[form.every] || FREQUENCY.dates, count });
/** The other dates of this event still to come, soonest first. */
function otherDates(ev, events, now: number) {
  if (!ev || !ev.seriesId) return [];
  return (events || []).filter((e) => e && e.id !== ev.id && e.seriesId === ev.seriesId && e.status === 'published' && !window.DATA.isPastEvent(e, now))
    .sort((a, b) => (Date.parse(a.startsAt) || 0) - (Date.parse(b.startsAt) || 0));
}

// ── opening hours, day by day ─────────────────────────────────────
//  A place keeps its hours as plain text ("Mon-Fri 08:00-17:00, Sat 09:00-13:00"), which the open-now line reads (MapV2Time.parseHours).
//  week: seven days from Monday, each [opens, closes] or null when closed.
const WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const at = (m) => pad(Math.floor(m / 60) % 24) + ':' + pad(m % 60);
/** The text as a week, or null when it says more than one opening a day, or is in words of the owner's own: then the text itself is edited. */
function weekOf(hours: string) {
  if (!text(hours).trim()) return WEEK.map(() => null);
  const parsed = window.MapV2Time.parseHours(hours);
  if (!parsed) return null;
  const days = WEEK.map((_, i) => parsed.days[(i + 1) % 7]);
  if (days.some((d) => d.length > 1 || (d.length && d[0][1] - d[0][0] >= 1440))) return null;
  return days.map((d) => (d.length ? [at(d[0][0]), at(d[0][1])] : null));
}
function hoursOf(week) {
  const runs = [];
  week.forEach((d, i) => {
    if (!d || !d[0] || !d[1] || d[0] === d[1]) return;
    const span = d[0] + '-' + d[1];
    const last = runs[runs.length - 1];
    if (last && last.span === span && last.to === i - 1) last.to = i;
    else runs.push({ from: i, to: i, span });
  });
  return runs.map((r) => (r.from === r.to ? WEEK[r.from] : WEEK[r.from] + '-' + WEEK[r.to]) + ' ' + r.span).join(', ');
}

// ── changing the page itself ──────────────────────────────────────

/** The parts of each kind of listing, in the order the editor lists them. */
const PARTS = {
  event: ['name', 'photos', 'words', 'when', 'where', 'kind', 'tags', 'cost', 'bring', 'know', 'reach', 'guests', 'cohosts', 'buttons', 'rows'],
  place: ['name', 'photos', 'words', 'where', 'hours', 'kind', 'tags', 'know', 'booking', 'reach', 'guests', 'about', 'buttons', 'rows'],
  contributor: ['photos', 'words', 'kind', 'tags', 'where', 'reach', 'about', 'services', 'buttons', 'rows'],
};
// What each part looks like on the pages of Connect. The first that holds the pressed element wins, so the narrow ones stand first.
const SEEN_AS = [
  ['buttons', "[data-mv2='hero-tiles'], [data-mv2='cp-actions'], .ex-acts"],
  ['when', "[data-line='when'], .ex-ncard[data-near^='event:'] .ex-ncard-stat, [data-fact='when'], [data-section='dates'], [data-mv2='cp-plate'][data-kind='day']"],
  ['where', "[data-fact='where'], [data-mv2='cp-area']"],
  ['hours', "[data-line='hours'], .ex-ncard[data-near^='place:'] .ex-ncard-stat, [data-fact='hours'], [data-lp='open']"],
  ['bring', "[data-fact='bring'], [data-section='bring']"],
  ['cost', "[data-fact='cost']"],
  ['booking', "[data-fact='booking']"],
  ['know', "[data-fact='know'], [data-section='know']"],
  ['words', "[data-mv2='pull-words'], [data-lp='desc'], [data-fact='purpose'], [data-mv2='cp-bio'], [data-mv2='card-excerpt']"],
  ['reach', "[data-lp='circles'], [data-mv2='cp-logos'], [data-section='contact']"],
  ['photos', "[data-row-kind='gallery'], [data-section='gallery'], [data-mv2='cp-logo'], [data-mv2='card-media'], [data-mv2='cp-hero'], .ex-hero-see, .ex-hero-pic, .ex-sheet-top img"],
  ['guests', "[data-fact='who'], [data-fact='room'], [data-lp='serve'], [data-section='serve'], [data-tab='people']"],
  ['cohosts', "[data-section='hosts']"],
  ['about', "[data-section='about']"],
  ['services', "[data-section='services']"],
  ['kind', "[data-mv2='cp-cat'], [data-mv2='card-chip'], [data-mv2='card-group'], .ex-sheet-top p, .ex-ncard-words > span"],
  ['name', "[data-mv2='cp-title'], [data-mv2='row-title'], .ex-sheet-top h2, .ex-ncard-words b"],
  ['rows', "[data-row-kind]"],
  ['photos', '.ex-ncard'],
];
/** Where a part is on a page: the other way round. */
const seenAs = (part: string) => SEEN_AS.filter((s) => s[0] === part).map((s) => s[1]).join(', ');
const allParts = SEEN_AS.map((s) => s[1]).join(', ');
/** The part of a page that holds this element, '' for none, or for one this kind of listing cannot change. */
function partAt(el, type) {
  const hit = el && el.closest ? SEEN_AS.find((s) => el.closest(s[1])) : null;
  return hit && (PARTS[type] || []).indexOf(hit[0]) !== -1 ? hit[0] : '';
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/** Move the item at `i` by one place; the list comes back as it was when there is nowhere to go. */
function moved(list, i, by: number) {
  const to = i + by;
  if (to < 0 || to >= list.length) return list;
  const out = list.slice();
  out[i] = list[to]; out[to] = list[i];
  return out;
}
/** Photos as one list, the cover first, and back. */
const photosOf = (form) => [form.coverPhoto].concat(form.gallery || []).filter((u, i, all) => u && all.indexOf(u) === i);
const withPhotos = (list) => ({ coverPhoto: list[0] || '', gallery: list.slice(1, PHOTOS_MAX + 1) });

export const CCStudio = {
  MOST_DATES, PHOTOS_MAX, GUEST_LISTS, EVERY, WEEK, PARTS, NEW_ID, allParts,
  formOf, copyOf, fromDraft, itemOf, missing, filled, datesOf, seriesFor, otherDates, weekOf, hoursOf, partAt, seenAs, same, moved, photosOf, withPhotos,
};
window.CCStudio = CCStudio;
