import { test, expect } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, withCoverFixtures, routeCoverFixtures, FIXED_NOW } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  A pin's preview card (founder, 2026-12-16): no "Tap again" words over the title; the whole card (rounded foot included) sits
//  a hairline above the screen edge and above the home indicator; the top row is glyph · distance · Details button.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
// the pin carousel's foot: --pp-foot (founder, 2026-12-23)
const PIN_FOOT = 13;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test.describe("preview cards (phone)", () => {
  test("a pin's lowered card: the same card, the whole of it, a hairline above the foot", async ({ page }) => {
    await mockMapNetwork(page, withCoverFixtures(makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 })) as unknown as Seed, routeCoverFixtures);
    await openMap(page, "/", 5);
    const id = await page.evaluate(() => {
      const ms = [...document.querySelectorAll(".maplibregl-marker[data-cc-id]")];
      return (ms.find((m) => m.getAttribute("data-cc-id")!.startsWith("d0")) ?? ms[0]).getAttribute("data-cc-id")!;
    });
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    const card = page.locator("[data-mv2='pinpeek'] [data-mv2='xcard'][data-selected]").first();
    await expect(card).toBeVisible();
    await expect(card.locator("[data-mv2='xcard-cue']")).toBeVisible();
    await expect(card.locator("[data-mv2='xcard-badge']")).toHaveCount(0);
    const hours = page.locator("[data-mv2='pinpeek-hours']");
    const vh = page.viewportSize()!.height;
    await page.waitForTimeout(700);
    const foot = (await hours.count()) ? (await hours.boundingBox())! : (await card.boundingBox())!;
    const gap = vh - (foot.y + foot.height);
    expect(gap).toBeGreaterThanOrEqual(PIN_FOOT - 0.5);
    expect(gap).toBeLessThanOrEqual(PIN_FOOT + 1);
  });
});
