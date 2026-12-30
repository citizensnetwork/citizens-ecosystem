import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, openPinSheet, FIXED_NOW, type MapSeed } from "./support/map-v2";

// Founder, 2026-12-17: a Contributor page and each Place page can carry five optional About sections (History, Beliefs,
// How to get involved, Vision, Schedules). A section with no text is never drawn. The owner writes them on the
// Details list (details.tsx), for the Contributor page or for any of their places. (Migration 216, proposed.)

test.use({ bypassCSP: true });

const OWNER = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "owner@about.example", fullName: "About Owner" };
const PLACE_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const PLACE = {
  id: PLACE_ID, name: "Brooklyn Anchor Campus", description: "Open all week.", address: "212 Justice Mahomed Street", category: "churches-ministries",
  custom_category: null, image_url: null, open_hours: "Mon-Fri 08:00-17:00", latitude: -25.73, longitude: 28.25, created_by: OWNER.id, verified: true,
  status: "published", volunteer_openings: false,
};

type Row = Record<string, unknown>;

async function install(page: Page, rows: Row[]) {
  const writes: { method: string; url: string; body: unknown }[] = [];
  await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE], meta: {} } }));
  await page.route("**/api/contributor/about-owner/social-accounts", (r: Route) => r.fulfill({ status: 404, json: { error: "none" } }));
  await page.route(`${FAKE_PROJECT}/rest/v1/contributors**`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    const wantsObject = (req.headers().accept ?? "").includes("vnd.pgrst.object");
    const row = { id: OWNER.id, full_name: OWNER.fullName, contributor_status: "approved", contributor_slug: "about-owner", contributor_kind: "ministry", category: "churches-ministries" };
    return r.fulfill({ json: wantsObject ? row : [row], headers: FAKE_PROJECT_CORS });
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/listing_about**`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    const url = new URL(req.url());
    if (req.method() !== "GET") {
      const body = req.postDataJSON() as Row;
      writes.push({ method: req.method(), url: req.url(), body });
      const row = { id: "row-new", ...(req.method() === "PATCH" ? rows[0] : {}), ...body };
      rows.splice(0, rows.length, row);
      return r.fulfill({ status: req.method() === "POST" ? 201 : 200, json: row, headers: FAKE_PROJECT_CORS });
    }
    const place = url.searchParams.get("place_id");
    const want = place?.startsWith("eq.") ? place.slice(3) : null;
    const row = rows.find((x) => (x.place_id ?? null) === want);
    return r.fulfill({ json: row ? [row] : [], headers: FAKE_PROJECT_CORS });
  });
  return writes;
}

test.describe("About sections on the Place page", () => {
  test("shows only the sections with text, collapsed, as plain text", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: { id: "22222222-2222-4222-8222-000000000002", email: "c@example.test", fullName: "Test Citizen" }, profile: { role: "citizen", contributor_status: "not_applied" } });
    await install(page, [{
      id: "r1", contributor_id: OWNER.id, place_id: PLACE_ID, history: "We began in 1990.", beliefs: null,
      involved: "<b>Join a team</b>", vision: null, schedules: "Sundays 9:00\nWednesdays 19:00",
    }]);
    await page.goto(`/p/${PLACE_ID}`);
    const screen = page.locator('[data-screen="place"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    const about = screen.locator("[data-section='about']");
    await expect(about).toBeVisible();
    await expect(about.locator("summary")).toHaveText(["History", "How to get involved", "Schedules"]);
    await expect(about.getByText("We began in 1990.")).toBeHidden();
    await about.locator("summary", { hasText: "History" }).click();
    await expect(about.getByText("We began in 1990.")).toBeVisible();
    await about.locator("summary", { hasText: "How to get involved" }).click();
    await expect(about.getByText("<b>Join a team</b>")).toBeVisible();
    await expect(about.locator("b")).toHaveCount(0);
    await page.screenshot({ path: "test-results/e-place-about.png", fullPage: true });
  });

  test("a place with no About row shows no About section", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: { id: "22222222-2222-4222-8222-000000000002", email: "c@example.test", fullName: "Test Citizen" }, profile: { role: "citizen", contributor_status: "not_applied" } });
    await install(page, []);
    await page.goto(`/p/${PLACE_ID}`);
    await expect(page.locator('[data-screen="place"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-section='about']")).toHaveCount(0);
  });
});

test.describe("The owner's editor", () => {
  test("writes the Contributor page's sections, then a place's, sending only what changed", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: OWNER, profile: { role: "contributor", contributor_status: "approved" } });
    const writes = await install(page, []);
    await page.goto("/dashboard/about");
    // the card shows the sections as visitors read them; its one button opens them on the Details list
    await page.getByRole("dialog").getByRole("button", { name: "Edit", exact: true }).click({ timeout: 20_000 });
    const list = page.locator("[data-mv2='dt']");
    const story = list.locator("[data-line='story']");
    await expect(story).toHaveAttribute("data-open", "", { timeout: 20_000 });
    const save = list.locator("[data-live]").last();
    await expect(save).toBeDisabled();
    // a section that is written has a tick in front of its name
    const write = async (section: string, words: string) => {
      await story.getByRole("button", { name: new RegExp(`${section}$`) }).click();
      await story.getByRole("textbox", { name: section }).fill(words);
    };
    await write("History", "  We began in 1990  ");
    await write("Schedules", "Sundays 9:00");
    await page.screenshot({ path: "test-results/e-owner-editor.png" });
    await save.click();
    await expect.poll(() => writes.length).toBe(1);
    expect(writes[0]).toMatchObject({ method: "POST", body: { contributor_id: OWNER.id, place_id: null, history: "We began in 1990", schedules: "Sundays 9:00" } });
    expect(Object.keys(writes[0].body as Row).sort()).toEqual(["contributor_id", "history", "place_id", "schedules"]);

    // the save has come back, and only then is a section cleared
    await expect(save).toHaveText("Everything here is live");
    await write("History", "");
    await save.click();
    await expect.poll(() => writes.length).toBe(2);
    expect(writes[1]).toMatchObject({ method: "PATCH", body: { history: null } });
    expect(Object.keys(writes[1].body as Row)).toEqual(["history"]);
    await expect(save).toHaveText("Everything here is live");

    // the same list, on to one of their places
    await list.locator("[data-mv2='wo-open']").click();
    await page.getByRole("dialog", { name: "Which one?" }).locator("[data-which]").filter({ hasText: PLACE.name }).click();
    await expect(story).not.toHaveAttribute("data-open", "");
    await story.locator("[data-mv2='dt-head']").click();
    await expect(story.getByRole("textbox", { name: "History" })).toHaveValue("");
    await write("Beliefs", "We hold to the Word.");
    await save.click();
    await expect.poll(() => writes.length).toBe(3);
    expect(writes[2]).toMatchObject({ method: "POST", body: { contributor_id: OWNER.id, place_id: PLACE_ID, beliefs: "We hold to the Word." } });
  });
});

test.describe("About sections on the Contributor page", () => {
  test("the Contributor page draws the Contributor's own sections", async ({ page }) => {
    const seed: MapSeed = smallSeed(FIXED_NOW);
    const owner = (seed.contributors[0] as { id: string }).id;
    (seed.places as { created_by: string }[]).forEach((p) => { p.created_by = owner; });
    await page.addInitScript((row) => {
      const chain = (table: string): unknown =>
        new Proxy(function () {}, {
          get: (_t, p) => (p === "then" ? (res: (v: unknown) => void) => res({ data: table === "listing_about" ? row : [], error: null }) : () => chain(table)),
          apply: () => chain(table),
        });
      (window as unknown as { CC_SUPABASE: unknown }).CC_SUPABASE = {
        from: chain,
        auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) },
        channel: () => ({ on() { return this; }, subscribe() { return this; } }),
        removeChannel() {},
      };
    }, { id: "r1", history: null, beliefs: "We hold to the Word.", involved: null, vision: "A united city.", schedules: null });
    await mockMapNetwork(page, seed);
    await mockContributorDetail(page, seed, { followers: 10, social: {}, services: [], moments: [], past: 0 });
    await openMap(page, "/?map=v2", 5);
    await openPinSheet(page, owner);
    await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("profile", { id }), owner);
    const profile = page.locator("[data-screen='profile']");
    await expect(profile.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });
    const about = profile.locator("[data-section='about']");
    await expect(about.locator("summary")).toHaveText(["Beliefs", "Vision"], { timeout: 15_000 });
    await about.locator("summary", { hasText: "Vision" }).click();
    await expect(about.getByText("A united city.")).toBeVisible();
    await page.screenshot({ path: "test-results/e-contributor-about.png", fullPage: true });
  });
});
