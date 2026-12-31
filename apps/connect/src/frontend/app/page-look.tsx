// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — how an organisation or one of its places looks, everywhere at once (founder's drawing "Your page on Connect", 2026-12-29)
//  ------------------------------------------------------------------
//  "Something similar and as dynamic for redesigning, previewing and customizing one's contributor page" and "make it easy to look great".
//  On top, what can be changed: a whole look, the photo, the colour, the words, the buttons and the order. Under it (beside it from
//  1024 px), every place people see them, drawn by the very components visitors get (Studio.Preview): the full page, the listing on the
//  map, their cards, the page on a computer and a shared link. Press a part of one to change that part.
//
//  A PLACE has a personality of its own ("places are longstanding and need their own relationship and personality"): it starts as its
//  organisation looks, and takes its own logo, colour, photo, buttons and order from there. An event has no look: it borrows its place's.
//
//  LOOKS ONLY ("the editor stays design only"): where it is, its hours, its kind and the rest are the page editor's (studio.tsx). A press
//  on one of those in the preview goes there.
//
//  EACH PART HAS A TICK (founder, 2026-12-30): the one on the preview finishes the part that is open, keeps it on this device and goes to the
//  next. What is kept is there again when they come back. The tick at the top shows all that changed, and from there it goes live.
//
//  NOTHING IS LIVE BY ACCIDENT. A photo is uploaded when it is chosen, and nothing else leaves this screen before "Put it live": then the
//  photos, the page and the choices of buttons and order go up together. Each change can be undone, and put back by itself.
//
//  NOTHING IS OFFERED THAT IS NOT THERE: a look only opens with something they have, a button only shows with something behind it, and a
//  part of the page with nothing in it is not in the list. The colour and the order of the full page wait for migration 235.
//
//  Rules: page-look-lib.tsx. The frame: tool-frame.tsx. Its pieces are the wizard's (create.tsx, WizardKit). Words: MapV2Strings.pageLook. Styles: assets/create.css, "The look of a page". Public surface: window.PageLook.
// ════════════════════════════════════════════════════════════════════
import type { ReactNode, PointerEvent, KeyboardEvent, CSSProperties } from 'react';
import type { Cover, Focus, PlaceLook } from './look';
import type { Draft, Kind, Listing, Look, Material, Part, Study } from './page-look-lib';

const h = React.createElement;
const { useState, useRef, useEffect, useMemo, useCallback } = React;
const K = window.PortalKit;
const L = window.CCStudio;
const P = window.PageLookLib;
const S = window.Studio;
const { Area, Chip, Chips, Head } = window.WizardKit;
const { Pull } = K;
const F = window.ToolFrame;
const { WhichOne } = window;
const T = () => window.MapV2Strings.studio;
const W = () => window.MapV2Strings.pageLook;
const Glyph = (p: { name: string; size?: number }) => h(window.Icon, { ...p, 'aria-hidden': true });

const STUDIED = 44;               // dots across: enough to see what a photo is made of
const MERGE = 600;                // ms: letters typed in one go are one step back
const STEP = 0.04;                // one press of an arrow key moves the spot this much
const SAID = 1600;                // ms that "3 places changed" or "Kept" stays
const AGAIN = 3200;               // ms that "Carrying on where you were" stays
const ABOVE = 96;                 // px left above what comes into view, so its name stays in sight
const MOST_SOCIAL = 2;            // social rows are only a choice from this many accounts on

type Tab = 'look' | Part;
type Place = 'all' | 'page' | 'pull' | 'cards' | 'pc' | 'link';
type Mini = 'page' | 'pull' | 'card' | 'event' | 'pc' | 'link' | 'face';
type Fields = Record<string, unknown>;
interface Listed { id: string; name?: string; title?: string; status?: string; category?: string; coverPhoto?: string; startsAt?: string; organizerId?: string; openHours?: string; address?: string; location?: string }
/** An organisation or one of its places, as the store has it. */
interface Org extends Listed, Listing {
  id: string; name: string; status?: string; coverPhoto?: string; slug?: string; kind?: string; website?: string; contactEmail?: string; noFixedLocation?: boolean; openToCollaborate?: boolean; createdAt?: string; lat?: number | null;
}
/** What this screen asks of the app's store (store.tsx), which has no type of its own yet. */
interface App {
  listingRole: string | null; isContributor: boolean; realUser: { id: string } | null; activeContributorId: string | null; activeContributor: Org | null;
  events: Listed[]; places: Org[]; ownPlaces: Org[]; newsPosts: { contributorId: string }[]; contributors: Org[];
  toast: (words: string, tone?: string) => void; shareLink: (to: { page: string; params: { id: string } }) => void;
  openCreate: (kind: string, item?: unknown, preset?: { part?: string }) => void;
  saveCoverPhotos: (photos: Cover[]) => Promise<boolean>; updateContributorProfile: (fields: Fields, done: (ok: boolean) => void) => void;
  updatePlace: (id: string, form: Fields, done: (ok: boolean) => void) => void; savePlaceLook: (id: string, look: PlaceLook) => Promise<boolean>;
}
type Display = ReturnType<typeof K.useDisplay>;

// ── what they have ──────────────────────────────────────────────────

/** What each picture is made of, worked out on this device. One that will not be read simply has nothing to say. */
function useStudies(urls: string[], logo: string): Record<string, Study> {
  const [all, setAll] = useState<Record<string, Study>>({});
  const asked = useRef(new Set<string>());
  useEffect(() => {
    urls.forEach((url) => {
      if (!url || asked.current.has(url)) return;
      asked.current.add(url);
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        const down = Math.max(8, Math.round((STUDIED * img.naturalHeight) / (img.naturalWidth || 1)));
        const small = document.createElement('canvas');
        small.width = STUDIED;
        small.height = down;
        try {
          const g = small.getContext('2d', { willReadFrequently: true });
          if (!g) return;
          g.drawImage(img, 0, 0, STUDIED, down);
          const s = P.study(g.getImageData(0, 0, STUDIED, down).data, STUDIED, down, img.naturalWidth / img.naturalHeight, url === logo);
          setAll((was) => ({ ...was, [url]: s }));
        } catch (e) { /* a picture from a site that does not let it be read: no colours from it */ }
      };
      img.src = url;
    });
  }, [urls, logo]);
  return all;
}

