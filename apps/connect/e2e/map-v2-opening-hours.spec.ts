import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW, mapSettled, PIN_CHOSEN, PIN_LISTING } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Opening hours on a pin: its card says whether the place is open now, as Explore's does, and the raised pull-up says when.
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
  test("the pin pull-up: the card says whether it is open, raised it lists the hours", async ({ page }) => {
    await openMapWithHours(page);
    await expect(peek(page)).toBeVisible();
    await expect(page.locator(`${PIN_CHOSEN} .ex-ncard-stat`)).toContainText(/open|close/i);
    await page.locator(PIN_CHOSEN).click();
    await expect(peek(page)).toHaveAttribute("data-raised", "");
    await expect(page.locator(PIN_LISTING).locator("[data-line='hours']")).toBeVisible();
    await expect(peek(page).getByText("Mon-Fri 08:00-17:00").first()).toBeVisible();
  });
});
