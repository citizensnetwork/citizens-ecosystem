// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the rules of making a page look great, an organisation's or one of its places', with no React and no words (page-look.tsx draws them).
//  ------------------------------------------------------------------
//    study       what a picture is made of: its strongest colours, how light it is, and where the eye goes
//    begin       the look as it stands, and `asItem` / `asDisplay`: the listing and the choices every page of Connect reads, with a
//                draft's changes in them, so the preview is the real thing
//    looks       whole looks from their own photos, logo and what they have to show. Never a look for something they do not have
//    moveTo      putting what stands on the page in another order, without losing the place of what is still empty
//    arranged    the order of the parts and of the buttons of any kind of listing, an event too (arrange.tsx), and `asSetOut`: what of it is its own
//    changed     which parts differ from what is live, and `putBack` for one of them
//    toKeep      the parts that differ, to wait on this device, and `resume`: the look as it is live now with those parts in it again
//    likeThis    another place with this one's colour, order and buttons, and its own photos and words
//    hints       things worth fixing, each one read off their own page
//
//  Public surface: window.PageLookLib. Unit-tested in pageLookLib.test.ts.
// ════════════════════════════════════════════════════════════════════
import type { Cover, Focus, PlaceLook, Rgb } from './look';
import type { SetOut } from './portal-lib';

const C = window.CCLook;
const COVERS_MAX = 5;            // of an organisation: the server's own limit (types/db.ts COVER_PHOTOS_MAX)
const FIRST_TWO = 2;             // buttons beside Connect
const OF_LOGO = 3;               // colours offered from the logo, and from the photo
const DARK = 0.17;               // a photo darker than this says little on a card
const LIGHT = 0.3;

// ── a picture ─────────────────────────────────────────────────────
export interface Study { ratio: number; colours: string[]; light: number; at: { x: number; y: number } }

const hueOf = ([r0, g0, b0]: Rgb) => {
  const [r, g, b] = [r0 / 255, g0 / 255, b0 / 255];
  const most = Math.max(r, g, b);
  const least = Math.min(r, g, b);
  const l = (most + least) / 2;
  const d = most - least;
  if (!d) return { h: 0, s: 0, l };
  const h = most === r ? ((g - b) / d + 6) % 6 : most === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: d / (1 - Math.abs(2 * l - 1)), l };
};
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const within = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * `px`: the picture drawn small, four numbers a dot (canvas), w across and h down; `ratio`: its true width by its height. `logo`: its colours are taken as they
 * are; a photo's dark ones are lifted, because a colour out of a shadow looks like mud on a button.
 */
function study(px: ArrayLike<number>, w: number, h: number, ratio: number, logo?: boolean): Study {
  const bins = new Map<number, { n: number; c: Rgb; h: number }>();
  const light: number[] = [];
  const strong: number[] = [];
  let sum = 0;
  for (let i = 0; i < w * h; i++) {
    const c: Rgb = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    const seen = px[i * 4 + 3];
    const at = hueOf(c);
    light[i] = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
    strong[i] = seen > 99 ? at.s * (1 - Math.abs(2 * at.l - 1)) : 0;
    sum += light[i];
    if (seen < 121 || at.s < 0.32 || at.l < 0.13 || at.l > 0.86) continue;
    const key = Math.round(at.h / 20) % 18;
    const bin = bins.get(key) || { n: 0, c: [0, 0, 0] as Rgb, h: 0 };
    const weight = at.s * (1 - Math.abs(at.l - 0.48));
    bin.n += weight;
    bin.h += at.h * weight;
    c.forEach((v, j) => { bin.c[j] += v * weight; });
    bins.set(key, bin);
  }
  const found: { h: number; c: Rgb }[] = [];
  Array.from(bins.values()).sort((a, b) => b.n - a.n).forEach((b) => {
    const hue = b.h / b.n;
    if (b.n > w * h * 0.006 && found.length < OF_LOGO + 1 && !found.some((x) => apart(x.h, hue) < 24)) found.push({ h: hue, c: b.c.map((v) => v / b.n) as Rgb });
  });
  const colours = found.map(({ c }) => {
    const most = Math.max(...c);
    return C.hexOf(!logo && most < 150 ? (c.map((v) => (v * 150) / most) as Rgb) : c);
  });
  // the eye goes to what stands out from what is around it, to colour, and rather to the middle than to an edge
  const pull = light.map((l, i) => {
    const x = i % w;
    const y = Math.floor(i / w);
    let m = 0;
    let n = 0;
    for (let dy = -3; dy <= 3; dy += 3) for (let dx = -3; dx <= 3; dx += 3) {
      if (x + dx < 0 || x + dx >= w || y + dy < 0 || y + dy >= h) continue;
      m += Math.abs(light[(y + dy) * w + x + dx] - l);
      n += 1;
    }
    return (m / n + strong[i] * 0.25) * (1 - 0.45 * Math.hypot(x / w - 0.5, y / h - 0.5));
  });
  const cut = pull.slice().sort((a, b) => b - a)[Math.floor(pull.length * 0.14)];
  let tx = 0;
  let ty = 0;
  let t = 0;
  pull.forEach((v, i) => { if (v < cut || !v) return; tx += (i % w) * v; ty += Math.floor(i / w) * v; t += v; });
  const at = t ? { x: within((tx / t + 0.5) / w, 0.12, 0.88), y: within((ty / t + 0.5) / h, 0.15, 0.85) } : { x: 0.5, y: 0.5 };
  return { ratio, colours, light: sum / (w * h), at };
}

