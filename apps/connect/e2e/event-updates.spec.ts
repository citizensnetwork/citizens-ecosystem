import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { openPortalWorld, EVENTS } from "./support/portal-world";
import { mockMapNetwork, mockContributorDetail, openMap, openListing, smallSeed, FIXED_NOW, type MapSeed, PIN_LISTING, PIN_CHOSEN } from "./support/map-v2";

// Founder, 2026-12-24 (migration 226): an event's Updates, as a strip after "What to bring" in the pull-up that opens a frame with its own
// scroll, and first in the Socials part of the full page. The database (RLS) is the wall; this proves the screen: reading, reacting,
// commenting, and the link to one post. Invented names and .example hosts only.

test.use({ bypassCSP: true });

const EVENT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const ORG_ID = "11111111-1111-4111-8111-000000000001";
const ME = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Grace Example" };
const SAM = "33333333-3333-4333-8333-000000000003";
const updateId = (n: number) => `f0000000-0000-4000-8000-00000000000${n}`;
const posts = (now: number) => ["Parking is behind the hall.", "The band starts at six.", "Soup is on the stove.", "We moved it one hour later.", "Tickets are at the door."].map((body, i) => ({
  id: updateId(i + 1), body, image_url: null, image_alt: null, comments_open: true, created_at: new Date(now - (i + 1) * 3_600_000).toISOString(),
}));
const answerUpdates = (page: Page, id: string, now: number) => page.route(`**/api/events/${id}/updates`, (r: Route) => r.fulfill({ json: { updates: posts(now) } }));

async function fullPage(page: Page, signedIn: boolean) {
  const start = Date.now() + 3 * 86_400_000;
  const event = {
    id: EVENT_ID, title: "Long table supper", description: "Come and eat.", date: new Date(start).toISOString(), end_time: new Date(start + 7_200_000).toISOString(),
    location: "The hall", category: "church-services", image_url: null, latitude: -25.74, longitude: 28.22, created_by: ORG_ID, created_at: new Date().toISOString(),
    volunteer_openings: false, place_id: null, purpose: null, bring_items: [],
  };
  const writes: { table: string; method: string; body: unknown }[] = [];
  const comments = [{ id: "44444444-4444-4444-8444-000000000001", target_id: updateId(1), user_id: SAM, body: "<b>See you there</b>", author_name: "Sam", created_at: new Date().toISOString() }];
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  if (signedIn) await signInToFakeProject(page, { user: ME, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [event], meta: {} } }));
  await page.route(`**/api/v1/events/${EVENT_ID}`, (r: Route) => r.fulfill({ json: { data: { ...event, stats: {} }, meta: {} } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [], meta: {} } }));
  await answerUpdates(page, EVENT_ID, Date.now());
  const json = (r: Route, data: unknown, status = 200) => r.fulfill({ status, json: data, headers: FAKE_PROJECT_CORS });
  const table = (name: string, answer: (r: Route) => Promise<void>) => page.route(`${FAKE_PROJECT}/rest/v1/${name}**`, (r: Route) => {
    const method = r.request().method();
    if (method === "OPTIONS") return r.fallback();
    if (method !== "GET") writes.push({ table: name, method, body: r.request().postDataJSON() });
    return answer(r);
  });
  await table("content_reaction_counts", (r) => json(r, [{ target_id: updateId(1), emoji: "🙏", count: 2 }]));
  await table("content_reactions", (r) => (r.request().method() === "GET" ? json(r, []) : json(r, null, r.request().method() === "POST" ? 201 : 204)));
  await table("content_comments", (r) => {
    if (r.request().method() !== "POST") return json(r, comments);
    const row = { id: "44444444-4444-4444-8444-000000000002", target_id: updateId(1), user_id: ME.id, body: (r.request().postDataJSON() as { body: string }).body, author_name: "Grace", created_at: new Date().toISOString() };
    comments.unshift(row);
    return json(r, row, 201);
  });
  return writes;
}
const post = (page: Page, n: number) => page.locator(`[data-screen="event"] [data-update="${updateId(n)}"]`);

test("the full page: three posts first, a reaction and a comment on one of them", async ({ page }) => {
  const writes = await fullPage(page, true);
  await page.goto(`/e/${EVENT_ID}`);
  await page.locator('[data-screen="event"] [data-updates="strip"]').click();
  await expect(post(page, 1)).toBeVisible({ timeout: 15_000 });
  await expect(page.locator('[data-screen="event"] [data-updates="post"]')).toHaveCount(3);
  await page.getByRole("button", { name: "Show 2 more" }).click();
  await expect(page.locator('[data-screen="event"] [data-updates="post"]')).toHaveCount(5);

  await post(page, 1).getByRole("button", { name: "React, 2 so far" }).click();
  await post(page, 1).getByRole("group", { name: "Choose a reaction" }).getByRole("button", { name: "Fire" }).click();
  await expect(post(page, 1).getByRole("button", { name: "Your reaction: Fire, 3 so far" })).toBeVisible();
  await expect.poll(() => writes.find((w) => w.table === "content_reactions")?.body).toMatchObject({ target_type: "event_update", target_id: updateId(1), emoji: "🔥" });

  await post(page, 1).getByRole("button", { name: "Comments, 1" }).click();
  await expect(post(page, 1).getByText("<b>See you there</b>")).toBeVisible();
  await post(page, 1).getByRole("textbox", { name: "Add a comment" }).fill("  I will bring bread  ");
  await post(page, 1).getByRole("button", { name: "Post", exact: true }).click();
  await expect(post(page, 1).getByText("I will bring bread")).toBeVisible();
  expect(writes.find((w) => w.table === "content_comments")?.body).toEqual({ target_type: "event_update", target_id: updateId(1), user_id: ME.id, body: "I will bring bread" });
  await test.info().attach("event-updates-page", { body: await page.screenshot(), contentType: "image/png" });
});

