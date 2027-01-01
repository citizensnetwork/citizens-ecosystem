/**
 * The icons of places: black and white in the pin's circle, "centered properly" (founder, 2026-12-31), still until the pin is chosen, then
 * moving on the tap and every 6 s (2027-01-01). Measured on what is drawn, still and moving, not on numbers in the files.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { FIXED_NOW, mockMapNetwork, openMap, smallSeed, type MapSeed } from "./support/map-v2";

type Hook = { jumpTo(o: object, d: object): void; isMoving(): boolean; loaded(): boolean };
const jump = (page: Page, lng: number, lat: number, zoom: number) =>
  page.evaluate(([lo, la, z]) => (window as unknown as { __ccMap: Hook }).__ccMap.jumpTo({ center: [lo, la], zoom: z }, { originalEvent: {} }), [lng, lat, zoom]);
const idle = (page: Page) => page.waitForFunction(() => { const m = (window as unknown as { __ccMap: Hook }).__ccMap; return !m.isMoving() && m.loaded(); });

const DIR = join(__dirname, "../src/frontend/assets/place-icons");
const FILES = readdirSync(DIR).filter((f) => f.endsWith(".svg"));
const CIRCLE = 34; // MapV2Pins.PLACE_PIN
const ICON = 24; // MapV2Pins.PLACE_ICON_PX
const seedOf = () => smallSeed(FIXED_NOW) as MapSeed & { places: { id: string; longitude: number; latitude: number; category: string }[] };

/** Where the ink of one icon is at each moment, in the pin's pixels from the middle of its circle. */
async function ink(page: Page, svg: string, moments: number[]) {
  await page.setContent(`<body style="margin:0;background:#fff"><div id="at" style="width:480px;height:480px;padding:120px;color:#000">${svg.replace("<svg ", '<svg width="480" height="480" style="overflow:visible;display:block" ')}</div></body>`);
  const out: { left: number; right: number; top: number; bottom: number; reach: number; dark: number }[] = [];
  for (const t of moments) {
    await page.evaluate((at) => {
      const el = document.querySelector("svg")!;
      el.pauseAnimations();
      if (at === 0) return;
      el.setCurrentTime(0);
      el.querySelectorAll("animate, animateTransform").forEach((a) => (a as SVGAnimationElement).beginElement());
      el.setCurrentTime(at);
    }, t);
    const shot = (await page.locator("#at").screenshot()).toString("base64");
    out.push(await page.evaluate(async ([png, px]) => {
      const img = new Image();
      img.src = "data:image/png;base64," + png;
      await img.decode();
      const c = Object.assign(document.createElement("canvas"), { width: img.width, height: img.height });
      const g = c.getContext("2d")!;
      g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data;
      const mid = c.width / 2;
      const k = (px as number) / (c.width * (480 / 720));
      const o = { left: 0, right: 0, top: 0, bottom: 0, reach: 0, dark: 0 };
      for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
        if (d[(y * c.width + x) * 4] > 128) continue;
        const [dx, dy] = [(x + 0.5 - mid) * k, (y + 0.5 - mid) * k];
        o.left = Math.max(o.left, -dx); o.right = Math.max(o.right, dx); o.top = Math.max(o.top, -dy); o.bottom = Math.max(o.bottom, dy);
        o.reach = Math.max(o.reach, Math.hypot(dx, dy)); o.dark++;
      }
      return o;
    }, [shot, ICON] as const));
  }
  return out;
}

test.describe("an icon in its circle", () => {
  test.use({ viewport: { width: 760, height: 760 } });

  for (const file of FILES) {
    test(`${file}: in the middle, clear of the ring while it moves, and it ends as it began`, async ({ page }) => {
      const svg = readFileSync(join(DIR, file), "utf8");
      const lasts = Math.max(...[...svg.matchAll(/dur="([\d.]+)s"/g)].map((m) => Number(m[1])));
      expect(lasts).toBeLessThanOrEqual(5); // with a pause after it, every one of them keeps the 6 s
      const [still, ...moving] = await ink(page, svg, [0, ...Array.from({ length: 24 }, (_, i) => ((i + 1) / 24) * lasts - 0.001)]);
      expect(still.dark).toBeGreaterThan(0);
      expect(Math.abs(still.left - still.right)).toBeLessThan(1.25);
      expect(Math.abs(still.top - still.bottom)).toBeLessThan(2);
      const inside = CIRCLE / 2 - 1.25 - 0.75; // the inner edge of the line
      expect(still.reach).toBeLessThan(inside - 2);
      // the cup and the heart's drops pass through the ring, which cuts them off at its own line; every other icon stays clear of it
      const passes = svg.includes("clip-path=");
      for (const m of moving) expect(m.reach).toBeLessThan(passes ? CIRCLE / 2 : inside);
      expect(moving.some((m) => m.dark < still.dark * 0.02)).toBe(file === "hospitality-cafes.svg"); // only the cup is gone for a moment
      expect(moving.some((m) => Math.abs(m.dark - still.dark) > still.dark * 0.003 || Math.abs(m.top - still.top) > 0.2 || Math.abs(m.left - still.left) > 0.2)).toBe(true);
      const end = moving.at(-1)!;
      for (const side of ["left", "right", "top", "bottom"] as const) expect(Math.abs(end[side] - still[side])).toBeLessThan(0.2);
    });
  }
});

