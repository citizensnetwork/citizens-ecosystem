import { test, expect } from "@playwright/test";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, openListing, FIXED_NOW, type MapSeed, PIN_LISTING } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  "See full page" in the pull-up of a selected pin (founder spec, 2026-12-17): a Contributor opens their page; a Place opens its own full page
//  and an Event its own full page (a pop-up over the blurred map on a wide window, a screen of its own on a phone). Each one
//  says who runs it, with their picture and name as the link to the Contributor's page.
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

test.describe("Full page", () => {
  for (const kind of ["place", "event"] as const) {
    test(`a ${kind} run by a Contributor opens its own page, with a link to the Contributor`, async ({ page }) => {
      const seed = seedOwned();
      await openWith(page, seed);
      const target = (kind === "place" ? seed.places : seed.events)[0] as { id: string };
      await openListing(page, target.id);
      await page.locator(PIN_LISTING).getByRole("button", { name: kind === "event" ? "Full event" : "Full page", exact: true }).click();
      await expect(page).toHaveURL(new RegExp(kind === "place" ? "/p/" : "/e/"));
      const screen = page.locator(`[data-screen='${kind}']`);
      await expect(screen).toBeVisible();
      const owner = seed.contributors[0] as { contributor_slug: string; full_name: string };
      await screen.getByRole("button", { name: `Open ${owner.full_name}` }).first().click();
      await expect(page).toHaveURL(new RegExp(`/c/${owner.contributor_slug}$`));
      await expect(page.locator("[data-screen='profile']").getByRole("heading", { name: owner.full_name })).toBeVisible();
    });
  }

  test("a Contributor's own pin opens their page", async ({ page }) => {
    const seed = seedOwned();
    await openWith(page, seed);
    const c = seed.contributors[0] as { id: string; contributor_slug: string };
    await openListing(page, c.id);
    await page.locator(PIN_LISTING).getByRole("button", { name: "Full page", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/c/${c.contributor_slug}$`));
    await expect(page.locator("[data-screen='profile']")).toBeVisible();
  });

  test("a place with no Contributor behind it opens its own page without an owner link", async ({ page }) => {
    const seed = seedOwned();
    (seed.places as { created_by: string | null }[])[0].created_by = "99999999-9999-4999-8999-999999999999";
    await openWith(page, seed);
    await openListing(page, (seed.places[0] as { id: string }).id);
    await page.locator(PIN_LISTING).getByRole("button", { name: "Full page", exact: true }).click();
    await expect(page.locator("[data-screen='place']")).toBeVisible();
    await expect(page).toHaveURL(/\/p\//);
    await expect(page.locator("[data-screen='place'] [data-mv2='cp-by'][data-link]")).toHaveCount(0);
  });
});
