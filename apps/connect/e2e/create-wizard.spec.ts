import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./support/fake-project";
import { openPortalWorld, EVENTS, OWNER, PERSON, PLACE } from "./support/portal-world";
import { signInToFakeProject } from "./support/fake-project";
import { tagWorld } from "./support/tag-world";

// Founder, 2026-12-29: one wizard for a new listing. One sentence fills it in, the preview answers above the keyboard, people add words of
// their own, a longer description has a switch, and the first update goes up with the event. Admin, Explore: what is empty, and one plain table.

test.use({ bypassCSP: true, timezoneId: "Africa/Johannesburg" });
const NEW = "0f8fad5b-d9cb-469f-a165-70867728950e";
const wizard = (page: Page) => page.getByRole("dialog").and(page.locator("[data-mv2='wz']"));
const next = (page: Page) => wizard(page).getByRole("button", { name: "Next" }).click();
const step = (page: Page, name: string) => expect(wizard(page)).toHaveAttribute("data-step", name);

async function open(page: Page, kind = "event") {
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate((k) => (window as unknown as { __cc: { openCreate: (k: string) => void } }).__cc.openCreate(k), kind);
  await expect(wizard(page)).toBeVisible();
}
/** What is sent when it goes up: the event itself answers with an id, as the database would. */
async function sent(page: Page) {
  const rows: Record<string, unknown>[] = [];
  await page.route(`${FAKE_PROJECT}/rest/v1/events**`, (r: Route) => {
    if (r.request().method() !== "POST") return r.fallback();
    const body = r.request().postDataJSON() as Record<string, unknown>;
    rows.push(body);
    return r.fulfill({ json: { ...body, id: NEW }, headers: FAKE_PROJECT_CORS });
  });
  return rows;
}

test("one sentence makes an event: what it says is filled in, a guess says so, and all of it is sent", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openPortalWorld(page, { details: {} });
  const updates: { body?: string; message?: string; entity_id?: string }[] = [];
  await page.route(/\/api\/contributor\/[^/]+\/broadcasts$/, (r) => { updates.push(r.request().postDataJSON()); return r.fulfill({ status: 201, json: { broadcast: { id: "u1" }, sent: 0 } }); });
  const tags = await tagWorld(page);
  const rows = await sent(page);
  await open(page);
  await expect(wizard(page).getByRole("button", { name: "Next" })).toBeDisabled();
  await page.getByLabel("Say it in one sentence").fill("Friday games night at The roastery 6pm, free, bring snacks, kids welcome");
  const got = page.getByRole("group", { name: "What we picked up" });
  await expect(got.locator("[data-got='time']")).toHaveText("18:00");
  await expect(got.locator("[data-got='where']")).toHaveText("The roastery");
  await expect(got.locator("[data-got='end']")).toHaveAttribute("data-guess", "");
  await expect(wizard(page).locator("[data-mv2='wz-seen'] .ex-ncard")).toContainText("Games night");
  await next(page);
  // the day, the time and the place are settled, so nobody is asked for them
  await step(page, "photo");
  await next(page);
  await page.getByLabel("In your words").fill("Bring your favourite game.");
  await expect(wizard(page).locator("[data-mv2='pull-words']")).toContainText("Bring your favourite game.");
  await wizard(page).getByRole("button", { name: "Add your own" }).click();
  await wizard(page).getByRole("textbox", { name: "Add your own" }).fill("dogs welcome");
  await page.keyboard.press("Enter");
  await expect(wizard(page).getByRole("button", { name: "Dogs welcome", exact: true })).toBeVisible();
  await next(page);

  // its words: a guess is marked, one of their own is taken as it is typed, and Explore's count answers
  await step(page, "find");
  const chips = page.locator("[data-tag-chips]");
  await expect(chips.getByRole("button", { name: "Games", exact: true })).toHaveAttribute("aria-pressed", "true");
  const count = wizard(page).locator("[data-mv2='wz-count'] b");
  const before = Number(await count.innerText());
  await page.getByLabel("Find a word").fill("hik");
  await chips.getByRole("button", { name: "Run or walk" }).click();
  await expect.poll(async () => Number(await count.innerText())).toBeGreaterThan(before);
  await page.getByLabel("Find a word").fill("soup swap");
  await chips.getByRole("button", { name: /Add .Soup swap./ }).click();
  await expect(chips.getByRole("button", { name: "Soup swap" })).toHaveAttribute("aria-pressed", "true");
  await next(page);

  // the longer description has a switch, and off and on again loses nothing
  await step(page, "extras");
  const long = wizard(page).getByRole("switch", { name: /^Description/ });
  await long.click();
  await page.getByRole("textbox", { name: "Description", exact: true }).fill("Doors open at six.");
  await long.click();
  await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveCount(0);
  await long.click();
  await expect(page.getByRole("textbox", { name: "Description", exact: true })).toHaveValue("Doors open at six.");
  await expect(wizard(page).locator("[data-lp='desc']")).toContainText("Doors open at six.");
  await next(page);

  await step(page, "ready");
  await wizard(page).getByRole("switch", { name: /^Post the first update/ }).click();
  await expect(wizard(page).getByRole("button", { name: "Put it on the map now" })).toBeDisabled();
  await page.getByLabel("Your first update").fill("Who’s coming?");
  await wizard(page).getByRole("button", { name: "Put it on the map now" }).click();
  await expect(page.getByRole("dialog", { name: "It is on the map" })).toBeVisible({ timeout: 15_000 });
  expect(rows[0]).toMatchObject({ title: "Games night", place_id: PLACE, bring_items: ["Snacks"], description: "Bring your favourite game.\n\nDoors open at six." });
  await expect.poll(() => updates.length).toBe(1);
  expect(JSON.stringify(updates[0])).toContain("Who’s coming?");
  await expect.poll(() => tags.saved.map((t) => t.own || t.key)).toEqual(expect.arrayContaining(["games", "run-walk", "Soup swap", "Dogs welcome"]));
  expect(tags.saved.every((t) => t.event_id === NEW)).toBe(true);
});

