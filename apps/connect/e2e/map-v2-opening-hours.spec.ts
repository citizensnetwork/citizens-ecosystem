import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW, mapSettled } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  "Opening hours" (founder, 2026-12-16): the lowered pin pull-up has a row under the card of a place that has hours; the raised
//  pull-up lists the hours themselves.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const peek = (page: Page) => page.locator("[data-mv2='pinpeek']");

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function openMapWithHours(page: Page) {
  const seed = makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as { places: { id: string; open_hours?: string | null }[] };
  await mockMapNetwork(page, seed as unknown as Seed);
  await openMap(page, "/", 5);
  const place = seed.places.find((p) => !!p.open_hours)!;
  expect(place, "the seed gives every third place hours").toBeTruthy();
  await mapSettled(page);
  await page.locator(`.maplibregl-marker[data-cc-id="${place.id}"]`).evaluate((el) => (el as HTMLElement).click());
}

test.describe("opening hours on the pin pull-up (phone)", () => {
  test("the pin pull-up: lowered it is a row under the card, raised it lists the hours", async ({ page }) => {
    await openMapWithHours(page);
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