/** Which parts of their page have something in them, and what there is to say about them. */
function useTheirs(kind: Kind, item: Org, org: Org | null, d: Draft, app: App) {
  const detail = window.ContributorProfile.useDetail(org && org.slug);
  const [story, setStory] = useState(false);
  const place = kind === 'place';
  useEffect(() => {
    if (place || !window.AboutSections) return undefined;
    let here = true;
    window.AboutSections.written(window.CC_SUPABASE, item.id).then((yes: boolean) => { if (here) setStory(yes); }).catch(() => {});
    return () => { here = false; };
  }, [place, item.id]);
  const photos = place ? d.covers.length : d.gallery.length;
  return useMemo(() => {
    const CP = window.ContributorProfile;
    const mine = (x: Listed) => x.organizerId === item.id && x.status !== 'cancelled';
    const past = (e: Listed) => window.DATA.isPastEvent(e);
    const data = detail.data || {};
    const accounts: string[] = Object.keys(data.social || {}).filter((k) => CP.socialGalleryFrom({ [k]: data.social[k] }).length > 0);
    const posts = !!org && app.newsPosts.some((n) => n.contributorId === org.id);
    if (place) {
      const next: Listed[] = window.ListingPages.eventsHere(item, app.events, past).upcoming;
      const has: Record<string, boolean> = { events: next.length > 0, gallery: photos > 0, socials: accounts.length > 0, posts: posts && window.ListingPages.ownersOnlyPlace(item, app.places) };
      return { next, places: [item], accounts, seen: Object.keys(has).filter((k) => has[k]) };
    }
    const events = app.events.filter(mine);
    const next = events.filter((e) => !past(e)).sort((a, b) => (Date.parse(a.startsAt || '') || 0) - (Date.parse(b.startsAt || '') || 0));
    const places = app.places.filter(mine);
    const has: Record<string, boolean> = {
      events: next.length > 0, past: events.length > next.length, places: places.length > 0, gallery: photos > 0, socials: accounts.length > 0,
      posts, about: story, services: (data.services || []).length > 0, serve: CP.serveFrom(places, next).length > 0,
      activity: CP.badgesFor({ openToCollaborate: item.openToCollaborate, events: events.length, onMap: typeof item.lat === 'number', createdAt: item.createdAt }).length > 0,
      contact: !!(item.website || item.contactEmail || item.location || item.noFixedLocation),
    };
    return { next, places, accounts, seen: Object.keys(has).filter((k) => has[k]) };
  }, [app.events, app.places, app.newsPosts, detail.data, story, place, item, org, photos]);
}
type Theirs = ReturnType<typeof useTheirs>;

// ── the pieces ──────────────────────────────────────────────────────
type SetDraft = (patch: Partial<Draft>, merge?: string) => void;
interface Ask {
  kind: Kind; d: Draft; live: Draft; set: SetDraft; app: App; item: Org; org: Org | null; theirs: Theirs; m: Material; display: Display; go: (t: Tab) => void; owns: boolean; tone: string;
  wait: (by: 1 | -1) => void; hints: ReturnType<typeof P.hints>; preview: (d: Draft) => { item: Org; display: unknown }; done: Part[]; putBack: (p: Part) => void; putLive: () => void; busy: boolean; waiting: boolean; see: (type: Kind, x: Org) => void;
}
const shot = (url: string) => window.UI.safeUrl(url) || '';

/** Three whole looks, each a small picture of their own page. */
function Looks({ a }: { a: Ask }) {
  const N = W();
  const [round, setRound] = useState(0);
  const list = useMemo(() => P.looks(a.live, a.m, round), [a.live, a.m, round]);
  const more = P.looks(a.live, a.m, round + 1);
  const other = list.length > 0 && !P.same(more.map((l) => l.draft), list.map((l) => l.draft));
  // a look keeps their own words, links and tags: only what it is made of is swapped
  const wear = (l: Look) => a.set({ covers: l.draft.covers, plain: l.draft.plain, colour: l.draft.colour, order: l.draft.order, off: l.draft.off, first: l.draft.first });
  return h(React.Fragment, null,
    list.length ? h('div', { 'data-mv2': 'pl-looks', role: 'group', 'aria-label': N.q.look }, list.map((l, i) => {
      const seen = a.preview({ ...l.draft, words: a.d.words, logo: a.d.logo, gallery: a.d.gallery });
      return h('div', { key: round + ':' + i, 'data-mv2': 'pl-look', 'data-look': l.id },
        h(Small, { w: 390, tall: 700, fill: true }, h(S.Preview, { type: a.kind, item: seen.item, display: seen.display }, h(S.Shown, { type: a.kind, item: seen.item, view: 'page' }))),
        // the picture is only to look at: the button is its name, and reaches over all of it
        h('button', { type: 'button', 'aria-pressed': P.wears(a.d, l) ? 'true' : 'false', onClick: () => wear(l) }, N.looks[l.id as 'events']));
    })) : h('p', { 'data-mv2': 'wz-fine' }, N.noLooks),
    other || a.hints.length ? h(Chips, { label: N.better }, other ? h(Chip, { label: N.others, icon: 'RefreshCw', go: () => setRound(round + 1) }) : null,
      a.hints.map((x) => h(Chip, { key: x.id, label: N.hint[x.id], icon: 'Sparkles', go: () => a.go(x.part), hook: { 'data-own': '' } }))) : null);
}

/** Where the eye should go in their photo: a ring to put on it, and the frame of a card around it. */
function Spot({ cover, guess, change }: { cover: Cover; guess: { x: number; y: number }; change: (x: number, y: number, r: number, merge?: string) => void }) {
  const N = W();
  const box = useRef<HTMLDivElement>(null);
  const [r, setR] = useState(cover.focus ? cover.focus.r : 0);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const held = useRef(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setSize({ w: el.clientWidth, h: el.clientHeight });
    measure();
    if (!window.ResizeObserver) return undefined;
    const o = new ResizeObserver(measure);
    o.observe(el);
    return () => o.disconnect();
  }, []);
  const at: Focus = cover.focus || { ...guess, r: r || 1 };
  // the whole photo, as large as the box lets it be
  const wide = r && size.h ? Math.min(size.w, size.h * r) : 0;
  const tall = r ? wide / r : 0;
  const left = (size.w - wide) / 2;
  const top = (size.h - tall) / 2;
  const move = (e: PointerEvent<HTMLDivElement>) => {
    const el = box.current;
    if (!el || !wide) return;
    const b = el.getBoundingClientRect();
    change((e.clientX - b.left - left) / wide, (e.clientY - b.top - top) / tall, r, 'spot' + held.current);
  };
  const key = (e: KeyboardEvent<HTMLButtonElement>) => {
    const by = { ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] }[e.key];
    if (!by || !r) return;
    e.preventDefault();
    change(at.x + by[0], at.y + by[1], r, 'spot');
  };
  const card = P.framed({ ...at, r: r || 1 }, 172, 200);
  return h('div', { ref: box, 'data-mv2': 'pl-spot', 'data-guess': cover.focus ? undefined : '',
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => { held.current += 1; if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); move(e); },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => { if (e.buttons || e.pressure) move(e); } },
  h('img', { src: shot(cover.url), alt: '', 'data-behind': '', 'aria-hidden': true }),
  h('img', { src: shot(cover.url), alt: '', draggable: false, style: { left, top, width: wide || undefined, height: tall || undefined },
    onLoad: (e: { currentTarget: HTMLImageElement }) => setR(e.currentTarget.naturalWidth / (e.currentTarget.naturalHeight || 1)) }),
  wide ? h('u', { style: { left: left + card.x * wide, top: top + card.y * tall, width: card.w * wide, height: card.h * tall } }) : null,
  wide ? h('button', { type: 'button', 'data-mv2': 'pl-ring', 'aria-label': N.spot, style: { left: left + at.x * wide, top: top + at.y * tall }, onKeyDown: key }) : null);
}

