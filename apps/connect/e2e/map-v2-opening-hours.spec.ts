import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  "Opening hours" (founder, 2026-12-16): a place that has hours says so on every preview card in the Where-to and Explore
//  rows, in the free band under the card's top row, without the card growing. The lowered pin pull-up keeps its own row
//  under the card; the raised pull-up lists the hours themselves. A place without hours says nothing.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const panel = (page: Page) => page.locator("[data-mv2='explore']");
const peek = (page: Page) => page.locator("[data-mv2='pinpeek']");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function openShop(page: Page) {
  await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
  await openMap(page, "/", 5);
  await page.locator("[data-mv2='explore-nudge']").click();
  await page.getByRole("button", { name: "Worship", exact: true }).click();
  await expect(panel(page)).toHaveAttribute("data-mode", "focus");
  await page.waitForTimeout(600);
}

test.describe("opening hours on preview cards (phone)", () => {
  test("a place with hours shows the pill on its card, inside the 168 px square and clear of the title; one without shows none", async ({ page }) => {
    await openShop(page);
    const cards = panel(page).locator("[data-row='tile'] [data-mv2='xcard']");
    const n = await cards.count();
    let withHours = 0;
    let without = 0;
    for (let i = 0; i < n; i++) {
      const card = cards.nth(i);
      const pill = card.locator("[data-mv2='xcard-hours']");
      if ((await pill.count()) === 0) { without++; continue; }
      withHours++;
      await expect(pill).toHaveText("Opening hours");
      const c = (await card.boundingBox())!;
      const p = (await pill.boundingBox())!;
      const head = (await card.locator("[data-mv2='xcard-head']").boundingBox())!;
      const title = (await card.locator("[data-mv2='xcard-top'] b").boundingBox())!;
      expect(c.width).toBeLessThanOrEqual(168.5);
      expect(c.height).toBeLessThanOrEqual(168.5);
      expect(p.y).toBeGreaterThanOrEqual(head.y + head.height - 0.5);
      expect(p.y + p.height).toBeLessThanOrEqual(title.y + 0.5);
      expect(p.x).toBeGreaterThanOrEqual(c.x);
      expect(p.x + p.width).toBeLessThanOrEqual(c.x + c.width);
    }
    expect(withHours, "the seed gives every third place hours").toBeGreaterThan(0);
    expect(without).toBeGreaterThan(0);
  });

  test("the pin pull-up: lowered it is a row under the card, raised it lists the hours", async ({ page }) => {
    await openShop(page);
    const card = panel(page).locator("[data-row='tile'] [data-mv2='xcard']", { has: page.locator("[data-mv2='xcard-hours']") }).first();
    await card.click();
    await card.click();
    await expect(peek(page)).toBeVisible();
    const hoursRow = page.locator("[data-mv2='pinpeek-hours']");
    await expect(hoursRow).toBeVisible();
    await expect(hoursRow).toContainText("Opening hours");
    await expect(peek(page).locator("[data-mv2='xcard-hours']")).toHaveCount(0);
    await hoursRow.click();
    await expect(peek(page)).toHaveAttribute("data-raised", "");
    await expect(hoursRow).toHaveCount(0);
    await expect(peek(page).getByText("Mon-Fri 08:00-17:00").first()).toBeVisible();
  });
});
