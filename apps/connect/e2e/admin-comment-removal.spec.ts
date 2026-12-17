import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17: an admin can delete a reported comment from the Reports queue. A confirm step comes first, the report is
// marked resolved, and the server logs the action. (The deleting itself is the server's: POST /api/admin/reports/[id]/remove-comment.)

test.use({ bypassCSP: true });

const ADMIN = { id: "55555555-5555-4555-8555-555555555555", email: "admin@citizens.example", fullName: "Test Admin" };
const COMMENT_REPORT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1";
const EVENT_REPORT = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2";

type Report = Record<string, unknown>;
const report = (id: string, targetType: string, name: string): Report => ({
  id, target_type: targetType, target_id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1", target_name: name, reason: "harassment", body: "Unkind words",
  status: "open", resolution_notes: null, resolved_at: null, created_at: "2026-12-17T08:00:00.000Z", reporter_name: "Ada Citizen", reporter_avatar: null,
});

async function openReports(page: Page, removeStatus = 200) {
  const reports: Report[] = [
    report(COMMENT_REPORT, "comment", "Comment by Sam: You are not welcome here"),
    report(EVENT_REPORT, "event", "Hatfield Sunday Celebration"),
  ];
  const posts: string[] = [];
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ADMIN, profile: { role: "admin", contributor_status: "not_applied" } });
  await page.route("**/api/admin/contributor-applications", (r: Route) => r.fulfill({ json: { data: [] } }));
  await page.route("**/api/contributor/claim", (r: Route) => r.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
  await page.route("**/api/admin/reports", (r: Route) => r.fulfill({ json: { reports } }));
  await page.route("**/api/admin/reports/*/remove-comment", (r: Route) => {
    posts.push(new URL(r.request().url()).pathname);
    if (removeStatus !== 200) return r.fulfill({ status: removeStatus, json: { error: "Failed" } });
    reports[0].status = "actioned";
    return r.fulfill({ json: { report: { id: COMMENT_REPORT, status: "actioned" }, removed: true } });
  });
  await page.goto("/admin/reports");
  await expect(page.locator('[data-screen="admin"]')).toBeVisible({ timeout: 15_000 });
  return posts;
}

const card = (page: Page, id: string) => page.locator(`[data-report-card="${id}"]`);

test.describe("Admin: delete a reported comment", () => {
  test("a comment report offers Delete comment, asks first, and Keep it changes nothing", async ({ page }) => {
    const posts = await openReports(page);
    const c = card(page, COMMENT_REPORT);
    await expect(c).toBeVisible();
    await expect(c.getByRole("button", { name: "Remove" })).toHaveCount(0);
    await c.getByRole("button", { name: "Delete comment" }).click();
    await expect(c.locator("[data-confirm='delete-comment']")).toContainText("Delete this comment for everyone? It cannot be undone.");
    await page.screenshot({ path: "test-results/d-admin-confirm.png", fullPage: true });
    await c.getByRole("button", { name: "Keep it" }).click();
    await expect(c.locator("[data-confirm='delete-comment']")).toHaveCount(0);
    await expect(c.getByRole("button", { name: "Delete comment" })).toBeVisible();
    expect(posts).toEqual([]);
  });

  test("confirming deletes through the server and marks the report resolved", async ({ page }) => {
    const posts = await openReports(page);
    const c = card(page, COMMENT_REPORT);
    await c.getByRole("button", { name: "Delete comment" }).click();
    await c.locator("[data-confirm='delete-comment']").getByRole("button", { name: "Delete comment" }).click();
    await expect.poll(() => posts).toEqual([`/api/admin/reports/${COMMENT_REPORT}/remove-comment`]);
    await expect(page.getByText("Comment deleted.")).toBeVisible();
    await expect(page.getByText("Comment by Sam: You are not welcome here")).toHaveCount(0);
    await page.getByRole("button", { name: "Closed" }).click();
    const closed = card(page, COMMENT_REPORT);
    await expect(closed).toContainText("Removed");
    await expect(closed).toContainText("Comment deleted for violating guidelines.");
    await page.screenshot({ path: "test-results/d-admin-removed.png", fullPage: true });
  });

  test("a failed delete says so and leaves the report open", async ({ page }) => {
    await openReports(page, 500);
    const c = card(page, COMMENT_REPORT);
    await c.getByRole("button", { name: "Delete comment" }).click();
    await c.locator("[data-confirm='delete-comment']").getByRole("button", { name: "Delete comment" }).click();
    await expect(page.getByText("Could not delete the comment. Please try again.")).toBeVisible();
    await expect(card(page, COMMENT_REPORT).getByRole("button", { name: "Delete comment" })).toBeVisible();
  });

  test("other reports keep their own Remove button", async ({ page }) => {
    await openReports(page);
    const e = card(page, EVENT_REPORT);
    await expect(e.getByRole("button", { name: "Remove" })).toBeVisible();
    await expect(e.getByRole("button", { name: "Delete comment" })).toHaveCount(0);
  });
});
