// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — changing a listing on the page itself (founder, 2026-12-24): what people see is what is being changed.
//  ------------------------------------------------------------------
//  An event, a place and the Contributor's own page all open here. The top half is the real thing: the map pull-up, the full page or
//  the map card, drawn by the very components visitors get, from the listing as it would be with the changes in it. Nothing in it is
//  a picture of a page. Press a part to change it, or pick it from the list underneath, which also says what is still empty.
//
//  HOW IT STAYS REAL. The components read the app through one context (store.tsx AppContext). Preview gives them the same app with this
//  one listing swapped, seen by somebody who is not signed in, and with every action switched off. So nothing is counted, sent or
//  opened from a preview (app.preview, data-preview), and an owner sees no number a visitor would not.
//
//  NOTHING IS LIVE BY ACCIDENT. Changes wait, can be undone, and go up together with one button. Leaving asks first; a new listing is
//  kept as a draft for its owner. Four parts save on their own, and say so: buttons, rows, co-hosts and the longer story.
//
//  Rules: studio-lib.tsx. Pieces: portal-kit.tsx. A new listing's first and last steps: create.tsx. Words: MapV2Strings.studio.
//  Public surface: window.Studio.
// ════════════════════════════════════════════════════════════════════
import type { Kind, Words } from './tags-lib';

const h = React.createElement;
const { useState, useMemo, useRef, useEffect } = React;
const K = window.PortalKit;
const L = window.CCStudio;
const T = () => window.MapV2Strings.studio;
const { Glyph, Row, Tog, Choice, Chips, Field, Pull, Plate } = K;
const nothing = () => {};

// ── the listing as visitors see it ────────────────────────────────

const NO_ONE = new Set();
const swap = (list, item, on: boolean) => (on ? [item].concat((list || []).filter((x) => x.id !== item.id)) : list);
/** Everything under it sees the app with `item` in place of the saved listing, as a visitor who is signed out. */
function Preview({ type, item, display, children }: { type: any; item: any; display: any; children?: React.ReactNode }) {
  const app = window.useApp();
  const value = useMemo(() => {
    const events = swap(app.events, item, type === 'event');
    const places = swap(app.places, item, type === 'place');
    const find = (list) => (id) => list.find((x) => x.id === id) || null;
    return Object.assign({}, app, {
      preview: true, previewDisplay: display, realUser: null, events, places, contributors: swap(app.contributors, item, type === 'contributor'),
      findEvent: find(events), findPlace: find(places), entityStatus: () => 'ready', go: nothing, trackImpression: nothing, startConversationWith: nothing,
      connected: NO_ONE, considering: NO_ONE, followedOrgs: NO_ONE, followedPlaces: NO_ONE, savedContributors: NO_ONE, savedPlaces: NO_ONE,
    });
  }, [app, type, item, display]);
  return h(window.AppContext.Provider, { value }, children);
}
function Shown({ type, item, view }: { type: any; item: any; view: any }) {
  if (view === 'card') return h('div', { 'data-mv2': 'studio-card' }, h(window.ExploreKit.AsCard, { type, item }));
  if (view === 'page') {
    if (type === 'contributor') return h(window.ContributorProfile.Page, { id: item.id });
    return type === 'event' ? h(window.ListingPages.EventBody, { id: item.id, ev: item }) : h(window.ListingPages.PlaceBody, { id: item.id, pl: item });
  }
  return h('div', { 'data-mv2': 'studio-pull' }, h(window.ExploreListing.Preview, { type, item }));
}
// what still works inside a preview: turning its pages, scrolling a row, opening a fold
const FREE = "[role='tab'], summary, [data-mv2='row-fold'], [data-mv2='hrow'] [data-dir]";

/** The stage: the listing, and a press on any part of it. onPart: null while only looking. */
function Stage({ type, item, view, display, onPart }: { type: any; item: any; view: any; display: any; onPart: Fn }) {
  const press = (e) => {
    if (e.target.closest(FREE)) return;
    e.preventDefault();
    e.stopPropagation();
    const part = onPart ? L.partAt(e.target, type) : '';
    if (part) onPart(part);
  };
  return h('div', { 'data-mv2': 'studio-stage', 'data-view': view, 'data-preview': '', 'data-change': onPart ? '' : undefined, onClickCapture: press },
    h(Preview, { type, item, display }, h(Shown, { key: view, type, item, view })));
}

const ROOM = "[data-mv2='studio-stage']";
/**
 * How far down the room something on the page in it stands, and how tall it is there, in the room's own px. The page can be drawn smaller than it is
 * (create.css, --seen-at), and browsers do not agree whether the measures of what is zoomed are given before or after that. Its share of the page is
 * the same either way.
 */
function seatOf(el: Element, room: HTMLElement): { top: number; tall: number } {
  let page = el;
  while (page.parentElement && page.parentElement !== room) page = page.parentElement;
  const whole = page.getBoundingClientRect();
  if (!whole.height) return { top: 0, tall: 0 };
  const at = el.getBoundingClientRect();
  const pad = getComputedStyle(room);
  const above = parseFloat(pad.paddingTop) || 0;
  const k = (room.scrollHeight - above - (parseFloat(pad.paddingBottom) || 0)) / whole.height;
  return { top: above + (at.top - whole.top) * k, tall: at.height * k };
}
/** `real`: the page is as large as people get it, and no longer made small. What stood at the top of its room still does once that changes. */
function useSameSpot(box: { current: HTMLElement | null }, real: boolean) {
  const last = useRef<{ room: Element | null; top: number; at: number }>({ room: null, top: 0, at: 0 });
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const on = (e: Event) => { const room = e.target as HTMLElement; if (room.matches(ROOM)) Object.assign(last.current, { room, top: room.scrollTop }); };
    el.addEventListener('scroll', on, { capture: true, passive: true });
    return () => el.removeEventListener('scroll', on, { capture: true });
  }, [box]);
  React.useLayoutEffect(() => {
    const el = box.current;
    const room = el && (el.matches(ROOM) ? el : el.querySelector<HTMLElement>(ROOM));
    if (!room || !room.firstElementChild) return;
    const at = parseFloat(getComputedStyle(room.firstElementChild).getPropertyValue('zoom')) || 1;
    const was = last.current;
    if (was.at && was.at !== at && was.room === room) room.scrollTop = was.top * (at / was.at);
    was.at = at;
  }, [box, real]);
}

