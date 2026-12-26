import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeCoverageSeed, FIXED_NOW } from "./support/map-v2";

// The raised pin pull-up: its frosted glass behind the scrolled details, and its own way on to Explore (its nav is hidden).

type Seed = Parameters<typeof mockMapNetwork>[1];

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const full = () => makeCoverageSeed(FIXED_NOW) as unknown as Seed;

async function openPanel(page: Page, seed: Seed) {
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 3);
}

test.describe("the raised pin pull-up (phone)", () => {
  test("the raised pull-up keeps its frosted glass behind the scrolled details: a blurred, positioned scrim", async ({ page }) => {
    await openPanel(page, full());
    const id = await page.evaluate(() => document.querySelector(".maplibregl-marker[data-cc-id]")!.getAttribute("data-cc-id"));
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    await page.locator("[data-mv2='pinpeek']:not([hidden]) [data-mv2='xcard'][data-selected]").first().click();
    await expect(page.locator("[data-mv2='pinpeek'][data-raised]")).toBeVisible();
    await page.locator("[data-mv2='pinpeek-body']").evaluate((e) => { e.scrollTop = 300; });
    const scrim = () => page.evaluate(() => {
      const c = getComputedStyle(document.querySelector("[data-mv2='pinpeek']")!, "::before");
      return { content: c.content, position: c.position, blur: c.backdropFilter, height: parseFloat(c.height) };
    });
    const raised = await scrim();
    expect(raised.content).toBe('""');
    expect(raised.position).toBe("absolute");
    expect(raised.blur).toMatch(/blur\(\d+px\)/);
    expect(raised.height).toBeGreaterThan(300);
  });

  test("the raised pin pull-up keeps a compact Explore more (its nav is hidden)", async ({ page }) => {
    await openPanel(page, full());
    const id = await page.evaluate(() => document.querySelector(".maplibregl-marker[data-cc-id]")!.getAttribute("data-cc-id"));
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    const peek = page.locator("[data-mv2='pinpeek']:not([hidden])");
    await expect(peek).toBeVisible();
    await peek.locator("[data-mv2='xcard'][data-selected]").first().click();
    await expect(page.locator("[data-mv2='pinpeek'][data-raised]")).toBeVisible();
    const more = page.locator("[data-mv2='pinpeek'] [data-mv2='explore-more']");
    await more.scrollIntoViewIfNeeded();
    const b = (await more.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    expect(b.height).toBeLessThanOrEqual(48);
    await expect(more).toContainText("Explore more");
  });
});
