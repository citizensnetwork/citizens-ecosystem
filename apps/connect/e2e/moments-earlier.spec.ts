import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17: Moments history on the Contributor's Socials switch. An ended note stays readable by its author only
// (row-level security, migration 188) until cleanup removes it a week after it ended, so "Earlier notes" is the owner's own
// read-only list. Nobody else sees one, and there is no countdown, ring or view count.

test.use({ bypassCSP: true });

const H = 3_600_000;
const ORG = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "hope-harvest", name: "Hope Harvest Outreach" };
const OTHER = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Grace Okafor" };
const OWNER = { id: ORG.id, email: "owner@example.test", fullName: ORG.name };

const PROFILE = {
  id: ORG.id, full_name: ORG.name, contributor_slug: ORG.slug, contributor_kind: "ministry", category: "churches-ministries",
  bio: "Feeding families in Pretoria.", created_at: new Date().toISOString(), physical_address: "Pretoria", followers: 0,
};
const note = (id: string, body: string, ageH: number, endedH: number) => ({
  id, body, image_url: null,
  created_at: new Date(Date.now() - ageH * H).toISOString(),
  expires_at: new Date(Date.now() - endedH * H).toISOString(),
});

async function install(page: Page, user: typeof OWNER | typeof OTHER, earlier: unknown[]) {
  const reads: string[] = [];
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await signInToFakeProject(page, { user, profile: { role: user === OWNER ? "contributor" : "citizen", contributor_status: user === OWNER ? "approved" : "not_applied" } });
  await page.route(/\/api\/v1\/contributors(\?|$)/, (r: Route) => r.fulfill({ json: { data: [PROFILE], meta: {} } }));
  await page.route(`**/api/v1/contributors/${ORG.slug}`, (r: Route) =>
    r.fulfill({ json: { data: { profile: PROFILE, upcoming_events: [], past_events: [], places: [], moments: [], services: [], social: null, counts: {} } } }));
  await page.route(`${FAKE_PROJECT}/rest/v1/moments**`, (r: Route) => {
    if (r.request().method() === "OPTIONS") return r.fallback();
    reads.push(decodeURIComponent(r.request().url()));
    return r.fulfill({ json: earlier, headers: FAKE_PROJECT_CORS });
  });
  return reads;
}

test.describe("Earlier notes on the Contributor's own page", () => {
  test("the owner sees their ended notes under Socials, newest first, read-only", async ({ page }) => {
    const reads = await install(page, OWNER, [note("e1", "Prayer walk went well.", 30, 6), note("e2", "Thank you, volunteers.", 80, 56), note("old", "Too old to show", 400, 376)]);
    await page.goto(`/c/${ORG.slug}`);
    const screen = page.locator("[data-screen='profile']");
    await expect(screen.getByRole("heading", { level: 1, name: ORG.name })).toBeVisible({ timeout: 20_000 });
    await screen.getByRole("tab", { name: "Socials" }).click();
    const section = screen.locator("[data-section='earlier']");
    await expect(section.getByRole("heading", { name: "Earlier notes" })).toBeVisible();
    await expect(section).toContainText("Only you can see these. They clear a week after ending.");
    await expect(section.locator("[data-mv2='post-body']")).toHaveText(["Prayer walk went well.", "Thank you, volunteers."]);
    await expect(section.getByRole("button")).toHaveCount(0);
    await expect(section).not.toContainText(/left|expires|seen by|views/i);
    expect(reads.some((u) => u.includes(`contributor_id=eq.${ORG.id}`))).toBe(true);
    await expect(screen.getByRole("tab", { name: "Socials" })).toHaveAttribute("aria-selected", "true");
    await page.waitForTimeout(1500);
    await page.screenshot({ path: "test-results/g-earlier-notes.png" });
  });

  test("a visitor never asks for them and there is no Socials switch without anything to show", async ({ page }) => {
    const reads = await install(page, OTHER, [note("e1", "Private", 30, 6)]);
    await page.goto(`/c/${ORG.slug}`);
    const screen = page.locator("[data-screen='profile']");
    await expect(screen.getByRole("heading", { level: 1, name: ORG.name })).toBeVisible({ timeout: 20_000 });
    await expect(screen.getByRole("tab", { name: "Socials" })).toHaveCount(0);
    await expect(screen.locator("[data-section='earlier']")).toHaveCount(0);
    expect(reads).toHaveLength(0);
  });

  test("an owner with no ended notes has no Earlier notes section", async ({ page }) => {
    await install(page, OWNER, []);
    await page.goto(`/c/${ORG.slug}`);
    const screen = page.locator("[data-screen='profile']");
    await expect(screen.getByRole("heading", { level: 1, name: ORG.name })).toBeVisible({ timeout: 20_000 });
    await expect(screen.locator("[data-section='earlier']")).toHaveCount(0);
  });
});
