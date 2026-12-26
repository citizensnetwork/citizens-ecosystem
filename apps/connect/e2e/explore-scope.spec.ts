import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, smallSeed, FIXED_NOW, type MapSeed } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Explore's city scope and honest empty states (QA 2026-11-25, CCQA-0002/0003; founder: 35 km).
//  Explore "Pretoria" used to list places in another city, and a search that found nothing left a blank page.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown>;
const JOBURG_PLACE = "Far Place in Johannesburg";
const ONLINE_ONE = "Online Fellowship Fixture";

function seedWithFarAndOnline(): MapSeed {
  const seed = smallSeed(FIXED_NOW) as MapSeed & { places: Row[]; contributors: Row[] };
  const far = { ...(seed.places[0] as Row), id: "e2e00000-0000-4000-8000-00000000f001", name: JOBURG_PLACE, latitude: -26.2041, longitude: 28.0473, address: "1 Main Road, Johannesburg" };
  seed.places.push(far);
  const online = { ...(seed.contributors[0] as Row), id: "e2e00000-0000-4000-8000-00000000f002", contributor_slug: "online-fellowship-fixture", full_name: ONLINE_ONE, physical_latitude: null, physical_longitude: null, physical_address: null, no_fixed_location: true };
  seed.contributors.push(online);
  return seed;
}

async function openExplore(page: Page) {
  await mockMapNetwork(page, seedWithFarAndOnline());
  await openMap(page, "/", 1); // the map looks at the fixture town, Pretoria
  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
  await expect(page.locator("[data-screen='explore']")).toBeVisible();
}
const search = (page: Page) => page.getByRole("searchbox", { name: "Search everything in Connect" });
const found = (page: Page, name: string) => page.locator("[data-screen='explore']").getByRole("button", { name: new RegExp(name) });

test("Explore keeps to the city within 35 km, and can widen to all of South Africa", async ({ page }) => {
  await openExplore(page);
  const city = page.locator("[data-screen='explore'] [data-city]");
  await expect(city).toHaveText("Pretoria");
  await search(page).fill("Far Place");
  await expect(found(page, JOBURG_PLACE)).toHaveCount(0);

  await city.click();
  const sheet = page.locator("[data-sheet='city']");
  // only the places there is something near, and the one that is on says so
  await expect(sheet.getByRole("button", { name: /Pretoria/ })).toContainText("Now");
  await expect(sheet.getByRole("button", { name: /Johannesburg/ })).toBeVisible();
  await expect(sheet.getByRole("button", { name: /Cape Town/ })).toHaveCount(0);
  await sheet.getByRole("button", { name: /All of South Africa/ }).click();
  await expect(city).toHaveText("All of South Africa");
  await expect(found(page, JOBURG_PLACE)).toHaveCount(1);
});

test("a listing with no pin is never hidden by the city", async ({ page }) => {
  await openExplore(page);
  await search(page).fill("Online Fellowship");
  await expect(found(page, ONLINE_ONE)).toHaveCount(1);
});

test("a search that finds nothing says so and offers to keep looking", async ({ page }) => {
  await openExplore(page);
  await search(page).fill("zzqx nothing");
  await expect(page.getByRole("heading", { name: "Nothing yet" })).toBeVisible();
  await page.getByRole("button", { name: "Let me know when someone does" }).click();
  const sheet = page.locator("[data-sheet^='eye']");
  await sheet.getByRole("button", { name: "zzqx nothing" }).click();
  await sheet.getByRole("button", { name: "Keep an eye out" }).click();
  await expect(sheet).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cc_explore") || "{}").eye.words)).toEqual(["zzqx nothing"]);
});
