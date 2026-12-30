import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { openPortalWorld, OWNER, PLACE } from "./support/portal-world";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, openPinSheet, FIXED_NOW, type MapSeed } from "./support/map-v2";

// Founder, 2026-12-17: the Contributor chooses which connected-account items show in the Explore pull-up. The Contributor's own
// page keeps showing all of them. (Migration 213, proposed: the public API says `in_explore` per item.)

const DAY = 86_400_000;

const item = (n: number, inExplore?: boolean) => ({
  id: "vid" + n, kind: "video", title: "Sunday sermon " + n, url: "https://www.youtube.com/watch?v=vid" + n,
  thumbnail: `https://i.ytimg.com/vi/vid${n}/mqdefault.jpg`, published_at: new Date(FIXED_NOW - n * DAY).toISOString(), starts_at: null,
  ...(inExplore === undefined ? {} : { in_explore: inExplore }),
});
const social = (items: unknown[]) => ({ youtube: { title: "Fixture TV", url: "https://www.youtube.com/@fixturetv", handle: "fixturetv", verified: true, items } });

async function openContributor(page: Page, items: unknown[]) {
  const seed: MapSeed = smallSeed(FIXED_NOW);
  const owner = (seed.contributors[0] as { id: string }).id;
  (seed.places as { created_by: string }[]).forEach((p) => { p.created_by = owner; });
  (seed.events as unknown as { created_by: string }[]).forEach((e) => { e.created_by = owner; });
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { followers: 1250, social: social(items), services: [], moments: [], past: 0 });
  await openMap(page, "/?map=v2", 5);
  await openPinSheet(page, owner);
  return seed;
}

test.describe("The pull-up and the owner's choice of social items", () => {
  test("the Socials tab of the pull-up leaves out the items the owner turned off; the page keeps them all", async ({ page }) => {
    await openContributor(page, [item(1, true), item(2, false), item(3, true)]);
    const sheet = page.locator("[data-mv2='sheet']");
    await sheet.getByRole("tab", { name: "Socials" }).click();
    const block = sheet.locator("[data-mv2='social'][data-social='youtube']");
    await expect(block).toBeVisible({ timeout: 15_000 });
    await expect(block).toContainText("Sunday sermon 1");
    await expect(block).toContainText("Sunday sermon 3");
    await expect(block).not.toContainText("Sunday sermon 2");
    await page.screenshot({ path: "test-results/c-pullup-socials.png" });
  });

  test("an account with no choice recorded (before the migration) shows every item", async ({ page }) => {
    await openContributor(page, [item(1), item(2), item(3)]);
    const sheet = page.locator("[data-mv2='sheet']");
    await sheet.getByRole("tab", { name: "Socials" }).click();
    const block = sheet.locator("[data-mv2='social'][data-social='youtube']");
    for (const n of [1, 2, 3]) await expect(block).toContainText("Sunday sermon " + n);
  });

  test("the Contributor's own page lists every item, chosen or not", async ({ page }) => {
    const seed = await openContributor(page, [item(1, true), item(2, false), item(3, true)]);
    await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("profile", { id }), (seed.contributors[0] as { id: string }).id);
    const profile = page.locator("[data-screen='profile']");
    await expect(profile.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    await profile.getByRole("tab", { name: "Socials" }).click();
    const strip = profile.locator("[data-section='social-posts']");
    await strip.locator("[data-mv2='row-fold']").click();
    for (const n of [1, 2, 3]) await expect(strip).toContainText("Sunday sermon " + n);
  });
});

