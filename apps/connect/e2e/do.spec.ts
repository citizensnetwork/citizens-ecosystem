import { expect, test, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { scanTheme, setLook } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  Do, against the founder's drawing "Do: one sentence to start
//  something" (2026-12-26): its measures at the drawing's own width, in
//  the light and the dark look, with a gathering and a need to show.
//  Hermetic: invented names and .example hosts only.
// ════════════════════════════════════════════════════════════════════

const DAY = 86_400_000;
const GATHERING = "d0000001-1111-4111-8111-000000000001";
const NEED = "d0000002-1111-4111-8111-000000000002";
const ROOM = "d0000006-1111-4111-8111-000000000006";
const activity = (slug: string, words: string, extra = {}) => ({
  id: "d0000007-1111-4111-8111-00000000000" + words.length,
  slug,
  source: "connect",
  words,
  line: "Fixture line about " + words,
  steps: ["Pick a spot.", "Bring a friend."],
  meet: null,
  category: "worship-prayer",
  icon: "HeartHandshake",
  status: "open",
  created_by: null,
  author_name: null,
  ...extra,
});
const area = (id: string, name: string, level: string, parent: string | null) => ({
  id,
  name,
  level,
  parent_id: parent,
  centroid_lat: -25.75,
  centroid_lng: 28.23,
});
const CITY = area("d0000003-1111-4111-8111-000000000003", "Pretoria", "place", null);
const SUBURB = area("d0000004-1111-4111-8111-000000000004", "Hatfield", "suburb", CITY.id);

// the production CSP excludes the reserved .test backend
test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

async function openDo(page: Page) {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, {
    user: {
      id: "d0000005-1111-4111-8111-000000000005",
      email: "citizen@example.test",
      fullName: "Fixture Citizen",
    },
    profile: { role: "citizen", contributor_status: "not_applied" },
    rpc: (name) =>
      name === "get_community_ideas"
        ? [
            {
              id: NEED,
              title: "Fixture homework club",
              body: "Two hours on a Saturday, for grades 4 to 7",
              tier: "community",
              vote_threshold: 50,
              idea_status: "voting",
              vote_count: 34,
              voted_by_me: false,
              author_name: "Fixture Citizen",
            },
          ]
        : [],
  });
  // this week's Let's, and one room's poll (migration 231)
  const pray = activity("pray", "pray");
  const rooms = [
    { id: ROOM, coming_count: 12, closes_at: "2999-01-01T22:00:00Z", activity: pray },
    { id: ROOM.replace(/6$/, "8"), coming_count: 3, closes_at: "2999-01-01T22:00:00Z", activity: activity("fix-bikes-1a2b3c4d", "fix bikes for kids", { source: "community", author_name: "Fixture" }) },
  ];
  const poll = { id: ROOM.replace(/6$/, "9"), created_by: NEED, author_name: "Fixture", question: "Where do we meet?", options: ["The park", "The hall"], tally: [3, 1] };
  const answers: unknown[] = [];
  for (const [table, rows] of [["lets_weeks", rooms], ["lets_activities", [pray, activity("coffee", "have coffee")]], ["lets_answers", answers], ["lets_polls", [poll]], ["lets_poll_votes", []]] as const)
    await page.route(`${FAKE_PROJECT}/rest/v1/${table}**`, (route: Route) => {
      const asks = route.request().method();
      if (asks === "OPTIONS") return route.fallback();
      return asks === "GET" ? route.fulfill({ json: rows, headers: FAKE_PROJECT_CORS }) : route.fulfill({ status: 201, body: "", headers: FAKE_PROJECT_CORS });
    });
  const gathering = {
    id: GATHERING,
    title: "Fixture carols on the lawn",
    date: new Date(Date.now() + 5 * DAY).toISOString(),
    location: "Fixture lawn, Hatfield, Pretoria",
    category: "worship-prayer",
    lets_starter: "worship",
    image_url: "https://img.example/lawn.svg",
    latitude: -25.75,
    longitude: 28.23,
    status: "published",
    visibility: "public",
  };
  await page.route("**/api/v1/events**", (route: Route) => route.fulfill({ json: { data: [gathering], meta: {} } }));
  await page.route("**/api/v1/service-areas**", (route: Route) =>
    route.fulfill({
      json: { data: route.request().url().includes("parent=") ? [SUBURB] : [CITY] },
    }),
  );
  await page.route("https://img.example/**", (route: Route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#7a5aa0"/></svg>',
    }),
  );
  await page.goto("/do");
  await expect(page.locator("[data-slot='where']")).toHaveText("in Pretoria", { timeout: 20_000 });
  await expect(page.locator("[data-need]")).toBeVisible();
  await expect(page.locator("[data-part='happening'] [data-mv2='do-line']")).toBeVisible();
}

