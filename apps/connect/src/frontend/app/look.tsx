// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — how an organisation looks: its own colour, and the part of its cover photo that stays in sight
//  ------------------------------------------------------------------
//  Chosen in the page editor (page-look.tsx; founder, 2026-12-29: "make it easy to look great"), kept on the organisation (migration
//  235, and cover_photo_urls), and drawn by the page, its cards, the pull-up and a shared link. The same few rules for all of them:
//
//    colour(c)   the names a style gets from one colour, all worked out here so it can always be read:
//                --own       the colour itself, behind their first button
//                --own-on    black or white, whichever reads better on it
//                --own-l, --own-d   the colour as ink on Connect's light and on its dark (--own-ink picks one, map-v2.css)
//                --own-deep  what lies under white words on a card
//    focus(f)    the spot that matters in a photo as style names; `[data-spot]` in map-v2.css keeps it in sight in a frame of any shape
//    ofPlace     what a place's own look (place_looks, migration 235) makes of it, and `toneOf`: its colour, or its organisation's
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
const readsBlack = (hex: string) => between(light(rgbOf(hex)), light(BLACK)) >= between(light(rgbOf(hex)), light(WHITE));

type Names = CSSProperties & Record<`--${string}`, string>;
const made = new Map<string, Names>();
/** What a style gets from their colour; undefined without one, so Connect's gold stays. */
function colour(hex?: string | null): Names | undefined {
  if (!hex || !HEX.test(hex)) return undefined;
  const was = made.get(hex);
  if (was) return was;
  const c = rgbOf(hex);
  const names: Names = {
    '--own': hex, '--own-on': readsBlack(hex) ? 'var(--ex-ink)' : 'var(--ex-white)',
    '--own-l': until(c, BLACK, LIGHT_GROUND, READS), '--own-d': until(c, WHITE, DARK_GROUND, READS), '--own-deep': until(c, BLACK, light(WHITE), DEEP),
  };
  made.set(hex, names);
  return names;
}

const isPart = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
/** The spot as style names, or undefined when nobody chose one: the photo is then cut in its middle, as always. */
function focus(f?: Focus | null): Names | undefined {
  return f && isPart(f.x, 0, 1) && isPart(f.y, 0, 1) && isPart(f.r, 0.1, 10) ? { '--fx': String(f.x), '--fy': String(f.y), '--fr': String(f.r) } : undefined;
}

/** A place's own look as the database keeps it. null in one of them: its organisation's. */
export interface PlaceLook { logo_url?: string | null; colour?: string | null; plain?: boolean; focus?: (Focus & { url: string }) | null; sections?: string[] | null; titles?: Record<string, string>; buttons?: string[] | null; rest?: string[] | null }
interface Styled { look?: PlaceLook | null; logo: string; pageColour: string; pagePlain: boolean; coverFocus: Focus | null }
/** undefined: the database has no such looks yet, so the editor does not offer them. The spot belongs to one photo: another cover starts without. */
function ofPlace(look: PlaceLook | null | undefined, cover: string): Styled {
  const f = look && look.focus;
  return { look, logo: (look && look.logo_url) || '', pageColour: (look && look.colour) || '', pagePlain: !!(look && look.plain), coverFocus: f && f.url === cover ? { x: f.x, y: f.y, r: f.r } : null };
}
interface Toned { pageColour?: string }
/** A place has its own colour, else that of whoever runs it; an event that of the place it is at, else of whoever runs it. */
const toneOf = (...from: (Toned | null | undefined)[]) => (from.find((x) => x && x.pageColour) || {}).pageColour || '';

/** Their colour and their logo, where a photo would be. */
function Ground({ colour: hex, logo, whole }: { colour?: string; logo?: string; whole?: boolean }) {
  return h('span', { 'data-mv2': 'own-ground', style: colour(hex) }, logo ? h('img', { src: logo, alt: '', decoding: 'async', 'data-whole': whole ? '' : undefined }) : null);
}

export const CCLook = { colour, focus, ofPlace, toneOf, Ground, rgbOf, hexOf, light, between, mix, readsBlack };
window.CCLook = CCLook;