// ── editors, one for each part ────────────────────────────────────
//  Each gets { f, set(patch), type, ctx } and changes only its own fields of `f`.

const F = () => T().fields;
type OnWait = (by: 1 | -1) => void;
/** Tells what holds an editor how many answers it still waits for, and takes its own back when it goes. */
function useWait(onWait?: OnWait) {
  const waiting = useRef(false);
  const tell = (on: boolean) => { if (on === waiting.current) return; waiting.current = on; if (onWait) onWait(on ? 1 : -1); };
  const latest = useRef(tell);
  latest.current = tell;
  useEffect(() => () => latest.current(false), []);
  return tell;
}

/** While photos are on their way, what holds this stays open: closed before they are in, they would be lost (founder, 2026-12-26). */
/** `place`: the one picture is put in place in its frame before it is sent (me-photo.tsx). */
function Photos({ list, onChange, most, scope, first, place, onWait }: { list: string[]; onChange: (list: string[]) => void; most: number; scope: string; first?: boolean; place?: 'face' | 'logo'; onWait?: OnWait }) {
  const W = T().photos;
  const app = window.useApp();
  const pick = useRef(null);
  const [at, setAt] = useState<[number, number] | null>(null);      // the one being sent, and how many there are
  const now = useRef(list);         // one taken out while the next is on its way stays out
  now.current = list;
  const here = useRef(true);
  const wait = useWait(onWait);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const one = window.MePhoto.usePhoto({ shape: place || 'face', square: true, toast: app.toast, save: async (file: File) => {
    wait(true);
    try { const url = await window.uploadImage(file, { scope }); if (here.current) onChange([url]); } finally { wait(false); }
    return true;
  } });
  const busy = !!at || one.busy;
  const add = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    const all = files.slice(0, most - list.length);
    wait(true);
    let failed = 0;
    for (let i = 0; i < all.length && here.current; i++) {
      setAt([i + 1, all.length]);
      try {
        const url = await window.uploadImage(all[i], { scope });
        if (!here.current) return;
        now.current = now.current.concat(url);
        onChange(now.current);
      } catch (err) { failed += 1; }
    }
    if (!here.current) return;
    setAt(null);
    wait(false);
    if (failed) app.toast(W.failed(failed), 'red');
  };
  return h('div', { 'data-mv2': 'portal-group' },
    list.length ? h('ul', { 'data-mv2': 'studio-photos', role: 'list' }, list.map((url, i) => h('li', { key: url },
      h('img', { src: window.UI.safeUrl(url), alt: first && !i ? W.cover : W.nth(i + 1) }),
      first && !i ? h('b', null, W.cover) : null,
      h('span', null,
        list.length > 1 ? h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': W.earlier(i + 1), disabled: !i, onClick: () => onChange(L.moved(list, i, -1)) }, Glyph({ name: 'ChevronLeft', size: 18 })) : null,
        list.length > 1 ? h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': W.later(i + 1), disabled: i === list.length - 1, onClick: () => onChange(L.moved(list, i, 1)) }, Glyph({ name: 'ChevronRight', size: 18 })) : null,
        h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': W.remove(i + 1), onClick: () => onChange(list.filter((u) => u !== url)) }, Glyph({ name: 'X', size: 18 })))))) : null,
    list.length < most ? h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy, onClick: () => (place ? one.open() : pick.current.click()) }, Glyph({ name: 'ImagePlus', size: 16 }), h('span', { 'aria-live': 'polite' }, at ? W.adding(at[0], at[1]) : W.add))
      : h('small', null, W.full(most)),
    place ? one.picker : h('input', { ref: pick, type: 'file', accept: 'image/*', multiple: true, hidden: true, 'data-photo-input': '', onChange: add }),
    one.sheet ? h(window.MePhoto.Over, null, one.sheet) : null);
}

function PhotosEdit({ f, set, type, ctx, onWait }) {
  const photos = type !== 'contributor' ? h(Photos, { first: true, most: L.PHOTOS_MAX + 1, scope: type + '-cover', list: L.photosOf(f), onChange: (list) => set(L.withPhotos(list)), onWait }) : null;
  const org = type === 'event' && ctx.manages ? ctx.app.activeContributor : null;
  if (org && org.id === ctx.item.organizerId && window.Palette.forEvent(org, f.details)) return h('div', { 'data-mv2': 'portal-stack' }, photos,
    h(window.Palette.OfEvent, { details: f.details, org, photos: L.photosOf(f), placeId: f.placeId, set: (details) => set({ details }) }));
  if (photos) return photos;
  const W = F();
  return h('div', { 'data-mv2': 'portal-stack' },
    h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.logo),
      h(Photos, { most: 1, place: window.UI.logoFit(ctx.item.kind) === 'contain' ? 'logo' : 'face', scope: 'event-cover', list: f.profilePhoto ? [f.profilePhoto] : [], onChange: (list) => set({ profilePhoto: list[0] || '' }), onWait })),
    ctx.isOwner ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.covers), h('small', null, W.coversWhy),
      h(Plate, null, h(window.PortalTools.CoverPhotoManager, { photos: ctx.item.coverPhotos }))) : null,
    h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.gallery),
      h(Photos, { most: window.PortalTools.GALLERY_MAX, scope: 'event-cover', list: f.gallery, onChange: (gallery) => set({ gallery }), onWait })));
}

const NameEdit = ({ f, set, type }: { f: any; set: Fn; type: any }) => {
  const key = type === 'event' ? 'title' : 'name';
  return h(Field, { label: F().title[type], placeholder: F().titleHint[type], value: f[key], maxLength: 200, onChange: (e) => set({ [key]: e.target.value }) });
};
const WordsEdit = ({ f, set, type }) => {
  const key = type === 'contributor' ? 'bio' : 'description';
  return h(React.Fragment, null,
    h(Field, { label: type === 'contributor' ? F().bio : F().words, area: 5, value: f[key], onChange: (e) => set({ [key]: e.target.value }) }),
    type === 'event' ? h(Field, { label: F().purpose, value: f.purpose, maxLength: window.EventExtras.PURPOSE_MAX, placeholder: F().purposeHint, onChange: (e) => set({ purpose: e.target.value }) }) : null);
};

