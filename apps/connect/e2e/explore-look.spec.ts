import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { mockMapNetwork, openMap, openExploreAll, makeCoverageSeed, withCoverFixtures, routeCoverFixtures, mapSettled, FIXED_NOW, PIN_LISTING } from "./support/map-v2";

// Explore and its pull-up against the founder's drawing (approved 2026-12-26; the page a size smaller, his ask of 2026-12-27): the drawing's own measurements, read from the running
// page at the drawing's size, in light and in dark. Each state is also kept as a picture in the report, to lay beside the drawing.

type Seed = Parameters<typeof mockMapNetwork>[1];
const style = (page: Page, sel: string, props: string[]) => page.locator(sel).first().evaluate((el, names) => {
  const s = getComputedStyle(el);
  return names.map((n) => s.getPropertyValue(n));
}, props);

async function picture(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
}

/** What the browser really drew, in numbers: place, size, corner, type and colours of each part, one line per state in the log. */
async function numbers(page: Page, name: string, parts: string[]) {
  const seen = await page.evaluate((list) => list.map((sel) => {
    const el = Array.from(document.querySelectorAll(sel)).find((e) => (e as HTMLElement).offsetParent) as HTMLElement | undefined;
    if (!el) return [sel, null];
    const r = el.getBoundingClientRect();
    const c = getComputedStyle(el);
    return [sel, [r.left, r.top, r.width, r.height].map((n) => Math.round(n * 10) / 10), c.fontSize + "/" + c.lineHeight + " " + c.fontWeight + " " + c.fontFamily.split(",")[0], c.borderTopLeftRadius, c.color, c.backgroundColor, c.padding, c.gap];
  }), parts);
  console.log("EXPLORE_LOOK " + JSON.stringify({ name, seen }));
}
const PAGE = [".ex-in", ".cn-phone-crown", ".ex-top .ex-pill", ".ex-h1", ".ex-search", ".ex-search input", ".ex-pop", ".ex-pop-why", ".ex-pop-words b", ".ex-pop-tell", ".ex-bub", ".ex-bub > :first-child", ".ex-head .ex-h2", ".ex-head .ex-link", ".ex-day", ".ex-day b", ".ex-ln", ".ex-ln b", ".ex-ln small", ".ex-ln-pic", ".ex-ln-icon", ".ex-std > div", ".ex-std-top h2", ".ex-minus", ".ex-std .ex-pill", ".ex-find", ".ex-cols > div", ".ex-cols .ex-face", ".ex-std .ex-btn2", ".ex-site", ".ex-site b", "[data-card='top']", "[data-card='needs']", "[data-card='days']", "[data-card='biz']", "[data-card='sites']", "[data-card='quiet']", ".quiet-corner h2", ".quiet-corner .me-row", ".quiet-corner .me-row-icon"];
const NEAR = [".ex-near", ".ex-near-panel", ".ex-grab", ".ex-grab span", ".ex-near-tuck b", ".ex-near-tuck small", ".ex-near-top .ex-link", ".ex-kinds .ex-pill", ".ex-ncard", ".ex-ncard-stat", ".ex-ncard-words b", ".ex-ncard-words", "[data-mv2='explore-dock']"];
const LISTING = ["[data-mv2='pinpeek'][data-raised]", ".ex-sheet-top", ".ex-sheet-top > img", ".ex-sheet-top h2", ".ex-sheet-top p", ".ex-hero-pic", ".ex-out", ".ex-tile", ".ex-pin-in .ex-ln", ".ex-pair > *", ".ex-pin-in .ex-btn", ".ex-own", ".ex-own [data-mv2='pull-fact']", ".ex-own [data-mv2='profile-row-title']"];