function Opening({ a }: { a: Ask }) {
  const N = W();
  const { d, set, app, kind } = a;
  const pick = useRef<HTMLInputElement>(null);
  const [adding, setAdding] = useState(false);
  const here = useRef(true);
  const now = useRef(d.covers);
  now.current = d.covers;
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const full = () => { if (d.covers.length < a.m.most) return false; app.toast(N.photosFull(a.m.most), 'gold'); return true; };
  const wear = (url: string) => { if (d.covers.some((c) => c.url === url) || !full()) set({ covers: P.coverFirst(d.covers, url, a.m.studies[url]), plain: false }); };
  const add = async (e: { target: HTMLInputElement }) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file || full()) return;
    setAdding(true);
    a.wait(1);
    try {
      const url: string = await window.uploadImage(file, { scope: SCOPE[kind] });
      if (here.current) set({ covers: P.coverFirst(now.current, url), plain: false });
    } catch (err) { app.toast((err instanceof Error && err.message) || T().photos.failed(1), 'red'); }
    a.wait(-1);
    if (here.current) setAdding(false);
  };
  // the photo that shows says so by where it stands; the others keep their place under the finger
  const [shown] = useState(() => a.m.photos);
  const all = P.uniq(shown.concat(d.covers.map((c) => c.url))).filter((u) => a.m.photos.indexOf(u) !== -1 || d.covers.some((c) => c.url === u));
  const first = d.plain ? null : d.covers[0] || null;
  const study = first ? a.m.studies[first.url] : null;
  return h(React.Fragment, null,
    h('div', { 'data-mv2': 'pl-photos', role: 'group', 'aria-label': N.q.photo },
      all.map((u, i) => h('button', { key: u, type: 'button', 'aria-pressed': first && first.url === u ? 'true' : 'false', 'aria-label': T().photos.nth(i + 1), onClick: () => wear(u) }, h('img', { src: shot(u), alt: '', loading: 'lazy' }))),
      a.m.coloured && a.tone ? h('button', { type: 'button', 'data-plain': '', 'aria-pressed': d.plain ? 'true' : 'false', 'aria-label': N.plain, onClick: () => set({ plain: true }) }, h(window.CCLook.Ground, { colour: a.tone, logo: shot(logoOf(a.kind, d, a.org)), whole: true })) : null,
      h('button', { type: 'button', 'data-add': '', disabled: adding, onClick: () => pick.current?.click() }, h(Glyph, { name: 'ImagePlus', size: 20 }), h('span', { 'aria-live': 'polite' }, adding ? T().photos.adding(1, 1) : N.add)),
      h('input', { ref: pick, type: 'file', accept: 'image/*', hidden: true, 'data-photo-input': 'cover', onChange: add })),
    first ? h(React.Fragment, null,
      // a place keeps its spot in its look, which waits for migration 235
      kind === 'contributor' || a.m.coloured ? h(React.Fragment, null,
        h(Spot, { key: first.url, cover: first, guess: study ? study.at : { x: 0.5, y: 0.5 }, change: (x, y, r, merge) => set({ covers: P.focusAt(d.covers, x, y, r) }, merge) }),
        h('p', { 'data-mv2': 'wz-fine' }, N.spotWhy)) : null,
      kind === 'contributor' ? h('input', { 'data-mv2': 'wz-field', type: 'text', value: first.caption || '', maxLength: 140, 'aria-label': N.caption, placeholder: N.caption, onChange: (e: { target: { value: string } }) => set({ covers: d.covers.map((c, i) => (i ? c : { ...c, caption: e.target.value })) }, 'caption') }) : null,
      h(Chips, { label: N.takeOff }, h(Chip, { label: N.takeOff, icon: 'X', go: () => set({ covers: d.covers.slice(1) }) }))) : null);
}
/** Where an upload is kept: each kind has a folder of its own (upload.ts). */
const SCOPE: Record<Kind, string> = { contributor: 'event-cover', place: 'place-cover' };
/** What a place without a logo wears: its organisation's. */
const logoOf = (kind: Kind, d: Draft, org: Org | null) => d.logo || (kind === 'place' && org && org.profilePhoto) || '';

function Photo({ a }: { a: Ask }) {
  const N = W();
  const { d, set, item, kind } = a;
  const place = kind === 'place';
  return h(React.Fragment, null,
    a.owns ? h(Opening, { a }) : null,
    !place || a.m.coloured ? h(React.Fragment, null, h(Head, null, T().fields.logo),
      h(S.Photos, { most: 1, place: place || window.UI.logoFit(item.kind) === 'contain' ? 'logo' : 'face', scope: SCOPE[kind], list: d.logo ? [d.logo] : [], onWait: a.wait, onChange: (list: string[]) => set({ logo: list[0] || '' }) }),
      place && !d.logo && a.org ? h('p', { 'data-mv2': 'wz-fine' }, N.wears(a.org.name)) : null) : null,
    place ? null : h(React.Fragment, null, h(Head, null, T().fields.gallery),
      h(S.Photos, { most: window.PortalTools.GALLERY_MAX, scope: SCOPE[kind], list: d.gallery, onWait: a.wait, onChange: (gallery: string[]) => set({ gallery }) })));
}

function Colour({ a }: { a: Ask }) {
  const N = W();
  const { d, set, m } = a;
  const of = (url?: string) => (url && m.studies[url] ? m.studies[url].colours.slice(0, P.OF_LOGO) : []);
  const logo = of(logoOf(a.kind, d, a.org));
  const photo = of(d.covers[0] && d.covers[0].url).filter((c) => logo.indexOf(c) === -1);
  const row = (title: string, list: string[]) => (list.length ? h(React.Fragment, null, h(Head, null, title), h('div', { 'data-mv2': 'pl-colours', role: 'group', 'aria-label': title },
    list.map((c) => h('button', { key: c, type: 'button', 'aria-label': N.colour(c), 'aria-pressed': d.colour === c ? 'true' : 'false', style: window.CCLook.colour(c), onClick: () => set({ colour: c }) }, d.colour === c ? h(Glyph, { name: 'Check', size: 22 }) : null)))) : null);
  return h(React.Fragment, null, row(N.fromLogo, logo), row(N.fromPhoto, photo),
    h(Chips, { label: N.q.colour }, h(Chip, { label: a.kind === 'place' && a.org ? N.likes(a.org.name) : N.gold, on: !d.colour, go: () => set(a.kind === 'place' && a.org && a.org.pageColour ? { colour: '' } : { colour: '', plain: false }) }),
      h('label', { 'data-mv2': 'wz-chip', 'data-any': '' }, h(Glyph, { name: 'Droplet', size: 16 }), N.any,
        h('input', { type: 'color', value: a.tone || logo[0] || photo[0] || window.CCLook.hexOf([242, 189, 34]), onChange: (e: { target: { value: string } }) => set({ colour: e.target.value.toLowerCase() }, 'colour') }))),
    h('p', { 'data-mv2': 'wz-fine' }, N.colourWhy));
}

function Words({ a }: { a: Ask }) {
  const N = W();
  const { d, set, theirs, item } = a;
  const bio = d.words;
  const next = theirs.next[0];
  const at = theirs.places[0];
  const area = window.ContributorProfile.areaOf(a.kind === 'place' ? item.address : item.location);
  const lines = [at && at.openHours ? N.line.open(at.openHours) : '', area ? N.line.find(area) : '', next && next.startsAt ? N.line.next(next.title || '', window.MapV2Time.dateLine(next.startsAt)) : '', N.line.hi].filter(Boolean);
  const say = (words: string, merge?: string) => set({ words }, merge);
  return h(React.Fragment, null,
    h(Area, { rows: 4, value: bio, maxLength: 2000, 'aria-label': N.words(item.name), placeholder: N.wordsHint, onChange: (e: { target: { value: string } }) => say(e.target.value, 'words') }),
    h(Chips, { label: N.lines, row: true }, lines.map((x) => { const on = bio.indexOf(x) !== -1; return h(Chip, { key: x, label: x, icon: on ? 'Check' : 'Plus', on, go: () => say(on ? bio.replace(x, '').replace(/ {2,}/g, ' ').trim() : (bio.trim() + ' ' + x).trim()) }); })));
}