function WhenEdit({ f, set, ctx }) {
  const R = T().repeat;
  const others = L.datesOf(f);
  const say = (d) => window.MapV2Time.dateLine(new Date(d + 'T' + (f.time || '12:00')).toISOString());
  return h('div', { 'data-mv2': 'portal-stack' },
    h(Field, { label: F().day, type: 'date', value: f.date, onChange: (e) => set({ date: e.target.value }) }),
    h('div', { 'data-mv2': 'studio-two' },
      h(Field, { label: F().from, type: 'time', value: f.time, onChange: (e) => set({ time: e.target.value }) }),
      h(Field, { label: F().to, type: 'time', value: f.endTime, onChange: (e) => set({ endTime: e.target.value }) })),
    // somebody without a listing may share one event at a time (the database's own limit), so repeats are for Contributors
    !ctx.manages ? null : h('div', { 'data-mv2': 'portal-group' },
      h('h3', { 'data-mv2': 'cp-h' }, ctx.saved ? R.more : R.title),
      h(Chips, { label: ctx.saved ? R.more : R.title, value: f.every, options: L.EVERY.map((id) => ({ id, label: R.every[id || 'none'] })),
        onPick: (every) => set({ every, dates: every === 'dates' && !f.dates.length ? [''] : f.dates }) }),
      f.every === 'dates' ? h('div', { 'data-mv2': 'portal-group', role: 'group', 'aria-label': R.others },
        f.dates.map((d, i) => h('div', { key: i, 'data-mv2': 'studio-line' },
          h('label', { 'data-mv2': 'portal-field' }, h('input', { type: 'date', value: d, 'aria-label': R.date(i + 2), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ dates: f.dates.map((x, j) => (j === i ? e.target.value : x)) }) })),
          h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': R.remove, onClick: () => set({ dates: f.dates.filter((x, j) => j !== i) }) }, Glyph({ name: 'X', size: 18 })))),
        f.dates.length < L.MOST_DATES - 1 ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => set({ dates: f.dates.concat('') }) }, Glyph({ name: 'Plus', size: 16 }), R.add) : null) : null,
      f.every && f.every !== 'dates' ? h('label', { 'data-mv2': 'portal-field' }, h('span', null, R.times),
        h('select', { value: String(f.times), onChange: (e: React.ChangeEvent<HTMLSelectElement>) => set({ times: Number(e.target.value) }) },
          Array.from({ length: L.MOST_DATES - 1 }, (_, i) => h('option', { key: i, value: String(i + 2) }, i + 2)))) : null,
      others.length ? h('div', { 'data-mv2': 'portal-card' }, h('b', null, R.all(others.length + 1)),
        h('div', { 'data-mv2': 'portal-chips' }, [f.date].concat(others).map((d) => h('span', { key: d, 'data-mv2': 'portal-tag' }, say(d)))),
        h('small', null, R.why)) : null));
}

const MyPlaces = ({ f, set, ctx }: { f: any; set: any; ctx: any }) => (ctx.places.length ? h('div', { 'data-mv2': 'portal-group' },
  h('h3', { 'data-mv2': 'cp-h' }, T().first.yours),
  h(Chips, {
    label: T().first.yours, value: f.placeId, options: ctx.places.map((p) => ({ id: p.id, label: p.name, icon: 'MapPin' })),
    onPick: (id) => {
      const p = ctx.places.find((x) => x.id === id);
      set(f.placeId === id ? { placeId: '' } : { placeId: id, location: p.name, address: p.address || '', lat: p.lat, lng: p.lng, needsConfirm: false });
    },
  })) : null);
/** words: without the map, for a screen that shows the pin somewhere else (create.tsx). */
function WhereEdit({ f, set, type, ctx, onWait, words }: { f: any; set: Fn; type: any; ctx: any; onWait?: OnWait; words?: boolean }) {
  const W = F();
  const wait = useWait(onWait);
  if (type === 'contributor') {
    const areas = window.CCServing.offersPicker(f) && window.CCServing.isUuid(ctx.item.id);
    return h('div', { 'data-mv2': 'portal-stack' },
      h('div', { 'data-mv2': 'portal-card' }, h(Tog, { label: W.noAddress, why: W.noAddressWhy, on: f.noFixedLocation, onChange: (on) => set({ noFixedLocation: on, location: on ? '' : ctx.item.location || '' }) })),
      f.noFixedLocation ? null : h(Field, { label: W.address, placeholder: W.addressHint, value: f.location, onChange: (e) => set({ location: e.target.value }) }),
      areas ? h(Plate, null, h(window.ServingAreas.Editor, { contributorId: ctx.item.id, authedFetch: window.authedFetch, toast: ctx.app.toast })) : null);
  }
  const event = type === 'event';
  return h('div', { 'data-mv2': 'portal-stack' },
    event ? h(MyPlaces, { f, set, ctx }) : null,
    event ? h(Field, { label: W.venue, placeholder: W.venueHint, value: f.location, onChange: (e) => set({ location: e.target.value, placeId: '' }) }) : null,
    h(Field, { label: W.address, placeholder: W.addressHint, value: f.address, onChange: (e) => set({ address: e.target.value }) }),
    words ? null : h('div', { 'data-mv2': 'portal-group' },
      h(window.LocationPicker, { value: { address: f.address || (event ? f.location : ''), lat: f.lat, lng: f.lng, needsConfirm: f.needsConfirm },
        // moving the pin writes the address of the new spot, and the owner can still change its words (founder, 2026-12-26)
        onChange: set, onReading: wait, confirmMode: true, height: 190 }),
      h('small', null, W.pin)));
}

