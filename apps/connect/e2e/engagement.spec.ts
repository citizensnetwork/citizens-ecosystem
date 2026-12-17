import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17 (Q1 to Q9): reactions and comments on a news post and on an event's bring list. The database (RLS) is
// the wall; this proves the screen: five fixed reactions with public counts (one per person), a plain-text comment thread
// with first names, delete on your own comment, a guest sent to sign in, and nothing offered on an event with no bring list.

test.use({ bypassCSP: true });

const EVENT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ORG_ID = "11111111-1111-4111-8111-000000000001";
const ME = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Grace Okafor" };
const SAM = "33333333-3333-4333-8333-000000000003";
const start = new Date(Date.now() + 3 * 86_400_000).toISOString();

const EVENT = {
  id: EVENT_ID, title: "Hatfield Sunday Celebration", description: "A weekly gathering.", date: start, end_time: new Date(Date.parse(start) + 7_200_000).toISOString(),
  location: "Brooklyn Anchor Campus", category: "church-services", image_url: null, latitude: -25.74, longitude: 28.22, created_by: ORG_ID,
  created_at: new Date().toISOString(), volunteer_openings: false,
  place_id: null, purpose: null, bring_items: ["A Bible", "Water to share"],
};

type Comment = { id: string; user_id: string; body: string; author_name: string; created_at: string };

async function install(page: Page, signedIn: boolean, event: Record<string, unknown> = EVENT) {
  const state = {
    counts: [{ emoji: "🙏", count: 2 }] as { emoji: string; count: number }[],
    mine: null as string | null,
    comments: [{ id: "c-sam", user_id: SAM, body: "<b>See you there</b>", author_name: "Sam", created_at: new Date().toISOString() }] as Comment[],
    writes: [] as { table: string; method: string; body?: unknown; url: string }[],
  };
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  if (signedIn) await signInToFakeProject(page, { user: ME, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [event], meta: {} } }));
  await page.route(`**/api/v1/events/${EVENT_ID}`, (r: Route) => r.fulfill({ json: { data: { ...event, stats: {} }, meta: {} } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));

  const rest = (table: string, handler: (r: Route, method: string, body: unknown) => Promise<void> | void) =>
    page.route(`${FAKE_PROJECT}/rest/v1/${table}**`, async (r: Route) => {
      const req = r.request();
      if (req.method() === "OPTIONS") return r.fallback();
      let body: unknown;
      if (req.method() !== "GET") {
        body = req.postDataJSON();
        state.writes.push({ table, method: req.method(), body, url: req.url() });
      }
      return handler(r, req.method(), body);
    });
  const json = (r: Route, data: unknown, status = 200) => r.fulfill({ status, json: data, headers: FAKE_PROJECT_CORS });

  await rest("content_reaction_counts", (r) => json(r, state.counts));
  await rest("content_reactions", (r, method, body) => {
    if (method === "GET") {
      return state.mine ? json(r, { emoji: state.mine }) : json(r, { code: "PGRST116", details: "The result contains 0 rows", hint: null, message: "x" }, 406);
    }
    if (method === "POST") {
      const b = body as { emoji: string };
      state.mine = b.emoji;
      const row = state.counts.find((c) => c.emoji === b.emoji);
      if (row) row.count += 1; else state.counts.push({ emoji: b.emoji, count: 1 });
      return json(r, null, 201);
    }
    if (method === "DELETE") state.mine = null;
    return json(r, null, 204);
  });
  await rest("content_comments", (r, method, body) => {
    if (method === "GET") return json(r, state.comments);
    if (method === "POST") {
      const b = body as { body: string };
      const row = { id: `c-${state.comments.length + 1}`, user_id: ME.id, body: b.body, author_name: "Grace", created_at: new Date().toISOString() };
      state.comments.unshift(row);
      return json(r, row, 201);
    }
    state.comments = state.comments.filter((c) => !new URL(r.request().url()).searchParams.get("id")?.endsWith(c.id));
    return json(r, null, 204);
  });
  return state;
}

