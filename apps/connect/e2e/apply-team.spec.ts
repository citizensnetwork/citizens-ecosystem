import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17: the Contributor page has Connect, Message, Volunteer and Apply (to be a part of). Apply opens a small
// pop-up with an optional note and sends a team application (migration 217). Afterwards the button shows where it stands,
// and a pending application can be withdrawn. The Contributor reviews it in the Volunteer manager and approving sends an invite.

test.use({ bypassCSP: true });

const ORG = { id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb", slug: "hope-harvest", name: "Hope Harvest Outreach" };
const ME = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Grace Okafor" };
const APPLICANT = "33333333-3333-4333-8333-000000000003";
const APP_ID = "44444444-4444-4444-8444-000000000004";

const PROFILE = {
  id: ORG.id, full_name: ORG.name, contributor_slug: ORG.slug, contributor_kind: "ministry", category: "churches-ministries",
  bio: "Feeding families in Pretoria.", created_at: new Date().toISOString(), physical_address: "Pretoria", followers: 0,
};

type Body = Record<string, unknown>;

async function install(page: Page, opts: { mine?: { id: string; status: string } | null; applyStatus?: number } = {}) {
  const state = { mine: opts.mine ?? null, posts: [] as { url: string; body: Body }[] };
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ME, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route(/\/api\/v1\/contributors(\?|$)/, (r: Route) => r.fulfill({ json: { data: [PROFILE], meta: {} } }));
  await page.route(`**/api/v1/contributors/${ORG.slug}`, (r: Route) =>
    r.fulfill({ json: { data: { profile: PROFILE, upcoming_events: [], past_events: [], places: [], moments: [], services: [], social: null, counts: {} } } }));
  await page.route(`**/api/contributor/${ORG.slug}/volunteers`, async (r: Route) => {
    const body = r.request().postDataJSON() as Body;
    state.posts.push({ url: r.request().url(), body });
    if (body.action === "apply") {
      if (opts.applyStatus && opts.applyStatus !== 201) return r.fulfill({ status: opts.applyStatus, json: { error: "You have already applied for this opportunity" } });
      state.mine = { id: "app-1", status: "pending" };
      return r.fulfill({ status: 201, json: { id: "app-1" } });
    }
    state.mine = state.mine ? { ...state.mine, status: "withdrawn" } : null;
    return r.fulfill({ json: { ok: true } });
  });
  await page.route(`${FAKE_PROJECT}/rest/v1/volunteer_applications**`, (r: Route) => {
    if (r.request().method() === "OPTIONS") return r.fallback();
    return r.fulfill({ json: state.mine ? [state.mine] : [], headers: FAKE_PROJECT_CORS });
  });
  return state;
}

test.describe("Apply on a Contributor page", () => {
  test("applies with a note, shows it as sent, then withdraws after a confirm", async ({ page }) => {
    const state = await install(page);
    await page.goto(`/c/${ORG.slug}`);
    const screen = page.locator("[data-screen='profile']");
    await expect(screen.getByRole("heading", { level: 1, name: ORG.name })).toBeVisible({ timeout: 20_000 });
    const actions = screen.locator("[data-mv2='cp-actions']");
    const apply = actions.getByRole("button", { name: "Apply" });
    await expect(apply).toBeVisible();
    await apply.click();

    const dialog = page.getByRole("dialog", { name: "Apply to join the team" });
    await expect(dialog).toBeVisible();
    await dialog.getByLabel(/say a little about you/i).fill("I can cook for forty people.");
    await expect(dialog.locator("[data-apply='count']")).toHaveText("28 / 500");
    await page.screenshot({ path: "test-results/f-apply-dialog.png" });
    await dialog.getByRole("button", { name: "Send application" }).click();

    await expect(actions.getByRole("button", { name: "Application sent" })).toBeVisible();
    await expect(dialog).toBeHidden();
    expect(state.posts).toHaveLength(1);
    expect(state.posts[0].body).toEqual({ action: "apply", entity_type: "team", entity_id: ORG.id, message: "I can cook for forty people." });
    await page.screenshot({ path: "test-results/f-apply-sent.png" });

    await actions.getByRole("button", { name: "Application sent" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Withdraw your application?" });
    await expect(confirm).toBeVisible();
    await confirm.getByRole("button", { name: "Withdraw" }).click();
    await expect(actions.getByRole("button", { name: "Application withdrawn" })).toHaveAttribute("aria-disabled", "true");
    expect(state.posts[1].body).toEqual({ action: "withdraw", application_id: "app-1" });
  });

  test("an application that already exists is shown on arrival and cannot be sent twice", async ({ page }) => {
    const state = await install(page, { mine: { id: "app-7", status: "approved" } });
    await page.goto(`/c/${ORG.slug}`);
    const approved = page.locator("[data-mv2='cp-actions']").getByRole("button", { name: "Application approved" });
    await expect(approved).toBeVisible({ timeout: 20_000 });
    await approved.click({ force: true });
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(state.posts).toHaveLength(0);
  });

  test("a second apply from another tab is answered kindly", async ({ page }) => {
    await install(page, { applyStatus: 409 });
    await page.goto(`/c/${ORG.slug}`);
    await page.locator("[data-mv2='cp-actions']").getByRole("button", { name: "Apply" }).click();
    await page.getByRole("button", { name: "Send application" }).click();
    await expect(page.getByText("You have already applied here.")).toBeVisible();
  });

  test("a guest is sent to sign in and no pop-up opens", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await page.route(/\/api\/v1\/contributors(\?|$)/, (r: Route) => r.fulfill({ json: { data: [PROFILE], meta: {} } }));
    await page.route(`**/api/v1/contributors/${ORG.slug}`, (r: Route) =>
      r.fulfill({ json: { data: { profile: PROFILE, upcoming_events: [], past_events: [], places: [], moments: [], services: [], social: null, counts: {} } } }));
    await page.goto(`/c/${ORG.slug}`);
    await expect(page.locator("[data-screen='profile']").getByRole("heading", { level: 1, name: ORG.name })).toBeVisible({ timeout: 20_000 });
    await page.locator("[data-mv2='cp-actions']").getByRole("button", { name: "Apply" }).click();
    await expect(page.getByRole("dialog", { name: "Apply to join the team" })).toHaveCount(0);
    await expect(page.getByText("Continue with email")).toBeVisible();
  });
});

test.describe("The Contributor reviews a request to join", () => {
  test("the Volunteer manager lists it and approving sends the review", async ({ page }) => {
    const owner = { id: ORG.id, email: "owner@hope.example", fullName: ORG.name };
    const posts: Body[] = [];
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await signInToFakeProject(page, { user: owner, profile: { role: "contributor", contributor_status: "approved" } });
    await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
    await page.route(`${FAKE_PROJECT}/rest/v1/profiles**`, (r: Route) => {
      if (r.request().method() === "OPTIONS") return r.fallback();
      const wantsObject = (r.request().headers().accept ?? "").includes("vnd.pgrst.object");
      const row = { id: ORG.id, full_name: ORG.name, role: "contributor", contributor_status: "approved", contributor_slug: ORG.slug, contributor_kind: "ministry", category: "churches-ministries" };
      return r.fulfill({ json: wantsObject ? row : [row], headers: FAKE_PROJECT_CORS });
    });
    await page.route(`**/api/contributor/${ORG.slug}/volunteers`, (r: Route) => {
      if (r.request().method() === "POST") { posts.push(r.request().postDataJSON() as Body); return r.fulfill({ json: { ok: true, invited: true } }); }
      return r.fulfill({
        json: {
          volunteers: [{
            id: APP_ID, applicant_id: APPLICANT, entity_type: "team", entity_id: ORG.id, message: "I can cook for forty people.", status: "pending",
            created_at: new Date().toISOString(), applicant: { full_name: "Thandi Mokoena", avatar_url: null },
          }],
        },
      });
    });
    await page.goto("/dashboard/tools");
    const manager = page.locator("[data-vm='team-requests']");
    if (!(await manager.isVisible().catch(() => false))) {
      await page.getByText("Volunteer Manager", { exact: false }).first().click();
    }
    await expect(manager).toBeVisible({ timeout: 20_000 });
    await expect(manager.getByText("Thandi Mokoena")).toBeVisible();
    await expect(manager.getByText("Wants to join the team")).toBeVisible();
    await expect(manager.getByText("I can cook for forty people.")).toBeVisible();
    await manager.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/f-team-requests.png" });
    await manager.getByRole("button", { name: "Approve" }).click();
    await expect.poll(() => posts.length).toBe(1);
    expect(posts[0]).toEqual({ action: "update_status", application_id: APP_ID, status: "approved" });
  });
});