test("a link to one update opens the page on that post, and a guest can read it but signs in to react", async ({ page }) => {
  const writes = await fullPage(page, false);
  await page.goto(`/e/${EVENT_ID}/updates/${updateId(4)}`);
  await expect(post(page, 4)).toBeInViewport({ timeout: 15_000 });
  await expect(post(page, 4)).toContainText("We moved it one hour later.");
  await post(page, 4).getByRole("button", { name: "React", exact: true }).click();
  await expect(page.getByText("Continue with email")).toBeVisible();
  expect(writes).toHaveLength(0);
});

test("the pull-up: a strip right after what to bring, and a frame that scrolls on its own", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const seed = smallSeed(FIXED_NOW) as MapSeed & { events: { id: string }[] };
  const event = Object.assign(seed.events[0], { bring_items: ["A hat"] });
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed);
  await answerUpdates(page, event.id, FIXED_NOW);
  await openMap(page, "/?map=v2", 5);
  await openListing(page, event.id);

  const sheet = page.locator(PIN_LISTING);
  const strip = sheet.locator("[data-updates='strip']");
  await expect(strip).toContainText("Parking is behind the hall.");
  const facts = await sheet.locator("[data-fact]").evaluateAll((els) => els.map((e) => e.getAttribute("data-fact")));
  expect(facts.indexOf("updates")).toBe(facts.indexOf("bring") + 1);

  await strip.click();
  await expect(strip).toHaveAttribute("aria-expanded", "true");
  const frame = sheet.locator("[data-updates='scroll']");
  await expect(frame.locator("[data-updates='post']")).toHaveCount(5);
  const room = await frame.evaluate((el) => ({ high: el.clientHeight, all: el.scrollHeight }));
  expect(room.all).toBeGreaterThan(room.high);
  expect(room.high).toBeLessThan(844);
  await frame.evaluate((el) => el.scrollTo({ top: el.scrollHeight }));
  await expect(frame.getByText("Tickets are at the door.")).toBeInViewport();
  await expect(sheet).toBeVisible();
  await test.info().attach("event-updates-frame", { body: await page.screenshot(), contentType: "image/png" });

  // the way to all of them lands on them, not on the top of the event's page (founder, 2026-12-29)
  await sheet.getByRole("button", { name: "See all 5 updates" }).click();
  await expect(page.getByRole("tab", { name: "Socials" })).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("[data-lp='page'] [data-section='updates'] [data-updates='post']").first()).toBeInViewport();
});

// Founder, 2026-12-29: "Broadcasts on map, when tapped, show a full circular edged preview spanned to fit text. Highest layer."
test("a note over a pin opens whole, over everything, and closes without leaving the map", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPortalWorld(page);
  const words = "We moved the long table inside because of the rain. Bring a mug, a friend and something warm. Doors open at nine.";
  await page.route(`${FAKE_PROJECT}/rest/v1/rpc/get_active_map_bubbles**`, (r: Route) => (r.request().method() === "OPTIONS" ? r.fallback()
    : r.fulfill({ headers: FAKE_PROJECT_CORS, json: [{ id: "77777777-7777-4777-8777-777777777777", event_id: EVENTS.soon, body: words, created_at: new Date().toISOString() }] })));
  await openMap(page, "/", 1);
  const note = page.locator("[data-mv2='bubble-text']");
  const whole = page.getByRole("dialog", { name: /Carols and coffee/ });
  for (const shut of ["Escape", "beside", "Back"]) {
    await note.click();
    await expect(whole).toContainText(words);
    const box = (await whole.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    // nothing on the screen lies over it
    expect(await whole.evaluate((el) => { const b = el.getBoundingClientRect(); return [0.1, 0.5, 0.9].every((x) => el.contains(document.elementFromPoint(b.left + b.width * x, b.top + b.height / 2))); })).toBe(true);
    if (shut === "Escape") await page.keyboard.press("Escape"); else if (shut === "Back") await page.goBack(); else await page.mouse.click(20, 780);
    await expect(whole).toHaveCount(0);
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
  }
  await note.click();
  await whole.getByRole("button", { name: "Carols and coffee" }).click();
  await expect(page.locator(PIN_CHOSEN)).toContainText("Carols and coffee");      // as a press on its pin
});
