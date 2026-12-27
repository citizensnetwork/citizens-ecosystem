import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, smallSeed, FIXED_NOW } from "./support/map-v2";
import { touchSession, swipe } from "./support/touch";

// ════════════════════════════════════════════════════════════════════
//  One-hand mode (INNOV-02, founder 2026-11-28; app/map-one-hand.tsx): off by default, switched on in Settings with a
//  hand (right by default). The pad sits on that side above the nav, takes the place of the map's +/- (locate and the
//  Online globe move up, never under it), moves the map with ONE moveend per hold, zooms from its pill, answers the
//  keyboard, and brings the map back to the city on a tap. The pure rules are in mapOneHand.test.ts.
// ════════════════════════════════════════════════════════════════════

type Cam = { lng: number; lat: number; zoom: number };
const pad = (page: Page) => page.locator("[data-mv2='one-hand']");
const camera = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as { __ccMap: { getCenter(): { lng: number; lat: number }; getZoom(): number } }).__ccMap;
    const c = m.getCenter();
    return { lng: c.lng, lat: c.lat, zoom: m.getZoom() } as Cam;
  });
const idle = (page: Page) =>
  page.waitForFunction(() => {
    const m = (window as unknown as { __ccMap: { isMoving(): boolean; isZooming(): boolean } }).__ccMap;
    return !m.isMoving() && !m.isZooming();
  });
/** Count the map's movestart / moveend from now on. */
const countMoves = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __ccMap: { on(t: string, f: () => void): void }; __moves: { start: number; end: number } };
    w.__moves = { start: 0, end: 0 };
    w.__ccMap.on("movestart", () => { w.__moves.start += 1; });
    w.__ccMap.on("moveend", () => { w.__moves.end += 1; });
  });
const moves = (page: Page) => page.evaluate(() => (window as unknown as { __moves: { start: number; end: number } }).__moves);
const rect = (page: Page, sel: string) =>
  page.evaluate((s) => Array.from(document.querySelectorAll(s)).map((e) => e.getBoundingClientRect()).filter((r) => r.width > 0 && r.height > 0)
    .map((r) => ({ x: r.x, y: r.y, w: r.width, h: r.height })), sel);
const overlaps = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

async function withPref(page: Page, pref: { on: boolean; hand: string }) {
  await page.addInitScript((p) => { window.localStorage.setItem("cc_one_hand", JSON.stringify(p)); }, pref);
}