test.describe("The owner's choice, in the portal", () => {
  test.use({ bypassCSP: true });

  test("each item has a switch for the map; turning one off sends only that choice, and the count follows", async ({ page }) => {
    const OWNER = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "owner@social.example", fullName: "Social Owner" };
    let items = [item(1, true), item(2, true), item(3, false)];
    const patches: Record<string, unknown>[] = [];
    const card = () => ({
      can_manage: true, configured: true, automation_on: true, meta_configured: false, tiktok_configured: false, facebook: null, instagram: null, tiktok: null,
      youtube: { ...social(items).youtube, status: "active", last_status: "3 recent videos", last_synced_at: new Date().toISOString(), livestreams: false },
    });
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
    await signInToFakeProject(page, { user: OWNER, profile: { role: "contributor", contributor_status: "approved" } });
    await page.route(`${FAKE_PROJECT}/rest/v1/contributors**`, (r: Route) => {
      const req = r.request();
      if (req.method() === "OPTIONS") return r.fallback();
      const wantsObject = (req.headers().accept ?? "").includes("vnd.pgrst.object");
      const row = { id: OWNER.id, full_name: OWNER.fullName, contributor_status: "approved", contributor_slug: "social-owner", contributor_kind: "ministry", category: "churches-ministries", gallery_urls: [], cover_photo_urls: [] };
      return r.fulfill({ json: wantsObject ? row : [row], headers: FAKE_PROJECT_CORS });
    });
    await page.route("**/api/contributor/social-owner/social-accounts", async (r: Route) => {
      if (r.request().method() === "PATCH") {
        const body = r.request().postDataJSON() as { item: string; show_in_explore: boolean };
        patches.push(body);
        items = items.map((i) => (i.id === body.item ? { ...i, in_explore: body.show_in_explore } : i));
      }
      return r.fulfill({ json: card() });
    });
    await page.goto("/dashboard/accounts");
    await page.getByRole("dialog").locator("[data-account-row='youtube']").click({ timeout: 20_000 });
    const choose = page.getByRole("button", { name: /^Choose what shows on the map/ });
    await expect(choose).toContainText("2 of 3");
    await choose.click();
    const box = page.locator("[data-explore-choice='youtube']");
    await expect(box.getByRole("status")).toHaveText("2 of 3 show on the map.");
    await page.screenshot({ path: "test-results/c-owner-card.png" });
    await box.getByRole("switch", { name: "Sunday sermon 1" }).click();
    await expect(box.getByRole("status")).toHaveText("1 of 3 show on the map.");
    expect(patches).toEqual([{ platform: "youtube", item: "vid1", show_in_explore: false }]);
    await expect(box.getByRole("switch", { name: "Sunday sermon 3" })).toHaveAttribute("aria-checked", "false");
  });
});

// Founder, 2026-12-29: "make the posts sideways scrollable in their own carousel like the other socials". Folded like them too.
test.describe("Their own posts", () => {
  test.use({ bypassCSP: true });
  for (const where of ["profile", "place"]) test(`are one sideways row that folds, on the ${where}'s page`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const news = [1, 2, 3, 4].map((n) => ({ id: `d0000000-0000-4000-8000-00000000000${n}`, contributor_id: OWNER.id, title: `Post ${n}`, body: "What we baked this week.", image_url: n % 2 ? `https://img.example/n${n}.svg` : null, post_date: `2026-12-0${n}` }));
    await openPortalWorld(page, { news });
    await page.goto("/");
    await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(([to, id]) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go(to, { id }), [where, where === "place" ? PLACE : OWNER.id] as const);
    const screen = page.locator(`[data-screen='${where}']`);
    await screen.getByRole("tab", { name: "Socials" }).click();
    const row = screen.locator(where === "place" ? "[data-section='posts']" : "[data-section='blog']");
    const fold = row.getByRole("button", { name: "Posts" });
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(row.locator("[data-mv2='cp-post-card']")).toHaveCount(0);
    await fold.click();
    const cards = row.locator("[data-mv2='cp-post-card']");
    await expect(cards).toHaveCount(4);
    // side by side, and the page itself never moves sideways
    const tops = await cards.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await row.locator("[data-layout='row']").evaluate((el) => el.scrollWidth > el.clientWidth + 100)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await cards.first().click();
    await expect(page.getByRole("dialog")).toContainText("What we baked this week.");
    await page.keyboard.press("Escape");
    await fold.click();
    await expect(cards).toHaveCount(0);
  });
});