// Founder, 2026-12-29: an event's order is chosen while it is made, with the end result under it, "not determined by another default preference" (migration 237).
test("an event says in what order it shows, sees it at once, and keeps it to itself", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const item = (n: number) => ({ id: "vid" + n, kind: "video", title: "Latte class " + n, url: "https://www.youtube.com/watch?v=vid" + n, thumbnail: `https://i.ytimg.com/vi/vid${n}/mqdefault.jpg`, published_at: new Date(Date.now() - n * 86_400_000).toISOString() });
  const world = await openPortalWorld(page, { details: {}, looks: {}, orders: true, choices: [{ surface: "event", part: "section", keys: ["socials", "events", "gallery"] }],
    social: { youtube: { title: "Kettle", url: "https://www.youtube.com/@kettle", handle: "kettle", verified: true, items: [item(1), item(2)] } } });
  await tagWorld(page);
  await sent(page);
  await open(page);
  await page.getByLabel("Say it in one sentence").fill("Friday games night at The roastery 6pm, bring snacks");
  for (const name of ["photo", "words", "find", "extras", "arrange"]) { await next(page); await step(page, name); }
  const rows = wizard(page).locator("[data-mv2='pl-order'] > li");
  // what it says about itself comes first, though their other events open with their videos
  await expect.poll(() => rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-row")))).toEqual(["details", "updates", "socials", "events"]);
  const stage = wizard(page).locator("[data-mv2='wz-stage']");
  const tops = () => stage.evaluate((el) => ["[data-own='event']", "[data-social='youtube']", ".ex-pair"].map((s) => el.querySelector(s)?.getBoundingClientRect().top ?? NaN));
  const inOrder = async () => { const t = await tops(); return t.every(Number.isFinite) && t.every((v, i) => !i || t[i - 1] < v); };
  await expect.poll(inOrder).toBe(true);
  await expect(stage.getByRole("button", { name: "Full event" })).toBeVisible();
  // the social row is folded away behind its icon and name
  await expect(stage.locator("[data-social='youtube'] [data-mv2='row-fold']")).toHaveAttribute("aria-expanded", "false");
  await wizard(page).getByRole("button", { name: /^Move .*social/i }).focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => rows.evaluateAll((els) => els.map((e) => e.getAttribute("data-row")))).toEqual(["details", "updates", "events", "socials"]);
  await wizard(page).locator("[data-show='buttons']").click();
  await wizard(page).locator("[data-mv2='pl-main'] [data-main]").first().click();
  await wizard(page).locator("[data-mv2='pl-lift'][data-button='message']").click();
  await expect(stage.locator(".ex-acts")).toContainText(/Message/);
  await next(page);
  await step(page, "ready");
  await wizard(page).getByRole("button", { name: "Put it on the map now" }).click();
  await expect(page.getByRole("dialog", { name: "It is on the map" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(() => world.details![NEW]).toMatchObject({ event_id: NEW, sections: ["details", "updates", "events", "gallery", "socials"], buttons: ["message", "directions"] });
  // what their other events do is untouched
  expect(world.calls.filter((c) => c.startsWith("POST contributor_display"))).toEqual([]);
});

test("what the sentence leaves out is asked, Back finds everything, and the preview folds away", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 780 });
  await openPortalWorld(page, { details: {} });
  await tagWorld(page);
  await open(page);
  await page.getByLabel("Say it in one sentence").fill("Prayer walk");
  await next(page);
  await step(page, "when");
  await wizard(page).getByRole("group", { name: "Pick a day" }).getByRole("button").nth(3).click();
  await wizard(page).getByLabel("Starts").fill("07:00");
  await next(page);
  await expect(wizard(page)).toHaveAttribute("data-step", /photo|where/);
  await page.goBack();
  await step(page, "when");
  await expect(wizard(page).getByLabel("Starts")).toHaveValue("07:00");
  await page.goBack();
  await step(page, "say");
  await expect(page.getByLabel("Say it in one sentence")).toHaveValue("Prayer walk");
  const fold = wizard(page).locator("[data-mv2='wz-fold']");
  await fold.click();
  await expect(wizard(page).locator("[data-mv2='wz-stage']")).toHaveCount(0);
  await expect(fold).toHaveAttribute("aria-expanded", "false");
  await fold.click();
  await expect(wizard(page).locator("[data-mv2='wz-stage']")).toBeVisible();
  // nothing hangs over the side of a small phone
  expect(await wizard(page).evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
});

