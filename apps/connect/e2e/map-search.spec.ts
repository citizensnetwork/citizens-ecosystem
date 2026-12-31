import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FIXED_NOW, makeSeed, mapSettled, mockMapNetwork, openMap } from "./support/map-v2";
import { scanTheme, setLook } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  The map's search is Explore's search, and looks like it (founder, 2026-12-31, his yes to the drawing "Search on the Map"): tags of
//  what is listed, answers that grow out of the bar with their pins on the map, a press on the map that folds them, and "Ask for it".
//  Hermetic: invented names only.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown> & { id: string };
type Seed = { contributors: Row[]; places: Row[]; events: Row[] };
const field = (page: Page) => page.getByRole("searchbox", { name: "Find it in the Kingdom" });
const tray = (page: Page) => page.getByRole("region", { name: "What we found" });
const tag = (page: Page, id: string) => page.locator(`[data-mv2='home-top'] [data-kind='${id}']`);
const pins = (page: Page) => page.locator(".maplibregl-marker[data-cc-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-cc-id")!).sort());

/** A fellowship by its kind, a joinery by its own words, and a trail that says neither. */
async function open(page: Page) {
  const seed = makeSeed({ contributors: 2, places: 3, events: 0, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;
  const [kind, told, other] = seed.places;
  Object.assign(kind, { name: "Fixture Riverside", category: "churches-ministries", description: "", address: "Lynnwood, Pretoria" });
  Object.assign(told, { name: "Fixture Joinery", category: "christian-businesses", description: "Makes church furniture", address: "Silverton, Pretoria" });
  Object.assign(other, { name: "Fixture Trail", category: "recreation-sport", description: "A weekly challenge", address: "Waterkloof, Pretoria" });
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 3);
  await mapSettled(page);
  return { kind: kind.id, told: told.id, other: other.id, all: seed.places.map((p) => p.id).sort() };
}

for (const look of ["light", "dark"] as const) {
  test.describe(`on a phone (${look})`, () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("each state in turn", async ({ page }) => {
      await setLook(page, look);
      const is = await open(page);
      const check = async (name: string) => {
        await expect.poll(() => page.locator("[data-mv2='home-top']").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState !== "finished").length)).toBe(0);
        const found = await new AxeBuilder({ page }).include("[data-mv2='home-top']").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
        await expect.poll(() => scanTheme(page, "[data-mv2='home-top']"), { timeout: 6_000 }).toEqual([]);
        expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
      };

      // open: the keyboard's field, and only the kinds that have something in them
      await page.getByRole("button", { name: "Search", exact: true }).click();
      await expect(field(page)).toBeFocused();
      await expect(tag(page, "worship")).toBeVisible();
      await expect(tag(page, "learn")).toHaveCount(0);
      await expect(tray(page)).toHaveCount(0);
      await check("open");
      // the bar's line is the crown's own line, and the bar stands as tall as the crown (founder, 2026-12-31)
      const line = (sel: string) => page.locator(sel).evaluate((el) => { const s = getComputedStyle(el); return [s.borderTopWidth, s.borderTopColor, s.boxShadow.includes("0px 0px 0px")]; });
      expect(await line("[data-mv2='home-top'] .kd-bar")).toEqual(["1px", (await line(".cn-phone-crown"))[1], false]);
      expect(await page.getByRole("button", { name: "Close search" }).evaluate((el) => getComputedStyle(el).backdropFilter)).toBe("none");   // frost there blurs the line away
      const crown = (await page.locator(".cn-phone-crown").boundingBox())!, bar = (await page.locator("[data-mv2='home-top'] .kd-bar").boundingBox())!;
      expect(Math.abs(crown.y + crown.height / 2 - (bar.y + bar.height / 2))).toBeLessThanOrEqual(1);
      expect(Math.abs(crown.height - bar.height)).toBeLessThanOrEqual(2);

      // answers: by its kind and by its own words, their pins alone on the map, under the tray and above the nav
      await field(page).fill("church");
      await expect(tray(page).getByRole("button", { name: /Fixture Riverside/ })).toBeVisible();
      await expect(tray(page).getByRole("button", { name: /Fixture Joinery/ })).toBeVisible();
      await expect.poll(() => pins(page)).toEqual([is.kind, is.told].sort());
      const clear = async () => {
        const top = (await page.locator(".kd-tray").boundingBox())!;
        const nav = (await page.locator("[data-mv2='explore-dock']").boundingBox())!;
        const at = await page.locator(".maplibregl-marker[data-cc-id]").evaluateAll((els) => els.map((el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }));
        return at.every((p) => p.y > top.y + top.height && p.y < nav.y && p.x > 0 && p.x < 390);
      };
      await expect.poll(clear, { timeout: 8_000 }).toBe(true);
      await check("answers");
      await tag(page, "biz").click();
      await expect(tag(page, "biz")).toHaveAttribute("aria-pressed", "true");
      await expect.poll(() => pins(page)).toEqual([is.told]);
      await tag(page, "all").click();
      await expect.poll(() => pins(page)).toEqual([is.kind, is.told].sort());

      // a press on the map folds the answers and keeps their pins
      await page.touchscreen.tap(60, 700);
      await expect(tray(page)).toHaveText(/^\d+ foundShow$/);
      expect(await pins(page)).toEqual([is.kind, is.told].sort());
      await check("folded");
      await tray(page).getByRole("button", { name: "Show" }).click();

      // an answer opens as a pin does, and one Back is the answers again
      await tray(page).getByRole("button", { name: /Fixture Joinery/ }).click();
      await expect(page.locator("[data-mv2='pinpeek'] [data-listing]")).toHaveAttribute("data-listing", "place:" + is.told);
      await page.goBack();
      await expect(page.locator("[data-mv2='pinpeek']")).toHaveCount(0);
      await expect(tray(page).getByRole("button", { name: /Fixture Joinery/ })).toBeVisible();
      await expect(field(page)).toHaveValue("church");

      // not here: never a word inside another one, and a way to ask
      await field(page).fill("hall");
      await expect(tray(page).getByRole("heading", { name: "No hall here yet" })).toBeVisible();
      await expect.poll(() => pins(page)).toEqual([]);
      await check("none");
      await tray(page).getByRole("button", { name: "Ask for it" }).click();
      await expect(tray(page).getByRole("textbox", { name: "What are you looking for?" })).toHaveValue("hall");
      await check("ask");
      await page.goBack();
      await expect(tray(page).getByRole("button", { name: "Ask for it" })).toBeVisible();

      // the X puts it all away, and the map holds everything again
      await page.getByRole("button", { name: "Close search" }).click();
      await expect(field(page)).toHaveCount(0);
      await expect.poll(() => pins(page)).toEqual(is.all);
    });
  });
}

test.describe("on a computer", () => {
  test.use({ viewport: { width: 1366, height: 768 } });
  test("a tag is a search too, and its pins stand beside the answers", async ({ page }) => {
    const is = await open(page);
    await field(page).click();
    await tag(page, "worship").click();
    await expect(tray(page).getByRole("button", { name: /Fixture Riverside/ })).toBeVisible();
    await expect.poll(() => pins(page)).toEqual([is.kind]);
    await expect.poll(async () => {
      const box = (await page.locator(".kd-tray").boundingBox())!;
      const pin = (await page.locator(".maplibregl-marker[data-cc-id]").first().boundingBox())!;
      return pin.x > box.x + box.width;
    }, { timeout: 8_000 }).toBe(true);
    await tag(page, "worship").click();
    await expect(tray(page)).toHaveCount(0);
    await expect.poll(() => pins(page)).toEqual(is.all);
  });
});