// ── a look ────────────────────────────────────────────────────────
export type Kind = 'contributor' | 'place';
export interface Draft {
  words: string; logo: string; gallery: string[]; covers: Cover[]; colour: string; plain: boolean;
  /** Every part of the page, in order; `off`: the ones put away; `names`: their own words above one. */
  order: string[]; off: string[]; names: Record<string, string>;
  /** first: the main two, beside Connect. rest: every button in order, the main ones too; `away`: the ones put away. page: the ones on an
   *  organisation's full page, before migration 237. social: its accounts with a row. */
  first: string[]; rest: string[]; away: string[]; page: string[]; social: string[];
}
export type Arranged = Pick<Draft, 'order' | 'off' | 'first' | 'rest' | 'away'>;
export type Part = 'photo' | 'colour' | 'words' | 'buttons' | 'order';
interface Group { show: string[]; most?: number | null; chosen?: boolean; titles?: Record<string, string>; options?: string[] }
type Shown = Record<string, Record<string, Group>>;
export interface Groups { surface: string; part: string; options: string[]; show: string[]; chosen: boolean; most?: number | null; titles?: Record<string, string> }
/** An organisation or a place, as the app holds it (store.tsx adaptContributor, adaptPlace). */
export interface Listing {
  id: string; name: string; bio?: string; description?: string; profilePhoto?: string; logo?: string; gallery?: string[]; coverPhoto?: string; coverPhotos?: Cover[]; coverFocus?: Focus | null;
  pageColour?: string; pagePlain?: boolean; look?: PlaceLook | null;
}

const groupOf = (groups: Groups[], surface: string, part: string) => groups.find((g) => g.surface === surface && g.part === part) || null;
const uniq = (list: string[]) => Array.from(new Set(list));
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** How many photos can open it: an organisation's own list of covers, or a place's photo and its gallery. */
const mostPhotos = (kind: Kind) => (kind === 'place' ? window.CCStudio.PHOTOS_MAX + 1 : COVERS_MAX);
/** Is there room in the database for its colour, and for the order and buttons of a place (migration 235)? What there is no room for is not offered. */
const styled = (kind: Kind, item: Listing) => (kind === 'place' ? item.look !== undefined : item.pageColour !== undefined);

/** Can the buttons after the main two be put in order, and an event have an order of its own (migration 237)? */
const ordersAll = (groups: Groups[], surface: string) => !!groupOf(groups, surface, 'rest');
const parts = (shown: string[], options: string[], always: string[] = []) => ({ order: uniq(shown.concat(options)), off: options.filter((k) => shown.indexOf(k) === -1 && always.indexOf(k) === -1) });
/** How a listing is set out: as it says itself, else as its organisation's are, else as Connect has them. */
function arranged(surface: string, own: SetOut | null | undefined, groups: Groups[]): Arranged {
  const section = groupOf(groups, surface, 'section');
  const button = groupOf(groups, surface, 'button');
  const rest = groupOf(groups, surface, 'rest');
  const always: string[] = window.CCPortal.always(surface);
  const after = (own && own.rest) || (rest ? rest.show : []);
  const list = parts(after, rest ? rest.options : []);
  // while nobody chose the main two, they are the ones that do stand first
  const first = (own && own.buttons) || (button && rest && !button.chosen ? rest.show.filter((k) => button.options.indexOf(k) !== -1) : button ? button.show : []);
  return {
    ...parts(window.CCPortal.withAlways(surface, (own && own.sections) || (section ? section.show : [])), section ? section.options : [], always),
    first: first.slice(0, (button && button.most) || FIRST_TWO), rest: list.order, away: list.off,
  };
}
const onOf = (all: string[], off: string[]) => all.filter((k) => off.indexOf(k) === -1);
/** What of it is its own. The rest stays as its organisation's are, so it follows when they change. */
function asSetOut(a: Arranged, surface: string, groups: Groups[]): { sections: string[] | null; buttons: string[] | null; rest: string[] | null } {
  const usual = arranged(surface, null, groups);
  const unless = (mine: string[], theirs: string[]) => (same(mine, theirs) ? null : mine);
  const rest = unless(onOf(a.rest, a.away), onOf(usual.rest, usual.away));
  const button = groupOf(groups, surface, 'button');
  // an order of the others is kept with the two it follows
  return { sections: unless(onOf(a.order, a.off), onOf(usual.order, usual.off)), buttons: rest && button && !button.chosen ? a.first : unless(a.first, usual.first), rest };
}