test.describe("on the map", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** Counts every start of every place's icon, by listing. */
  const watch = (page: Page) => page.addInitScript(() => {
    const w = window as unknown as { __moves: Record<string, number[]> };
    w.__moves = {};
    const start = SVGAnimationElement.prototype.beginElement;
    SVGAnimationElement.prototype.beginElement = function () {
      const id = this.closest("[data-cc-id]")?.getAttribute("data-cc-id") ?? "";
      const all = (w.__moves[id] ??= []);
      const now = performance.now();
      if (!all.length || now - all[all.length - 1] > 100) all.push(now);
      return start.call(this);
    };
  });
  const moves = (page: Page) => page.evaluate(() => (window as unknown as { __moves: Record<string, number[]> }).__moves);

  test("a place's icon sits on its circle's centre in the pin's colour, is still until it is tapped, then moves at once and every 6 s in the category's", async ({ page }) => {
    test.setTimeout(90_000);
    await watch(page);
    const seed = seedOf();
    const [place, ...others] = seed.places;
    others.slice(0, 1).forEach((o) => Object.assign(o, { longitude: place.longitude + 0.0012, latitude: place.latitude }));
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    await jump(page, place.longitude, place.latitude, 15.5);
    await idle(page);
    const pin = page.locator(`.maplibregl-marker[data-cc-id="${place.id}"]`);
    const icon = pin.locator("[data-mv2='place-icon']");
    await expect(icon).toBeVisible();
    const mid = async (sel: string) => pin.locator(sel).evaluate((e) => { const r = e.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; });
    // the box the icon is drawn in, and the circle
    const [c, box] = [await mid("[data-mv2='shape']"), await icon.evaluate((e) => {
      const s = e as SVGSVGElement;
      const m = (s.parentElement as unknown as SVGSVGElement).getScreenCTM()!;
      const at = (n: SVGAnimatedLength, l: SVGAnimatedLength) => n.baseVal.value + l.baseVal.value / 2;
      const p = new DOMPoint(at(s.x, s.width), at(s.y, s.height)).matrixTransform(m);
      return [p.x, p.y];
    })];
    expect(Math.abs(c[0] - box[0])).toBeLessThan(0.3);
    expect(Math.abs(c[1] - box[1])).toBeLessThan(0.3);
    const colour = () => icon.evaluate((e) => getComputedStyle(e).color);
    const rest = await colour();

    await page.waitForTimeout(10_500); // longer than any of them used to wait
    expect(await moves(page)).toEqual({});

    await pin.focus();
    const tapped = await page.evaluate(() => performance.now());
    await page.keyboard.press("Enter");
    await expect(pin.locator(".mv2-pin")).toHaveClass(/is-selected/);
    await expect.poll(async () => (await moves(page))[place.id]?.length ?? 0, { timeout: 25_000 }).toBeGreaterThan(2);
    const at = (await moves(page))[place.id];
    expect(at[0] - tapped).toBeLessThan(1_000);
    for (const gap of at.slice(1).map((t, i) => t - at[i])) {
      expect(gap).toBeGreaterThan(5_900);
      expect(gap).toBeLessThan(7_500); // a busy test machine is late
    }
    expect(Object.keys(await moves(page))).toEqual([place.id]); // nobody else
    await expect.poll(colour).not.toBe(rest === "rgb(36, 38, 36)" ? rest : "");
    expect(await pin.locator("[data-mv2='shape']").evaluate((e) => getComputedStyle(e).fill)).not.toBe("rgb(247, 246, 241)");
  });

  test("someone who asked for less motion sees them still, tapped or not", async ({ page }) => {
    await watch(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    const seed = seedOf();
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    await jump(page, seed.places[0].longitude, seed.places[0].latitude, 15.5);
    await idle(page);
    await expect(page.locator(`.maplibregl-marker[data-cc-id="${seed.places[0].id}"] [data-mv2='place-icon']`)).toBeVisible();
    await page.locator(`.maplibregl-marker[data-cc-id="${seed.places[0].id}"]`).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(`.maplibregl-marker[data-cc-id="${seed.places[0].id}"] .mv2-pin`)).toHaveClass(/is-selected/);
    await page.waitForTimeout(6_500);
    expect(await moves(page)).toEqual({});
  });
});