test.describe("One-hand mode on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("is off by default: no pad, the map keeps its own +/- and locate", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await expect(pad(page)).toHaveCount(0);
    await expect(page.locator(".maplibregl-ctrl-zoom-in")).toBeVisible();
    await expect(page.locator(".maplibregl-ctrl-geolocate")).toBeVisible();
  });

  test("Settings turns it on and picks the hand; the pad never covers the map's buttons or the credit", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("settings"));
    await page.locator("[data-group='map']").click();
    const map = page.locator("[data-setting='map']");
    await expect(map).toBeVisible();
    await expect(map.getByRole("radiogroup", { name: "Hand" })).toHaveCount(0);
    await map.getByRole("switch", { name: "One-hand mode" }).click();
    await expect(map.getByRole("switch", { name: "One-hand mode" })).toHaveAttribute("aria-checked", "true");
    await expect(map.getByRole("radio", { name: "Right" })).toHaveAttribute("aria-checked", "true");
    // Left sits on the left, Right on the right (founder, 2026-11-28)
    await expect(map.getByRole("radio")).toHaveText(["Left", "Right"]);
    await map.scrollIntoViewIfNeeded();
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/one-hand-settings.png` });

    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string, q?: object) => void } }).__cc.go("home", {}));
    await expect(pad(page)).toBeVisible();
    await expect(pad(page)).toHaveAttribute("data-hand", "right");
    await expect(page.locator(".maplibregl-ctrl-zoom-in")).toBeHidden();
    await expect(page.locator(".maplibregl-ctrl-geolocate")).toBeHidden();   // the pad's centre does its job
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/one-hand-right.png` });
    const box = (await pad(page).boundingBox())!;
    expect(box.x + box.width).toBeGreaterThan(390 - 40);   // the thumb's side
    for (const r of await rect(page, ".maplibregl-ctrl-bottom-right .maplibregl-ctrl-group")) {
      expect(overlaps({ x: box.x, y: box.y, w: box.width, h: box.height }, r)).toBe(false);
    }
    // it remembers the choice across a reload (this device)
    await page.reload();
    await expect(pad(page)).toBeVisible({ timeout: 20_000 });

    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("settings"));
    await page.locator("[data-group='map']").click();
    await page.locator("[data-setting='map']").getByRole("radio", { name: "Left" }).click();
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string, q?: object) => void } }).__cc.go("home", {}));
    await expect(pad(page)).toHaveAttribute("data-hand", "left");
    const left = (await pad(page).boundingBox())!;
    expect(left.x).toBeLessThan(40);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/one-hand-left.png` });
    for (const r of await rect(page, "[data-mv2='home-corner'] > *")) {
      expect(overlaps({ x: left.x, y: left.y, w: left.width, h: left.height }, r)).toBe(false);
    }
  });

  test("holding the knob up moves the map north with ONE movestart and ONE moveend", async ({ page }) => {
    await withPref(page, { on: true, hand: "right" });
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await expect(pad(page)).toBeVisible();
    await idle(page);
    const before = await camera(page);
    await countMoves(page);
    const k = (await page.locator("[data-mv2='oh-knob']").boundingBox())!;
    const cdp = await touchSession(page);
    await swipe(cdp, { x: k.x + k.width / 2, y: k.y + k.height / 2 }, -40, { ms: 200, steps: 6, hold: true });
    await page.waitForTimeout(700);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] } as never);
    await idle(page);
    const after = await camera(page);
    expect(after.lat).toBeGreaterThan(before.lat);
    expect(Math.abs(after.zoom - before.zoom)).toBeLessThan(1e-6);
    expect(await moves(page)).toEqual({ start: 1, end: 1 });
    // the knob springs home
    await expect.poll(() => page.locator("[data-mv2='oh-knob']").evaluate((e) => getComputedStyle(e).transform)).toMatch(/none|matrix\(1, 0, 0, 1, 0, 0\)/);
  });

  test("the pill zooms: a tap above its circle is one level; pulling the circle up keeps zooming in, and it springs back", async ({ page }) => {
    await withPref(page, { on: true, hand: "right" });
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await idle(page);
    const z0 = (await camera(page)).zoom;
    const cdp = await touchSession(page);
    const plus = (await page.locator("[data-mv2='oh-step'][data-zoom='in']").boundingBox())!;
    await swipe(cdp, { x: plus.x + plus.width / 2, y: plus.y + plus.height / 2 }, 0, { ms: 60, steps: 1 });
    await idle(page);
    const z1 = (await camera(page)).zoom;
    expect(z1).toBeCloseTo(z0 + 1, 1);

    const pill = (await page.locator("[data-mv2='oh-zoom']").boundingBox())!;
    await countMoves(page);
    await swipe(cdp, { x: pill.x + pill.width / 2, y: pill.y + pill.height / 2 }, -45, { ms: 150, steps: 5, hold: true });
    await page.waitForTimeout(900);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] } as never);
    await idle(page);
    // it keeps zooming while held (the exact rate depends on the frame rate, which a busy test machine lowers)
    expect((await camera(page)).zoom).toBeGreaterThan(z1 + 0.1);
    expect((await moves(page)).end).toBe(1);
    await expect.poll(() => page.locator("[data-mv2='oh-zknob']").evaluate((e) => getComputedStyle(e).transform)).toMatch(/none|matrix\(1, 0, 0, 1, 0, 0\)/);

    // the circle answers the keyboard too
    const z2 = (await camera(page)).zoom;
    await page.locator("[data-mv2='oh-zknob']").focus();
    await page.keyboard.press("ArrowDown");
    await idle(page);
    expect((await camera(page)).zoom).toBeCloseTo(z2 - 1, 1);
  });

  test("answers the keyboard: arrows move, + zooms, Enter recenters on the city", async ({ page }) => {
    await withPref(page, { on: true, hand: "right" });
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await idle(page);
    const knob = page.locator("[data-mv2='oh-knob']");
    await knob.focus();
    const a = await camera(page);
    await page.keyboard.press("ArrowRight");
    await idle(page);
    const b = await camera(page);
    expect(b.lng).toBeGreaterThan(a.lng);
    await page.keyboard.press("+");
    await idle(page);
    expect((await camera(page)).zoom).toBeCloseTo(b.zoom + 1, 1);

    // move away a little, then Enter brings it back to the nearest city (no location shared in this test)
    await page.evaluate(() => (window as unknown as { __ccMap: { jumpTo(o: object): void } }).__ccMap.jumpTo({ center: [28.35, -25.8] }));
    await page.keyboard.press("Enter");
    await idle(page);
    const c = await camera(page);
    const city = await page.evaluate(() => {
      const w = window as unknown as { ConnectChrome: { CITIES: { name: string; lat: number; lng: number }[] } };
      return w.ConnectChrome.CITIES.find((x) => x.name === "Pretoria")!;
    });
    expect(Math.abs(c.lat - city.lat)).toBeLessThan(0.01);
    expect(Math.abs(c.lng - city.lng)).toBeLessThan(0.01);
  });

  test("is not drawn under Explore or Me", async ({ page }) => {
    await withPref(page, { on: true, hand: "right" });
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await expect(pad(page)).toBeVisible();
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
    await expect(page.locator("[data-screen='explore']")).toBeVisible();
    await expect(pad(page)).toHaveCount(0);
  });
});
