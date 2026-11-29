import { expect, type Page, type Route } from "@playwright/test";

// ════════════════════════════════════════════════════════════════════
//  A representative, synthetic base map for the QA journey (PR 411 advisory, check B).
//
//  mockMapNetwork answers every MapTiler request with an EMPTY style, so the map is one flat colour and the logo image
//  is broken: a screenshot cannot show whether pins, panels and the Explore snapshot read well over a real map. This
//  serves, on the SAME URLs the app requests in production (style.json, the glyph files, the logo), a deterministic
//  street grid: blocks, parks, a river, main and minor roads, and road and place labels. Nothing leaves the machine:
//  no tile requests, no key, no real data. The app's own code path is unchanged (the map still loads its style URL).
//
//  Substitutes, stated plainly:
//    - the geometry is a synthetic grid, not OpenStreetMap data, and the colours only approximate a streets style;
//    - the label glyphs are drawn by the test browser's own sans-serif font into a coarse distance field (not a
//      MapTiler font file), so letter shapes are close, not identical;
//    - the logo is a plain grey plate reading "logo fixture", never MapTiler's mark; the credit reads "Synthetic map
//      fixture". The real logo and credit are checked by map-attribution.spec.ts.
// ════════════════════════════════════════════════════════════════════

export const FIXTURE_CREDIT = "Synthetic map fixture (not map data)";
const FONT = "Fixture Sans";
/** The fixture town (support/map-v2.ts E2E_TOWN): the grid is centred on it. */
const TOWN = { lng: 28.2293, lat: -25.7479 };

// ── geometry ──────────────────────────────────────────────────────────
type Feature = { type: "Feature"; properties: Record<string, string | number>; geometry: { type: string; coordinates: unknown } };
const fc = (features: Feature[]) => ({ type: "FeatureCollection", features });
const round = (n: number) => Math.round(n * 1e5) / 1e5;
const line = (pts: [number, number][], properties: Feature["properties"] = {}): Feature => ({
  type: "Feature", properties, geometry: { type: "LineString", coordinates: pts.map(([x, y]) => [round(x), round(y)]) },
});
const box = (w: number, s: number, e: number, n: number, properties: Feature["properties"] = {}): Feature => ({
  type: "Feature", properties,
  geometry: { type: "Polygon", coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]].map(([x, y]) => [round(x), round(y)])] },
});

/** A deterministic street grid around the fixture town: about 0.4° wide, enough for a 1280 px window at zoom 12.5. */
function geometry() {
  const MAIN = 0.02, MINOR = 0.005, HALF_W = 0.2, HALF_H = 0.15, GAP = 0.0012;
  const w = TOWN.lng - HALF_W, e = TOWN.lng + HALF_W, s = TOWN.lat - HALF_H, n = TOWN.lat + HALF_H;
  const cols = Math.round((2 * HALF_W) / MAIN), rows = Math.round((2 * HALF_H) / MAIN);
  const main: Feature[] = [], minor: Feature[] = [], blocks: Feature[] = [], parks: Feature[] = [], places: Feature[] = [];
  for (let i = 0; i <= cols; i++) {
    const x = w + i * MAIN;
    main.push(line([[x, s], [x, n]], { name: `Fixture Avenue ${i + 1}` }));
  }
  for (let j = 0; j <= rows; j++) {
    const y = s + j * MAIN;
    main.push(line([[w, y], [e, y]], { name: `Synthetic Street ${j + 1}` }));
  }
  for (let x = w + MINOR; x < e; x += MINOR) if (Math.abs(((x - w) / MAIN) % 1) > 0.01 && Math.abs(((x - w) / MAIN) % 1) < 0.99) minor.push(line([[x, s], [x, n]]));
  for (let y = s + MINOR; y < n; y += MINOR) if (Math.abs(((y - s) / MAIN) % 1) > 0.01 && Math.abs(((y - s) / MAIN) % 1) < 0.99) minor.push(line([[w, y], [e, y]]));
  let park = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const bw = w + i * MAIN + GAP, bs = s + j * MAIN + GAP, be = bw + MAIN - 2 * GAP, bn = bs + MAIN - 2 * GAP;
      // every seventh block is a park, the rest built-up blocks in two shades
      if ((i * 3 + j * 5) % 7 === 0) {
        park++;
        parks.push(box(bw, bs, be, bn, { name: `Fixture Park ${park}` }));
        places.push({ type: "Feature", properties: { name: `Fixture Park ${park}`, kind: "park" }, geometry: { type: "Point", coordinates: [round((bw + be) / 2), round((bs + bn) / 2)] } });
      } else {
        blocks.push(box(bw, bs, be, bn, { shade: (i + j) % 2 }));
      }
      if (i % 4 === 1 && j % 4 === 2) {
        places.push({ type: "Feature", properties: { name: `Fixture Heights ${i}-${j}`, kind: "suburb" }, geometry: { type: "Point", coordinates: [round(w + i * MAIN + MAIN / 2), round(s + j * MAIN + MAIN * 0.3)] } });
      }
    }
  }
  // a river that wanders across the grid (a sine, so it never depends on randomness)
  const river: [number, number][] = [];
  for (let k = 0; k <= 80; k++) {
    const x = w + (k / 80) * (e - w);
    river.push([x, TOWN.lat + 0.035 + 0.012 * Math.sin(k / 6)]);
  }
  return { main, minor, blocks, parks, places, river: [line(river, { name: "Fixture River" })] };
}

