import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, centreOnE2eTown, smallSeed, FIXED_NOW } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Quiet discovery cards (INNOV-03/04, founder's yes of 2026-11-28; app/connect-quiet.tsx).
//  Explore's slot shows one listing (new, or a place or contributor's fair turn) and hides until tomorrow on ×. The weekly card on the map (ON by
//  default) waits for a quiet, settled map, sits top right under Search without covering it, opens Explore on This week,
//  shows once a week and folds away by itself; Settings turns it off. "Starting soon" (OFF by default) wins over it,
//  offers Directions and never comes back once dismissed. The specs freeze Date.now (mockMapNetwork), so "time passing"
//  is the frozen clock moved forward.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown>;
const card = (page: Page) => page.locator("[data-mv2='quiet-host'] [data-mv2='quiet']");
const go = (page: Page, to: string) => page.evaluate((p) => (window as unknown as { __cc: { go: (x: string, q?: object) => void } }).__cc.go(p, {}), to);
/** Let the card's quiet and settle waits pass: move the frozen clock on, then give its once-a-second check a beat. */
async function later(page: Page, ms = 10_000) {
  await page.clock.setFixedTime(FIXED_NOW + ms);
}
const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const overlaps = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

function soonSeed() {
  const seed = smallSeed(FIXED_NOW) as unknown as { contributors: Row[]; places: Row[]; events: Row[] };
  const start = FIXED_NOW + 20 * 60_000;   // 10:20 in Pretoria
  seed.events[0] = { ...seed.events[0], date: new Date(start).toISOString(), end_time: new Date(start + 3_600_000).toISOString() };
  return seed;
}

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("Explore's slot: one thing from this week, × hides it until tomorrow", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await go(page, "explore");
    const slot = page.locator("[data-screen='explore'] [data-mv2='quiet'][data-where='explore']");
    await expect(slot).toBeVisible();
    await expect(slot).toHaveAttribute("data-why", "turn");   // nothing new in the seed: a place or contributor's fair turn
    await expect(slot.getByText("Worth knowing")).toBeVisible();
    // it never repeats an event the This week view already shows below it
    const title = await slot.locator("[data-mv2='quiet-title']").textContent();
    expect(title).not.toMatch(/Gathering/);
    await slot.locator("[data-mv2='quiet-main']").click();
    await expect(page.locator("[data-mv2='xs-preview']")).toBeVisible();
    await page.keyboard.press("Escape");
    await slot.getByRole("button", { name: "Hide until tomorrow" }).click();
    await expect(slot).toHaveCount(0);
    await page.reload();
    await expect(page.locator("[data-screen='explore']")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("[data-mv2='quiet'][data-where='explore']")).toHaveCount(0);
  });

  test("the weekly card waits for a quiet map, sits under Search, opens This week, and shows once a week", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await page.waitForTimeout(1500);
    await expect(card(page)).toHaveCount(0);   // not straight away
    await later(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-kind", "week");
    await expect(card(page).getByText("This week near you")).toBeVisible();
    await expect(card(page).getByText(/2 events/)).toBeVisible();
    await expect(page.locator("[data-mv2='quiet-host']")).toHaveAttribute("role", "status");

    // top right, under the Search button, clear of it and of the nav; soft, not a solid block
    const c = (await card(page).boundingBox())!;
    const find = await box(page, "[data-mv2='home-find']");
    expect(c.y).toBeGreaterThanOrEqual(find.y + find.height);
    expect(c.x + c.width).toBeGreaterThan(390 - 24);
    expect(c.width).toBeLessThan(390 - 24);
    expect((c.width * c.height) / (390 * 844)).toBeLessThan(0.08);   // under 8 % of the screen (the approved spec)
    for (const sel of ["[data-mv2='home-find']", "[data-mv2='explore-dock']", ".cn-phone-crown-btn"]) {
      const n = await page.locator(sel).count();
      if (n) expect(overlaps(c, await box(page, sel))).toBe(false);
    }
    const alpha = await card(page).evaluate((e) => getComputedStyle(e).backgroundColor);
    expect(alpha).toMatch(/color\(srgb [\d. ]+ \/ 0\.8\d*\)|rgba\([\d, ]+0\.8\d*\)/);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/quiet-weekly.png` });

    await card(page).getByRole("button", { name: "See them" }).click();
    await expect(page.locator("[data-screen='explore']")).toBeVisible();
    await expect(page.locator("[data-mv2='xs-view'][aria-pressed='true']")).toContainText("This week");

    // once a week: back on the map, later the same week, it does not come again
    await go(page, "home");
    await later(page, 60_000);
    await page.waitForTimeout(2500);
    await expect(card(page)).toHaveCount(0);
  });

  test("the weekly card folds away by itself, and Settings turns it off", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await later(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveCount(0, { timeout: 16_000 });

    await page.evaluate(() => localStorage.removeItem("cc_quiet_seen"));
    await go(page, "settings");
    await page.locator("[data-group='map']").click();
    const sw = page.locator("[data-setting='map']").getByRole("switch", { name: "Weekly card on the map" });
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "false");
    await go(page, "home");
    await later(page, 30_000);
    await page.waitForTimeout(2500);
    await expect(card(page)).toHaveCount(0);
  });

  test("never while the search is open", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await page.locator("[data-mv2='home-find']").click();
    await later(page);
    await page.waitForTimeout(2500);
    await expect(card(page)).toHaveCount(0);
  });

  test("starting soon is off by default: only the weekly card, even with an event about to start", async ({ page }) => {
    await mockMapNetwork(page, soonSeed());
    await openMap(page, "/", 1);
    await later(page);
    await expect(card(page)).toHaveAttribute("data-kind", "week");
  });

  test("starting soon, switched on: it wins, offers Directions, and × means never again", async ({ page }) => {
    await page.addInitScript(() => {
      if (!sessionStorage.getItem("e2e-soon-set")) {
        sessionStorage.setItem("e2e-soon-set", "1");
        localStorage.setItem("cc_quiet", JSON.stringify({ weekly: true, soon: true }));
      }
    });
    await mockMapNetwork(page, soonSeed());
    await openMap(page, "/", 1);
    await later(page);
    await expect(card(page)).toBeVisible();
    await expect(card(page)).toHaveAttribute("data-kind", "soon");
    await expect(card(page).getByText("Starting at 10:20")).toBeVisible();
    await expect(card(page).getByRole("link", { name: "Directions" })).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=-?\d/);   // the trusted pin's coordinates, on Google Maps itself
    await expect(card(page)).not.toContainText(/hurry|now!|left/i);   // no urgency words
    const sc = (await card(page).boundingBox())!;
    expect((sc.width * sc.height) / (390 * 844)).toBeLessThan(0.08);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/quiet-soon.png` });

    await card(page).getByRole("button", { name: "Not this one" }).click();
    await expect(card(page)).toHaveCount(0);
    // a reload lands on the country view: back to the town, and the dismissed event never returns (the weekly card may)
    await page.reload();
    await expect(page.locator("[data-mv2='home']")).toBeVisible({ timeout: 20_000 });
    await centreOnE2eTown(page);
    await later(page, 30_000);
    await expect(card(page)).toHaveAttribute("data-kind", "week", { timeout: 8_000 });
  });
});
