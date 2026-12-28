import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeCoverageSeed, FIXED_NOW, PIN_CHOSEN, PIN_LISTING, PIN_NAME } from "./support/map-v2";

// The raised pin pull-up: a solid sheet behind the scrolled details, and its own way on to Explore (its nav is hidden).

type Seed = Parameters<typeof mockMapNetwork>[1];

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const full = () => makeCoverageSeed(FIXED_NOW) as unknown as Seed;

async function openPanel(page: Page, seed: Seed) {
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 3);
}

test.describe("the raised pin pull-up (phone)", () => {
  test("scrolled, the details stay on the sheet's own solid surface, under the handle and the way out", async ({ page }) => {
    await openPanel(page, full());
    const id = await page.evaluate(() => document.querySelector(".maplibregl-marker[data-cc-id]")!.getAttribute("data-cc-id"));
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    await page.locator(PIN_CHOSEN).click();
    await expect(page.locator("[data-mv2='pinpeek'][data-raised]")).toBeVisible();
    await page.locator("[data-mv2='pinpeek-body']").evaluate((e) => { e.scrollTop = 300; });
    const look = await page.locator("[data-mv2='pinpeek']").evaluate((e) => ({ bg: getComputedStyle(e).backgroundColor, scrolled: e.querySelector("[data-mv2='pinpeek-body']")!.scrollTop }));
    expect(look.scrolled).toBeGreaterThan(200);
    expect(look.bg).toMatch(/^(rgb\(|color\(srgb [\d. ]+\)$)/);   // no see-through part
    // its cover, its name and its words scroll with it (founder, 2026-12-28); the handle stands on that same colour, and the way out stays
    await expect(page.locator(PIN_NAME)).not.toBeInViewport();
    await expect.poll(() => page.locator("[data-mv2='pinpeek-bar']").evaluate((e) => getComputedStyle(e).backgroundColor)).toBe(look.bg);
    await expect(page.getByRole("button", { name: "Close", exact: true })).toBeInViewport();
  });

  test("the raised pin pull-up ends with the way to all of Explore (its nav is hidden)", async ({ page }) => {
    await openPanel(page, full());
    const id = await page.evaluate(() => document.querySelector(".maplibregl-marker[data-cc-id]")!.getAttribute("data-cc-id"));
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    const peek = page.locator("[data-mv2='pinpeek']:not([hidden])");
    await expect(peek).toBeVisible();
    await page.locator(PIN_CHOSEN).click();
    await expect(page.locator("[data-mv2='pinpeek'][data-raised]")).toBeVisible();
    const more = page.locator(PIN_LISTING).getByRole("button", { name: "All of Explore" });
    await more.scrollIntoViewIfNeeded();
    const b = (await more.boundingBox())!;
    expect(b.height).toBeGreaterThanOrEqual(44);
    await more.click();
    await expect(page).toHaveURL(/\/explore$/);
  });
});