const box = async (page: Page, sel: string) => (await page.locator(sel).first().boundingBox())!;
const style = (page: Page, sel: string, prop: string) =>
  page
    .locator(sel)
    .first()
    .evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);

for (const look of ["light", "dark"] as const) {
  test(`the pages that open from Do read well in the ${look} look, with their own parts drawn`, async ({ page }) => {
    await setLook(page, look);
    await openDo(page);
    for (const id of ["lets", "event"]) {
      await page.locator(`[data-block='${id}'] [data-mv2='do-block-top']`).click();
      await expect(page.locator(`[data-block='${id}'] ol li`)).toHaveCount(3);
    }
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
    await page.setViewportSize({ width: 390, height: 2300 });
    await test.info().attach(`do-${look}-blocks`, { body: await page.screenshot(), contentType: "image/png" });
    for (const [to, shows] of [["lets", "[data-gathering]"], ["community", "[data-need]"]] as const) {
      await page.goto("/" + to);
      await expect(page.locator(shows).first()).toBeVisible({ timeout: 20_000 });
      await page.locator("[data-mv2='do-more'] summary").first().click();
      await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
      await test.info().attach(`${to}-${look}`, { body: await page.screenshot(), contentType: "image/png" });
    }
    await page.goto("/lets");
    await page.locator("[data-kind='coffee']").click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "Make it weekly" })).toBeVisible();
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
  });

  test(`Do has the drawing's measures and colours (${look})`, async ({ page }) => {
    await setLook(page, look);
    await openDo(page);
    const ink = look === "light" ? "rgb(10, 9, 8)" : "rgb(247, 244, 238)";
    const card = look === "light" ? "rgb(255, 255, 255)" : "rgb(28, 25, 22)";
    // the sentence: the same gold and the same dark words in both looks
    expect(await style(page, "[data-mv2='do-words'] h1", "font-size")).toBe("28px"); // smaller than the drawing: "can we make it more compact?" (founder, 2026-12-27)
    expect(await style(page, "[data-slot='what']", "color")).toBe("rgb(10, 9, 8)");
    const words = await box(page, "[data-slot='what']");
    expect((await box(page, "[data-mv2='do-words'] h1")).x).toBe(24);
    expect(words.height).toBeGreaterThanOrEqual(44);
    expect((await box(page, "[data-mv2='do-say']")).height).toBeLessThan(330);
    expect((await box(page, "[data-mv2='do-go']")).height).toBe(54);
    // the sections under it
    expect(await style(page, "[data-mv2='do-head'] h2", "font-size")).toBe("22px");
    expect(await style(page, "[data-mv2='do-head'] h2", "color")).toBe(ink);
    expect(await box(page, "[data-mv2='do-pic']")).toMatchObject({ width: 60, height: 60 });
    expect(await box(page, "[data-mv2='do-ico']")).toMatchObject({ width: 44, height: 44 });
    expect(await style(page, "[data-need]", "background-color")).toBe(card);
    expect(await style(page, "[data-need]", "border-radius")).toBe("28px");
    expect((await box(page, "[data-mv2='do-bar']")).height).toBe(10);
    expect(await page.locator("[data-mv2='do-bar'] i").evaluate((el) => el.clientWidth / el.parentElement!.clientWidth)).toBeCloseTo(34 / 50, 1);
    await expect(page.getByText("34 of 50 people")).toBeVisible();
    // "Suggest one" stands in the middle, under everything it could be added to (founder's note, 2026-12-26)
    const [part, last, suggest] = [await box(page, "[data-part='needs']"), await box(page, "[data-line='projects']"), await box(page, "[data-mv2='do-link'][data-centre]")];
    expect(Math.abs(suggest.x + suggest.width / 2 - (part.x + part.width / 2))).toBeLessThan(1);
    expect(suggest.y).toBeGreaterThanOrEqual(last.y + last.height);
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);

    await page.setViewportSize({ width: 390, height: 1860 }); // the drawing's own size
    await test.info().attach(`do-${look}`, { body: await page.screenshot(), contentType: "image/png" });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.locator("[data-slot='where']").click();
    await expect(page.getByRole("dialog").getByRole("button", { name: "in Hatfield" })).toBeVisible();
    await test.info().attach(`do-${look}-where`, { body: await page.screenshot(), contentType: "image/png" });
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Suggest one" }).click();
    await expect(page.getByLabel("What is needed?")).toBeVisible();
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
    await test.info().attach(`do-${look}-suggest`, { body: await page.screenshot(), contentType: "image/png" });
  });
}

