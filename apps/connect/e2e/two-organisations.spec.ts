import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// ════════════════════════════════════════════════════════════════════
//  One person, two organisations (migration 229). The person has an id and a name of their own; each organisation has its own. The
//  portal says which one is on screen, everything saved goes to that one, and the choice is still there after a reload.
// ════════════════════════════════════════════════════════════════════

const ANN = { id: "66666666-6666-4666-8666-666666666666", email: "ann@owner.example", fullName: "Ann Baker" };
const KETTLE = { id: "11111111-1111-4111-8111-111111111111", full_name: "Copper Kettle Coffee", contributor_slug: "copper-kettle", contributor_kind: "business", category: "food-hospitality" };
const HOPE = { id: "22222222-2222-4222-8222-222222222222", full_name: "Hope Kitchen", contributor_slug: "hope-kitchen", contributor_kind: "ministry", category: "churches-ministries" };

test.use({ bypassCSP: true });

async function open(page: Page) {
  const asked: { path: string; as: string | undefined }[] = [];
  const inserts: Record<string, unknown>[] = [];
  const reads: string[] = [];
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ANN, profile: { role: "contributor", contributor_status: "approved" }, listing: KETTLE, alsoOwns: [HOPE] });
  await page.route("**/api/**", (route: Route) => {
    asked.push({ path: new URL(route.request().url()).pathname, as: route.request().headers()["x-contributor-id"] });
    return route.fallback();
  });
  await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await page.route(`${FAKE_PROJECT}/rest/v1/events**`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    if (req.method() === "POST") {
      const body = req.postDataJSON() as Record<string, unknown>;
      inserts.push(body);
      return r.fulfill({ status: 201, json: { ...body, id: "e0000000-0000-4000-8000-000000000009", status: "published", visibility: "public", created_at: new Date().toISOString() }, headers: FAKE_PROJECT_CORS });
    }
    reads.push(new URL(req.url()).searchParams.get("contributor_id") ?? "");
    return r.fulfill({ json: [], headers: FAKE_PROJECT_CORS });
  });
  return { asked, inserts, reads };
}

const picker = (page: Page) => page.locator("[data-mv2='portal-pick']");
const heading = (page: Page, name: string) => page.locator("[data-screen='dashboard']").getByRole("heading", { name }).first();

test("the portal says which organisation is on screen, and changing it changes what is read and written", async ({ page }) => {
  const world = await open(page);
  await page.goto("/dashboard");
  await expect(heading(page, KETTLE.full_name)).toBeVisible({ timeout: 15_000 });
  await expect(picker(page).locator("option")).toHaveText([KETTLE.full_name, HOPE.full_name]);
  await expect(picker(page)).toHaveValue(KETTLE.id);
  await expect.poll(() => world.reads).toContain(`eq.${KETTLE.id}`);
  expect(world.asked.some((a) => a.path === "/api/contributor/copper-kettle/dashboard" && a.as === KETTLE.id)).toBe(true);

  await picker(page).selectOption(HOPE.id);
  await expect(heading(page, HOPE.full_name)).toBeVisible();
  await expect.poll(() => world.reads).toContain(`eq.${HOPE.id}`);
  await expect.poll(() => world.asked.some((a) => a.path === "/api/contributor/hope-kitchen/dashboard" && a.as === HOPE.id)).toBe(true);
  // the page itself (/api/v1) is read as any visitor reads it; everything kept for its team is asked for in its name
  expect(world.asked.some((a) => a.path.includes("hope-kitchen") && !a.path.startsWith("/api/v1/") && a.as !== HOPE.id)).toBe(false);

  // still the same one after a reload
  await page.reload();
  await expect(heading(page, HOPE.full_name)).toBeVisible({ timeout: 15_000 });
  await expect(picker(page)).toHaveValue(HOPE.id);
});

test("an event made while Hope Kitchen is on screen belongs to Hope Kitchen, and was made by Ann", async ({ page }) => {
  const world = await open(page);
  await page.addInitScript((id) => localStorage.setItem("cc_acting_v1", id), HOPE.id);
  await page.goto("/dashboard");
  await expect(heading(page, HOPE.full_name)).toBeVisible({ timeout: 15_000 });
  await page.evaluate(() => new Promise<void>((done) => {
    const start = new Date(Date.now() + 5 * 86_400_000);
    (window as unknown as { __cc: { createEvent: (f: unknown, d: () => void) => void } }).__cc.createEvent({
      title: "Soup evening", description: "Bring a bowl.", category: "church-services", date: start.toISOString().slice(0, 10), time: "18:00", endTime: "20:00",
      location: "Hatfield", address: "Hatfield, Pretoria", lat: -25.75, lng: 28.23, socials: {}, gallery: [],
    }, () => done());
  }));
  expect(world.inserts).toHaveLength(1);
  expect(world.inserts[0]).toMatchObject({ title: "Soup evening", contributor_id: HOPE.id, created_by: ANN.id });
});

test("on Me she is Ann, not one of her organisations, and she can add another", async ({ page }) => {
  await open(page);
  await page.goto("/me");
  await expect(page.locator(".me-page")).toContainText("Ann", { timeout: 15_000 });
  await expect(page.locator("[data-door='listing']")).toContainText("Add an organisation");
  await page.locator("[data-door='listing']").click();
  await expect(page.locator("[data-door='apply']")).toBeVisible();
});