function Buttons({ a }: { a: Ask }) {
  const N = W();
  const { d, set, m, display } = a;
  const pull = P.groupOf(display.groups, a.kind, 'button');
  const ordered = P.ordersAll(display.groups, a.kind);
  const page = a.kind === 'place' || ordered ? null : P.groupOf(display.groups, 'profile', 'button');
  const show = (k: string) => set({ page: d.page.indexOf(k) === -1 ? d.page.concat(k) : d.page.filter((x) => x !== k) });
  if (!pull) return h('p', { 'data-mv2': 'wz-fine' }, N.notNow);
  return h(React.Fragment, null,
    h(window.Arrange.Buttons, { value: d, set, can: m.can, main: pull.options, ordered }),
    page ? h(React.Fragment, null, h(Head, null, N.onPage), h(Chips, { label: N.onPage }, page.options.filter((k) => m.can.indexOf(k) !== -1).map((k) => h(Chip, { key: k, label: window.Arrange.buttonName(k), icon: d.page.indexOf(k) !== -1 ? 'Check' : 'Plus', on: d.page.indexOf(k) !== -1, go: () => show(k), hook: { 'data-page-button': k } })))) : null);
}

/** What stands on their page: drag a row, or move it with the arrow keys; give it their own name; put it away. */
function Order({ a }: { a: Ask }) {
  const N = W();
  const { d, set, theirs } = a;
  const rows = d.order.filter((k) => theirs.seen.indexOf(k) !== -1);
  const usual = (k: string) => N.rows[k as 'events'] || k;
  const name = (k: string) => window.DATA.getSocialPlatform(k).label;
  if (!rows.length) return h('p', { 'data-mv2': 'wz-fine' }, N.noRows);
  return h(React.Fragment, null,
    h(window.Arrange.Sorter, { rows, all: d.order, label: (k) => d.names[k] || usual(k), off: d.off, put: (order, merge) => set({ order }, merge), flip: (k) => set({ off: d.off.indexOf(k) === -1 ? d.off.concat(k) : d.off.filter((x) => x !== k) }),
      // the longer story has headings of its own
      middle: (k) => (k === 'about' ? h('b', null, usual(k)) : h('input', { type: 'text', value: d.names[k] || '', placeholder: usual(k), maxLength: 30, 'aria-label': N.nameOf(usual(k)), onChange: (e: { target: { value: string } }) => set({ names: { ...d.names, [k]: e.target.value } }, 'name' + k) })) }),
    a.kind === 'contributor' && theirs.accounts.length >= MOST_SOCIAL && d.off.indexOf('socials') === -1 ? h(React.Fragment, null, h(Head, null, N.accounts), h(Chips, { label: N.accounts }, theirs.accounts.map((k) => {
      const on = d.social.indexOf(k) !== -1;
      return h(Chip, { key: k, label: name(k), icon: on ? 'Check' : 'Plus', on, go: () => set({ social: on ? d.social.filter((x) => x !== k) : d.social.concat(k) }) });
    }))) : null);
}

function Ready({ a }: { a: Ask }) {
  const N = W();
  return h(React.Fragment, null,
    a.done.length ? h(React.Fragment, null, h('p', null, N.ready(a.done.length)), h(Chips, { label: N.ready(a.done.length) }, a.done.map((p) => h(Chip, { key: p, label: N.tabs[p], icon: 'X', go: () => a.putBack(p), hook: { 'data-back': p, 'aria-label': N.putBack(N.tabs[p]) } }))))
      : h('p', null, T().upToDate),
    a.hints.length ? h(Chips, { label: N.better }, a.hints.map((x) => h(Chip, { key: x.id, label: N.hint[x.id], icon: 'Sparkles', go: () => a.go(x.part), hook: { 'data-own': '' } }))) : null,
    h('button', { type: 'button', 'data-mv2': 'wz-go', disabled: !a.done.length || a.busy || a.waiting, onClick: a.putLive }, a.busy ? T().saving : N.live));
}

// ── where people see them ───────────────────────────────────────────
/** What is inside, drawn at its own size and made small. `fill`: as wide as the room there is. */
function Small({ w, tall, fill, to, children }: { w: number; tall: number; fill?: boolean; to?: number; children?: ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const [k, setK] = useState(to ? to / w : 0);
  useEffect(() => {
    const el = box.current;
    if (!fill || !el) return undefined;
    const fit = () => setK(el.clientWidth / w);
    fit();
    if (!window.ResizeObserver) return undefined;
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [fill, w]);
  return h('span', { ref: box, 'data-mv2': 'pl-small', style: fill ? undefined : { width: w * k, height: tall * k } },
    k ? h('span', { inert: true, 'data-preview': '', style: { width: w, height: tall, transform: 'scale(' + k + ')' } }, children) : null);
}

/** Their page as a computer shows it: a window of its own, because a page asks how wide its window is. The same page, drawn by the same code. */
function Desk({ kind, item, display, dark }: { kind: Kind; item: Org; display: unknown; dark: boolean }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [body, setBody] = useState<HTMLElement | null>(null);
  const dress = useCallback(() => {
    const doc = frame.current && frame.current.contentDocument;
    if (!doc || !doc.body || doc.body.dataset.dressed !== undefined) return;
    doc.body.dataset.dressed = '';
    document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]').forEach((sheet) => {
      const link = doc.createElement('link');
      link.rel = 'stylesheet';
      link.href = sheet.href;
      doc.head.appendChild(link);
    });
    doc.body.className = document.body.className;
    setBody(doc.body);
  }, []);
  useEffect(dress, [dress]);
  useEffect(() => { if (body) body.ownerDocument.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light'); }, [body, dark]);
  return h('iframe', { ref: frame, title: W().views.pc, tabIndex: -1, 'data-mv2': 'pl-desk', onLoad: dress },
    body ? ReactDOM.createPortal(h(S.Preview, { type: kind, item, display }, h(S.Shown, { type: kind, item, view: 'page' })), body) : null);
}

/** What somebody gets who is sent the link: the photo, the name, the first of their words. The same three the link itself carries (src/lib/search/pages.ts, `shared`). */
function SharedLink({ s: { item, org } }: { s: SeenAt }) {
  const photo = item.pagePlain ? '' : shot(item.coverPhoto || '');
  const logo = shot(item.logo || item.profilePhoto || (org && org.profilePhoto) || '');
  return h('div', { 'data-mv2': 'pl-link' },
    photo || logo ? h('span', { 'data-mv2': 'pl-link-pic', 'data-logo': photo ? undefined : '' }, h('img', { src: photo || logo, alt: '' })) : null,
    h('span', { 'data-mv2': 'pl-link-words' }, h('b', null, item.name), item.bio || item.description ? h('span', null, item.bio || item.description) : null, h('small', null, window.location.host)));
}

interface SeenAt { kind: Kind; org: Org | null; item: Org; display: unknown; next: Listed | null; dark: boolean }
const SIZE: Record<Mini, [number, number]> = { page: [390, 852], pull: [390, 852], card: [172, 200], event: [172, 200], pc: [1280, 800], link: [300, 236], face: [96, 88] };
/** One place, at its own size. */
function At({ place, s }: { place: Mini; s: SeenAt }) {
  const { kind, item, display, next } = s;
  if (place === 'link') return h(SharedLink, { s });
  if (place === 'pc') return h(Desk, { kind, item, display, dark: s.dark });
  const inner = place === 'event' ? (next ? h(window.ExploreKit.AsCard, { type: 'event', item: next as Parameters<typeof window.ExploreLib.rowFor>[1] }) : null)
    : place === 'face' ? h(Face, { item }) : h(S.Shown, { type: kind, item, view: place });
  return h(S.Preview, { type: kind, item, display }, inner);
}
function Face({ item }: { item: Org }) {
  const app = window.useApp() as unknown as App;
  const row = window.ExploreLib.rowFor('contributor', item as Parameters<typeof window.ExploreLib.rowFor>[1], Date.now(), app.contributors, app.places);
  return row ? h('div', { className: 'ex', 'data-mv2': 'pl-face' }, h(window.ExploreKit.Faces, { rows: [row], open: () => {} })) : null;
}

/** An event card while something is coming up; the faces of Explore are organisations'. */
const isThere = (m: Mini, s: SeenAt) => (m === 'event' ? !!s.next : m !== 'face' || s.kind === 'contributor');
/** Every place at once, in the room there is. */
const WALL: { w: number; tall: number; cols: { to: number; list: Mini[] }[] } = { w: 500, tall: 300, cols: [{ to: 118, list: ['page'] }, { to: 118, list: ['pull'] }, { to: 92, list: ['card', 'event'] }, { to: 124, list: ['pc', 'link', 'face'] }] };
function Wall({ s, open, lit, still }: { s: SeenAt; open?: (v: Place) => void; lit: Mini[]; still?: boolean }) {
  const N = W();
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const fit = () => setK(Math.min((el.clientWidth - 20) / WALL.w, (el.clientHeight - (still ? 24 : 72)) / WALL.tall, 1.7));
    fit();
    if (!window.ResizeObserver) return undefined;
    const o = new ResizeObserver(fit);
    o.observe(el);
    return () => o.disconnect();
  }, [still]);
  const view: Record<Mini, Place> = { page: 'page', pull: 'pull', card: 'cards', event: 'cards', face: 'cards', pc: 'pc', link: 'link' };
  return h('div', { ref: box, 'data-mv2': 'pl-wall', 'data-still': still ? '' : undefined }, k > 0 ? h('div', { style: { width: WALL.w, height: WALL.tall, transform: 'translate(-50%,-50%) scale(' + k + ')' } },
    WALL.cols.map((c, i) => h('div', { key: i }, c.list.filter((m) => isThere(m, s)).map((m) => {
      const to = m === 'face' ? 60 : m === 'link' ? 118 : c.to;
      const inside = [h(Small, { key: 's', w: SIZE[m][0], tall: SIZE[m][1], to }, h(At, { place: m, s })), open ? h('button', { key: 'n', type: 'button', onClick: () => open(view[m]) }, N.places[m]) : h('span', { key: 'n' }, N.places[m])];
      const own = { key: m, 'data-mv2': 'pl-mini', 'data-see': m, 'data-lit': lit.indexOf(m) !== -1 ? '' : undefined };
      return h('div', own, inside);
    })))) : null);
}

