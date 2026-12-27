import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, smallSeed, FIXED_NOW, showEdgeArrows } from "./support/map-v2";
import { touchSession, swipe } from "./support/touch";

// The map's side arrows are hidden behind one switch (founder, 2026-12-22); this spec opens Explore or Me with them.
test.beforeEach(async ({ page }) => {
  await showEdgeArrows(page);
});

// ════════════════════════════════════════════════════════════════════
//  Explore, pulled in over the map (founder's design, 2026-11-26; app/connect-explore.tsx, shell.tsx MapStage).
//  The map stays mounted under Explore (the same map object), a swipe left from the Map's right-edge pill pulls Explore in and
//  Back takes it away again. The page itself is the founder's drawing (approved 2026-12-26): only what is listed is drawn, a
//  bubble opens as a card, a listing opens in a sheet, and Show on map is the way there. The old Kingdom Exploration address
//  lands on Explore.
// ════════════════════════════════════════════════════════════════════

const mapId = (page: Page) =>
  page.evaluate(() => {
    const w = window as unknown as { __ccMap?: { __e2eId?: number } };
    if (!w.__ccMap) return null;
    if (!w.__ccMap.__e2eId) w.__ccMap.__e2eId = Math.random();
    return w.__ccMap.__e2eId;
  });
const explore = (page: Page) => page.locator("[data-screen='explore']");
/** Wait until a screen has finished sliding in (its CSS or Web Animations are done), however busy the machine is. */
const slidIn = (page: Page, sel: string) =>
  page.waitForFunction((s) => {
    const el = document.querySelector(s);
    return !!el && el.getAnimations({ subtree: true }).every((a) => a.playState !== "running");
  }, sel);

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("a swipe left from the Map's right edge pulls Explore in over the same map, and Back takes it away", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    const before = await mapId(page);
    await expect(page.locator("[data-mv2='xs-edge'][data-side='right']")).toBeVisible();

    const box = (await page.locator("[data-mv2='xs-edge'][data-side='right']").boundingBox())!;
    const cdp = await touchSession(page);
    const y = box.y + box.height / 2;
    await swipe(cdp, { x: box.x + box.width - 6, y }, 0, { dx: -140, ms: 260, steps: 10 });
    await expect(explore(page)).toBeVisible();
    await expect(explore(page).locator(".ex-top .ex-rd img[src*='citizens-crown']")).toBeVisible();   // the real crown (founder, 2026-12-26)
    await expect(page).toHaveURL(/\/explore$/);
    await expect(explore(page).getByRole("heading", { level: 1 })).toHaveText("What are you looking for?");

    // the map underneath is the same object (not remounted), blurred and out of reach
    expect(await mapId(page)).toBe(before);
    await expect(page.locator("[data-mv2='map-under']")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator("[data-mv2='home']")).not.toHaveAttribute("data-screen", /.+/);

    await page.goBack();
    await expect(explore(page)).toHaveCount(0);
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
    expect(await mapId(page)).toBe(before);
  });

  test("a swipe right on Explore puts it away; a flick from the left edge pulls Me in over the map, and a swipe left puts Me away", async ({ page }) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    const before = await mapId(page);
    const cdp = await touchSession(page);

    // Explore in from the right edge, then a swipe to the right on Explore itself takes it away
    await page.locator("[data-mv2='xs-edge'][data-side='right']").click();
    await expect(explore(page)).toBeVisible();
    // the map behind it is one stretched snapshot, and the live canvas is hidden
    await expect(page.locator("[data-mv2='map-snap']")).toHaveCount(1, { timeout: 10_000 });
    await expect(page.locator(".maplibregl-canvas")).toBeHidden();
    await slidIn(page, "[data-screen='explore']");
    await swipe(cdp, { x: 120, y: 520 }, 0, { dx: 160, ms: 260, steps: 10 });
    await expect(explore(page)).toHaveCount(0);
    await expect(page).not.toHaveURL(/\/explore$/);
    await expect(page.locator(".maplibregl-canvas")).toBeVisible();

    // Me in from the left edge with a swipe to the right (a short fast flick counts too: exploreSurface.test.ts, swipeOf;
    // the test driver's touch timing is too uneven to prove speed here)
    const left = page.locator("[data-mv2='xs-edge'][data-side='left']");
    await expect(left).toBeVisible();
    const box = (await left.boundingBox())!;
    const y = box.y + box.height / 2;
    await swipe(cdp, { x: box.x + 6, y }, 0, { dx: 90, ms: 200, steps: 8 });
    await expect(page.locator("[data-mv2='me-over'] .me-page")).toBeVisible();
    await expect(page).toHaveURL(/\/me$/);
    expect(await mapId(page)).toBe(before);

    // and a swipe to the left takes Me away again (once Me has finished sliding in: until then the touch lands beside it)
    // from plain words: a field and a row that runs off the side keep their own sideways drags
    await slidIn(page, "[data-mv2='me-over']");
    const words = (await page.locator("[data-mv2='me-over'] [data-me='bio']").boundingBox())!;
    await swipe(cdp, { x: 300, y: words.y + words.height / 2 }, 0, { dx: -160, ms: 260, steps: 10 });
    await expect(page.locator("[data-mv2='me-over']")).toHaveCount(0);
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
  });

  const openPage = async (page: Page) => {
    await mockMapNetwork(page, smallSeed(FIXED_NOW));
    await openMap(page, "/", 1);
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
    await expect(explore(page)).toBeVisible();
  };
  const sheet = (page: Page) => page.locator("[data-sheet][role='dialog']");

  test("a listing opens in a sheet; Close gives focus back; Full page opens it; Show on map finds its pin, and Back to Explore returns", async ({ page }) => {
    await openPage(page);
    await page.getByRole("searchbox", { name: "Search everything in Connect" }).fill("Fixture Place");
    const line = explore(page).getByRole("button", { name: /Fixture Place 1/ });
    await line.click();
    await expect(sheet(page)).toBeVisible();
    await expect(sheet(page).getByRole("button", { name: "Close", exact: true })).toBeFocused();
    await expect(sheet(page).getByText("Directions")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await expect(line).toBeFocused();

    await line.click();
    await sheet(page).getByRole("button", { name: "Show on map" }).click();
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
    await expect(sheet(page).getByRole("heading", { name: "Fixture Place 1" })).toBeVisible();
    await expect(sheet(page).getByRole("link", { name: "Directions" })).toBeVisible();
    await expect(page.locator(".mv2-pin.is-selected")).toHaveCount(1);
    await expect(page.locator(".cn-phone-crown")).toBeHidden();
    await page.getByRole("button", { name: "Back to Explore" }).click();
    await expect(explore(page)).toBeVisible();
    // the page is as it was left: the words are still in the search
    await expect(page.getByRole("searchbox", { name: "Search everything in Connect" })).toHaveValue("Fixture Place");
    await explore(page).getByRole("button", { name: /Fixture Place 1/ }).click();
    await sheet(page).getByRole("button", { name: "Full page" }).click();
    await expect(page.locator("[data-screen='place']")).toBeVisible();
  });

  test("a full page says Show on map, never Directions, and its Back is the way back to it", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as unknown as { places: { id: string; name: string }[] };
    await mockMapNetwork(page, seed as never);
    await openMap(page, "/", 1);
    await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("place", { id }), seed.places[0].id);
    const full = page.locator("[data-screen='place']");
    await expect(full).toBeVisible();
    await expect(full.getByText("Directions")).toHaveCount(0);
    const show = full.locator("[data-action='directions']");
    await expect(show).toContainText("Show on map");
    await show.click();
    await expect(sheet(page).getByRole("heading", { name: seed.places[0].name })).toBeVisible();
    await page.locator(".ex-backto").click();
    await expect(full).toBeVisible();
  });

  test("a bubble opens as a card in the page and the minus shuts it; Back clears a search before it leaves Explore", async ({ page }) => {
    await openPage(page);
    const bubble = explore(page).locator("[data-bubble]").first();
    const id = (await bubble.getAttribute("data-bubble"))!;
    await bubble.click();
    const card = explore(page).locator(`[data-card='${id}']`);
    await expect(card).toBeVisible();
    await expect(explore(page).locator(`[data-bubble='${id}']`)).toHaveCount(0);
    await card.getByRole("button", { name: /^Make .+ a bubble again$/ }).click();
    await expect(explore(page).locator(`[data-bubble='${id}']`)).toBeVisible();

    await page.getByRole("searchbox", { name: "Search everything in Connect" }).fill("Fixture");
    await expect(explore(page).getByRole("heading", { name: "Events, places and people" })).toBeVisible();
    await page.goBack();
    await expect(explore(page)).toBeVisible();
    await expect(page.getByRole("searchbox", { name: "Search everything in Connect" })).toHaveValue("");
  });

  test("What's on holds only days with something on, and the next one is chosen", async ({ page }) => {
    await openPage(page);
    const on = explore(page).locator("[data-card='days']");
    const days = on.getByRole("group", { name: "Choose a day" }).getByRole("button");
    expect(await days.count()).toBeGreaterThan(0);
    await expect(days.first()).toHaveAttribute("aria-pressed", "true");
    await expect(on.getByRole("button", { name: /Fixture Gathering/ }).first()).toBeVisible();
    for (let i = 0; i < await days.count(); i++) {
      await days.nth(i).click();
      expect(await on.getByRole("button", { name: /Fixture Gathering/ }).count()).toBeGreaterThan(0);
    }
  });
});

for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }]) {
  test.describe(`the end of Explore at ${viewport.width} px`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("CC-06 the last line of the page is clear of the nav", async ({ page }, info) => {
      await mockMapNetwork(page, smallSeed(FIXED_NOW));
      await openMap(page);
      await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
      await explore(page).evaluate((el) => { el.scrollTop = el.scrollHeight; });
      const last = explore(page).locator("[data-card='family'] a").last();
      await expect.poll(() => last.evaluate((el) => {
        const r = el.getBoundingClientRect();
        const hit = [r.top + 4, r.top + r.height / 2, r.bottom - 4].map((y) => document.elementFromPoint(r.left + r.width / 2, y));
        return hit.every((h) => el.contains(h)) ? "clear" : `covered at ${Math.round(r.top)}-${Math.round(r.bottom)} of ${window.innerHeight}`;
      })).toBe("clear");
      await info.attach("explore-scroll-end.png", { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
    });
  });
}

test("the retired /discover address lands on Explore and rewrites the bar", async ({ page }) => {
  await mockMapNetwork(page, smallSeed(FIXED_NOW));
  await page.goto("/discover");
  await expect(explore(page)).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveURL(/\/explore$/);
});
