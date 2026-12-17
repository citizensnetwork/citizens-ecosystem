import { test, expect, type Page, type Route } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, makeCoverageSeed, FIXED_NOW, ALL_EVENT_CATS, ALL_PLACE_CATS } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Category carousels in the pull-up + "only what is populated" (founder, 2026-12-16).
//  Population = what the loaded pool holds (the cards come from the same pool), whatever the distance or the map's view.
//  A category with nothing has no Where to… tile, no tab and no carousel; while the feeds arrive nothing is drawn but quiet
//  placeholders; one carousel per populated category straight after Near & now, in Where to… order.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const panel = (page: Page) => page.locator("[data-mv2='explore']");
const nudge = (page: Page) => page.locator("[data-mv2='explore-nudge']");
const zoom = (page: Page) => page.evaluate(() => (window as unknown as { __ccMap: { getZoom(): number } }).__ccMap.getZoom());

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const sparse = () => makeSeed({ contributors: 4, places: 4, events: 3, now: FIXED_NOW, spread: 0.02, seed: 23, eventCats: ["worship-prayer"], placeCats: ["churches-ministries"] }) as unknown as Seed;
const full = () => makeCoverageSeed(FIXED_NOW) as unknown as Seed;

async function openPanel(page: Page, seed: Seed, extra?: (p: Page) => Promise<void>) {
  await mockMapNetwork(page, seed, extra);
  await openMap(page, "/", 3);
}
async function raise(page: Page) {
  await nudge(page).click();
  await page.getByRole("button", { name: "Show all rows" }).click();
  await expect(panel(page)).toHaveAttribute("data-open", "");
}
const tileIds = (page: Page) => page.locator("[data-mv2='where-block'] button[data-tile]").evaluateAll((els) => els.map((e) => e.getAttribute("data-tile")));
const catIds = (page: Page) => page.locator("section[data-mv2='xsec'][data-sec^='cat-']").evaluateAll((els) => els.map((e) => e.getAttribute("data-sec")));

