// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — how an organisation looks: its own colours, and the part of its cover photo that stays in sight
//  ------------------------------------------------------------------
//  Chosen in the page editor (page-look.tsx; founder, 2026-12-29: "make it easy to look great"), kept on the organisation (migration
//  235, and cover_photo_urls), and drawn by the page, its cards, the pull-up and a shared link. The same few rules for all of them:
//
//    colour(c)   the names a style gets from one colour, all worked out here so it can always be read:
//                --own       the colour itself, behind their first button
//                --own-on    black or white, whichever reads better on it
//                --own-l, --own-d   the colour as ink on Connect's light and on its dark (--own-ink picks one, map-v2.css)
//                --own-deep  what lies under white words on a card
//    Tones       up to three colours that go together (migration 241; founder, 2027-01-02: "atmosphere, but even softer"). The first is the one
//                above. `accent`: small things, a chip, the circle of a link, play. `ground`: what the page leans to, strongest at the top and
//                almost gone further down (--air-* in map-v2.css says how much). Without them those parts are as Connect has them
//    wear(t)     all an element needs to wear them: its style, and data-brand, data-duo, data-air for what there is to wear
//    focus(f)    the spot that matters in a photo as style names; `[data-spot]` in map-v2.css keeps it in sight in a frame of any shape
//    ofPlace     what a place's own look (place_looks, migration 235) makes of it; `toneOf`: its colour, or its organisation's; `tonesOf`: all three
//    Ground      where a photo would be, for a page that shows its colour and logo instead
//
//  No colour is written here: Connect's own live in map-v2.css. Gold stays for days, Moments, the tick, the navigation and map pins.
//  Public surface: window.CCLook. Unit-tested in look.test.tsx.
// ════════════════════════════════════════════════════════════════════
import type { CSSProperties } from 'react';

const h = React.createElement;

export type Rgb = [number, number, number];
export interface Focus { x: number; y: number; r: number }
export interface Cover { url: string; caption?: string | null; focus?: Focus | null }

const BLACK: Rgb = [10, 9, 8];              // --ex-ink
const WHITE: Rgb = [255, 255, 255];         // --ex-white
// how light the lightest quiet ground of the light look is, and the darkest of the dark one (--ex-s2 in each): ink that reads there reads on the page too
const LIGHT_GROUND = 0.82;
const DARK_GROUND = 0.021;
const READS = 4.5;                          // WCAG AA for text
const DEEP = 8.5;                           // under small white words on a photo
// a page that leans to a colour is a little darker by day and a little lighter by night, so ink has to read on that
const LIGHT_AIR = 0.755;
const DARK_AIR = 0.031;
const LIGHT_PAGE = 0.9;                     // and the page where there is none of it
const SEEN = 3;                             // WCAG AA for the edge of a button
const LOST = 1.6;                           // less than this from the page, and a button needs that edge
const DIM = 0.05;                           // a ground darker than this would make the page grey by day

