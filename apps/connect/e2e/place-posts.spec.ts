import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-22: people can post to a place, and the place's owner approves the post before it shows. (Migration 223: the
// database sets the status; these specs play the database's part and check what the app asks for and paints.)

test.use({ bypassCSP: true });

const OWNER = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", email: "owner@posts.example", fullName: "Posts Owner" };
const VISITOR = { id: "22222222-2222-4222-8222-000000000002", email: "visitor@posts.example", fullName: "Lerato Visitor" };
const PLACE_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const PLACE = {
  id: PLACE_ID, name: "Brooklyn Anchor Campus", description: "Open all week.", address: "212 Justice Mahomed Street", category: "churches-ministries",
  custom_category: null, image_url: null, open_hours: null, latitude: -25.73, longitude: 28.25, created_by: OWNER.id, verified: true,
  status: "published", volunteer_openings: false,
};

type Row = Record<string, unknown>;
const post = (over: Row): Row => ({
  id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc1", place_id: PLACE_ID, author_id: VISITOR.id, author_name: "Lerato", body: "Such a warm welcome on Sunday.",
  image_url: null, image_alt: null, status: "approved", created_at: "2026-12-20T09:00:00.000Z", place: { id: PLACE_ID, name: PLACE.name, created_by: OWNER.id }, ...over,
});

async function install(page: Page, rows: Row[]) {
  const inserts: Row[] = [];
  const decisions: Row[] = [];
  await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [PLACE], meta: {} } }));
  await page.route("**/api/contributor/posts-owner/social-accounts", (r: Route) => r.fulfill({ status: 404, json: { error: "none" } }));
  await page.route(`${FAKE_PROJECT}/rest/v1/profiles**`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS" || !req.url().includes(OWNER.id)) return r.fallback();
    const row = { id: OWNER.id, full_name: OWNER.fullName, role: "contributor", contributor_status: "approved", contributor_slug: "posts-owner", contributor_kind: "ministry", category: "churches-ministries" };
    return r.fulfill({ json: (req.headers().accept ?? "").includes("vnd.pgrst.object") ? row : [row], headers: FAKE_PROJECT_CORS });
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/place_posts**`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    if (req.method() === "POST") {
      const body = req.postDataJSON() as Row;
      inserts.push(body);
      const row = post({ id: "cccccccc-cccc-4ccc-8ccc-ccccccccccc9", ...body, status: "pending" });
      rows.push(row);
      return r.fulfill({ status: 201, json: row, headers: FAKE_PROJECT_CORS });
    }
    const status = new URL(req.url()).searchParams.get("status") ?? "";
    const hit = rows.filter((x) => (status.startsWith("eq.") ? x.status === status.slice(3) : status.startsWith("neq.") ? x.status !== status.slice(4) : true));
    return r.fulfill({ json: hit, headers: FAKE_PROJECT_CORS });
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/rpc/decide_place_post`, (r: Route) => {
    const req = r.request();
    if (req.method() === "OPTIONS") return r.fallback();
    const args = req.postDataJSON() as { _id: string; _action: string };
    decisions.push(args);
    const hit = rows.find((x) => x.id === args._id);
    if (hit) hit.status = args._action === "approve" ? "approved" : "declined";
    return r.fulfill({ json: { success: !!hit, status: hit?.status }, headers: FAKE_PROJECT_CORS });
  });
  return { inserts, decisions };
}

test("a visitor's post on a place is sent without a status and shows to them as waiting", async ({ page }) => {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: VISITOR, profile: { role: "citizen", contributor_status: "not_applied" } });
  const { inserts } = await install(page, [post({ author_id: "44444444-4444-4444-8444-444444444444", author_name: "Thabo" })]);
  await page.goto(`/p/${PLACE_ID}`);
  const socials = page.locator("[data-screen='place']").getByRole("tab", { name: "Socials" });
  await expect(socials).toBeVisible({ timeout: 15_000 });
  await socials.click();
  const section = page.locator("[data-screen='place'] [data-section='visitor-posts']");
  await expect(section).toBeVisible({ timeout: 15_000 });
  await expect(section.locator("[data-pp='post']")).toHaveCount(1);
  await section.getByRole("button", { name: "Share something about this place" }).click();
  await section.getByRole("textbox", { name: "Your post" }).fill("Thank you for the food parcels.");
  await section.scrollIntoViewIfNeeded();
  await page.screenshot({ path: "test-results/place-posts-form.png" });
  await section.getByRole("button", { name: "Send for approval" }).click();
  const mine = section.locator("[data-status='pending']");
  await expect(mine).toContainText("Waiting for approval");
  await expect(mine).toContainText("Thank you for the food parcels.");
  expect(inserts).toEqual([{ place_id: PLACE_ID, author_id: VISITOR.id, body: "Thank you for the food parcels." }]);
});

test("the owner sees what waits on the Dashboard, approves it, and can take it down", async ({ page }) => {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: OWNER, profile: { role: "contributor", contributor_status: "approved" } });
  const rows = [post({ status: "pending" })];
  const { decisions } = await install(page, rows);
  await page.goto("/dashboard");
  const line = page.locator("[data-waiting='posts']");
  await expect(line).toHaveCount(1, { timeout: 20_000 });
  await expect(line).toContainText("Someone posted about Brooklyn Anchor Campus");
  await line.click();
  const queue = page.locator("[data-pp='approvals']");
  await expect(queue).toContainText("About Brooklyn Anchor Campus");
  await page.screenshot({ path: "test-results/place-posts-queue.png" });
  await queue.getByRole("button", { name: "Approve" }).click();
  await expect(queue.locator("[data-pp='showing'] summary")).toHaveText("Showing now (1)");
  await queue.locator("[data-pp='showing'] summary").click();
  await queue.getByRole("button", { name: "Take down" }).click();
  await expect(queue).toHaveCount(0);
  expect(decisions).toEqual([
    { _id: rows[0].id, _action: "approve" },
    { _id: rows[0].id, _action: "decline" },
  ]);
});
