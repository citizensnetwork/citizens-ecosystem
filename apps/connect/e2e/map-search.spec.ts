import { expect, test } from "@playwright/test";
import { FIXED_NOW, makeSeed, mapSettled, mockMapNetwork, openMap } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  The map's search is Explore's search (founder, 2026-12-31): a word that stands only in a listing's kind or in its own words about
//  itself finds it on the map too, and a word is never found inside another one.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown> & { id: string };
type Seed = { contributors: Row[]; places: Row[]; events: Row[] };

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test("finds a listing by its kind and its description, not only by its name", async ({ page }) => {
  const seed = makeSeed({ contributors: 2, places: 3, events: 0, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;
  const [kind, told, other] = seed.places;
  Object.assign(kind, { name: "Fixture Fellowship", category: "churches-ministries", description: "", address: "Lynnwood, Pretoria" });
  Object.assign(told, { name: "Fixture Joinery", category: "christian-businesses", description: "Makes church furniture", address: "Silverton, Pretoria" });
  Object.assign(other, { name: "Fixture Trail", category: "recreation-sport", description: "A weekly challenge", address: "Waterkloof, Pretoria" });
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 3);
  await mapSettled(page);
  const pins = () => page.locator(".maplibregl-marker[data-cc-id]").evaluateAll((els) => els.map((el) => el.getAttribute("data-cc-id")).sort());
  await expect.poll(pins).toEqual(seed.places.map((p) => p.id).sort());

  await page.locator("[data-mv2='home-find']").click();
  const field = page.locator("[data-mv2='home-search'] input");
  await field.fill("church");
  await expect.poll(pins).toEqual([kind.id, told.id].sort());
  await field.fill("hall");
  await expect.poll(pins).toEqual([]);
  await field.fill("trail");
  await expect.poll(pins).toEqual([other.id]);
  await field.fill("");
  await expect.poll(pins).toEqual(seed.places.map((p) => p.id).sort());
});