/** The look as it is live. A place that chose nothing itself starts as its organisation's places do. */
function begin(kind: Kind, item: Listing, groups: Groups[]): Draft {
  const place = kind === 'place';
  const own = (place && item.look) || null;
  const set = arranged(kind, own, groups);
  const from: { show: string[]; options: string[]; titles?: Record<string, string> } = (!place && groupOf(groups, 'page', 'section')) || groupOf(groups, kind, 'section') || { show: [], options: [] };
  const social = place ? null : groupOf(groups, 'profile', 'social');
  const all = place ? null : groupOf(groups, 'profile', 'button');
  const after = groupOf(groups, kind, 'rest');
  // a button they took off their full page before there was one list for all of them is off in that list too
  const gone = all && after && !after.chosen ? all.options.filter((k) => all.show.indexOf(k) === -1 && set.first.indexOf(k) === -1) : [];
  const covers: Cover[] = place ? window.CCStudio.photosOf(item).map((url: string, i: number) => ({ url, ...(!i && item.coverFocus ? { focus: item.coverFocus } : {}) })) : (item.coverPhotos || []).slice();
  return {
    words: (place ? item.description : item.bio) || '', logo: (place ? item.logo : item.profilePhoto) || '', gallery: place ? [] : (item.gallery || []).slice(), covers, colour: item.pageColour || '', plain: !!item.pagePlain,
    ...set, ...(place ? {} : parts(from.show, from.options)), away: uniq(set.away.concat(gone)), names: { ...(own && own.sections ? own.titles : from.titles) }, page: all ? all.show.slice() : [], social: social ? social.show.slice() : [],
  };
}

/** A place's own look as it is kept. What still is as its organisation's places are stays theirs, so it follows when they change. */
function asPlaceLook(d: Draft, item: Listing, groups: Groups[]): PlaceLook {
  const theirs = begin('place', { ...item, look: null }, groups);
  const names = Object.fromEntries(Object.entries(d.names).filter(([, v]) => v.trim()));
  const set = asSetOut(d, 'place', groups);
  const usual = !set.sections && same(names, theirs.names);
  const cover = d.covers[0];
  return {
    logo_url: d.logo || null, colour: d.colour || null, plain: d.plain, focus: cover && cover.focus ? { url: cover.url, x: cover.focus.x, y: cover.focus.y, r: cover.focus.r } : null,
    sections: usual ? null : onOf(d.order, d.off), titles: usual ? {} : names, buttons: set.buttons, ...(ordersAll(groups, 'place') ? { rest: set.rest } : {}),
  };
}

/** The listing with the look in it, in the shape every page of Connect reads. */
function asItem<T extends Listing>(kind: Kind, d: Draft, was: T, groups: Groups[]): T {
  if (kind === 'place') {
    const urls = d.covers.map((c) => c.url);
    return { ...was, description: d.words, coverPhoto: urls[0] || '', gallery: urls.slice(1), ...(was.look === undefined ? {} : window.CCLook.ofPlace(asPlaceLook(d, was, groups), urls[0] || '')) };
  }
  const cover = d.plain ? null : d.covers[0] || null;
  return { ...was, bio: d.words, profilePhoto: d.logo, gallery: d.gallery, coverPhotos: d.covers, coverPhoto: cover ? cover.url : '', coverFocus: (cover && cover.focus) || null, pageColour: was.pageColour === undefined ? undefined : d.colour, pagePlain: d.plain };
}