function KindEdit({ f, set, type }: { f: any; set: Fn; type: any }) {
  const list = type === 'event' ? window.DATA.EVENT_CATEGORIES : type === 'place' ? window.DATA.PLACE_CATEGORIES : window.DATA.CONTRIBUTOR_TYPES;
  const groups = Array.from(new Set(list.map((c) => c.group).filter(Boolean)));
  const now = list.find((c) => c.id === f.category);
  const [group, setGroup] = useState((now && now.group) || groups[0] || '');
  const starter = window.LETS && window.LETS.markOf(f.letsStarter);
  if (starter) return h('p', { 'data-mv2': 'portal-note' }, T().starter);
  return h('div', { 'data-mv2': 'portal-group' },
    groups.length ? h(Choice, { scroll: true, label: T().parts.kind, value: group, onPick: setGroup, options: groups.map((id) => ({ id, label: id })) }) : null,
    h('div', { 'data-mv2': 'portal-tiles', role: 'group', 'aria-label': T().parts.kind }, list.filter((c) => !groups.length || c.group === group).map((c) => h('button', {
      key: c.id, type: 'button', 'data-mv2': 'portal-tile', 'data-kind': c.id, 'aria-pressed': f.category === c.id ? 'true' : 'false', style: { '--c': c.hex }, onClick: () => set({ category: c.id }),
    }, h('span', { 'data-mv2': 'studio-kind' }, Glyph({ name: c.icon, size: 20 })), c.name))));
}

function BringEdit({ f, set }) {
  const [text, setText] = useState('');
  const add = () => { const list = window.EventExtras.cleanBring(f.bring.concat(text)); set({ bring: list }); setText(''); };
  return h('div', { 'data-mv2': 'portal-stack' },
    f.bring.length ? h('ul', { 'data-mv2': 'portal-list', role: 'list' }, f.bring.map((b) => h('li', { key: b, 'data-mv2': 'portal-row' },
      h('span', { 'data-mv2': 'portal-row-text' }, h('b', null, b)),
      h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': T().bringRemove(b), onClick: () => set({ bring: f.bring.filter((x) => x !== b) }) }, Glyph({ name: 'X', size: 18 }))))) : null,
    f.bring.length < window.EventExtras.BRING_MAX ? h('form', { 'data-mv2': 'studio-line', onSubmit: (e: React.FormEvent<HTMLFormElement>) => { e.preventDefault(); if (text.trim()) add(); } },
      h(Field, { label: F().bringAdd, value: text, maxLength: window.EventExtras.BRING_ITEM_MAX, placeholder: F().bringHint, onChange: (e) => setText(e.target.value) }),
      h('button', { type: 'submit', 'data-mv2': 'portal-round', 'aria-label': F().bringAdd, disabled: !text.trim() }, Glyph({ name: 'Plus', size: 18 }))) : null);
}

function ReachEdit({ f, set, type }) {
  const W = F();
  const social = (key: string, v: string) => set({ socials: Object.assign({}, f.socials, { [key]: v }) });
  return h('div', { 'data-mv2': 'portal-stack' },
    type === 'place' ? h(Field, { label: W.phone, type: 'tel', value: f.phone, maxLength: 40, placeholder: W.phoneHint, onChange: (e) => set({ phone: e.target.value }) }) : null,
    type === 'contributor' ? h(Field, { label: W.email, type: 'email', value: f.contactEmail, onChange: (e) => set({ contactEmail: e.target.value }) }) : null,
    h(Field, { label: W.website, inputMode: 'url', value: f.website, placeholder: W.websiteHint, onChange: (e) => set({ website: e.target.value }) }),
    h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, W.socials), h('small', null, W.socialsHint),
      window.DATA.SOCIAL_PLATFORMS.map((p) => h('label', { key: p.key, 'data-mv2': 'studio-social' }, Glyph({ name: p.icon, size: 18 }),
        h('input', { value: f.socials[p.key] || '', placeholder: p.placeholder || p.label, 'aria-label': p.label, onChange: (e: React.ChangeEvent<HTMLInputElement>) => social(p.key, e.target.value) })))));
}

/** What it costs, and a page to book on. A place has no cost of its own, only the page. */
function CostEdit({ f, set, type }) {
  const W = F();
  const { cost } = window.CCDetails.useChoices(type);
  const d = f.details;
  const put = (patch) => set({ details: Object.assign({}, d, patch) });
  const wrong = !!d.booking.trim() && !window.CCDetails.bookingUrl(d.booking);
  return h('div', { 'data-mv2': 'portal-stack' },
    cost.length ? h(Chips, { label: T().parts.cost, value: d.cost, options: cost, onPick: (id) => put({ cost: d.cost === id ? '' : id }) }) : null,
    cost.length && d.cost ? h(Field, { label: W.costWords, placeholder: W.costHint, maxLength: window.CCDetails.COST_MAX, value: d.costWords, onChange: (e) => put({ costWords: e.target.value }) }) : null,
    h(Field, { label: W.booking, inputMode: 'url', placeholder: W.bookingHint, value: d.booking, onChange: (e) => put({ booking: e.target.value }) }),
    wrong ? h('small', { role: 'status' }, W.bookingWrong) : null);
}
/** Their own words under Good to know (migration 234), beside the choices. Nothing until the words of this listing are read. */
function OwnKnow({ f, set, type }: { f: { words?: Words | null }; set: Fn; type: Kind }) {
  const book = window.CCTags.useBook();
  const P = window.TagPick;
  if (!book.live || !f.words) return null;
  const has = f.words.know;
  const put = (list: string[]) => set({ words: P.withPart(f.words, 'know', list) });
  return h('div', { 'data-mv2': 'wz-chips', role: 'group', 'aria-label': T().fields.ownKnow },
    has.map((v) => h(P.Chip, { key: v, label: v.slice(1), on: true, go: () => put(has.filter((x) => x !== v)) })),
    has.length < book.most.know ? h(P.Own, { max: 30, add: (t) => { const v = window.CCTags.own(book, type, 'know', t); if (!v) return false; if (has.indexOf(v) === -1) put(has.concat(v)); return true; } }) : null);
}
/** The words it is found by. */
function TagsEdit({ f, set, type }: { f: { words?: Words | null; category?: string; title?: string; name?: string; description?: string; bio?: string }; set: Fn; type: Kind }) {
  if (!f.words) return null;
  return h(window.TagPick.Pick, { kind: type, text: [f.title, f.name, f.description, f.bio].filter(Boolean).join('. '), category: f.category || '', value: f.words.find,
    change: (list) => set({ words: window.TagPick.withPart(f.words, 'find', list) }) });
}
function KnowEdit({ f, set, type }) {
  const { know } = window.CCDetails.useChoices(type);
  const has = f.details.know;
  return h('div', { 'data-mv2': 'portal-stack' }, h(OwnKnow, { f, set, type }), h('div', { 'data-mv2': 'portal-card' }, know.map((c) => h(Tog, {
    key: c.id, label: c.label, on: has.indexOf(c.id) !== -1,
    onChange: (on) => set({ details: Object.assign({}, f.details, { know: on ? has.concat(c.id) : has.filter((k) => k !== c.id) }) }),
  }))));
}

const GuestsEdit = ({ f, set, type, ctx }) => h('div', { 'data-mv2': 'portal-stack' },
  h('div', { 'data-mv2': 'portal-card' }, h(Tog, { label: F().helpers, why: F().helpersWhy, on: f.volunteeringEnabled, onChange: (volunteeringEnabled) => set({ volunteeringEnabled }) })),
  type === 'event' && ctx.detailsLive ? h('div', { 'data-mv2': 'portal-group' },
    h(Field, { label: F().room, type: 'number', inputMode: 'numeric', min: 1, max: window.EventExtras.GUESTS_MAX, placeholder: F().roomHint, value: f.maxGuests, onChange: (e) => set({ maxGuests: e.target.value }) }),
    h('small', null, F().roomWhy)) : null,
  type === 'event' ? h('div', { 'data-mv2': 'portal-group' }, h('h3', { 'data-mv2': 'cp-h' }, F().guestList),
    h(Chips, { label: F().guestList, value: f.attendeesVisible, options: L.GUEST_LISTS.map((id) => ({ id, label: F().guestLists[id] })), onPick: (attendeesVisible) => set({ attendeesVisible }) }),
    h('small', null, F().guestListWhy)) : null,
  // who on Connect offers sound, food, transport and more near the pin (founder, 2026-12-22)
  type === 'event' && window.CCServices ? h(Plate, null, h(window.CCServices.HelpForEvent, { near: typeof f.lat === 'number' && typeof f.lng === 'number' ? { lat: f.lat, lng: f.lng } : null })) : null);

function HoursEdit({ f, set }) {
  const W = F();
  const days = T().days;
  const [week, setWeek] = useState(() => L.weekOf(f.openHours));
  const put = (next) => { setWeek(next); set({ openHours: L.hoursOf(next) }); };
  // hours in the owner's own words ("by appointment"), or with a break in the day, stay theirs to write
  if (!week) return h('div', { 'data-mv2': 'portal-stack' }, h(Field, { label: W.hoursOwn, value: f.openHours, onChange: (e) => set({ openHours: e.target.value }) }),
    h(K.LinkButton, { label: W.hoursDays, onClick: () => put(L.weekOf('')) }));
  const first = week.find(Boolean);
  const set1 = (i: number, day) => put(week.map((d, j) => (j === i ? day : d)));
  return h('div', { 'data-mv2': 'portal-stack' },
    h('div', { 'data-mv2': 'portal-card' }, week.map((d, i) => h('div', { key: days[i], 'data-mv2': 'studio-hours' },
      h(Tog, { label: days[i], on: !!d, onChange: (on) => set1(i, on ? (first || ['', '']).slice() : null) }),
      d ? h('span', null,
        h('input', { type: 'time', value: d[0], 'aria-label': W.opens(days[i]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set1(i, [e.target.value, d[1]]) }),
        h('input', { type: 'time', value: d[1], 'aria-label': W.closes(days[i]), onChange: (e: React.ChangeEvent<HTMLInputElement>) => set1(i, [d[0], e.target.value]) })) : h('small', null, W.closed)))),
    first && first[0] && first[1] ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => put(week.map(() => first.slice())) }, W.sameWeek) : null);
}