for (const scheme of ["light", "dark"] as const) {
  test.describe(`the drawing's measurements (${scheme})`, () => {
    test.use({ viewport: { width: 390, height: 844 }, colorScheme: scheme, hasTouch: true, isMobile: true });

    const keep = (page: Page, info: TestInfo, name: string) => picture(page, info, `${scheme}-${name}`);
    const start = async (page: Page) => {
      await mockMapNetwork(page, withCoverFixtures(makeCoverageSeed(FIXED_NOW)) as unknown as Seed, routeCoverFixtures);
      await openMap(page, "/", 3);
      await mapSettled(page);
    };

    test("the pull-up", async ({ page }, info) => {
      await start(page);
      await openExploreAll(page);
      await page.waitForTimeout(700);
      await keep(page, info, "pull-up");
      await numbers(page, `${scheme}-pull-up`, NEAR);
      const near = page.locator("[data-mv2='explore']");
      // it covers the foot 60% of the map
      const box = (await near.boundingBox())!;
      expect(Math.abs(box.y - 844 * 0.4)).toBeLessThanOrEqual(2);
      expect((await near.locator("[data-near]").first().boundingBox())!.width).toBe(184);   // a little smaller than drawn (founder, 2026-12-31)
      await near.locator("[data-near]").nth(1).click();
      await page.waitForTimeout(700);
      await keep(page, info, "pull-up-second");
      await near.locator("[data-near][aria-pressed='true']").click();
      await expect(page.locator(PIN_LISTING)).toBeVisible();
      await page.waitForTimeout(500);
      await keep(page, info, "pull-up-listing");
      await numbers(page, `${scheme}-listing`, LISTING);
    });

    test("the page", async ({ page }, info) => {
      await start(page);
      await openExploreAll(page);
      await page.locator("[data-mv2='explore-dock'] [data-nav='explore']").click();
      const screen = page.locator("[data-screen='explore']");
      await expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(700);
      await keep(page, info, "page");
      await numbers(page, `${scheme}-page`, PAGE);
      expect(await style(page, ".ex-h1", ["font-size", "line-height", "font-weight"])).toEqual(["28px", "34px", "600"]);
      expect(await style(page, ".ex-search", ["height", "font-size"])).toEqual(["52px", "16px"]);
      expect((await style(page, ".ex-page", ["background-color"]))[0]).toBe(scheme === "light" ? "rgb(251, 249, 245)" : "rgb(13, 12, 11)");
      // every list that scrolls sideways starts at its first one
      expect(await screen.locator(".ex-hs").evaluateAll((all) => all.filter((e) => e.scrollLeft > 1).map((e) => e.className))).toEqual([]);
      const left = await screen.locator(".ex-h1").evaluate((e) => Math.round(e.getBoundingClientRect().left));
      expect(left).toBe(20);
      // smaller than on the map, so more shows as it opens (founder, 2026-12-27): the bubbles are in view without a scroll
      expect(await style(page, ".ex-page .ex-bub > :first-child", ["width", "height"])).toEqual(["60px", "60px"]);
      const bubble = (await screen.locator("[data-bubble]").first().boundingBox())!;
      expect(bubble.y + bubble.height).toBeLessThan((await page.locator("[data-mv2='explore-dock']").boundingBox())!.y);

      // the whole length, a screen at a time
      const tall = await screen.evaluate((e) => e.scrollHeight);
      for (let y = 700, n = 2; y < tall - 144; y += 700, n++) {
        await screen.evaluate((e, to) => { e.scrollTop = to; }, y);
        await page.waitForTimeout(250);
        await keep(page, info, `page-${n}`);
      }
      await screen.evaluate((e) => { e.scrollTop = 0; });
      await screen.locator("[data-bubble]").first().click();
      await page.waitForTimeout(600);
      await keep(page, info, "bubble-open");
      await screen.evaluate((e) => { e.scrollTop = 0; });
      await page.locator("[data-city]").click();
      await expect(page.locator("[data-sheet][role='dialog']")).toBeVisible();
      await page.waitForTimeout(500);
      await keep(page, info, "city");
    });
  });
}

test.describe("on a wide screen", () => {
  test.use({ viewport: { width: 1280, height: 800 } });
  test("the pull-up stands beside the map, and the page uses the width: two sections beside each other", async ({ page }, info) => {
    await mockMapNetwork(page, withCoverFixtures(makeCoverageSeed(FIXED_NOW)) as unknown as Seed, routeCoverFixtures);
    await openMap(page, "/", 3);
    await mapSettled(page);
    await page.waitForTimeout(500);
    await picture(page, info, "wide-low");
    await openExploreAll(page);
    await page.waitForTimeout(700);
    await picture(page, info, "wide-pull-up");
    const near = (await page.locator("[data-mv2='explore']").boundingBox())!;
    expect(near.width).toBeLessThanOrEqual(520);
    await page.locator("[data-rail-item='explore']").click();
    await expect(page.locator("[data-screen='explore'] .ex-h1")).toBeVisible();
    await page.waitForTimeout(500);
    await picture(page, info, "wide-page");
    const [a, b] = await page.locator(".ex-cell:not([data-wide])").evaluateAll((all) => all.slice(0, 2).map((e) => e.getBoundingClientRect().toJSON()));
    expect(Math.round(a.top)).toBe(Math.round(b.top));
    expect(b.left).toBeGreaterThan(a.right);
  });
});