/** What a draft makes of each choice an organisation has: [{ surface, part, keys, titles }], one for each group the database has. */
function choices(d: Draft, groups: Groups[]) {
  const on = onOf(d.order, d.off);
  const buttons = onOf(d.rest, d.away);
  const out: { surface: string; part: string; keys: string[]; titles?: Record<string, string> }[] = [];
  const put = (surface: string, part: string, keys: string[], titles?: Record<string, string>) => {
    const g = groupOf(groups, surface, part);
    if (!g) return;
    const known = keys.filter((k) => g.options.indexOf(k) !== -1);
    out.push({ surface, part, keys: g.most ? known.slice(0, g.most) : known, ...(titles ? { titles: Object.fromEntries(Object.entries(titles).filter(([k, v]) => g.options.indexOf(k) !== -1 && v.trim())) } : {}) });
  };
  put('page', 'section', on, d.names);
  put('contributor', 'section', on, d.names);
  put('contributor', 'button', d.first);
  put('contributor', 'rest', buttons);
  // one list for the map and the page, once there is one
  put('profile', 'button', ordersAll(groups, 'contributor') ? uniq(d.first.concat(buttons)) : uniq(d.first.filter((k) => d.page.indexOf(k) !== -1).concat(d.page)));
  put('profile', 'social', d.social);
  put('pull_up', 'social', d.social);
  return out;
}
/** Only the ones a draft really changes: what nobody touched keeps following Connect's usual choice. */
function toSave(d: Draft, live: Draft, groups: Groups[]) {
  const was = choices(live, groups);
  const now = choices(d, groups);
  const other = now.map((c, i) => !same(c, was[i]));
  // one order for all of it: once it changes, the page and the map both get it, also where they stood apart before
  const ordered = now.some((c, i) => c.part === 'section' && other[i]);
  const shown = (c: { surface: string; part: string }) => (groupOf(groups, c.surface, c.part) || { show: [] as string[], chosen: true });
  // and the same for the buttons: the main two go along with an order of the others, and the page follows the map
  const moved = (part: string) => now.some((c, i) => c.surface === 'contributor' && c.part === part && other[i]);
  const goes = (c: { surface: string; part: string; keys: string[] }) => (c.part === 'section' ? ordered && !same(c.keys, shown(c).show)
    : c.part !== 'button' || !ordersAll(groups, 'contributor') ? false : c.surface === 'profile' ? (moved('button') || moved('rest')) && !same(c.keys, shown(c).show) : moved('rest') && !shown(c).chosen);
  return now.filter((c, i) => other[i] || goes(c));
}
/** An organisation's choices as a page reads them, with the draft's changes in them. A place carries its own (asItem). */
function asDisplay(kind: Kind, value: Shown | null, d: Draft, live: Draft, groups: Groups[]): Shown | null {
  if (!value || kind === 'place') return value;
  const out: Shown = { ...value };
  toSave(d, live, groups).forEach((c) => {
    const g = (out[c.surface] || {})[c.part] || { show: [] };
    out[c.surface] = { ...out[c.surface], [c.part]: { ...g, show: c.keys, chosen: true, titles: c.titles || g.titles || {} } };
  });
  return out;
}

// ── what changed ──────────────────────────────────────────────────
const FIELDS: { id: Part; keys: (keyof Draft)[] }[] = [
  { id: 'photo', keys: ['covers', 'plain', 'logo', 'gallery'] }, { id: 'colour', keys: ['colour'] }, { id: 'words', keys: ['words'] },
  { id: 'buttons', keys: ['first', 'rest', 'away', 'page'] }, { id: 'order', keys: ['order', 'off', 'names', 'social'] },
];
const SETS = ['page', 'off', 'away'];           // the order these were pressed in says nothing
const said = (d: Draft, k: keyof Draft) => (SETS.indexOf(k) !== -1 ? (d[k] as string[]).slice().sort() : d[k]);
const changed = (d: Draft, live: Draft): Part[] => FIELDS.filter((f) => f.keys.some((k) => !same(said(d, k), said(live, k)))).map((f) => f.id);
const putBack = (part: Part, live: Draft): Partial<Draft> => Object.fromEntries((FIELDS.find((f) => f.id === part) || { keys: [] as (keyof Draft)[] }).keys.map((k) => [k, live[k]]));