test.describe("only populated categories (phone)", () => {
  test("Where to… and the carousels show a category that has something, and none that is empty", async ({ page }) => {
    await openPanel(page, sparse());
    await nudge(page).click();
    await expect(panel(page)).toHaveAttribute("data-mode", "strip");
    expect(await tileIds(page)).toEqual(["church", "pray"]);
    await expect(page.locator("[data-mv2='where-block'] [data-skeleton]")).toHaveCount(0);
    await page.getByRole("button", { name: "Show all rows" }).click();
    const order = await page.locator("section[data-mv2='xsec']").evaluateAll((els) => els.map((e) => e.getAttribute("data-sec")));
    expect(order[0]).toBe("around");
    expect(order.filter((id) => id!.startsWith("cat-"))).toEqual(["cat-church", "cat-pray"]);
    expect(await catIds(page)).toEqual(["cat-church", "cat-pray"]);
    for (const word of ["Coffee", "Heal", "Shop", "Market", "Social", "Gather", "Bond", "Serve", "Projects"]) {
      await expect(page.locator(`[data-mv2='where-block'] button[data-tile]`, { hasText: word })).toHaveCount(0);
    }
  });

  test("every category type populated: one tile and one carousel each, in Where to… order, right after Near & now", async ({ page }) => {
    await openPanel(page, full());
    await nudge(page).click();
    const tiles = await tileIds(page);
    expect(tiles).toEqual([
      "coffee", "church", "worship", "pray", "gather", "market", "social", "bond", "run", "learn", "serve", "heal", "create", "shop",
    ]);
    expect(ALL_EVENT_CATS.length + ALL_PLACE_CATS.length).toBe(27);
    // Where to… is a language of activities: the audience categories (kids, men, women, youth, members) have listings but no tile
    for (const word of ["Kids", "Men", "Women", "Youth", "Members", "Contributors"]) {
      await expect(page.locator("[data-mv2='where-block'] button[data-tile]", { hasText: new RegExp(`^${word}$`) })).toHaveCount(0);
    }
    await expect(page.locator("[data-mv2='where-block'] button[data-tile='heal']")).toHaveText("Heal");
    await page.getByRole("button", { name: "Show all rows" }).click();
    expect(await catIds(page)).toEqual(tiles.map((t) => "cat-" + t));
    const order = await page.locator("section[data-mv2='xsec']").evaluateAll((els) => els.map((e) => e.getAttribute("data-sec")));
    // Stephen's order: Near & now on top; Weekend, 3 categories, New on Connect, 3, Online, 3, More nearby, then the rest.
    expect(order.filter((id) => !id!.startsWith("cat-"))).toEqual(["around", "weekend", "fresh", "online", "more"]);
    const sizes: number[] = [];
    let run = 0;
    for (const id of order.slice(1)) {
      if (id!.startsWith("cat-")) run += 1;
      else { sizes.push(run); run = 0; }
    }
    sizes.push(run);
    expect(sizes).toEqual([0, 3, 3, 3, tiles.length - 9]);
    expect(order.slice(0, 5)).toEqual(["around", "weekend", "cat-coffee", "cat-church", "cat-worship"]);
  });

  test("Heal appears with a care, health or safe-space listing, and with nothing for it the tile and its carousel are gone", async ({ page }) => {
    const heal = makeSeed({ contributors: 4, places: 4, events: 4, now: FIXED_NOW, spread: 0.02, seed: 23, eventCats: ["care-recovery"], placeCats: ["health-wellness", "safe-spaces"] }) as unknown as Seed;
    await openPanel(page, heal);
    await nudge(page).click();
    expect(await tileIds(page)).toEqual(["heal"]);
    await page.getByRole("button", { name: "Show all rows" }).click();
    expect(await catIds(page)).toEqual(["cat-heal"]);
    await page.locator("[data-sec='cat-heal'] [data-mv2='xsec-go']").click();
    await expect(page.locator("[data-mv2='filter-chip']")).toContainText("Heal");
    await expect(page.getByRole("tab", { name: "Heal" })).toHaveAttribute("aria-selected", "true");
  });

  test("Serve is the volunteer flag, not a category: only a place open to volunteers brings it, in any category", async ({ page }) => {
    const seed = makeSeed({ contributors: 4, places: 4, events: 3, now: FIXED_NOW, spread: 0.02, seed: 23, eventCats: ["worship-prayer"], placeCats: ["hospitality-cafes"] }) as unknown as { places: { volunteer_openings: boolean }[] };
    seed.places[0].volunteer_openings = true;
    await openPanel(page, seed as unknown as Seed);
    await nudge(page).click();
    expect(await tileIds(page)).toEqual(["coffee", "pray", "serve"]);
    await page.getByRole("button", { name: "Show all rows" }).click();
    await page.locator("[data-sec='cat-serve'] [data-mv2='xsec-go']").click();
    await expect(page.locator("[data-mv2='filter-chip']")).toContainText("Serve");
    await expect(page.getByRole("tab", { name: "Serve" })).toHaveAttribute("aria-selected", "true");
  });

  test("outreach and upliftment places that are not open to volunteers bring no Serve tile", async ({ page }) => {
    const seed = makeSeed({ contributors: 4, places: 4, events: 3, now: FIXED_NOW, spread: 0.02, seed: 23, eventCats: ["outreach-missions", "community-upliftment"], placeCats: ["churches-ministries"] }) as unknown as Seed;
    await openPanel(page, seed);
    await nudge(page).click();
    expect(await tileIds(page)).toEqual(["church"]);
  });

  test("no Heal tile and no Heal carousel while nothing in care, health, safe spaces, retreats or clinics is listed", async ({ page }) => {
    await openPanel(page, sparse());
    await nudge(page).click();
    await expect(page.locator("[data-mv2='where-block'] button[data-tile='heal']")).toHaveCount(0);
    await page.getByRole("button", { name: "Show all rows" }).click();
    await expect(page.locator("section[data-sec='cat-heal']")).toHaveCount(0);
  });

  test("an empty category does not use up one of the three places: the next populated one fills in", async ({ page }) => {
    const seed = full() as unknown as { places: { category_id?: string; category?: string }[]; events: { category?: string }[] };
    seed.events = seed.events.filter((e) => e.category !== "worship-prayer");
    await openPanel(page, seed as unknown as Seed);
    await raise(page);
    const order = await page.locator("section[data-mv2='xsec']").evaluateAll((els) => els.map((e) => e.getAttribute("data-sec")));
    const afterWeekend = order.slice(order.indexOf("weekend") + 1, order.indexOf("fresh"));
    expect(afterWeekend.length).toBe(3);
    expect(afterWeekend.every((id) => id!.startsWith("cat-"))).toBe(true);
  });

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

  test("a category carousel is a row like Near & now: first tap chooses it and zooms to 14, the second opens the lowered pull-up", async ({ page }) => {
    await openPanel(page, full());
    await raise(page);
    const card = page.locator("[data-row='cat-coffee'] [data-mv2='xcard']").first();
    await card.scrollIntoViewIfNeeded();
    const id = await card.getAttribute("data-explore-id");
    await card.click();
    await expect(panel(page)).toHaveAttribute("data-mode", "focus");
    await expect(page.locator("[data-mv2='filter-chip']")).toContainText("Coffee");
    await expect(page.getByRole("tab", { name: "Coffee" })).toHaveAttribute("aria-selected", "true");
    await expect(page.locator(`[data-row='cat-coffee'] [data-explore-id='${id}'][data-selected]`)).toBeVisible();
    await expect.poll(() => zoom(page), { timeout: 8000 }).toBeGreaterThan(13.5);
    const tabs = page.locator("[data-mv2='explore-tiles'][data-tabs] [data-tab]");
    expect(await tabs.count()).toBeGreaterThan(5);
    await page.locator(`[data-row='cat-coffee'] [data-explore-id='${id}']`).click();
    await expect(page.locator("[data-mv2='pinpeek']:not([hidden])")).toBeVisible();
  });

  test("the category carousels draw their cards only when they near the screen, and never change the scroll length", async ({ page }) => {
    await openPanel(page, full());
    await raise(page);
    await page.waitForTimeout(300);
    const holds = page.locator("[data-mv2='xrow-hold']");
    expect(await holds.count()).toBeGreaterThan(3);
    const scroller = page.locator("[data-mv2='explore-scroll']");
    const before = await scroller.evaluate((e) => e.scrollHeight);
    // the rows far below are not drawn yet; they are, once the person scrolls down to them
    for (let y = 0; y < before + 400; y += 350) {
      await scroller.evaluate((e, top) => { e.scrollTop = top; }, y);
      await page.waitForTimeout(120);
    }
    await expect(holds).toHaveCount(0, { timeout: 5000 });
    const after = await scroller.evaluate((e) => e.scrollHeight);
    expect(Math.abs(after - before)).toBeLessThanOrEqual(2);
  });

  test("while the feeds arrive no tile or carousel is drawn, only placeholders; then the populated ones appear", async ({ page }) => {
    const seed = sparse();
    await openPanel(page, seed, async (p) => {
      await p.route("**/api/v1/events?**", async (route: Route) => {
        await new Promise((r) => setTimeout(r, 2500));
        await route.fulfill({ json: { data: seed!.events, meta: { count: seed!.events.length, limit: 100, offset: 0 } } });
      });
    });
    await nudge(page).click();
    await expect(page.locator("[data-mv2='where-block'] [data-skeleton]")).toHaveCount(5);
    await expect(page.locator("[data-mv2='where-block'] button[data-tile]")).toHaveCount(0);
    await expect(page.locator("[data-mv2='where-block'] button[data-tile]")).toHaveCount(2, { timeout: 8000 });
    await expect(page.locator("[data-mv2='where-block'] [data-skeleton]")).toHaveCount(0);
  });

  test("the panel has no Explore more button; the raised pin pull-up keeps a compact one (its nav is hidden)", async ({ page }) => {
    await openPanel(page, full());
    await raise(page);
    await expect(page.locator("[data-mv2='explore'] [data-mv2='explore-more']")).toHaveCount(0);
    await page.locator("[data-mv2='explore-dock'] [data-nav='map']").click();
    await expect(panel(page)).toHaveAttribute("data-mode", "rest");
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