const PLACES: { id: Place; icon: string }[] = [{ id: 'all', icon: 'LayoutGrid' }, { id: 'page', icon: 'FileText' }, { id: 'pull', icon: 'PanelBottom' }, { id: 'cards', icon: 'GalleryHorizontal' }, { id: 'pc', icon: 'Monitor' }, { id: 'link', icon: 'Link' }];
const VIEW_OF: Record<Tab | 'ready', Place> = { look: 'all', photo: 'all', colour: 'all', words: 'pull', buttons: 'pull', order: 'page', ready: 'all' };
/** Where a change of each part is seen: which small places light up. */
const SEEN_IN: Record<Part, Mini[]> = { photo: ['page', 'pull', 'card', 'pc', 'link', 'face'], colour: ['page', 'pull', 'card', 'event', 'pc'], words: ['page', 'pull', 'pc', 'link'], buttons: ['page', 'pull', 'pc'], order: ['page', 'pull', 'pc'] };
/** Which part of the page editor a press on the page means (CCStudio.partAt), and where that is changed here. */
const TAB_OF: Record<string, Tab> = { photos: 'photo', words: 'words', buttons: 'buttons', rows: 'order' };
const SEEN_AS: Partial<Record<Tab, string>> = { words: 'words', buttons: 'buttons', order: 'rows' };

interface SeenProps { s: SeenAt; view: Place; hold: (v: Place) => void; small: boolean; setSmall: (on: boolean) => void; full: boolean; setFull: (on: boolean) => void; wide: boolean; tab: Tab | 'ready'; onPart: (part: string) => void; next: ReactNode; dirty: boolean; peek: (on: boolean) => void; peeking: boolean; dark: boolean; setDark: (on: boolean) => void; lit: Mini[]; told: string; cut: (yes: boolean) => void; inert: boolean }
function Seen({ s, view, hold, small, setSmall, full, setFull, wide, tab, onPart, next, dirty, peek, peeking, dark, setDark, lit, told, cut, inert }: SeenProps) {
  const N = W();
  const stage = useRef<HTMLDivElement>(null);
  const folded = small && !wide;
  // what is being changed comes into view
  useEffect(() => {
    const box = stage.current;
    const part = tab === 'ready' ? '' : SEEN_AS[tab];
    const room = box && box.querySelector<HTMLElement>("[data-mv2='studio-stage']");
    const el = room && part ? (part === 'rows' ? room.querySelector<HTMLElement>("[data-section], [data-row-kind]") : room.querySelector<HTMLElement>(L.seenAs(part))) : null;
    if (!room || !el || !room.scrollTo) return;
    room.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top - room.getBoundingClientRect().top + room.scrollTop - ABOVE), behavior: window.MapV2.prefersReducedMotion() ? 'auto' : 'smooth' });
  }, [tab, view]);
  // words that do not fit on the map are worth a hint: read off the real listing
  useEffect(() => {
    const el = stage.current && stage.current.querySelector<HTMLElement>("[data-mv2='pull-words']");
    if (el) cut(el.scrollHeight > el.clientHeight + 4);
  });
  const onKey = (on: boolean) => (e: KeyboardEvent<HTMLButtonElement>) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); peek(on); } };
  return h(F.Sheet, {
    small, setSmall, full, setFull, wide, inert, label: N.preview, name: N.views[view], said: N.preview + ', ' + N.views[view],
    bar: h(React.Fragment, null, folded ? null : h('div', { 'data-mv2': 'wz-views', role: 'group', 'aria-label': T().views.label }, PLACES.map((v) => h('button', { key: v.id, type: 'button', 'data-view': v.id, 'aria-pressed': view === v.id ? 'true' : 'false', 'aria-label': N.views[v.id], title: N.views[v.id], onClick: () => hold(v.id) }, h(Glyph, { name: v.icon, size: 18 })))),
      next),
  },
    h('div', { ref: stage, 'data-mv2': 'wz-stage', 'data-view': view },
      view === 'all' ? h(Wall, { s, open: hold, lit })
        : view === 'cards' ? h('div', { 'data-mv2': 'pl-cards' }, (['card', 'event', 'face'] as Mini[]).filter((m) => isThere(m, s)).map((m) => h('figure', { key: m, inert: true }, h(At, { place: m, s }), h('figcaption', null, N.places[m]))))
          : view === 'pc' ? h('div', { 'data-mv2': 'pl-pc' }, h(Small, { w: SIZE.pc[0], tall: SIZE.pc[1], fill: true }, h(At, { place: 'pc', s })))
            : view === 'link' ? h('div', { 'data-mv2': 'pl-chat' }, h(SharedLink, { s }))
              : h(S.Stage, { key: view, type: s.kind, item: s.item, view, display: s.display, onPart }),
      h('p', { 'data-mv2': 'pl-told', role: 'status', 'data-on': told ? '' : undefined }, told),
      h('div', { 'data-mv2': 'pl-over' },
        dirty ? h('button', { type: 'button', 'aria-label': N.beforeWhy, 'aria-pressed': peeking ? 'true' : 'false', onPointerDown: (e: PointerEvent<HTMLButtonElement>) => { e.preventDefault(); if (e.currentTarget.setPointerCapture) e.currentTarget.setPointerCapture(e.pointerId); peek(true); },
          onPointerUp: () => peek(false), onPointerCancel: () => peek(false), onBlur: () => peek(false), onKeyDown: onKey(true), onKeyUp: onKey(false), onContextMenu: (e: { preventDefault: () => void }) => e.preventDefault() }, h(Glyph, { name: 'Eye', size: 18 }), N.before) : null,
        h('button', { type: 'button', 'aria-label': dark ? T().theme.toLight : T().theme.toDark, title: dark ? T().theme.toLight : T().theme.toDark, onClick: () => setDark(!dark) }, h(Glyph, { name: dark ? 'Sun' : 'Moon', size: 18 })))));
}

