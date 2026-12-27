import { test, expect, type Locator } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, withCoverFixtures, routeCoverFixtures, FIXED_NOW, PIN_CHOSEN, closePinPeek, openExploreAll } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  A pin's preview card is Explore's own card (founder, 2026-12-27): the same size, corners and words, and the whole of it sits
//  a hairline above the screen edge and above the home indicator (founder, 2026-12-16).
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
// the pin carousel's foot, --pp-foot (founder, 2026-12-23), under the gold ring of the chosen card, --pp-ring
const PIN_FOOT = 13 + 6;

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
    const looks = (l: Locator) => l.evaluate((e) => {
      const c = getComputedStyle(e);
      const b = getComputedStyle(e.querySelector(".ex-ncard-words b")!);
      return { w: c.width, h: c.height, corner: c.borderTopLeftRadius, title: `${b.fontSize} ${b.fontWeight} ${b.fontFamily}` };
    });
    const card = page.locator(PIN_CHOSEN);
    await expect(card).toBeVisible();
    const chosen = await looks(card);
    const vh = page.viewportSize()!.height;
    await page.waitForTimeout(700);
    const foot = (await card.boundingBox())!;
    const gap = vh - (foot.y + foot.height);
    expect(gap).toBeGreaterThanOrEqual(PIN_FOOT - 0.5);
    expect(gap).toBeLessThanOrEqual(PIN_FOOT + 1);
    // and Explore's pull-up shows the very same card
    await closePinPeek(page);
    await openExploreAll(page);
    expect(await looks(page.locator("[data-mv2='explore'] .ex-ncard").first())).toEqual(chosen);
  });
});
