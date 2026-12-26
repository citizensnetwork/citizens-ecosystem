import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { mockMapNetwork, openMap, openExploreAll, makeCoverageSeed, withCoverFixtures, routeCoverFixtures, mapSettled, FIXED_NOW } from "./support/map-v2";

// Explore and its pull-up against the founder's drawing (approved 2026-12-26): the drawing's own measurements, read from the running
// page at the drawing's size, in light and in dark. Each state is also kept as a picture in the report, to lay beside the drawing.

type Seed = Parameters<typeof mockMapNetwork>[1];
const style = (page: Page, sel: string, props: string[]) => page.locator(sel).first().evaluate((el, names) => {
  const s = getComputedStyle(el);
  return names.map((n) => s.getPropertyValue(n));
}, props);

async function picture(page: Page, info: TestInfo, name: string) {
  await info.attach(name, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
}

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
      const near = page.locator("[data-mv2='explore']");
      // it covers the foot 60% of the map
      const box = (await near.boundingBox())!;
      expect(Math.abs(box.y - 844 * 0.4)).toBeLessThanOrEqual(2);
      expect((await near.locator("[data-near]").first().boundingBox())!.width).toBe(218);
      await near.locator("[data-near]").nth(1).click();
      await page.waitForTimeout(700);
      await keep(page, info, "pull-up-second");
      await near.locator("[data-near][aria-pressed='true']").click();
      await expect(page.locator("[data-sheet][role='dialog']")).toBeVisible();
      await page.waitForTimeout(500);
      await keep(page, info, "pull-up-listing");
    });

    test("the page", async ({ page }, info) => {
      await start(page);
      await openExploreAll(page);
      await page.locator("[data-mv2='explore-dock'] [data-nav='explore']").click();
      const screen = page.locator("[data-screen='explore']");
      await expect(screen.getByRole("heading", { level: 1 })).toBeVisible();
      await page.waitForTimeout(700);
      await keep(page, info, "page");
      expect(await style(page, ".ex-h1", ["font-size", "line-height", "font-weight"])).toEqual(["38px", "44px", "600"]);
      expect(await style(page, ".ex-search", ["height", "font-size"])).toEqual(["62px", "17px"]);
      expect((await style(page, ".ex-page", ["background-color"]))[0]).toBe(scheme === "light" ? "rgb(251, 249, 245)" : "rgb(13, 12, 11)");
      const left = await screen.locator(".ex-h1").evaluate((e) => Math.round(e.getBoundingClientRect().left));
      expect(left).toBe(24);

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
  test("the pull-up stands beside the map, and the page keeps one column", async ({ page }, info) => {
    await mockMapNetwork(page, withCoverFixtures(makeCoverageSeed(FIXED_NOW)) as unknown as Seed, routeCoverFixtures);
    await openMap(page, "/", 3);
    await mapSettled(page);
    await page.waitForTimeout(500);
    await picture(page, info, "wide-low");
    await openExploreAll(page);
    await page.waitForTimeout(700);
    await picture(page, info, "wide-pull-up");
    const near = (await page.locator("[data-mv2='explore']").boundingBox())!;
    expect(near.width).toBeLessThanOrEqual(480);
    await page.locator("[data-rail-item='explore']").click();
    await expect(page.locator("[data-screen='explore'] .ex-h1")).toBeVisible();
    await page.waitForTimeout(500);
    await picture(page, info, "wide-page");
    expect((await page.locator(".ex-in").boundingBox())!.width).toBeLessThanOrEqual(720);
  });
});
