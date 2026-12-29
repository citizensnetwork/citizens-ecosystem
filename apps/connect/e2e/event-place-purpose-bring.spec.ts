import { test, expect, type Page, type Route } from "@playwright/test";
import { onward, sentence, wizard } from "./support/wizard";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17: an event can name the place it happens at, say what it is for, and list what to bring or prepare.
// The pages use the chosen place (not a guess from the place's own list), and the owner form sends the three fields.

test.use({ bypassCSP: true });

const EVENT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PLACE_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const ORG_ID = "11111111-1111-4111-8111-000000000001";
const ME = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Test Citizen" };
const start = new Date(Date.now() + 3 * 86_400_000).toISOString();

const EVENT = {
  id: EVENT_ID, title: "Hatfield Sunday Celebration", description: "A weekly gathering.", date: start, end_time: new Date(Date.parse(start) + 7_200_000).toISOString(),
  location: "Brooklyn Anchor Campus", category: "church-services", image_url: null, latitude: -25.74, longitude: 28.22, created_by: ORG_ID,
  created_at: new Date().toISOString(), volunteer_openings: false,
  place_id: PLACE_ID, purpose: "To pray for our city together", bring_items: ["A Bible", "Water to share"],
};
const PLACE = {
  id: PLACE_ID, name: "Brooklyn Anchor Campus", description: "Open all week.", address: "212 Justice Mahomed Street", category: "churches-ministries",
  custom_category: null, image_url: null, open_hours: "Mon-Fri 08:00-17:00", latitude: -25.73, longitude: 28.25, created_by: ORG_ID, verified: true,
  status: "published", volunteer_openings: false,
};

async function openAsCitizen(page: Page) {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ME, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [EVENT], meta: {} } }));
  await page.route(`**/api/v1/events/${EVENT_ID}`, (r: Route) => r.fulfill({ json: { data: { ...EVENT, stats: {} }, meta: {} } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE], meta: {} } }));
}

test.describe("Event pages show the place, purpose and what to bring", () => {
  test("the event page links the chosen place and lists purpose and bring items", async ({ page }) => {
    await openAsCitizen(page);
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByRole("button", { name: "Brooklyn Anchor Campus" })).toBeVisible();
    await expect(screen.getByText("To pray for our city together")).toBeVisible();
    const bring = screen.locator("[data-lp='bring'] li");
    await expect(bring).toHaveText(["A Bible", "Water to share"]);
    await page.screenshot({ path: "test-results/b-event-page.png", fullPage: true });
    // Nobody but the organiser can count who is connected, so a visitor sees no number (never "0 connected").
    await expect(screen.locator("[data-lp='counts']")).toHaveCount(0);
    await screen.getByRole("tab", { name: "Who’s going" }).click();
    await expect(screen.getByText("People who connect and choose to be seen show here.")).toBeVisible();
    await screen.getByRole("tab", { name: "Details" }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: "test-results/b-phone-event-page.png", fullPage: true });
    // The page runs under the phone's nav to the foot of the screen; its end keeps clear of the nav.
    const nav = page.locator("[data-mv2='explore-dock']");
    await expect(nav).toBeVisible();
    const foot = await page.locator("#main-scroll").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return { bottom: Math.round(el.getBoundingClientRect().bottom), screen: window.innerHeight, clear: parseFloat(getComputedStyle(el).paddingBottom) };
    });
    expect(foot.bottom).toBe(foot.screen);
    expect(foot.clear).toBeGreaterThanOrEqual(foot.screen - (await nav.boundingBox())!.y);
  });

  test("the place page lists the event that chose it, with no guess from the place's own list", async ({ page }) => {
    await openAsCitizen(page);
    await page.goto(`/p/${PLACE_ID}`);
    const screen = page.locator('[data-screen="place"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("tab", { name: "What’s on" }).click();
    await expect(screen.locator("[data-section='events-here']")).toContainText("Hatfield Sunday Celebration");
  });

  test("an event with none of the three shows no empty purpose or bring section", async ({ page }) => {
    await openAsCitizen(page);
    const plain = { ...EVENT, place_id: null, purpose: null, bring_items: [] };
    await page.route(`**/api/v1/events/${EVENT_ID}`, (r: Route) => r.fulfill({ json: { data: { ...plain, stats: {} }, meta: {} } }));
    await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [plain], meta: {} } }));
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await expect(screen.locator("[data-section='bring']")).toHaveCount(0);
    await expect(screen.getByText("Purpose")).toHaveCount(0);
  });
});

