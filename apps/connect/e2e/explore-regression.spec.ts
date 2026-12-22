import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, smallSeed, FIXED_NOW, showEdgeArrows } from "./support/map-v2";
import { touchSession, swipe } from "./support/touch";

// The map's side arrows are hidden behind one switch (founder, 2026-12-22); this spec opens Explore or Me with them.
test.beforeEach(async ({ page }) => {
  await showEdgeArrows(page);
});

// ════════════════════════════════════════════════════════════════════
//  INNOV-01 (QA of 2026-11-28, founder's yes the same day): the regression guard for Explore over the map (#403).
//  At four widths there is one nav, nothing runs off the side and the heading shows; the map under Explore never moves
//  while you use Explore; a vertical scroll that drifts sideways never puts Explore or Me away; and when Explore or Me
//  goes, keyboard focus lands back on the control that opened it. The 20-swipes-each-way trial on a real phone is the
//  founder's (automated touch cannot prove a flick: exploreSurface.test.ts covers the flick rule).
// ════════════════════════════════════════════════════════════════════

const explore = (page: Page) => page.locator("[data-screen='explore']");
/** Wait until a screen has finished sliding in (its CSS or Web Animations are done), however busy the machine is. */
const slidIn = (page: Page, sel: string) =>
  page.waitForFunction((s) => {
    const el = document.querySelector(s);
    return !!el && el.getAnimations({ subtree: true }).every((a) => a.playState !== "running");
  }, sel);
const go = (page: Page, to: string) => page.evaluate((p) => (window as unknown as { __cc: { go: (x: string) => void } }).__cc.go(p), to);
const camera = (page: Page) =>
  page.evaluate(() => {
    const m = (window as unknown as { __ccMap: { getCenter(): { lng: number; lat: number }; getZoom(): number; getBearing(): number } }).__ccMap;
    const c = m.getCenter();
    return { lng: +c.lng.toFixed(6), lat: +c.lat.toFixed(6), zoom: +m.getZoom().toFixed(4), bearing: +m.getBearing().toFixed(2) };
  });
/** Every nav landmark a person can see (the phone dock, the map's dock, the desktop rail). */
const visibleNavs = (page: Page) =>
  page.evaluate(() =>
    Array.from(document.querySelectorAll("nav, .cn-rail, [data-mv2='explore-dock']"))
      .filter((n, i, all) => all.indexOf(n) === i && !all.some((o) => o !== n && o.contains(n)))
      .filter((n) => {
        const r = n.getBoundingClientRect();
        const s = getComputedStyle(n);
        return r.width > 0 && r.height > 0 && s.visibility !== "hidden" && s.display !== "none" && Number(s.opacity) > 0.05 && !n.closest("[aria-hidden='true']");
      }).length,
  );
const overflowX = (page: Page) =>
  page.evaluate(() => {
    const root = document.scrollingElement || document.documentElement;
    const x = document.querySelector("[data-mv2='xs-scroll']") as HTMLElement | null;
    return { page: root.scrollWidth - window.innerWidth, explore: x ? x.scrollWidth - x.clientWidth : 0 };
  });

const WIDTHS = [
  { name: "phone-320", width: 320, height: 640, touch: true },
  { name: "phone-390", width: 390, height: 844, touch: true },
  { name: "tablet-768", width: 768, height: 1024, touch: true },
  { name: "desktop-1440", width: 1440, height: 900, touch: false },
] as const;