const HEX = /^#[0-9a-f]{6}$/i;
const rgbOf = (hex: string): Rgb => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
const hexOf = (c: Rgb) => '#' + c.map((v) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
function light(c: Rgb) {
  const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const between = (a: number, b: number) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb;
/** The colour itself where it already reads on that ground, else the nearest step towards `to` that does. */
function until(c: Rgb, to: Rgb, ground: number, least: number) {
  let t = 0;
  while (t < 1 && between(light(mix(c, to, t)), ground) < least) t += 0.05;
  return hexOf(mix(c, to, Math.min(1, t)));
}
/** A hair darker where neither black nor white words would read on it. */
function firm(hex: string) {
  const reads = (c: Rgb) => Math.max(between(light(c), light(BLACK)), between(light(c), light(WHITE)));
  const c = rgbOf(hex);
  let t = 0;
  while (t < 0.3 && reads(rgbOf(hexOf(mix(c, BLACK, t)))) < READS + 0.05) t += 0.01;
  return hexOf(mix(c, BLACK, t));
}
/** The line round a button: its own colour, or one that can be seen where the button would melt into the page. */
const edge = (hex: string, to: Rgb, ...pages: [air: number, bare: number]) => (pages.some((p) => between(light(rgbOf(hex)), p) < LOST) ? until(rgbOf(hex), to, pages[0], SEEN) : hex);
const readsBlack = (hex: string) => between(light(rgbOf(hex)), light(BLACK)) >= between(light(rgbOf(hex)), light(WHITE));

/** '' in one of them: as Connect has it. Without the first there are no others. */
export interface Tones { colour: string; accent: string; ground: string }
const PLAIN: Tones = { colour: '', accent: '', ground: '' };
const isHex = (v?: string | null): v is string => !!v && HEX.test(v);

type Names = CSSProperties & Record<`--${string}`, string>;
const made = new Map<string, Names>();
/** What a style gets from their colour, or from the colours they put together; undefined without one, so Connect's gold stays. */
function colour(of?: string | Tones | null): Names | undefined {
  const { colour: hex, accent, ground } = typeof of === 'object' && of ? of : { ...PLAIN, colour: typeof of === 'string' ? of : '' };
  if (!isHex(hex)) return undefined;
  const key = [hex, accent, ground].join();
  const was = made.get(key);
  if (was) return was;
  const air = isHex(ground);
  const own = air ? firm(hex) : hex;
  const c = rgbOf(own);
  const day = air ? LIGHT_AIR : LIGHT_GROUND;
  const night = air ? DARK_AIR : DARK_GROUND;
  const on = (x: string) => (readsBlack(x) ? 'var(--ex-ink)' : 'var(--ex-white)');
  const names: Names = {
    '--own': own, '--own-on': on(own),
    '--own-l': until(c, BLACK, day, READS), '--own-d': until(c, WHITE, night, READS), '--own-deep': until(c, BLACK, light(WHITE), DEEP),
  };
  if (isHex(accent)) {
    const second = firm(accent);
    Object.assign(names, { '--own-2': second, '--own-2-on': on(second), '--own-2-edge-l': edge(second, BLACK, day, LIGHT_PAGE), '--own-2-edge-d': edge(second, WHITE, night, light(BLACK)) });
  }
  if (isHex(ground)) {
    const g = rgbOf(ground);
    let t = 0;
    while (light(mix(g, WHITE, t)) < DIM) t += 0.05;
    Object.assign(names, { '--air-l': hexOf(mix(g, WHITE, t)), '--air-d': ground, '--own-edge-l': edge(own, BLACK, day, LIGHT_PAGE), '--own-edge-d': edge(own, WHITE, night, light(BLACK)) });
  }
  made.set(key, names);
  return names;
}
/** For the element that wears them: everything in it can then use the names above. */
const wear = (t: Tones) => (isHex(t.colour) ? { 'data-brand': '', 'data-duo': isHex(t.accent) ? '' : undefined, 'data-air': isHex(t.ground) ? '' : undefined, style: colour(t) } : {});

const isPart = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
/** The spot as style names, or undefined when nobody chose one: the photo is then cut in its middle, as always. */
function focus(f?: Focus | null): Names | undefined {
  return f && isPart(f.x, 0, 1) && isPart(f.y, 0, 1) && isPart(f.r, 0.1, 10) ? { '--fx': String(f.x), '--fy': String(f.y), '--fr': String(f.r) } : undefined;
}

/** A place's own look as the database keeps it. null in one of them: its organisation's. */
export interface PlaceLook { logo_url?: string | null; colour?: string | null; accent?: string | null; ground?: string | null; plain?: boolean; focus?: (Focus & { url: string }) | null; sections?: string[] | null; titles?: Record<string, string>; buttons?: string[] | null; rest?: string[] | null }
interface Styled { look?: PlaceLook | null; logo: string; pageColour: string; pageAccent: string; pageGround: string; pagePlain: boolean; coverFocus: Focus | null }
/** undefined: the database has no such looks yet, so the editor does not offer them. The spot belongs to one photo: another cover starts without. */
function ofPlace(look: PlaceLook | null | undefined, cover: string): Styled {
  const f = look && look.focus;
  return { look, logo: (look && look.logo_url) || '', pageColour: (look && look.colour) || '', pageAccent: (look && look.accent) || '', pageGround: (look && look.ground) || '', pagePlain: !!(look && look.plain), coverFocus: f && f.url === cover ? { x: f.x, y: f.y, r: f.r } : null };
}
export interface Toned { pageColour?: string; pageAccent?: string; pageGround?: string }
/** A place has its own colour, else that of whoever runs it; an event that of the place it is at, else of whoever runs it. */
const toneOf = (...from: (Toned | null | undefined)[]) => tonesOf(...from).colour;
/** All of them come from the same one: an accent of theirs beside a colour of somebody else's was never put together by anybody. */
function tonesOf(...from: (Toned | null | undefined)[]): Tones {
  const own = from.find((x) => x && x.pageColour);
  return own ? { colour: own.pageColour || '', accent: own.pageAccent || '', ground: own.pageGround || '' } : PLAIN;
}
/** The colours one event was given (listing_details, migration 241), in the shape of the others. */
const ofEvent = (d?: { colour: string; accent: string; ground: string } | null): Toned | null => (d ? { pageColour: d.colour, pageAccent: d.accent, pageGround: d.ground } : null);

/** Their colour and their logo, where a photo would be. */
function Ground({ colour: hex, logo, whole }: { colour?: string; logo?: string; whole?: boolean }) {
  return h('span', { 'data-mv2': 'own-ground', style: colour(hex) }, logo ? h('img', { src: logo, alt: '', decoding: 'async', 'data-whole': whole ? '' : undefined }) : null);
}

/** Black as Connect has it, for whoever puts colours together (palette-lib.tsx). */
const INK = hexOf(BLACK);

export const CCLook = { PLAIN, INK, isHex, colour, wear, firm, focus, ofPlace, ofEvent, toneOf, tonesOf, Ground, rgbOf, hexOf, light, between, mix, readsBlack };
window.CCLook = CCLook;