test.describe("Owner form", () => {
  test("offers the owner's own places and sends the place and what to bring on publish", async ({ page }) => {
    const inserts: Record<string, unknown>[] = [];
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: { ...ME, id: ORG_ID, fullName: "Anchor Community Church" }, profile: { role: "contributor", contributor_status: "approved" } });
    await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
    await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));
    await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE], meta: {} } }));
    await page.route(`${FAKE_PROJECT}/rest/v1/events**`, async (r: Route) => {
      const req = r.request();
      if (req.method() === "OPTIONS") return r.fallback();
      if (req.method() === "POST") {
        const body = req.postDataJSON() as Record<string, unknown>;
        inserts.push(body);
        return r.fulfill({ json: { ...EVENT, ...body, id: EVENT_ID, created_by: ORG_ID }, headers: FAKE_PROJECT_CORS });
      }
      return r.fulfill({ json: [], headers: FAKE_PROJECT_CORS });
    });
    await page.goto("/");
    await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => (window as unknown as { __cc: { openCreate: (k: string) => void } }).__cc.openCreate("event"));
    await sentence(page).fill("Prayer night");
    await onward(page, "when");
    await wizard(page).getByLabel("Day", { exact: true }).fill(new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
    await wizard(page).getByLabel("Starts").fill("18:00");
    // the only place she has is guessed, says that it is a guess, and is hers to change
    await page.goBack();
    const guessed = wizard(page).locator("[data-got='where']");
    await expect(guessed).toHaveText("Brooklyn Anchor Campus");
    await expect(guessed).toHaveAttribute("data-guess", "");
    await guessed.click();
    const chosen = wizard(page).getByRole("group", { name: "At one of your places" }).getByRole("button", { name: "Brooklyn Anchor Campus" });
    await expect(chosen).toHaveAttribute("aria-pressed", "true");
    await expect(page.getByPlaceholder("Where is it held?")).toHaveValue("Brooklyn Anchor Campus");
    await onward(page, "find");
    const change = wizard(page).getByRole("button", { name: "Change", exact: true });
    if (await change.count()) await change.click();
    await page.locator("[data-kind='church-services']").click();
    const done = page.getByRole("button", { name: "Done" });
    if (await done.count()) await done.click();
    await onward(page, "extras");
    await wizard(page).locator("[data-part='bring']").click();
    const bring = page.getByRole("dialog", { name: "What to bring" });
    for (const item of ["A Bible", "Water to share", "A Bible"]) {
      await bring.getByRole("textbox").fill(item);
      await bring.getByRole("textbox").press("Enter");
    }
    await bring.getByRole("button", { name: "Done" }).click();
    await expect(wizard(page).locator("[data-mv2='studio-stage'] [data-lp='bring'] li")).toHaveText(["A Bible", "Water to share"]);
    await onward(page, "ready");
    await page.screenshot({ path: "test-results/b-owner-form.png" });
    await page.getByRole("button", { name: "Put it on the map now" }).click();
    await expect.poll(() => inserts.length, { timeout: 15_000 }).toBe(1);
    await expect(page.getByRole("dialog", { name: "It is on the map" })).toBeVisible();
    expect(inserts[0]).toMatchObject({ place_id: PLACE_ID, category: "church-services", bring_items: ["A Bible", "Water to share"] });
  });

  test("the place choice is hidden when the owner has no place", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: { ...ME, id: ORG_ID, fullName: "Anchor Community Church" }, profile: { role: "contributor", contributor_status: "approved" } });
    await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
    await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));
    await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));
    await page.goto("/");
    await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
    await page.evaluate(() => (window as unknown as { __cc: { openCreate: (k: string) => void } }).__cc.openCreate("event"));
    await sentence(page).fill("Prayer night Friday 6pm");
    await onward(page, "where");
    await expect(page.getByPlaceholder("Where is it held?")).toBeVisible();
    await expect(page.getByText("At one of your places")).toHaveCount(0);
  });
});