test("before the database change nothing speaks of tags, and an event still goes up", async ({ page }) => {
  await openPortalWorld(page, { details: {} });
  const rows = await sent(page);
  await page.route(/\/rest\/v1\/(tags|tag_groups|tag_rules|listing_hints)(\?|$)/, (r) => r.fulfill({ status: 404, headers: FAKE_PROJECT_CORS, json: { code: "PGRST205", message: "not found" } }));
  await open(page);
  await page.getByLabel("Say it in one sentence").fill("Supper Friday 6pm at The roastery");
  for (const name of ["photo", "words", "find"]) { await next(page); await step(page, name); }
  await expect(page.locator("[data-tag-chips]")).toHaveCount(0);
  for (const name of ["extras", "ready"]) { await next(page); await step(page, name); }
  await wizard(page).getByRole("button", { name: "Put it on the map now" }).click();
  await expect.poll(() => rows.length, { timeout: 15_000 }).toBe(1);
});

test("on a wide screen the preview stands beside the question", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openPortalWorld(page, { details: {} });
  await tagWorld(page);
  await open(page);
  const ask = (await wizard(page).locator("[data-mv2='wz-ask']").boundingBox())!;
  const seen = (await wizard(page).locator("[data-mv2='wz-seen']").boundingBox())!;
  expect(seen.x).toBeGreaterThanOrEqual(ask.x + ask.width);
  expect(seen.height).toBeGreaterThan(700);
});