/** A MapLibre style in the shape of a streets style, every source inline GeoJSON. */
export function syntheticStyle() {
  const g = geometry();
  const src = (features: Feature[]) => ({ type: "geojson", data: fc(features), attribution: FIXTURE_CREDIT });
  return {
    version: 8,
    name: "Citizens e2e synthetic streets",
    glyphs: "https://api.maptiler.com/fonts/{fontstack}/{range}.pbf?key=e2e-test-key",
    sources: {
      "fx-blocks": src(g.blocks), "fx-parks": src(g.parks), "fx-river": src(g.river),
      "fx-minor": src(g.minor), "fx-main": src(g.main), "fx-places": src(g.places),
    },
    layers: [
      { id: "fx-background", type: "background", paint: { "background-color": "#f2efe9" } },
      { id: "fx-blocks", type: "fill", source: "fx-blocks", paint: { "fill-color": ["match", ["get", "shade"], 0, "#e6e1d8", "#ebe6dd"] } },
      { id: "fx-parks", type: "fill", source: "fx-parks", paint: { "fill-color": "#cfe6c2" } },
      { id: "fx-river", type: "line", source: "fx-river", paint: { "line-color": "#a9cfe9", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 3, 15, 14] } },
      { id: "fx-minor", type: "line", source: "fx-minor", minzoom: 11.5, paint: { "line-color": "#ffffff", "line-width": ["interpolate", ["linear"], ["zoom"], 12, 0.8, 16, 4] } },
      { id: "fx-main-casing", type: "line", source: "fx-main", paint: { "line-color": "#d8d0c2", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2.5, 16, 12] } },
      { id: "fx-main", type: "line", source: "fx-main", paint: { "line-color": "#fffdf7", "line-width": ["interpolate", ["linear"], ["zoom"], 10, 1.5, 16, 9] } },
      {
        id: "fx-road-label", type: "symbol", source: "fx-main", minzoom: 11,
        layout: { "symbol-placement": "line", "text-field": ["get", "name"], "text-font": [FONT], "text-size": 11, "symbol-spacing": 320 },
        paint: { "text-color": "#6b645b", "text-halo-color": "#fffdf7", "text-halo-width": 1.2 },
      },
      {
        id: "fx-place-label", type: "symbol", source: "fx-places",
        layout: { "text-field": ["get", "name"], "text-font": [FONT], "text-size": ["match", ["get", "kind"], "suburb", 13, 11], "text-max-width": 8 },
        paint: { "text-color": ["match", ["get", "kind"], "park", "#4f7a43", "#4a443d"], "text-halo-color": "#f2efe9", "text-halo-width": 1.4 },
      },
    ],
  };
}

// ── glyphs ────────────────────────────────────────────────────────────
type Glyph = { id: number; width: number; height: number; left: number; top: number; advance: number; bitmap: number[] };

/**
 * Glyphs for the printable ASCII range, drawn by the browser's own sans-serif at MapLibre's 24 px glyph size with its
 * 3 px buffer, as a coarse signed distance field (inside 223-255, falling 32 a pixel outside), so the fill and the halo
 * both draw. Run on a blank page before the app loads; the result is the same for both profiles, so it is kept.
 */