/** Why a button has nothing behind it yet, for this listing. */
function lacksFor(type, item, app) {
  const N = T().needs;
  const has = (v) => String(v == null ? '' : v).trim() !== '';
  const serves = (x) => x.organizerId === item.id && x.volunteeringEnabled;
  return (key) => {
    if (key === 'website') return has(item.website) ? '' : N.website;
    if (key === 'contact') return has(item.phone) || has((item.socials || {}).whatsapp) ? '' : N.contact;
    if (key === 'directions') return has(item.address) || has(item.location) || (type === 'contributor' && app.places.some((p: { organizerId?: string; address?: string }) => p.organizerId === item.id && has(p.address))) ? '' : N.directions;
    if (key === 'email') return has(item.contactEmail) ? '' : N.email;
    if (key === 'qr') return window.CC_ROUTES.isSlug(item.slug) ? '' : N.qr;
    if (key === 'volunteer') return (type === 'contributor' ? app.events.some(serves) || app.places.some(serves) : item.volunteeringEnabled) ? '' : N.volunteer;
    return '';
  };
}
/** Can this event be set out by itself (migration 237)? Then its order and its buttons are changed like the rest of it, and nothing of the others'. */
const byItself = (type: string, f: { details?: unknown }, ctx: { display: { groups: Parameters<typeof window.Arrange.live>[0] } }) => type === 'event' && !!f.details && window.Arrange.live(ctx.display.groups);
function DisplayEdit({ f, set, ctx, type, part, view }) {
  if (byItself(type, f, ctx)) return h('div', { 'data-mv2': 'portal-stack' }, h(window.Arrange.Event, { details: f.details, groups: ctx.display.groups, item: ctx.item, only: part === 'buttons' ? 'buttons' : 'order', set: (details) => set({ details }) }));
  const Lk = window.MapV2Strings.portal.look;
  // the Contributor's full page has its own buttons and rows; places and events have one choice for the map and the page
  const surface = type === 'contributor' && view === 'page' ? 'profile' : type;
  const { display } = ctx;
  if (display.status === 'missing') return h('p', { role: 'status', 'data-mv2': 'portal-note' }, Lk.soon);
  const told = (ok) => { ctx.app.toast(ok ? Lk.saved : Lk.failed, ok ? 'green' : 'red'); if (ok) ctx.forget(); };
  const save = async (s, p, keys) => told(await display.save(s, p, keys));
  const block = (s: string, p: string, title: string, lacks?: Fn) => h(K.DisplayGroup, { key: s + p, display, surface: s, part: p, title, onSave: save, toast: ctx.app.toast, lacks });
  return h('div', { 'data-mv2': 'portal-stack' },
    part === 'buttons' ? block(surface, 'button', Lk.titles.kind.button, lacksFor(type, ctx.item, ctx.app))
      : [block(surface, 'section', Lk.titles.kind.section),
        h(K.RowTitles, { key: 'titles', display, surface, onSave: async (s, k, words) => told(await display.saveTitle(s, k, words)) }),
        block(surface === 'profile' ? 'profile' : 'pull_up', 'social', surface === 'profile' ? Lk.titles.profile.social : Lk.titles.pull_up.social)],
    h('small', null, T().shared[surface]));
}