// ── what waits, and what is passed on ─────────────────────────────
/** What a draft has that is not live, part by part. The rest is not kept, so it is as live when they come back. */
const toKeep = (d: Draft, live: Draft) => ({ parts: Object.fromEntries(changed(d, live).map((p) => [p, Object.fromEntries((FIELDS.find((f) => f.id === p) as { keys: (keyof Draft)[] }).keys.map((k) => [k, d[k]]))])) });
/** What was kept comes from outside this screen, so only what still has the right shape goes in, and an order holds exactly the parts there are now. */
function resume(live: Draft, kept: unknown): Draft {
  const parts = kept && typeof kept === 'object' ? (kept as { parts?: unknown }).parts : null;
  if (!parts || typeof parts !== 'object') return live;
  const next: Record<string, unknown> = { ...live };
  FIELDS.forEach((f) => {
    const had = (parts as Record<string, unknown>)[f.id];
    if (!had || typeof had !== 'object') return;
    f.keys.forEach((k) => {
      const v = (had as Record<string, unknown>)[k];
      const was = live[k];
      if (k === 'covers') { if (Array.isArray(v) && v.every((c) => !!c && typeof c === 'object' && typeof (c as Cover).url === 'string')) next[k] = v; return; }
      if (Array.isArray(was) ? !Array.isArray(v) || !v.every((x) => typeof x === 'string') : typeof v !== typeof was || v === null || Array.isArray(v)) return;
      const all = k === 'order' || k === 'off' ? live.order : k === 'rest' || k === 'away' ? live.rest : null;
      const known = all ? (v as string[]).filter((x) => all.indexOf(x) !== -1) : v;
      next[k] = k === 'order' || k === 'rest' ? uniq((known as string[]).concat(was as string[])) : known;
    });
  });
  return next as unknown as Draft;
}
function likeThis(d: Draft, other: Listing, groups: Groups[]): PlaceLook {
  return asPlaceLook({ ...begin('place', other, groups), colour: d.colour, order: d.order, off: d.off, names: d.names, first: d.first, rest: d.rest, away: d.away }, other, groups);
}

// ── the photo ─────────────────────────────────────────────────────
/** That one first, in sight where the eye goes unless they chose a spot themselves. The other photos stay behind it. */
function coverFirst(covers: Cover[], url: string, s?: Study): Cover[] {
  const had = covers.find((c) => c.url === url) || { url, caption: null };
  const focus: Focus | null = had.focus || (s ? { ...s.at, r: s.ratio } : null);
  return [focus ? { ...had, focus } : had].concat(covers.filter((c) => c.url !== url));
}
const round = (v: number) => Math.round(within(v, 0, 1) * 1000) / 1000;
const focusAt = (covers: Cover[], x: number, y: number, r: number): Cover[] => covers.map((c, i) => (i ? c : { ...c, focus: { x: round(x), y: round(y), r } }));
/** What a frame of w by h shows of a photo, as parts of the photo: the same sum as [data-spot] in map-v2.css. */
function framed(f: Focus, w: number, h: number, sight = 0.38) {
  const wide = Math.max(w, h * f.r);
  const tall = Math.max(h, w / f.r);
  return { x: within(f.x * wide - w / 2, 0, wide - w) / wide, y: within(f.y * tall - sight * h, 0, tall - h) / tall, w: w / wide, h: h / tall };
}

// ── the order ─────────────────────────────────────────────────────
/** `seen`: the parts with something in them, the only ones in the list. The empty ones keep standing behind the one they stood behind. */
function moveTo(order: string[], seen: string[], from: number, to: number): string[] {
  const shown = order.filter((k) => seen.indexOf(k) !== -1);
  if (from < 0 || to < 0 || from >= shown.length || to >= shown.length || from === to) return order;
  const next = shown.slice();
  next.splice(to, 0, next.splice(from, 1)[0]);
  const behind = new Map<string, string[]>();
  let last = '';
  order.forEach((k) => { if (seen.indexOf(k) !== -1) last = k; else behind.set(last, (behind.get(last) || []).concat(k)); });
  return (behind.get('') || []).concat(next.flatMap((k) => [k].concat(behind.get(k) || [])));
}