test("Admin, Explore: empty parts say so, the table filters, and a suggestion is kept on a yes", async ({ page }) => {
  await openPortalWorld(page, { details: {} });
  await signInToFakeProject(page, { user: PERSON, profile: { role: "admin", contributor_status: "not_applied" } });
  const tags = await tagWorld(page, { [`event:${EVENTS.soon}`]: [{ part: "find", own: "Soup swap" }] });
  await page.route(`${FAKE_PROJECT}/rest/v1/rpc/listing_counts`, (r) => r.fulfill({ headers: FAKE_PROJECT_CORS, json: [{ entity_type: "event", entity_id: EVENTS.soon, views: 12, taps: 3, connects: 2 }] }));
  await page.goto("/admin/explore");
  const desk = page.locator("[data-desk='all']");
  await expect(desk).toBeVisible({ timeout: 15_000 });
  await expect(desk.locator("[data-tile='heal']")).toContainText("Empty");
  await desk.locator("[data-tile='heal']").click();
  await expect(desk.locator("[data-desk='about']")).toContainText("Counselling");
  await expect(desk.locator("[data-own]")).toContainText("Soup swap");
  const line = desk.locator(`[data-line='event:${EVENTS.soon}']`);
  await expect(line).toContainText("12");
  await desk.getByLabel("Search").fill("roastery");
  await expect(line).toHaveCount(0);
  await desk.getByRole("button", { name: "Clear filters" }).click();
  await line.getByRole("button", { name: /^Add what/ }).click();
  await expect.poll(() => tags.saved.map((t) => t.key)).toContain("coffee-food");
});

test("Moments are a row of bubbles that folds away, and stays folded", async ({ page }) => {
  await openPortalWorld(page, { details: {} });
  await page.route("**/api/v1/moments/live", (r) => r.fulfill({ json: { data: { moments: [
    { id: "a1", contributor_id: OWNER.id, about_event_id: EVENTS.soon }, { id: "a2", contributor_id: OWNER.id, about_place_id: PLACE }, { id: "a3", contributor_id: OWNER.id }] } } }));
  await page.goto("/explore");
  const row = page.locator("[data-moments]");
  await expect(row.locator("[data-moment-of]")).toHaveCount(3, { timeout: 15_000 });
  // an event wears the picture of whoever runs it, a place its own
  await expect(row.locator(`[data-moment-of='event:${EVENTS.soon}'] img`)).toHaveAttribute("src", /logo\.svg/);
  await expect(row.locator(`[data-moment-of='place:${PLACE}'] img`)).toHaveAttribute("src", /place\.svg/);
  await row.getByRole("button", { name: /^Moments/ }).click();
  await expect(row.locator("[data-moment-of]")).toHaveCount(0);
  await page.reload();
  await expect(row).toHaveAttribute("data-moments", "shut", { timeout: 15_000 });
  await row.getByRole("button", { name: /^Moments/ }).click();
  await row.locator(`[data-moment-of='event:${EVENTS.soon}']`).click();
  await expect(page.getByRole("dialog", { name: /^Moment from/ })).toBeVisible();
});

test("on a computer the Moments row stands across Explore, and the portal's share box beside who they are", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openPortalWorld(page, { details: {} });
  await page.route("**/api/v1/moments/live", (r) => r.fulfill({ json: { data: { moments: [{ id: "a1", contributor_id: OWNER.id, about_event_id: EVENTS.soon }, { id: "a3", contributor_id: OWNER.id }] } } }));
  await page.goto("/explore");
  const row = page.locator("[data-moments]");
  await expect(row.locator("[data-moment-of]")).toHaveCount(2, { timeout: 15_000 });
  const [line, cards] = [(await row.boundingBox())!, (await page.locator(".ex-cards").boundingBox())!];
  expect(line.width).toBeGreaterThan(cards.width * 0.9);
  expect(line.y + line.height).toBeLessThanOrEqual(cards.y + 1);
  await page.goto("/dashboard/social");
  const box = page.locator("form.me-share");
  await box.locator("textarea").fill("Soup at six");
  await box.locator("[data-turn='on']").click();
  await expect(box.getByLabel("Title")).toBeVisible();
  const [form, name] = [(await box.boundingBox())!, (await page.locator("[data-portal] h1").first().boundingBox())!];
  expect(form.x).toBeGreaterThan(name.x + name.width);
  expect(form.x + form.width).toBeLessThanOrEqual(1366);
});