let glyphCache: Promise<Glyph[]> | null = null;
function drawGlyphs(page: Page): Promise<Glyph[]> {
  if (glyphCache) return glyphCache;
  const drawn = page.evaluate(() => {
    const SIZE = 24, BUF = 3, R = 6;
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const ctx = c.getContext("2d", { willReadFrequently: true })!;
    ctx.font = `${SIZE}px sans-serif`;
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = "#fff";
    const out: { id: number; width: number; height: number; left: number; top: number; advance: number; bitmap: number[] }[] = [];
    for (let id = 32; id <= 126; id++) {
      const ch = String.fromCharCode(id);
      const m = ctx.measureText(ch);
      const advance = Math.round(m.width);
      const left = Math.floor(-m.actualBoundingBoxLeft);
      const asc = Math.ceil(m.actualBoundingBoxAscent);
      const width = Math.max(0, Math.ceil(m.actualBoundingBoxRight) - left);
      const height = Math.max(0, asc + Math.ceil(m.actualBoundingBoxDescent));
      if (!width || !height) { out.push({ id, width: 0, height: 0, left: 0, top: 0, advance, bitmap: [] }); continue; }
      const W = width + 2 * BUF, H = height + 2 * BUF;
      ctx.clearRect(0, 0, 64, 64);
      ctx.fillText(ch, BUF - left, BUF + asc);
      const a = ctx.getImageData(0, 0, W, H).data;
      const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && a[(y * W + x) * 4 + 3] >= 128;
      const bitmap: number[] = new Array(W * H);
      for (let y = 0; y < H; y++) {
        for (let x = 0; x < W; x++) {
          if (inside(x, y)) { bitmap[y * W + x] = 191 + (a[(y * W + x) * 4 + 3] >> 2); continue; }
          let d = R;
          for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (inside(x + dx, y + dy)) d = Math.min(d, Math.hypot(dx, dy));
          bitmap[y * W + x] = Math.max(0, Math.round(191 - 32 * d));
        }
      }
      // MapLibre's own locally drawn glyphs use the same 27 px baseline adjustment (glyph_manager, TinySDF path)
      out.push({ id, width, height, left, top: asc - 27, advance, bitmap });
    }
    return out;
  });
  // a failed draw is not kept: the next test draws again
  glyphCache = drawn.catch((e) => {
    glyphCache = null;
    throw e;
  });
  return glyphCache;
}

/** The glyph range file MapLibre asks for (glyphs.proto: glyphs > stacks > glyphs), written by hand: no protobuf library. */
function glyphPbf(name: string, range: string, glyphs: Glyph[]): Buffer {
  const varint = (o: number[], v: number) => { while (v > 127) { o.push((v & 127) | 128); v >>>= 7; } o.push(v); };
  const zigzag = (v: number) => (v << 1) ^ (v >> 31);
  const uint = (o: number[], tag: number, v: number) => { varint(o, tag << 3); varint(o, v); };
  const bytes = (o: number[], tag: number, b: ArrayLike<number>) => { varint(o, (tag << 3) | 2); varint(o, b.length); for (let i = 0; i < b.length; i++) o.push(b[i]); };
  const stack: number[] = [];
  bytes(stack, 1, Buffer.from(name));
  bytes(stack, 2, Buffer.from(range));
  for (const g of glyphs) {
    const m: number[] = [];
    uint(m, 1, g.id);
    if (g.bitmap.length) bytes(m, 2, g.bitmap);
    uint(m, 3, g.width);
    uint(m, 4, g.height);
    uint(m, 5, zigzag(g.left));
    uint(m, 6, zigzag(g.top));
    uint(m, 7, g.advance);
    bytes(stack, 3, m);
  }
  const out: number[] = [];
  bytes(out, 1, stack);
  return Buffer.from(out);
}

// ── the network ───────────────────────────────────────────────────────
const LOGO_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="67" height="20" viewBox="0 0 67 20"><rect width="67" height="20" rx="4" fill="#8a8a8a"/><text x="33.5" y="13.5" text-anchor="middle" font-size="9" font-family="Arial" fill="#fff">logo fixture</text></svg>';

/**
 * Serve the synthetic map. Call AFTER mockMapNetwork (a route added later is asked first) and before openMap: the page
 * must still be blank, as the glyphs are drawn on it.
 */
export async function mockMapFixture(page: Page) {
  const glyphs = await drawGlyphs(page);
  const style = JSON.stringify(syntheticStyle());
  await page.route("**/api.maptiler.com/maps/**", (route: Route) => route.fulfill({ contentType: "application/json", body: style }));
  await page.route("**/api.maptiler.com/fonts/**", (route: Route) => {
    const parts = new URL(route.request().url()).pathname.split("/");
    const range = (parts.pop() ?? "").replace(/\.pbf$/, "");
    const name = decodeURIComponent(parts.pop() ?? FONT);
    return route.fulfill({ contentType: "application/x-protobuf", body: glyphPbf(name, range, range === "0-255" ? glyphs : []) });
  });
  await page.route("**/api.maptiler.com/resources/logo.svg", (route: Route) => route.fulfill({ contentType: "image/svg+xml", body: LOGO_SVG }));
}