const EDITORS = {
  photos: PhotosEdit, name: NameEdit, words: WordsEdit, when: WhenEdit, where: WhereEdit, kind: KindEdit, bring: BringEdit, reach: ReachEdit, guests: GuestsEdit, hours: HoursEdit, cost: CostEdit, booking: CostEdit, know: KnowEdit, tags: TagsEdit,
  cohosts: ({ ctx }) => h(Plate, null, h(window.CohostPanel, { sb: window.CC_SUPABASE, event: ctx.item, contributors: ctx.app.contributors, selfId: ctx.app.activeContributorId, toast: ctx.app.toast })),
  buttons: DisplayEdit, rows: DisplayEdit,
};
// These save with a button of their own, or as they are pressed, so there is nothing to carry back to the page.
const OWN_SAVE = ['cohosts', 'buttons', 'rows'];
const ICONS = {
  name: 'Type', photos: 'Image', words: 'PenSquare', when: 'Clock', where: 'MapPin', kind: 'LayoutGrid', bring: 'ListChecks', reach: 'Phone', guests: 'Users', cohosts: 'Handshake',
  hours: 'Clock', about: 'BookOpen', services: 'HandHeart', buttons: 'SquareMousePointer', rows: 'Rows3',
  cost: 'Ticket', booking: 'Ticket', know: 'Info', tags: 'Tag',
};

/**
 * One part, open. Its changes are its own until Done; closing it leaves the page as it was. The phone's Back is no "no": what was typed
 * goes with it to the page, where Undo takes it back (an address still waiting for its pin is the one thing that cannot).
 */
function Part({ part, type, form, ctx, view, onDone, onClose }: { part: string; type: any; form: any; ctx: any; view: any; onDone: Fn; onClose: Fn }) {
  const [f, setF] = useState(form);
  const set = (patch) => setF((was) => Object.assign({}, was, patch));
  const own = OWN_SAVE.indexOf(part) !== -1 && !((part === 'buttons' || part === 'rows') && byItself(type, form, ctx));
  const W = T();
  const waits = part === 'where' && !!f.needsConfirm;
  const [sending, setSending] = useState(0);         // photos on their way, or a spot whose address is being read
  const told = useRef(false);
  // closed now, they would be lost: said once, and a second press leaves without them
  const early = () => {
    if (!sending || told.current) return false;
    told.current = true;
    ctx.app.toast(W.waiting[part] || W.waiting.where, 'gold');
    return true;
  };
  const close = () => { if (!early()) onClose(); };
  const back = () => {
    if (early()) return 'stay';
    if (own || L.same(f, form)) { onClose(); return undefined; }
    if (waits) { ctx.app.toast(W.first.pin, 'red'); onClose(); return undefined; }
    ctx.app.toast(W.keptPart, 'gold');
    onDone(f);
    return undefined;
  };
  return h(Pull, {
    title: W.parts[part], why: W.why[part], over: true, onClose: close, onBack: back,
    backdrop: h(K.PullPicture, { src: ctx.item.coverPhoto || ctx.item.profilePhoto, cat: window.DATA.getItemCategory(Object.assign({}, ctx.item, { type })) }),
    foot: h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: waits || sending > 0, onClick: () => { if (own) onClose(); else onDone(f); } }, W.done),
  }, h(EDITORS[part], { f, set, type, ctx, part, view, onWait: (by: number) => { told.current = false; setSending((n) => n + by); } }));
}

// ── the editor ────────────────────────────────────────────────────

/** What a part says of itself in the list: the words themselves, '' when it is empty. */
function summary(part, type, form, item, choices) {
  const W = T();
  const cat = window.DATA.getItemCategory(Object.assign({}, item, { type }));
  switch (part) {
    case 'name': return form.title || form.name || '';
    case 'photos': { const n = type === 'contributor' ? form.gallery.length + (item.coverPhotos || []).length : L.photosOf(form).length; return n ? window.MapV2Strings.portal.event.photosAdded(n) : ''; }
    case 'words': return form.description || form.bio || form.purpose || '';
    case 'when': { const more = L.datesOf(form).length; return item.startsAt ? window.MapV2Time.dateLine(item.startsAt) + (more ? ', ' + W.repeat.all(more + 1) : '') : ''; }
    case 'where': return type === 'contributor' ? (form.noFixedLocation ? window.MapV2Strings.portal.page.onlineOnly : form.location) : item.address || '';
    case 'kind': return cat ? cat.name : '';
    case 'bring': return form.bring.join(', ');
    case 'reach': return [form.phone, form.contactEmail, form.website].filter(Boolean).concat(window.DATA.SOCIAL_PLATFORMS.filter((p) => form.socials[p.key]).map((p) => p.label)).join(', ');
    case 'guests': return form.volunteeringEnabled ? window.MapV2Strings.portal.place.helpersOn : window.MapV2Strings.portal.place.helpersOff;
    case 'hours': return form.openHours;
    case 'cost': { const c = choices.cost.find((x) => x.id === form.details.cost); return [c && c.label, c && form.details.costWords, form.details.booking].filter(Boolean).join(', '); }
    case 'booking': return form.details.booking;
    case 'know': return choices.know.filter((c) => form.details.know.indexOf(c.id) !== -1).map((c) => c.label).concat(((form.words && form.words.know) || []).map((v: string) => v.slice(1))).join(', ');
    case 'tags': return form.words.find.map((v: string) => window.CCTags.labelOf(choices.book, v)).filter(Boolean).join(', ');
    default: return W.why[part] || '';
  }
}

