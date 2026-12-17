import { test, expect } from "@playwright/test";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, openListing, FIXED_NOW, type MapSeed } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  "View Full Profile" on a selected pin opens THE Contributor page (contributor-profile.jsx).
//  A place or event run by a Contributor opens that Contributor's page; one with no Contributor behind it keeps its own page.
// ════════════════════════════════════════════════════════════════════

function seedOwned(): MapSeed {
  const seed = smallSeed(FIXED_NOW);
  const cs = seed.contributors as { id: string }[];
  (seed.places as { created_by: string | null }[]).forEach((p) => { p.created_by = cs[0].id; });
  (seed.events as unknown as { created_by: string | null }[]).forEach((e) => { e.created_by = cs[0].id; });
  return seed;
}

async function openWith(page: import("@playwright/test").Page, seed: MapSeed) {
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed);
  await openMap(page, "/?map=v2", 5);
}

test.describe("View Full Profile", () => {
  for (const kind of ["place", "event"] as const) {
    test(`a ${kind} run by a Contributor opens that Contributor's page`, async ({ page }) => {
      const seed = seedOwned();
      await openWith(page, seed);
      const target = (kind === "place" ? seed.places : seed.events)[0] as { id: string };
      await openListing(page, target.id);
      await page.locator("[data-mv2='view-full']").click();
      const owner = seed.contributors[0] as { contributor_slug: string; full_name: string };
      await expect(page).toHaveURL(new RegExp(`/c/${owner.contributor_slug}$`));
      const profile = page.locator("[data-screen='profile']");
      await expect(profile).toBeVisible();
      await expect(profile.getByRole("heading", { name: owner.full_name })).toBeVisible();
      await expect(page.locator("[data-screen='place'], [data-screen='event']")).toHaveCount(0);
    });
  }

  test("a Contributor's own pin opens their page too", async ({ page }) => {
    const seed = seedOwned();
    await openWith(page, seed);
    const c = seed.contributors[0] as { id: string; contributor_slug: string };
    await openListing(page, c.id);
    await page.locator("[data-mv2='view-full']").click();
    await expect(page).toHaveURL(new RegExp(`/c/${c.contributor_slug}$`));
    await expect(page.locator("[data-screen='profile']")).toBeVisible();
  });

  test("control: a place with no Contributor behind it keeps its own page", async ({ page }) => {
    const seed = seedOwned();
    (seed.places as { created_by: string | null }[])[0].created_by = "99999999-9999-4999-8999-999999999999";
    await openWith(page, seed);
    await openListing(page, (seed.places[0] as { id: string }).id);
    await page.locator("[data-mv2='view-full']").click();
    await expect(page.locator("[data-screen='place']")).toBeVisible();
    await expect(page).toHaveURL(/\/p\//);
  });
});