test("a need suggested on Do is sent with its one line, its number and the goal that number is", async ({ page }) => {
  await openDo(page);
  await page.route("**/api/suggestions", (route: Route) => (route.request().method() === "POST" ? route.fulfill({ status: 201, json: { id: NEED } }) : route.fallback()));
  await page.getByRole("button", { name: "Suggest one" }).click();
  await page.getByLabel("What is needed?").fill("A tool library for the street");
  await page.getByLabel("How many people would it take?").fill("50");
  const sent = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/suggestions");
  await page.getByRole("button", { name: "Suggest it" }).click();
  expect((await sent).postDataJSON()).toMatchObject({
    title: "A tool library for the street",
    body: "A tool library for the street",
    tier: "community",
    vote_threshold: 50,
  });
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

for (const look of ["light", "dark"] as const) {
  test(`a week's room: in, comments and polls, with the polls sliding in from the side on a phone (${look})`, async ({ page }) => {
    await setLook(page, look);
    await openDo(page);
    await page.locator("[data-part='week'] [data-room='pray'] [data-mv2='room-open']").click();
    await expect(page).toHaveURL(/\/lets\/pray$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Let\u2019s pray");
    await expect(page.getByText("Press \u201cI\u2019m in\u201d to join the chat.")).toBeVisible();
    const saved = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname.endsWith("/lets_answers"));
    await page.getByRole("button", { name: "I\u2019m in", exact: true }).click();
    expect((await saved).postDataJSON()).toMatchObject({ week_id: ROOM, coming: true });
    await expect(page.getByRole("button", { name: "13 in" })).toBeVisible();
    await expect(page.locator("[data-engage='compose'] textarea")).toBeVisible();
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
    await test.info().attach(`room-${look}`, { body: await page.screenshot(), contentType: "image/png" });
    await page.getByRole("button", { name: "Polls" }).click();
    const side = page.getByRole("dialog");
    await side.getByRole("button", { name: /Where do we meet/ }).click();
    await expect(side.getByRole("button", { name: /The park/ })).toBeVisible();
    await expect.poll(async () => { const b = (await side.boundingBox())!; return Math.round(b.x + b.width); }).toBe(390);
    expect((await side.boundingBox())!.x).toBeGreaterThan(0);
    const ends = await side.locator("[data-mv2='room-rows'] > li").evaluateAll((all) => all.map((li) => li.textContent));
    expect(ends.at(-1)).toContain("Ask something");
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
    await test.info().attach(`room-${look}-polls`, { body: await page.screenshot(), contentType: "image/png" });
    await page.keyboard.press("Escape");
    await page.setViewportSize({ width: 1280, height: 900 });
    await expect(page.getByRole("complementary", { name: "Polls" })).toBeVisible();
    await test.info().attach(`room-${look}-wide`, { body: await page.screenshot(), contentType: "image/png" });
  });
}

for (const look of ["light", "dark"] as const) {
  test(`the crown opens a block where it stands: the apps, and the person's own round buttons (${look})`, async ({ page }) => {
    await setLook(page, look);
    await openDo(page);
    const crown = await box(page, ".cn-phone-crown");
    await page.locator(".cn-phone-crown-btn").click();
    const block = page.getByRole("dialog");
    await expect(block.getByRole("button", { name: "Connect, back to the map" })).toBeVisible();
    await expect(block.getByRole("link", { name: "Wear" })).toHaveAttribute("href", /\/citizens\/wear$/);
    await expect(block.getByRole("button", { name: "Profile" })).toBeVisible();
    await expect(block.getByRole("button", { name: "Admin" })).toHaveCount(0);
    await expect.poll(async () => { const b = (await block.boundingBox())!; return [Math.round(b.x), Math.round(b.y)]; }).toEqual([Math.round(crown.x), Math.round(crown.y)]);
    const b = (await block.boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(390 - 12);
    for (const one of await block.locator("a, button").all()) expect((await one.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await expect.poll(() => scanTheme(page), { timeout: 6_000 }).toEqual([]);
    await test.info().attach(`crown-${look}`, { body: await page.screenshot(), contentType: "image/png" });
    await page.goBack();
    await expect(block).toHaveCount(0);
    await expect(page).toHaveURL(/\/do$/);
  });
}

test("on a wide window the gold runs full width and the words keep a reading column", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openDo(page);
  const [say, go] = [await box(page, "[data-mv2='do-say']"), await box(page, "[data-mv2='do-go']")];
  expect(go.width).toBeLessThanOrEqual(640);
  expect(go.x).toBeCloseTo(say.x + (say.width - 640) / 2, -1); // it starts where the reading column does
  await test.info().attach("do-wide", { body: await page.screenshot(), contentType: "image/png" });
});