/** Another listing of theirs, to see instead of this one: id is its type and its own id. */
interface Other { id: string; type: 'contributor' | 'place' | 'event'; name: string; item: { id: string }; line?: string; part?: string }
interface Own { id: string; name?: string; title?: string; status?: string; startsAt?: string; endsAt?: string }
/** Their own page, their places and what is coming up; the one that is open is always among them. */
function othersOf(app: ReturnType<typeof window.useApp>, type: Other['type'], item: Own): Other[] {
  const of = (kind: Other['type'], list: Own[]) => list.map((x) => ({ id: kind + ':' + x.id, type: kind, name: x.title || x.name || '', item: x }));
  const own = app.activeContributor as Own | null;
  const all = of('contributor', own ? [own] : []).map((o) => Object.assign(o, { name: window.MapV2Strings.portal.look.kinds.contributor }))
    .concat(of('place', (app.ownPlaces || []).filter((p: Own) => p.status !== 'cancelled')), of('event', window.CCPortal.splitEvents(app.ownEvents || [], Date.now()).upcoming));
  const open = type + ':' + item.id;
  return all.some((o) => o.id === open) ? all : all.concat(of(type, [item]));
}

/**
 * type, item: the listing as it stands ({ id: 'new' } for one that is not up yet); form: what it starts from, when not from the item
 * part, view: what to open on; ask: { part } to open another one later; covered: something else is on top for now
 * fresh: it is not up yet, so its button puts it on the map (onReady(form)), leaving it is the maker's to answer (onLeave(form)), and so
 * is Back, a step in the making (create.tsx). onForm(form): the form as it stands, for both
 */