// ── the same look on more places ────────────────────────────────────
/**
 * An organisation with many places sets one of them, and gives the others its colour, order and buttons in one go. Their photos, logo and words are
 * their own and stay. What they looked like before is remembered here, so all of it can be put back.
 */
function Spread({ app, d, item, groups, covered }: { app: App; d: Draft; item: Org; groups: Display['groups']; covered: (on: boolean) => void }) {
  const N = W().spread;
  const [open, setOpen] = useState(false);
  const [on, setOn] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [had, setHad] = useState<{ id: string; look: PlaceLook }[]>([]);
  const others = WhichOne.inOrder(app.ownPlaces || []).filter((p) => p.id !== item.id && P.styled('place', p));
  if (!others.length) return null;
  const show = (yes: boolean) => { setOpen(yes); covered(yes); };
  const all = on.length === others.length;
  const wear = async () => {
    setBusy(true);
    const went: typeof had = [];
    for (const p of others.filter((x) => on.indexOf(x.id) !== -1)) {
      const was = P.asPlaceLook(P.begin('place', p, groups), p, groups);
      if (!(await app.savePlaceLook(p.id, P.likeThis(d, p, groups)))) break;
      went.push({ id: p.id, look: was });
    }
    setBusy(false);
    setHad(went);
    if (went.length < on.length) app.toast(N.some, 'red');
    setOn([]);
    show(false);
  };
  const back = async () => {
    setBusy(true);
    let left = had;
    for (const p of had) { if (!(await app.savePlaceLook(p.id, p.look))) break; left = left.filter((x) => x !== p); }
    setBusy(false);
    setHad(left);
    app.toast(left.length ? N.some : N.undone, left.length ? 'red' : 'gold');
  };
  return h(React.Fragment, null,
    had.length ? h('div', { 'data-mv2': 'pl-spread', role: 'status' }, h('p', null, N.done(had.length)), h('button', { type: 'button', 'data-mv2': 'portal-link', disabled: busy, onClick: back }, N.undo))
      : h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => show(true) }, N.open),
    open ? h(Pull, { title: N.title, why: N.why, over: true, onClose: () => show(false),
      foot: h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: !on.length || busy, onClick: wear }, busy ? T().saving : N.go(on.length)) },
      h('div', { 'data-mv2': 'portal-stack' }, others.length > 1 ? h(Chips, { label: N.title }, h(Chip, { label: all ? N.none : N.all, icon: all ? 'X' : 'Check', go: () => setOn(all ? [] : others.map((p) => p.id)) })) : null,
      h(WhichOne.List, { places: others, on, several: true, pick: (id) => setOn((l) => (l.indexOf(id) === -1 ? l.concat(id) : l.filter((x) => x !== id))) }))) : null);
}

// ── the editor ──────────────────────────────────────────────────────
const TABS: { id: Tab; icon: string }[] = [{ id: 'look', icon: 'Sparkles' }, { id: 'photo', icon: 'Image' }, { id: 'colour', icon: 'Droplet' }, { id: 'words', icon: 'Type' }, { id: 'buttons', icon: 'SquareMousePointer' }, { id: 'order', icon: 'Rows3' }];
/** Is what a press elsewhere in the app asks for ("Change the photos") changed here? Everything about looks is; an organisation's page opens here when nothing is asked for. */
const takes = (kind: string, part?: string) => (kind === 'contributor' || (kind === 'place' && !!part)) && (!part || part === LOOK || !!TAB_OF[part]);
const LOOK = 'look';

interface EditorProps { kind: Kind; item: Org; part?: string; view?: string; onClose: () => void }
/** Whose look this is: a place that shares its name with another says where it is. */
function called(kind: Kind, item: Org, app: App) {
  const org = app.activeContributor;
  const real = kind === 'place' ? (app.ownPlaces || []).find((p) => p.id === item.id) || item : org && org.id === item.id ? org : item;
  return kind === 'place' ? WhichOne.tellApart(real, (org ? [org] : []).concat(app.ownPlaces || [])) : real.name;
}
function Editor({ kind, item, part, view: firstView, onClose }: EditorProps) {
  const app = window.useApp() as unknown as App;
  const role = app.listingRole || (app.isContributor ? 'owner' : '');
  const display = K.useDisplay(role === 'owner' || role === 'editor' ? app.activeContributorId : '');
  if (display.status === 'loading') return h(F.Waiting, { title: W().title[kind], about: called(kind, item, app), onClose });
  // an organisation's cover and colour are its owner's; whoever may change a place may change how it looks
  return h(Open, { app, kind, asked: item, owns: kind === 'place' || role === 'owner', display, part, firstView, onClose });
}