test.describe("Reactions and comments on an event's bring list", () => {
  test("react once, change it, take it back; comment in plain text; delete your own", async ({ page }) => {
    const state = await install(page, true);
    await page.goto(`/e/${EVENT_ID}`);
    const root = page.locator('[data-screen="event"] [data-engage="root"]');
    await expect(root).toBeVisible({ timeout: 15_000 });
    await expect(root.getByRole("button", { name: "Pray, 2" })).toBeVisible();

    await root.getByRole("button", { name: "Pray, 2" }).click();
    await expect(root.getByRole("button", { name: "Pray, 3" })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => state.writes.filter((w) => w.table === "content_reactions" && w.method === "POST").length).toBe(1);
    expect(state.writes.find((w) => w.method === "POST")?.body).toMatchObject({ target_type: "event_bring", target_id: EVENT_ID, user_id: ME.id, emoji: "🙏" });

    await root.getByRole("button", { name: "Fire" }).click();
    await expect.poll(() => state.writes.some((w) => w.table === "content_reactions" && w.method === "PATCH")).toBe(true);
    await expect(root.getByRole("button", { name: "Pray, 2" })).toHaveAttribute("aria-pressed", "false");
    await expect(root.getByRole("button", { name: "Fire, 1" })).toHaveAttribute("aria-pressed", "true");

    await root.getByRole("button", { name: "Fire, 1" }).click();
    await expect.poll(() => state.writes.some((w) => w.table === "content_reactions" && w.method === "DELETE")).toBe(true);
    await expect(root.getByRole("button", { name: "Fire" })).toHaveAttribute("aria-pressed", "false");

    await expect(root.getByText("<b>See you there</b>")).toBeVisible();
    await expect(root.locator("[data-engage='comment-body'] b")).toHaveCount(0);
    await root.getByRole("textbox", { name: "Add a comment" }).fill("  I will bring water  ");
    await root.getByRole("button", { name: "Post" }).click();
    await expect(root.getByText("I will bring water")).toBeVisible();
    await expect(root.getByRole("textbox", { name: "Add a comment" })).toHaveValue("");
    expect(state.writes.find((w) => w.table === "content_comments" && w.method === "POST")?.body)
      .toEqual({ target_type: "event_bring", target_id: EVENT_ID, user_id: ME.id, body: "I will bring water" });
    await root.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/d-event-engagement.png", fullPage: true });

    await expect(root.getByRole("button", { name: "Delete the comment by Sam" })).toHaveCount(0);
    await root.getByRole("button", { name: "Delete the comment by Grace" }).click();
    await expect(root.getByText("I will bring water")).toHaveCount(0);
    expect(state.writes.some((w) => w.table === "content_comments" && w.method === "DELETE")).toBe(true);
  });

  test("on a phone the reactions and thread fit the screen", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await install(page, true);
    await page.goto(`/e/${EVENT_ID}`);
    const root = page.locator('[data-screen="event"] [data-engage="root"]');
    await expect(root.getByText("Sam", { exact: true })).toBeVisible({ timeout: 15_000 });
    const box = await root.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= 390).toBe(true);
    await root.scrollIntoViewIfNeeded();
    await page.screenshot({ path: "test-results/d-phone-event-engagement.png" });
  });

  test("a guest sees the counts and the thread but is sent to sign in to act", async ({ page }) => {
    const state = await install(page, false);
    await page.goto(`/e/${EVENT_ID}`);
    const root = page.locator('[data-screen="event"] [data-engage="root"]');
    await expect(root).toBeVisible({ timeout: 15_000 });
    await expect(root.getByRole("button", { name: "Pray, 2" })).toBeVisible();
    await expect(root.getByText("Sam", { exact: true })).toBeVisible();
    await expect(root.getByRole("textbox")).toHaveCount(0);
    await root.getByRole("button", { name: "Pray, 2" }).click();
    await expect(page.getByText("Continue with email")).toBeVisible();
    expect(state.writes).toHaveLength(0);
  });

  test("an event with no bring list offers no reactions or comments", async ({ page }) => {
    await install(page, true, { ...EVENT, bring_items: [] });
    await page.goto(`/e/${EVENT_ID}`);
    await expect(page.locator('[data-screen="event"]')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator("[data-engage='root']")).toHaveCount(0);
  });
});
