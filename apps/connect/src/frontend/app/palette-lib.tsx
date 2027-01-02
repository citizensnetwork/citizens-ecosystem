// ════════════════════════════════════════════════════════════════════
//  Citizens Connect — the rules of picking colours that go together, with no React and no words (palette.tsx draws them)
//  ------------------------------------------------------------------
//    study     what a picture is made of: its strongest colours, a quiet one, whether black has a part in it, how light it is, and where the eye goes
//    sets      whole sets to start from (founder, 2027-01-01: "auto-picked from logos"): only ever colours that are in their own pictures
//    table     every colour there is to choose from without a picture, worked out from the circle of colours
//    typed     what somebody typed as a colour: with or without #, short or long
//    put       one of the three changed, the others kept
//
//  Public surface: window.PaletteLib. Unit-tested in palette.test.ts.
// ════════════════════════════════════════════════════════════════════
import type { Rgb, Tones } from './look';

const C = window.CCLook;
const OF_ONE = 3;                // colours offered from one picture
const GREY = 0.2;                // less colour than this is a grey
const QUIET = 0.12;              // a quiet colour has to be this much of a photo to say something about it
const INKED = 0.03;              // and black this much of a logo

// ── a picture ─────────────────────────────────────────────────────
export interface Study { ratio: number; colours: string[]; light: number; at: { x: number; y: number }; quiet: string; black: boolean }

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
const ofHue = (h: number, s: number, l: number) => {
  const part = (n: number) => { const k = (n + h / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
  return C.hexOf([part(0), part(8), part(4)]);
};
const apart = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
const within = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/**
 * `px`: the picture drawn small, four numbers a dot (canvas), w across and h down; `ratio`: its true width by its height. A colour is the one it has most
 * of, never an average: their red is their red. `logo`: taken as they are; a photo's dark ones are lifted, because a colour out of a shadow looks like
 * mud on a button.
 */
function study(px: ArrayLike<number>, w: number, h: number, ratio: number, logo?: boolean): Study {
  const bins = new Map<number, { n: number; h: number; by: Map<string, { n: number; c: Rgb }> }>();
  const light: number[] = [];
  const strong: number[] = [];
  const quiet = { n: 0, c: [0, 0, 0] as Rgb };
  let sum = 0;
  let black = 0;
  let drawn = 0;
  for (let i = 0; i < w * h; i++) {
    const c: Rgb = [px[i * 4], px[i * 4 + 1], px[i * 4 + 2]];
    const seen = px[i * 4 + 3];
    const at = hueOf(c);
    light[i] = (c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11) / 255;
    strong[i] = seen > 99 ? at.s * (1 - Math.abs(2 * at.l - 1)) : 0;
    sum += light[i];
    if (seen < 121) continue;
    drawn += 1;
    if (at.l < 0.16 && Math.max(...c) - Math.min(...c) < 24) black += 1;
    if (at.s > 0.05 && at.s < 0.32 && at.l > 0.22 && at.l < 0.62) { quiet.n += 1; c.forEach((v, j) => { quiet.c[j] += v; }); }
    if (at.s < 0.32 || at.l < 0.13 || at.l > 0.86) continue;
    const key = Math.round(at.h / 20) % 18;
    const bin = bins.get(key) || { n: 0, h: 0, by: new Map() };
    const weight = at.s * (1 - Math.abs(at.l - 0.48));
    bin.n += weight;
    bin.h += at.h * weight;
    const near = c.map((v) => v >> 4).join();
    const one = bin.by.get(near) || { n: 0, c: [0, 0, 0] as Rgb };
    one.n += weight;
    c.forEach((v, j) => { one.c[j] += v * weight; });
    bin.by.set(near, one);
    bins.set(key, bin);
  }
  const found: { h: number; c: Rgb }[] = [];
  Array.from(bins.values()).sort((a, b) => b.n - a.n).forEach((b) => {
    const hue = b.h / b.n;
    if (b.n < w * h * 0.006 || found.length > OF_ONE || found.some((x) => apart(x.h, hue) < 24)) return;
    const most = Array.from(b.by.values()).sort((x, y) => y.n - x.n)[0];
    found.push({ h: hue, c: most.c.map((v) => v / most.n) as Rgb });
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
  return { ratio, colours, light: sum / (w * h), at, quiet: quiet.n > w * h * QUIET ? C.hexOf(quiet.c.map((v) => v / quiet.n) as Rgb) : '', black: black > drawn * INKED };
}

// ── what goes together ────────────────────────────────────────────
type Seen = Pick<Study, 'colours' | 'quiet' | 'black'>;
export interface Set extends Tones { id: 'one' | 'swap' | 'both' | 'other' }
const BLACK = C.rgbOf(C.INK);
const WHITE: Rgb = [255, 255, 255];
const isGrey = (hex: string) => hueOf(C.rgbOf(hex)).s < GREY;
/** Behind a page a grey stays a grey: black there would only make it dirty. */
const behind = (hex: string) => (isGrey(hex) ? C.hexOf(C.mix(BLACK, WHITE, 0.53)) : hex);
const differs = (a: string, b: string) => isGrey(a) !== isGrey(b) || (!isGrey(a) && apart(hueOf(C.rgbOf(a)).h, hueOf(C.rgbOf(b)).h) > 24);

/**
 * `one`: the picture that says most about them, a logo or a poster; `two`: another. At most three sets, and none when there is no colour in either.
 * 'one' is the first picture's own, 'swap' the same the other way round, 'both' takes something from the second, 'other' is the second's alone.
 */
function sets(one?: Seen | null, two?: Seen | null): Set[] {
  const a: Seen = one || { colours: [], quiet: '', black: false };
  const b: Seen = two || { colours: [], quiet: '', black: false };
  const own = a.colours.length > 0 || a.black;
  const main = a.colours[0] || (a.black ? C.INK : b.colours[0]);
  if (!main) return [];
  const from = own ? a : b;
  const second = from.colours[1] || (from.black && main !== C.INK ? C.INK : C.hexOf(C.mix(C.rgbOf(main), isGrey(main) ? WHITE : BLACK, 0.55)));
  const list: Set[] = [{ id: own ? 'one' : 'other', colour: main, accent: second, ground: behind(main) }, { id: 'swap', colour: second, accent: main, ground: behind(second) }];
  const third = own ? b.colours.find((c) => differs(c, main) && differs(c, second)) || b.quiet : '';
  return third ? list.concat({ id: 'both', colour: main, accent: third, ground: third }) : list;
}
const TINTS = [0.9, 0.78, 0.64, 0.5, 0.38, 0.27, 0.16];           // light to dark, a row each
const HUES = [0, 18, 36, 50, 85, 145, 172, 200, 225, 262, 318];   // round the circle, closer where the eye tells more apart
const table = (): string[] => TINTS.flatMap((l) => HUES.map((h) => ofHue(h, l > 0.8 ? 0.8 : 0.74, l)).concat(ofHue(40, 0.05, l)));
/** '' while it is not one yet. */
function typed(v: string): string {
  const t = v.trim().replace(/^#/, '').toLowerCase();
  const long = /^[0-9a-f]{3}$/.test(t) ? t.replace(/./g, '$&$&') : t;
  return /^[0-9a-f]{6}$/.test(long) ? '#' + long : '';
}
export type Which = keyof Tones;
/** What stands is changed in one place. Somebody who only follows starts from what they follow. */
const put = (own: Tones, follows: Tones, which: Which, hex: string): Tones => ({ ...(own.colour ? own : follows.colour ? follows : C.PLAIN), [which]: hex });

export const PaletteLib = { OF_ONE, study, sets, table, typed, put };
window.PaletteLib = PaletteLib;