// ── checks ────────────────────────────────────────────────────────────
/** How much a picture varies: colour buckets (16 levels a channel) and the spread of its brightness. */
type Detail = { buckets: number; lumaSd: number };
function detailOf(rgba: number[]): Detail {
  const keys = new Set<number>();
  let sum = 0, sq = 0;
  const n = Math.max(1, rgba.length / 4);
  for (let i = 0; i < rgba.length; i += 4) {
    keys.add(((rgba[i] >> 4) << 8) | ((rgba[i + 1] >> 4) << 4) | (rgba[i + 2] >> 4));
    const l = 0.2126 * rgba[i] + 0.7152 * rgba[i + 1] + 0.0722 * rgba[i + 2];
    sum += l;
    sq += l * l;
  }
  return { buckets: keys.size, lumaSd: Math.round(Math.sqrt(Math.max(0, sq / n - (sum / n) ** 2)) * 10) / 10 };
}

/**
 * The map is ready and shows detail: style and sources loaded, labels placed (so the glyphs arrived), the canvas not one
 * flat colour, the fixture credit in the attribution, and the logo image actually loaded. Returns what it measured.
 */
export async function expectMapDetail(page: Page) {
  await page.waitForFunction(
    () => {
      const m = (window as unknown as { __ccMap?: { loaded(): boolean; isStyleLoaded(): boolean | void; isMoving(): boolean } }).__ccMap;
      return !!m && m.loaded() && !!m.isStyleLoaded() && !m.isMoving();
    },
    undefined,
    { timeout: 15_000 },
  );
  const rendered = () => page.evaluate(() => {
    const m = (window as unknown as { __ccMap: { queryRenderedFeatures(o: object): { layer: { id: string } }[] } }).__ccMap;
    const count = (ids: string[]) => m.queryRenderedFeatures({ layers: ids }).length;
    return { labels: count(["fx-road-label", "fx-place-label"]), roads: count(["fx-main", "fx-minor"]), areas: count(["fx-blocks", "fx-parks"]) };
  });
  await expect.poll(async () => (await rendered()).labels, { message: "no fixture label was placed (glyphs missing?)", timeout: 10_000 }).toBeGreaterThan(0);
  const features = await rendered();
  expect(features.roads, "fixture roads drawn").toBeGreaterThan(0);
  expect(features.areas, "fixture blocks drawn").toBeGreaterThan(0);

  const canvas = detailOf(await page.evaluate(() => new Promise<number[]>((resolve) => {
    const m = (window as unknown as { __ccMap: { once(e: string, f: () => void): void; triggerRepaint(): void; getCanvas(): HTMLCanvasElement } }).__ccMap;
    // read inside MapLibre's own render, while its picture is still in the buffer (as MapSnapshot does)
    m.once("render", () => {
      const src = m.getCanvas();
      const c = document.createElement("canvas");
      c.width = 96;
      c.height = Math.max(1, Math.round((96 * src.height) / src.width));
      const x = c.getContext("2d")!;
      x.drawImage(src, 0, 0, c.width, c.height);
      resolve(Array.from(x.getImageData(0, 0, c.width, c.height).data));
    });
    m.triggerRepaint();
  })));
  expect(canvas.buckets, "the map canvas is not one flat colour").toBeGreaterThanOrEqual(4);

  const attribution = await page.locator(".maplibregl-ctrl-attrib").first().textContent();
  expect(attribution ?? "", "the fixture credit reaches the attribution control").toContain(FIXTURE_CREDIT);
  const logo = page.locator("[data-cc-maptiler-logo] img").first();
  await expect.poll(() => logo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), { message: "the logo fixture image loaded" }).toBe(true);
  return { source: "synthetic-fixture", features, canvas, logoLoaded: true };
}

/** Explore is open: the map behind it is the stretched snapshot (not the live canvas), and the snapshot carries detail. */
export async function expectSnapshotDetail(page: Page) {
  const snap = page.locator("[data-mv2='map-snap']");
  await expect(snap).toHaveCount(1, { timeout: 10_000 });
  await expect(snap).toHaveAttribute("src", /^data:image\/jpeg/);
  const detail = detailOf(await snap.evaluate(async (img: HTMLImageElement) => {
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    return Array.from(x.getImageData(0, 0, c.width, c.height).data);
  }));
  expect(detail.buckets, "the Explore snapshot shows map detail, not one flat colour").toBeGreaterThanOrEqual(3);
  const liveHidden = await page.locator(".maplibregl-canvas").first().evaluate((el) => getComputedStyle(el).visibility === "hidden");
  expect(liveHidden, "the live map stops showing under the snapshot").toBe(true);
  const veil = await page.locator("[data-mv2='xs-veil']").first().evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(veil, "the Explore veil fades over the snapshot").toContain("linear-gradient");
  return { snapshot: detail, liveCanvasHidden: liveHidden, veilGradient: true };
}