// ── whole looks ───────────────────────────────────────────────────
/** What a look can open with, and the buttons that go with it. The words for each are MapV2Strings.pageLook.looks. */
const LEADS: { id: string; then: string[]; buttons: string[] }[] = [
  { id: 'events', then: ['gallery', 'socials', 'posts', 'about', 'places'], buttons: ['directions', 'message', 'volunteer', 'website'] },
  { id: 'gallery', then: ['events', 'about', 'places', 'socials', 'posts'], buttons: ['message', 'website', 'volunteer'] },
  { id: 'socials', then: ['events', 'posts', 'gallery', 'about', 'places'], buttons: ['website', 'message', 'contact'] },
  { id: 'about', then: ['gallery', 'events', 'places', 'posts', 'socials'], buttons: ['message', 'volunteer', 'website'] },
  { id: 'places', then: ['events', 'gallery', 'about', 'posts', 'socials'], buttons: ['message', 'website', 'volunteer'] },
  { id: 'posts', then: ['events', 'gallery', 'about', 'places', 'socials'], buttons: ['message', 'website', 'volunteer'] },
];
/** What they have to make one of: photos and colours, best first; `seen`: the parts of the page with something in them; `can`: the buttons with something behind them. */
export interface Material { photos: string[]; studies: Record<string, Study>; colours: string[]; seen: string[]; can: string[]; coloured: boolean; most: number; logo: string }
export interface Look { id: string; draft: Draft }
/** Three at a time, `round` after round, each different in photo, colour and what comes first. */
function looks(d: Draft, m: Material, round: number, count = 3): Look[] {
  const leads = LEADS.filter((l) => m.seen.indexOf(l.id) !== -1 && d.order.indexOf(l.id) !== -1);
  if (!leads.length && !m.photos.length && !(m.coloured && m.colours.length)) return [];
  const bare = m.coloured && m.colours.length > 0 && !!m.logo;         // colour and logo alone can carry a page
  const different = Math.max(leads.length, m.photos.length, m.coloured ? m.colours.length : 0, 1) + (bare ? 1 : 0);
  const out: Look[] = [];
  for (let i = 0; i < Math.min(count, different); i++) {
    const n = round * count + i;
    const lead = leads.length ? leads[n % leads.length] : null;
    const photo = m.photos.length ? m.photos[(n + Math.floor(n / m.photos.length)) % m.photos.length] : '';
    const next: Draft = { ...d };
    if (photo && (d.covers.some((c) => c.url === photo) || d.covers.length < m.most)) Object.assign(next, { covers: coverFirst(d.covers, photo, m.studies[photo]), plain: false });
    if (m.coloured && m.colours.length) next.colour = m.colours[n % m.colours.length];
    if (lead) {
      next.order = uniq([lead.id].concat(lead.then, d.order)).filter((k) => d.order.indexOf(k) !== -1);
      next.off = d.off.filter((k) => k !== lead.id);
      next.first = uniq(lead.buttons.concat(d.first)).filter((b) => m.can.indexOf(b) !== -1).slice(0, FIRST_TWO);
      next.away = d.away.filter((k) => next.first.indexOf(k) === -1);
    }
    // a second look that opens with the same thing is told apart by what else is new about it
    const again = !lead || out.some((l) => l.id === lead.id);
    const plain = again && bare && !out.some((l) => l.id === 'plain');
    if (plain) next.plain = true;
    out.push({ id: plain ? 'plain' : again ? 'colour' : lead.id, draft: next });
  }
  return out;
}
const lookOf = (d: Draft) => [d.covers[0] && d.covers[0].url, d.plain, d.colour, d.order, d.off, d.first];
const wears = (d: Draft, look: Look) => same(lookOf(d), lookOf(look.draft));

/** Things worth fixing: [part, which]. Only what their own page shows. */
function hints(d: Draft, m: Material, cutOff: boolean): { part: Part; id: 'words' | 'cut' | 'photo' | 'dark' }[] {
  const out: { part: Part; id: 'words' | 'cut' | 'photo' | 'dark' }[] = [];
  if (!d.words.trim()) out.push({ part: 'words', id: 'words' });
  else if (cutOff) out.push({ part: 'words', id: 'cut' });
  if (!d.covers.length) out.push({ part: 'photo', id: 'photo' });
  const s = !d.plain && d.covers[0] ? m.studies[d.covers[0].url] : null;
  if (s && s.light < DARK && m.photos.some((p) => m.studies[p] && m.studies[p].light > LIGHT)) out.push({ part: 'photo', id: 'dark' });
  return out;
}

export const PageLookLib = {
  FIRST_TWO, OF_LOGO, mostPhotos, styled, ordersAll, arranged, asSetOut, study, begin, asPlaceLook, asItem, asDisplay, choices, toSave, groupOf, changed, putBack, toKeep, resume, likeThis, coverFirst, focusAt, framed, moveTo, looks, wears, hints, uniq, same,
};
window.PageLookLib = PageLookLib;
