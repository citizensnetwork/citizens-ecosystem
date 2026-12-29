import { expect, test, type Page, type TestInfo } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXED_NOW, PIN_LISTING, closePinPeek, makeCoverageSeed, mapSettled, mockMapNetwork, openExploreAll, openListing, openMap, routeCoverFixtures, withCoverFixtures } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Connect on a computer (founder, 2026-12-28: "Are there any parts of all the app that aren't responsive to desktop view?"): the page
//  uses its width, what opens stands beside the page or the map, and a mouse gets arrows on the rows. What a phone shows is held by the
//  other specs. PC_SHOTS=<folder> keeps the pictures. Invented names only.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
/** Every kind of listing, all with a photo; four of the gatherings are new this week. */
const seedOf = () => {
  const seed = withCoverFixtures(makeCoverageSeed(FIXED_NOW), () => true) as unknown as { contributors: Record<string, string>[]; places: Record<string, string>[]; events: Record<string, string>[] };
  seed.events.slice(0, 4).forEach((e, i) => { e.created_at = new Date(FIXED_NOW - (i + 1) * 86_400_000).toISOString(); });
  return seed;
};
const boxOf = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;

for (const size of [{ width: 1366, height: 768 }, { width: 1920, height: 1080 }]) {
  test.describe(`at ${size.width} px`, () => {
    test.use({ viewport: size });
    const keep = async (page: Page, info: TestInfo, name: string) => {
      await page.waitForTimeout(500);
      const path = process.env.PC_SHOTS ? `${process.env.PC_SHOTS}/${size.width}-${name}.png` : undefined;
      await info.attach(`${size.width}-${name}`, { body: await page.screenshot({ animations: "disabled", path }), contentType: "image/png" });
    };
    const start = async (page: Page, path = "/") => {
      await mockMapNetwork(page, seedOf() as unknown as Seed, routeCoverFixtures);
      if (path === "/") { await openMap(page, "/", 3); await mapSettled(page); } else await page.goto(path);
    };
    const clean = async (page: Page, sel: string) => {
      const found = await new AxeBuilder({ page }).include(sel).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
    };

    test("Explore uses the width, and a listing opens beside it", async ({ page }, info) => {
      await start(page, "/explore");
      const screen = page.locator("[data-screen='explore']");
      await expect(screen.locator(".ex-pop").first()).toBeVisible({ timeout: 20_000 });
      await keep(page, info, "explore");
      // its name, the search and the city stand on one line
      const [name, find, city] = [await boxOf(page, ".ex-h1"), await boxOf(page, ".ex-search"), await boxOf(page, "[data-city]")];
      const middle = (b: { y: number; height: number }) => b.y + b.height / 2;
      expect(Math.abs(middle(name) - middle(find))).toBeLessThan(3);
      expect(Math.abs(middle(city) - middle(find))).toBeLessThan(3);
      expect(find.x).toBeGreaterThan(name.x + name.width);
      expect(city.x).toBeGreaterThan(find.x + find.width);
      // sections stand two beside each other, and none beside a hole: between two that take the whole width there is an even number
      const cells = await page.locator(".ex-cell").evaluateAll((all) => all.map((e) => e.hasAttribute("data-wide")));
      expect(cells.join("|").split("true").every((run) => run.split("|").filter(Boolean).length % 2 === 0)).toBe(true);
      // a photo is as tall as the section beside it
      const short = await screen.locator(".ex-cell:not([data-wide]):has(.ex-cover)").evaluateAll((all) => all.map((e) => {
        const mine = e.getBoundingClientRect();
        const beside = Array.from(e.parentElement!.children).find((o) => o !== e && Math.abs(o.getBoundingClientRect().top - mine.top) < 2)!;
        return beside.getBoundingClientRect().height - e.querySelector(".ex-cover")!.getBoundingClientRect().height;
      }));
      expect(short.filter((px) => px > 2)).toEqual([]);
      expect(await screen.evaluate((e) => e.scrollWidth - e.clientWidth)).toBe(0);
      await clean(page, "[data-screen='explore']");

      // the map lies behind the page, so its credit does not stand on it
      await expect(page.locator(".maplibregl-ctrl-attrib")).toBeHidden();

      const kingdom = screen.locator("[data-card='kingdom']");
      await kingdom.locator("input[type='search']").fill("fixture");
      await expect(kingdom.locator(".kd-cards .ex-ncard").first()).toBeVisible();
      await kingdom.evaluate((e) => e.scrollIntoView({ block: "start" }));
      await keep(page, info, "explore-kingdom");
      // the words on a found card are whole
      expect(await kingdom.locator(".ex-ncard-name b").evaluateAll((all) => all.filter((e) => e.scrollHeight > e.clientHeight + 1).length)).toBe(0);

      await screen.evaluate((e) => { e.scrollTop = 0; });
      await page.locator(".ex-pop").first().click();
      const sheet = page.locator(".ex-sheet");
      await expect.poll(async () => { const b = (await sheet.boundingBox())!; return Math.round(b.x + b.width); }).toBe(size.width);
      const at = (await sheet.boundingBox())!;
      expect([at.y, at.height]).toEqual([0, size.height]);
      expect(at.x).toBeGreaterThan(size.width * 0.5);
      await keep(page, info, "explore-listing");
      await page.locator(".ex-dim").click({ position: { x: 300, y: 300 } });     // a press on the page beside it puts it away
      await expect(sheet).toHaveCount(0);
    });

    test("a mouse gets arrows on a row, only while it goes on that way", async ({ page }, info) => {
      await start(page);
      await openExploreAll(page);
      const row = page.locator(".ex-side:has(> .ex-kinds)");
      const list = row.locator(".ex-hs");
      await expect(row.locator("[data-way='next']")).toBeVisible();
      await expect(row.locator("[data-way='prev']")).toHaveCount(0);
      await row.locator("[data-way='next']").click();
      await expect.poll(() => list.evaluate((e) => e.scrollLeft)).toBeGreaterThan(50);
      await expect(row.locator("[data-way='prev']")).toBeVisible();
      await list.evaluate((e) => { e.scrollLeft = e.scrollWidth; });
      await expect(row.locator("[data-way='next']")).toHaveCount(0);
      await keep(page, info, "row-end");
    });

    test("on the map, what is near and a listing stand at its left, as tall as the screen", async ({ page }, info) => {
      await start(page);
      const near = page.locator("[data-mv2='explore']");
      // low: a box of its own height, whole on the screen
      const low = (await near.boundingBox())!;
      expect(low.y + low.height).toBeLessThan(size.height);
      await keep(page, info, "map");
      await openExploreAll(page);
      const rail = await boxOf(page, ".cn-rail");
      await expect.poll(async () => Math.round((await near.boundingBox())!.x)).toBe(Math.round(rail.x + rail.width));
      const up = (await near.boundingBox())!;
      expect([up.y, up.height]).toEqual([0, size.height]);
      await expect.poll(async () => (await boxOf(page, "[data-mv2='home-search']")).x).toBeGreaterThan(up.x + up.width);
      await mapSettled(page);
      // the pins of its cards are in the part of the map it leaves open
      const pin = await boxOf(page, ".maplibregl-marker[data-cc-id='" + (await near.locator("[data-near]").first().getAttribute("data-near"))!.split(":")[1] + "']");
      expect(pin.x).toBeGreaterThan(up.x + up.width);
      await keep(page, info, "map-near");
      await clean(page, "[data-mv2='explore']");
      await near.getByRole("button", { name: "Lower this and see the map" }).click();
      await expect(near).toHaveAttribute("data-level", "low");

      await openListing(page, seedOf().places[2].id);
      const panel = page.locator("[data-mv2='pinpeek'][data-raised]");
      await expect.poll(async () => { const b = (await panel.boundingBox())!; return [Math.round(b.x), b.y, b.height]; }).toEqual([Math.round(rail.x + rail.width), 0, size.height]);
      await keep(page, info, "map-listing");
      // the wheel scrolls the listing; at its top it does not put it away
      const body = panel.locator("[data-mv2='pinpeek-body']");
      const at = (await panel.boundingBox())!;
      await page.mouse.move(at.x + at.width / 2, size.height / 2);
      await page.mouse.wheel(0, 300);
      await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBeGreaterThan(50);
      await page.mouse.wheel(0, -900);
      await expect.poll(() => body.evaluate((e) => e.scrollTop)).toBe(0);
      await page.mouse.wheel(0, -300);
      await expect(page.locator(PIN_LISTING)).toBeVisible();
      await closePinPeek(page);
    });

    test("the way back from the map stands under its search", async ({ page }, info) => {
      await start(page, "/explore");
      await page.locator(".ex-pop").first().click();
      await page.locator(".ex-sheet [data-act='map']").click();
      const back = page.locator(".ex-backto");
      await expect(back).toBeVisible({ timeout: 20_000 });
      await expect.poll(async () => (await boxOf(page, ".ex-backto")).x).toBeGreaterThan(300);
      const [pill, find] = [await boxOf(page, ".ex-backto"), await boxOf(page, "[data-mv2='home-search']")];
      expect(pill.y).toBeGreaterThanOrEqual(find.y + find.height);
      await keep(page, info, "map-back");
    });

    test("a page: its cover is a band, and what there is stands beside who it is", async ({ page }, info) => {
      const seed = seedOf();
      await start(page, `/p/${seed.places[0].id}`);
      await expect(page.locator("[data-mv2='cp-title'] h1")).toBeVisible({ timeout: 20_000 });
      const [cover, head, panel] = [await boxOf(page, "[data-mv2='cp-bg']"), await boxOf(page, "[data-mv2='cp-head']"), await boxOf(page, "[data-mv2='cp-panel']")];
      expect(cover.height).toBeLessThan(size.height * 0.5);
      expect(panel.x).toBeGreaterThan(head.x + head.width);
      expect(panel.y).toBeLessThan(size.height * 0.6);
      // the words on its buttons are whole
      expect(await page.locator("[data-mv2='cp-head'] [data-mv2='hero-tile'] > span").evaluateAll((all) => all.filter((e) => e.scrollWidth > e.clientWidth).map((e) => e.textContent))).toEqual([]);
      await keep(page, info, "place");
      await page.goto("/me");
      await expect(page.locator(".me-hero")).toBeVisible();
      await keep(page, info, "me");
    });
  });
}