function Open({ app, kind, asked, owns, display, part, firstView, onClose }: { app: App; kind: Kind; asked: Org; owns: boolean; display: Display; part?: string; firstView?: string; onClose: () => void }) {
  const N = W();
  const place = kind === 'place';
  const mine = app.activeContributor;
  const item: Org = (place ? (app.ownPlaces || []).find((p) => p.id === asked.id) : mine && mine.id === asked.id ? mine : null) || asked;
  const org = mine && mine.id === (place ? item.organizerId : item.id) ? mine : null;
  const coloured = P.styled(kind, item);
  const tabs = TABS.filter((t) => (t.id === 'colour' ? owns && coloured : t.id === 'look' ? owns : t.id === 'buttons' ? !!P.groupOf(display.groups, kind, 'button') && (!place || coloured)
    : t.id === 'order' ? !!P.groupOf(display.groups, kind, 'section') && (!place || coloured) : true));
  const wanted: Tab = (part && TAB_OF[part]) || 'look';
  const [live, setLive] = useState<Draft>(() => P.begin(kind, item, display.groups));
  // what was ticked last time and never went live is here again; Undo goes back to what is live
  const keepAt = ['look', app.realUser ? app.realUser.id : '', kind, item.id].join(':');
  const [kept, setKept] = useState<Draft>(() => P.resume(live, window.useKept.device.read(keepAt)));
  const [d, setD] = useState<Draft>(kept);
  const [past, setPast] = useState<Draft[]>(() => (P.same(kept, live) ? [] : [live]));
  const [ticked, setTicked] = useState<Tab[]>([]);
  const last = useRef({ key: '', at: 0 });
  const [tab, setTab] = useState<Tab | 'ready'>(tabs.some((t) => t.id === wanted) ? wanted : tabs[0].id);
  const [held, setHeld] = useState<Place | ''>(firstView === 'pull' || (firstView === 'page' && !!part) ? firstView : '');
  const [small, setSmall] = useState(false);
  const [full, setFull] = useState(false);         // the preview is the whole screen
  const [peeking, setPeeking] = useState(false);
  const [waiting, setWaiting] = useState(0);
  const [busy, setBusy] = useState(false);
  const [leaving, setLeaving] = useState<null | (() => void)>(null);
  const [made, setMade] = useState(false);
  const [covered, setCovered] = useState(false);   // the list of other places is open over it
  const [note, setNote] = useState(P.same(kept, live) ? '' : N.again);
  const [cut, setCut] = useState(false);
  const [lit, setLit] = useState<Mini[]>([]);
  const [dark, setDark] = useState(document.documentElement.getAttribute('data-theme') === 'dark');
  const room = F.useRoom();
  const wide = F.useWide();

  const theirs = useTheirs(kind, item, org, d, app);
  const urls = d.covers.map((c) => c.url).concat(live.covers.map((c) => c.url), place ? [] : live.gallery);
  const usableKey = JSON.stringify(P.uniq(live.covers.map((c) => c.url).concat(urls)));
  // only a photo that is on their page, or that they put on it here, can open it: the server takes no other (api/contributor/cover-photos)
  const usable: string[] = useMemo(() => JSON.parse(usableKey), [usableKey]);
  const logo = logoOf(kind, d, org);
  const read = useMemo(() => [logo].concat(usable).filter((u) => !!u), [logo, usable]);
  const studies = useStudies(read, logo);
  const lacks = S.lacksFor(kind, P.asItem(kind, d, item, display.groups), app);
  const can = Object.keys(window.Arrange.FACE).filter((k) => !lacks(k) || (k === 'contact' && place && !!org && !!org.contactEmail)).join();
  const m: Material = useMemo(() => ({
    photos: usable, studies, coloured, logo, seen: theirs.seen, can: can.split(','), most: P.mostPhotos(kind),
    colours: P.uniq((studies[logo] ? studies[logo].colours.slice(0, 2) : []).concat(usable.slice(0, 2).flatMap((u) => (studies[u] ? studies[u].colours.slice(0, 2) : [])))),
  }), [kind, usable, studies, coloured, theirs.seen, can, logo]);

  const set: SetDraft = useCallback((patch, merge) => {
    const now = Date.now();
    const same = !!merge && last.current.key === merge && (now - last.current.at < MERGE || /^(?:drag|spot\d)/.test(merge));
    last.current = { key: merge || '', at: now };
    setD((was) => { const next = { ...was, ...patch }; if (!same) setPast((l) => (l[l.length - 1] === was ? l : l.concat([was]).slice(-60))); return next; });
  }, []);
  const undo = () => { const was = past[past.length - 1]; if (!was) return; last.current = { key: '', at: 0 }; setPast(past.slice(0, -1)); setD(was); };
  const done = P.changed(d, live);
  const dirty = done.length > 0;
  const loose = dirty ? P.changed(d, kept) : [];             // changed, and not ticked yet
  /** On this device until it goes live. False: it could not be kept, and nobody is told that it was. */
  const keepIt = () => {
    if (!dirty) window.useKept.device.drop(keepAt);
    else if (!window.useKept.device.put(keepAt, P.toKeep(d, live))) return false;
    setKept(d);
    return true;
  };
  useEffect(() => { if (!note) return undefined; const t = window.setTimeout(() => setNote(''), note === N.again ? AGAIN : SAID); return () => window.clearTimeout(t); }, [note]);     // eslint-disable-line react-hooks/exhaustive-deps

  // the places a change was seen in light up once
  const before = useRef(d);
  useEffect(() => {
    const parts = P.changed(d, before.current);
    before.current = d;
    if (!parts.length) return undefined;
    setLit(Array.from(new Set(parts.flatMap((p) => SEEN_IN[p]))).filter((x) => (x === 'event' ? theirs.next.length > 0 : x !== 'face' || !place)));
    const t = window.setTimeout(() => setLit([]), SAID);
    return () => window.clearTimeout(t);
  }, [d]);     // eslint-disable-line react-hooks/exhaustive-deps

  const preview = useCallback((x: Draft) => ({ item: P.asItem(kind, x, item, display.groups), display: P.asDisplay(kind, display.value, x, live, display.groups) }), [kind, item, display.value, display.groups, live]);
  const shown = peeking ? live : d;
  const s: SeenAt = useMemo(() => ({ ...preview(shown), kind, org, next: theirs.next[0] || null, dark }), [preview, shown, kind, org, theirs.next, dark]);

  // ── putting it live: the photos, then the page, then the choices. What did not go up stays a change ──
  const forget = () => { if (org && org.slug && window.MapV2Sheet && window.MapV2Sheet.forgetDetail) window.MapV2Sheet.forgetDetail(org.slug); };
  const other = (keys: (keyof Draft)[]) => keys.some((k) => !P.same(d[k], live[k]));
  const keep = (keys: (keyof Draft)[], from: Draft): Draft => ({ ...from, ...Object.fromEntries(keys.map((k) => [k, d[k]])) });
  const steps: { keys: (keyof Draft)[]; save: () => Promise<boolean> }[] = place ? [
    { keys: ['covers', 'words'], save: () => new Promise((go) => { app.updatePlace(item.id, { ...L.formOf('place', item), description: d.words, ...L.withPhotos(d.covers.map((c) => c.url)), quiet: true }, go); }) },
    { keys: ['covers', 'logo', 'colour', 'plain', 'order', 'off', 'names', 'first', 'rest', 'away'], save: async () => !coloured || app.savePlaceLook(item.id, P.asPlaceLook(d, item, display.groups)) },
  ] : [
    { keys: ['covers'], save: () => app.saveCoverPhotos(d.covers) },
    { keys: ['words', 'logo', 'gallery', 'colour', 'plain'], save: () => new Promise((go) => { app.updateContributorProfile({ ...L.formOf('contributor', item), bio: d.words, profilePhoto: d.logo, gallery: d.gallery, ...(coloured && owns ? { pageColour: d.colour, pagePlain: d.plain } : {}), quiet: true }, go); }) },
    { keys: ['order', 'off', 'names', 'first', 'rest', 'away', 'page', 'social'], save: async () => { const went: boolean[] = []; for (const c of P.toSave(d, live, display.groups)) went.push(await display.save(c.surface, c.part, c.keys, c.titles)); return went.every(Boolean); } },
  ];
  const putLive = async (then?: () => void) => {
    if (busy || waiting) return;
    setBusy(true);
    let up = live;
    let ok = true;
    for (const step of steps) {
      if (!ok || !other(step.keys)) continue;
      ok = await step.save();
      if (ok) up = keep(step.keys, up);
    }
    forget();
    setBusy(false);
    if (!ok) { setLive(place ? live : up); app.toast(N.failed, 'red'); return; }
    window.useKept.device.drop(keepAt);
    setLive(d);
    setKept(d);
    setTicked([]);
    setPast([]);
    setLeaving(null);
    if (then) then(); else setMade(true);
  };

  // ── leaving ──
  // a photo on its way would be lost: said once, and a second press leaves without it
  const told = useRef(false);
  const early = () => {
    if (!waiting || told.current) return false;
    told.current = true;
    app.toast(T().waiting.photos, 'gold');
    return true;
  };
  /** Only what is not ticked is asked about. What is waits on this device, and nothing is waiting once all of it is as live again. */
  const out = (to: () => void) => { if (!dirty) window.useKept.device.drop(keepAt); else if (!P.same(kept, live)) app.toast(N.keptAway, 'gold'); return to(); };
  const leave = (to: () => void) => { if (early()) return; if (loose.length) setLeaving(() => to); else out(to); };
  const later = () => { if (!leaving) return; if (!keepIt()) { app.toast(N.notKept, 'red'); return; } app.toast(N.keptAway, 'gold'); leaving(); };
  const back = () => {
    if (leaving) { setLeaving(null); return 'stay'; }
    if (made) { setMade(false); setTab(tabs[0].id); return 'stay'; }
    if (early()) return 'stay';
    if (loose.length) { setLeaving(() => onClose); return 'stay'; }
    return out(onClose);
  };
  const { card, heading } = K.useDialog({ onClose: () => leave(onClose), onBack: back, guarded: true, covered: !!leaving || covered });
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    return () => document.documentElement.setAttribute('data-theme', window.MapV2.resolvedTheme());
  }, [dark]);

  const asks = useRef<HTMLDivElement>(null);
  const go = (t: Tab | 'ready') => { setHeld(''); setFull(false); setSmall(false); setTab(t); last.current = { key: '', at: 0 }; if (asks.current) asks.current.scrollTop = 0; };
  // the tick of the part that is open: kept, and on to the next one
  const after = tabs[tabs.findIndex((t) => t.id === tab) + 1];
  const tick = () => {
    const news = loose.length > 0;
    if (keepIt() && news) setNote(N.kept);
    if (tab !== 'ready') setTicked((l) => P.uniq(l.concat(tab)) as Tab[]);
    go(after ? after.id : 'ready');
  };
  const markOf = (t: Tab): 'changed' | 'done' | undefined => (loose.some((p) => p === t) ? 'changed' : ticked.indexOf(t) !== -1 || done.some((p) => p === t) ? 'done' : undefined);
  const hints = P.hints(d, m, cut).filter((x) => tabs.some((t) => t.id === x.part));
  const tone = window.CCLook.toneOf({ pageColour: d.colour }, place ? org : null);
  const a: Ask = { kind, d, live, set, app, item, org, theirs, m, display, go, owns, tone, wait: (by) => { told.current = false; setWaiting((n) => n + by); }, hints, preview, done, busy, waiting: waiting > 0,
    putBack: (p) => set(P.putBack(p, live)), putLive: () => { putLive(); }, see: (type, x) => leave(() => app.openCreate(type, x, { part: LOOK })) };
  const view: Place = held || VIEW_OF[tab];
  const typing = room.typing && !wide;
  // a press on how it looks opens that here, keeping the view; on anything else, the editor that changes it
  const press = (p: string) => {
    const to = TAB_OF[p];
    if (to && tabs.some((t) => t.id === to)) { const v = view; go(to); setHeld(v); } else if (!to) leave(() => app.openCreate(kind, item, { part: p }));
  };

  return ReactDOM.createPortal(h('div', {
    ref: card, 'data-mv2': 'wz', 'data-look': '', 'data-tab': tab, 'data-typing': typing ? '' : undefined, 'data-small': small && !wide ? '' : undefined, role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'pl-t',
    style: { ...(room.px ? { '--wz-h': room.px + 'px' } : {}), ...window.CCLook.colour(tone) } as CSSProperties,
  },
    h(F.Top, {
      id: 'pl-t', heading, title: N.title[kind], about: called(kind, item, app), onClose: () => leave(onClose), undo: past.length ? undo : null, inert: made || (full && !wide),
      tick: made ? undefined : { label: dirty ? N.goLive : N.allDone, go: () => (dirty ? go('ready') : leave(onClose)), lit: dirty, here: tab === 'ready', off: waiting > 0 || (tab === 'ready' && dirty) },
      choose: T().change, at: tab, go: (t) => go(t as Tab), tabs: tabs.map((t) => ({ id: t.id, icon: t.icon, label: N.tabs[t.id], mark: markOf(t.id) })),
    }),
    h('div', { ref: asks, 'data-mv2': 'wz-ask', 'data-question': tab, inert: made || (full && !wide) },
      tab === tabs[0].id ? h(WhichOne, { page: org, places: app.ownPlaces || [], on: item.id, pick: (to, id) => { const x = to === 'place' ? app.ownPlaces.find((p) => p.id === id) : org; if (x) a.see(to, x); } }) : null,
      h('h3', { 'data-mv2': 'pl-q' }, tab === 'ready' ? (dirty ? N.q.ready : N.q.same) : N.q[tab]),
      tab === 'look' ? h(Looks, { a }) : tab === 'photo' ? h(Photo, { a }) : tab === 'colour' ? h(Colour, { a }) : tab === 'words' ? h(Words, { a }) : tab === 'buttons' ? h(Buttons, { a })
        : tab === 'order' ? h(Order, { a }) : h(Ready, { a })),
    h(Seen, { s, view, hold: setHeld, small, setSmall, full, setFull, wide, tab, dirty, peek: setPeeking, peeking, dark, setDark, lit, told: note || (lit.length ? N.changed(lit.length) : ''), cut: setCut, onPart: press, inert: made,
      next: tab === 'ready' ? null : h('button', { type: 'button', 'data-mv2': 'wz-next', 'aria-label': after ? N.next(N.tabs[after.id]) : N.nextLast, title: after ? N.next(N.tabs[after.id]) : N.nextLast, disabled: waiting > 0, onClick: tick }, h(Glyph, { name: 'Check', size: 20 })) }),
    made ? h('div', { 'data-mv2': 'pl-made', role: 'status' }, h(Wall, { s, lit: [], still: true }),
      h('div', null, h('h2', null, place ? N.made.place(item.name) : N.made.title), h('p', null, N.made.why),
        h('button', { type: 'button', 'data-mv2': 'wz-go', onClick: () => app.shareLink({ page: place ? 'place' : 'profile', params: { id: item.id } }) }, N.made.share),
        place && coloured ? h(Spread, { app, d, item, groups: display.groups, covered: setCovered }) : null,
        h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: () => { setMade(false); go(tabs[0].id); } }, N.made.more),
        h('button', { type: 'button', 'data-mv2': 'cp-action', onClick: onClose }, T().done))) : null,
    leaving ? h(Pull, { title: T().leave.title, over: true, guarded: false, onClose: () => setLeaving(null) },
      h('div', { 'data-mv2': 'portal-stack' },
        h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-primary': '', disabled: busy || waiting > 0, onClick: () => { putLive(leaving); } }, busy ? T().saving : T().leave.yes),
        h('button', { type: 'button', 'data-mv2': 'cp-action', disabled: busy || waiting > 0, onClick: later }, N.keepIt),
        h('button', { type: 'button', 'data-mv2': 'cp-action', 'data-tone': 'stop', onClick: () => { if (!P.same(kept, live)) app.toast(N.keptAway, 'gold'); leaving(); } }, T().leave.no))) : null), document.body);
}

export const PageLook = { Editor, takes };
window.PageLook = PageLook;