for (const w of WIDTHS) {
  test.describe(`Explore at ${w.width} px`, () => {
    test.use({ viewport: { width: w.width, height: w.height }, hasTouch: w.touch, isMobile: w.touch && w.width < 600 });

    test("one nav, nothing runs off the side, the heading shows", async ({ page }, info) => {
      await mockMapNetwork(page, smallSeed(FIXED_NOW));
      await openMap(page, "/", 1);
      await go(page, "explore");
      await expect(explore(page)).toBeVisible();
      await expect(explore(page).getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(400); // the slide-in settles
      expect(await visibleNavs(page)).toBe(1);
      const o = await overflowX(page);
      expect(o.page).toBeLessThanOrEqual(0);
      expect(o.explore).toBeLessThanOrEqual(0);
      // the three views fit without being cut off (320 px once read "Cate…")
      const views = await explore(page).locator("[data-mv2='xs-views']").evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(views).toBeLessThanOrEqual(0);
      // the week's feature sits beside its side list only when Explore has the room (768 px beside the rail does not)
      const cols = await explore(page).locator("[data-mv2='xs-feature-grid']").first()
        .evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(" ").filter(Boolean).length);
      expect(cols).toBe(w.width >= 1024 ? 2 : 1);
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/explore-${w.name}.png` });
      await info.attach(`explore-${w.name}`, { body: await page.screenshot(), contentType: "image/png" });
    });

    test("the map under Explore holds still while Explore is used", async ({ page }) => {
      await mockMapNetwork(page, smallSeed(FIXED_NOW));
      await openMap(page, "/", 1);
      await go(page, "explore");
      await expect(explore(page)).toBeVisible();
      await page.waitForTimeout(400);
      const before = await camera(page);
      const box = (await explore(page).locator("[data-mv2='xs-scroll']").boundingBox())!;
      const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      if (w.touch) {
        const cdp = await touchSession(page);
        await swipe(cdp, mid, -260, { ms: 300 });
        await swipe(cdp, mid, 200, { ms: 300 });
      } else {
        await page.mouse.move(mid.x, mid.y);
        await page.mouse.wheel(0, 600);
        await page.mouse.wheel(0, -600);
      }
      await explore(page).getByRole("button", { name: "Things to do" }).click();
      await explore(page).getByRole("button", { name: "Categories" }).click();
      await page.waitForTimeout(300);
      await expect(explore(page)).toBeVisible();
      expect(await camera(page)).toEqual(before);
    });
  });
}

test.describe("scrolling never puts a screen away (phone)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("20 vertical scrolls on Explore that drift sideways leave Explore open", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await go(page, "explore");
    await expect(explore(page)).toBeVisible();
    await page.waitForTimeout(400);
    const cdp = await touchSession(page);
    for (let i = 0; i < 20; i++) {
      const dx = (i % 2 ? 1 : -1) * (20 + (i % 5) * 8); // up to 52 px sideways: still mostly vertical
      const dy = i % 4 < 2 ? -220 : 220;
      await swipe(cdp, { x: 195, y: dy < 0 ? 620 : 300 }, dy, { dx, ms: 240, steps: 10 });
    }
    await expect(explore(page)).toBeVisible();
    await expect(page).toHaveURL(/\/explore$/);
  });

  test("20 vertical scrolls on Me that drift sideways leave Me open", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await page.locator("[data-mv2='xs-edge'][data-side='left']").click();
    const me = page.locator("[data-mv2='me-over'] .me-page");
    await expect(me).toBeVisible();
    await slidIn(page, "[data-mv2='me-over']");
    const cdp = await touchSession(page);
    for (let i = 0; i < 20; i++) {
      const dx = (i % 2 ? 1 : -1) * (20 + (i % 5) * 8);
      const dy = i % 4 < 2 ? -220 : 220;
      await swipe(cdp, { x: 195, y: dy < 0 ? 620 : 300 }, dy, { dx, ms: 240, steps: 10 });
    }
    await expect(me).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);
  });
});

test.describe("focus comes back to what opened the screen", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Explore opened from the right-edge handle: Back returns focus to the handle", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    const handle = page.locator("[data-mv2='xs-edge'][data-side='right']");
    await handle.focus();
    await page.keyboard.press("Enter");
    await expect(explore(page)).toBeVisible();
    await page.goBack();
    await expect(explore(page)).toHaveCount(0);
    await expect(handle).toBeFocused();
  });

  test("Me opened from the left-edge handle: Back returns focus to the handle", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    const handle = page.locator("[data-mv2='xs-edge'][data-side='left']");
    await handle.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-mv2='me-over'] .me-page")).toBeVisible();
    await page.goBack();
    await expect(page.locator("[data-mv2='me-over']")).toHaveCount(0);
    await expect(handle).toBeFocused();
  });
});
