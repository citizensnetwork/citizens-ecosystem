import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW } from "./support/map-v2";
import { touchSession, tapTouch } from "./support/touch";

// ════════════════════════════════════════════════════════════════════
//  Phone hierarchy (QA 2026-11-25, CCQA-0008; founder, 2026-12-09):
//    · Where to…: 1st tap chooses + centres the map icon (no zoom); 2nd zooms in and opens the minimized pull-up
//      (founder, 2026-12-16); a tap on its chosen card raises it, with details under the card (no duplicate
//      quick-details card under the carousel).
//    · The Explore hero is a slim band on a phone, so results show above the fold.
//    · A long page title wraps instead of being cut, and the page's action takes its own row at 400 px or less.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const panel = (page: Page) => page.locator("[data-mv2='explore']");
const row = (page: Page) => panel(page).locator("[data-row='tile']").first();

test.describe("Where to… two-tap pull-up (phone)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  async function openShop(page: Page) {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await page.locator("[data-mv2='explore-nudge']").click();
    await page.getByRole("button", { name: "Shop", exact: true }).click();
    await expect(panel(page)).toHaveAttribute("data-mode", "focus");
    await page.waitForTimeout(500);
  }

  test("1st tap: chosen + centred; 2nd tap: minimized pull-up; 3rd: raised with details (no xdetails)", async ({ page }) => {
    await openShop(page);
    const cdp = await touchSession(page);
    const card = row(page).locator("[data-mv2='xcard']").nth(1);
    await expect(page.locator("[data-mv2='xdetails']")).toHaveCount(0);

    const b = (await card.boundingBox())!;
    await tapTouch(cdp, { x: b.x + b.width / 2, y: b.y + b.height / 2 });
    await expect(card).toHaveAttribute("data-selected", "");
    await expect(page.locator("[data-mv2='xdetails']")).toHaveCount(0);
    const id = (await card.getAttribute("data-explore-id"))!;
    await expect(page.locator(`[data-cc-id='${id}'] .mv2-pin.is-lit`)).toBeAttached();

    // the chosen card glides to the middle of its row first: tap it where it comes to rest
    await expect.poll(() => row(page).evaluate((el, cid) => {
      const k = (el.querySelector(`[data-explore-id="${cid}"]`) as HTMLElement).getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return Math.abs(k.left + k.width / 2 - (r.left + r.width / 2));
    }, id), { timeout: 3000 }).toBeLessThan(4);
    const c = (await card.boundingBox())!;
    await tapTouch(cdp, { x: c.x + c.width / 2, y: c.y + c.height / 2 });
    const lowered = page.locator("[data-mv2='pinpeek']:not([data-raised]):not([hidden])");
    await expect(lowered).toBeVisible();
    await expect(page.locator("[data-mv2='pinpeek-details']")).toHaveCount(0);
    const sel = lowered.locator("[data-mv2='xcard'][data-selected]").first();
    await expect(sel).toBeVisible();
    await page.waitForTimeout(700);
    const s = (await sel.boundingBox())!;
    await tapTouch(cdp, { x: s.x + s.width / 2, y: s.y + s.height / 2 });
    await expect(page.locator("[data-mv2='pinpeek'][data-raised]:not([hidden])")).toBeVisible();
    await expect(page.locator("[data-mv2='pinpeek-details']")).toBeVisible();
  });
});

test.describe("phone hierarchy", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("Explore's intro stays compact on a phone, and the first card is above the fold", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/", 1);
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
    const intro = page.locator("[data-screen='explore'] [data-mv2='xs-intro']");
    await expect(intro).toBeVisible();
    expect((await intro.boundingBox())!.height).toBeLessThanOrEqual(300);
    const firstCard = page.locator("[data-screen='explore'] [data-mv2='xs-card']").first();
    await expect(firstCard).toBeVisible();
    expect((await firstCard.boundingBox())!.y).toBeLessThan(844);
  });

  for (const width of [360, 390]) {
    test(`a long page title wraps instead of being cut at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await mockMapNetwork(page);
      await openMap(page, "/", 1);
      await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("community"));
      const header = page.locator("[data-cc='page-header']").first();
      await expect(header).toBeVisible();
      const cut = await header.locator("h2").evaluate((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth);
      expect(cut).toBe(false);
      const action = header.locator("[data-cc='page-header-action']");
      if (await action.count()) {
        const a = (await action.boundingBox())!;
        const t = (await header.locator("h2").boundingBox())!;
        expect(a.y).toBeGreaterThanOrEqual(t.y + t.height - 1); // its own row, under the title
      }
    });
  }
});