function Studio({ type, item, form, part: firstPart, view: firstView, fresh, ask, covered, onClose, onReady, onLeave, onForm }: { type: any; item: any; form?: any; part?: any; view?: any; fresh?: boolean; ask?: any; covered?: boolean; onClose: any; onReady?: Fn; onLeave?: Fn; onForm?: Fn }) {
  const app = window.useApp();
  const W = T();
  const start = useMemo(() => form || L.formOf(type, item), []);     // eslint-disable-line react-hooks/exhaustive-deps
  const [f, setF] = useState(start);
  const [saved, setSaved] = useState(fresh ? null : start);
  const [past, setPast] = useState([]);                              // the forms before each change, for Undo
  const [view, setView] = useState(firstView || 'pull');
  const [looking, setLooking] = useState(false);
  const [open, setOpen] = useState('');
  const [leaving, setLeaving] = useState(false);
  const [next, setNext] = useState<Other | null>(null);             // the listing they want to see instead, once this one is answered
  const [drawn, setDrawn] = useState(0);                             // redrawn after a part that saves on its own
  const [busy, setBusy] = useState(false);
  const [dark, setDark] = useState(document.documentElement.getAttribute('data-theme') === 'dark');
  const asMe = !!fresh && !!app.createPreset && app.createPreset.asMe === true;      // begun on Me, as the person: no organisation's name on it
  const role = asMe ? '' : app.listingRole || (app.isContributor ? 'owner' : '');
  const manages = role === 'owner' || role === 'editor';
  const isOwner = role === 'owner';
  const display = K.useDisplay(manages ? app.activeContributorId : '');
  // cost, booking and good to know live beside the listing: they join the form, and every step back, once they are read
  const choices = window.CCDetails.useChoices(type);
  const stored = window.CCDetails.useStored(type, fresh ? f.copyId || '' : item.id);
  useEffect(() => {
    if (!stored) return;
    const join = (x) => (x.details ? x : Object.assign({}, x, { details: stored }));
    setF(join); setSaved((x) => x && join(x)); setPast((list) => list.map(join));
  }, [stored]);
  // the words it carries, the same way (migration 234)
  const book = window.CCTags.useBook();
  const said = window.CCTags.useStored(type, fresh ? f.copyId || '' : item.id);
  useEffect(() => {
    if (!said) return;
    const join = (x) => (x.words ? x : Object.assign({}, x, { words: said }));
    setF(join); setSaved((x) => x && join(x)); setPast((list) => list.map(join));
  }, [said]);

  const base = useMemo(() => {
    if (fresh) return Object.assign({ organizerId: (!asMe && app.activeContributorId) || (app.realUser && app.realUser.id) || null, organizerName: manages ? '' : (app.user && app.user.name) || '' }, item);
    const rows = type === 'event' ? app.ownEvents : type === 'place' ? app.ownPlaces : [app.activeContributor];
    return (rows || []).find((x) => x && x.id === item.id) || item;
  }, [fresh, asMe, type, item, app.ownEvents, app.ownPlaces, app.activeContributor]);
  const now = useMemo(() => L.itemOf(type, f, base), [type, f, base]);
  // what a visitor sees: a count only its organiser can read is not on the page for them
  const seen = useMemo(() => Object.assign({}, now, type === 'event' ? { connectCount: null, considerCount: null } : {}), [now, type]);
  const changes = fresh ? 0 : past.length;
  const dirty = fresh || (changes > 0 && !L.same(f, saved));

  const slug = app.activeContributor && app.activeContributor.slug;
  const forget = () => { if (slug && window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(slug); };
  const ctx = { app, item: now, places: (asMe ? [] : app.ownPlaces || []).filter((p) => p.status !== 'cancelled'), display, manages, isOwner, saved: !fresh, forget, detailsLive: choices.live };
  // a page or a place that is up: what is not looks is answered on Details (details.tsx), and how it looks in an editor of its own (page-look.tsx)
  const asked = (p: string) => (fresh ? '' : window.CCDetailsList.lineOf(type, p));
  const looks = (p: string) => !fresh && window.PageLook.takes(type, p);
  const parts = L.PARTS[type].filter((p) => {
    if (asked(p) || looks(p)) return false;
    if (p === 'cohosts') return isOwner && !fresh && now.status !== 'cancelled';
    if (p === 'buttons' || p === 'rows') return manages;
    if (p === 'tags') return book.live && !!f.words;                             // migration 234, and read
    if (p === 'cost' || p === 'booking' || p === 'know') return choices.live && !!f.details;      // migration 227, and read
    if (p === 'kind' && type === 'contributor') return role === 'editor';      // the owner's own kind was agreed when they joined
    return true;
  });

  const change = (next) => { setOpen(''); if (L.same(next, f)) return; setPast((was) => was.concat([f])); setF(next); };
  const undo = () => { const last = past[past.length - 1]; if (!last) return; setPast(past.slice(0, -1)); setF(last); app.toast(W.undone, 'gold'); };
  const putLive = (then?: any) => {
    if (busy) return;
    setBusy(true);
    const done = (ok) => { setBusy(false); setLeaving(false); if (!ok) return; const clean = Object.assign({}, f, { every: '', dates: [] }); setSaved(clean); setF(clean); setPast([]); forget(); if (then) then(); };
    if (type === 'event') app.updateEvent(item.id, f, done);
    else if (type === 'place') app.updatePlace(item.id, f, done);
    else app.updateContributorProfile(f, done);
  };
  // from here to another of their listings, looked at the same way; changes that are not live are asked about first
  const others = useMemo(() => (fresh || !manages ? [] : othersOf(app, type, item)), [fresh, manages, app.ownPlaces, app.ownEvents, app.activeContributor, type, item]);     // eslint-disable-line react-hooks/exhaustive-deps
  const see = (o: Other) => app.openCreate(o.type, o.item, o.line ? { details: true, line: o.line } : o.part ? { part: o.part } : { view });
  const elsewhere = (to: { line?: string; part?: string }) => { const o: Other = { id: type + ':' + item.id, type, name: '', item, ...to }; if (dirty) { setNext(o); setLeaving(true); } else see(o); };
  const pick = (id: string) => {
    const o = others.find((x) => x.id === id);
    if (!o || id === type + ':' + item.id) return;
    if (dirty) { setNext(o); setLeaving(true); } else see(o);
  };
  const stay = () => { setLeaving(false); setNext(null); };
  const go = () => { if (next) see(next); else onClose(); };
  const leave = () => {
    if (fresh) { onLeave(f); return; }
    if (dirty) setLeaving(true); else onClose();
  };
  // Back asks the same question while there are changes, and takes the question away again; the editor is open until it is answered
  const back = () => {
    if (leaving) { stay(); return 'stay'; }
    if (dirty) { setLeaving(true); return 'stay'; }
    return onClose();
  };
  useEffect(() => { if (onForm) onForm(f); }, [f]);     // eslint-disable-line react-hooks/exhaustive-deps

  // the other look, for as long as the editor is open
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    return () => document.documentElement.setAttribute('data-theme', window.MapV2 ? window.MapV2.resolvedTheme() : 'light');
  }, [dark]);
  const { card, heading } = K.useDialog({ onClose: leave, onBack: back, guarded: !fresh, covered: !!open || leaving || covered });
  // a part asked for opens once the editor itself is up, so it stands on top of it and hands the focus back to it
  useEffect(() => { const wanted = ask ? ask.part : firstPart; if (wanted) setOpen(wanted); }, [ask, firstPart]);
  const name = now.title || now.name || W.newOne[type];

  return ReactDOM.createPortal(h('div', { ref: card, 'data-mv2': 'studio', 'data-studio': type, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'studio-t' },
    h('header', { 'data-mv2': 'studio-bar' },
      h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': W.close, onClick: leave }, Glyph({ name: 'X', size: 18 })),
      h('h2', { id: 'studio-t', ref: heading, tabIndex: -1 }, name),
      past.length ? h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: undo }, Glyph({ name: 'Undo2', size: 16 }), W.undo) : null,
      h('button', { type: 'button', 'data-mv2': 'portal-round', 'aria-label': dark ? W.theme.toLight : W.theme.toDark, title: dark ? W.theme.toLight : W.theme.toDark, onClick: () => setDark(!dark) }, Glyph({ name: dark ? 'Sun' : 'Moon', size: 18 }))),
    h('div', { 'data-mv2': 'studio-body' },
      h('div', { 'data-mv2': 'studio-look' },
        others.length > 1 ? h(Choice, { label: W.which, value: type + ':' + item.id, onPick: pick, options: others.map((o) => ({ id: o.id, label: o.name })), scroll: true }) : null,
        h(Choice, { label: W.views.label, value: view, onPick: setView, options: ['pull', 'page', 'card'].map((id) => ({ id, label: W.views[id === 'page' && type === 'event' ? 'event' : id] })) }),
        h('small', null, looking ? W.visitorWhy : W.pressIt),
        h(Stage, { key: drawn, type, item: seen, view, display: display.value, onPart: looking ? null : (p) => { if (parts.indexOf(p) !== -1) setOpen(p); else if (asked(p)) elsewhere({ line: asked(p) }); else if (looks(p)) elsewhere({ part: p }); } })),
      h('div', { 'data-mv2': 'studio-parts' },
        h('div', { 'data-mv2': 'portal-card' }, h(Tog, { label: W.visitor, why: W.visitorWhy, on: looking, onChange: setLooking })),
        h('h3', { 'data-mv2': 'cp-h' }, W.change),
        h('div', { 'data-mv2': 'portal-list' }, looks('look') ? h(Row, { key: 'look', icon: 'Palette', title: window.MapV2Strings.pageLook.look, sub: window.MapV2Strings.pageLook.lookWhy, hook: { 'data-part': 'look' }, onClick: () => elsewhere({ part: 'look' }) }) : null, parts.map((p) => {
          const text = summary(p, type, f, now, { ...choices, book });
          return h(Row, { key: p, icon: ICONS[p], title: W.parts[p], sub: text || W.add[p], hook: { 'data-part': p, 'data-empty': text ? undefined : '' }, onClick: () => setOpen(p) });
        })))),
    h('footer', { 'data-mv2': 'studio-foot' }, fresh
      ? h(window.PageHero.Button, { primary: true, icon: 'MapPin', label: W.putOn, onClick: () => onReady(f) })
      : dirty ? h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy, onClick: () => putLive() }, busy ? W.saving : W.live(changes))
        : h('p', { role: 'status' }, W.upToDate)),
    open ? h(Part, { key: open, part: open, type, form: f, ctx, view, onDone: change, onClose: () => { if (OWN_SAVE.indexOf(open) !== -1) setDrawn((n) => n + 1); setOpen(''); } }) : null,
    leaving ? h(Pull, { title: W.leave.title, over: true, guarded: false, onClose: stay },
      h('div', { 'data-mv2': 'portal-stack' },
        h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy, onClick: () => putLive(go) }, busy ? W.saving : W.leave.yes),
        h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: stay }, W.leave.stay),
        h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: go }, W.leave.no))) : null), document.body);
}

export const StudioApi = { Editor: Studio, NameEdit, WhereEdit, KindEdit, WhenEdit, HoursEdit, CostEdit, Photos, MyPlaces, OwnKnow, Part, Stage, Preview, Shown, ICONS, lacksFor, summary, seatOf, useSameSpot };
window.Studio = StudioApi;
