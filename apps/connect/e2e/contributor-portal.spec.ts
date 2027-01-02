import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./support/fake-project";
import { EVENTS, OWNER, PLACE, SLUG, openPortalWorld } from "./support/portal-world";
import { onward, sentence, wizard } from "./support/wizard";

// ════════════════════════════════════════════════════════════════════
//  The Contributor portal (founder, 2026-12-23): five sections under the
//  profile page's own top, every event editable and counted, past ones too,
//  a calendar, what places and events show, and "Catch us here" from the
//  switch to the map. Hermetic: e2e/support/portal-world.ts.
// ════════════════════════════════════════════════════════════════════

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

const hero = (page: Page) => page.locator("[data-portal] [data-mv2='cp-hero']");
const dialog = (page: Page, name?: string) => page.getByRole("dialog", name ? { name } : undefined).last();
const path = (page: Page) => new URL(page.url()).pathname;
async function open(page: Page, address = "/dashboard") {
  await page.goto(address);
  await expect(hero(page)).toBeVisible({ timeout: 20_000 });
}

test("five sections, each with its own picture and address, and Back walks them one by one before it leaves the portal", async ({ page }) => {
  await openPortalWorld(page);
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("dashboard"));
  await expect(hero(page)).toBeVisible();
  for (const [name, id] of [["Page", "page"], ["Social", "social"], ["People", "people"], ["Numbers", "numbers"]]) {
    await page.getByRole("tab", { name }).click();
    await expect(page.locator(`[data-portal][data-atmosphere="${id}"]`)).toBeVisible();
    await expect(page.locator("[data-mv2='cp-bg-layer'][data-on]")).toHaveCount(1);
    expect(path(page)).toBe(`/dashboard/${id}`);
  }
  await page.getByRole("tab", { name: "Numbers" }).press("Home");
  await expect(page.getByRole("tab", { name: "Today" })).toBeFocused();
  await expect.poll(() => path(page)).toBe("/dashboard");
  for (const id of ["numbers", "people", "social", "page"]) {
    await page.goBack();
    await expect(page.locator(`[data-portal][data-atmosphere="${id}"]`)).toBeVisible();
    expect(path(page)).toBe(`/dashboard/${id}`);
  }
  await page.goBack();
  await expect.poll(() => path(page)).toBe("/dashboard");
  await page.locator("[data-portal]").getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator('[data-screen="discover"]')).toBeVisible();
});

test("the page others see is where it is changed: press a part, change it, and put it live", async ({ page }) => {
  const world = await openPortalWorld(page);
  const saves: Record<string, unknown>[] = [];
  await page.route("**/api/contributor/profile", (route) => { saves.push(route.request().postDataJSON() as Record<string, unknown>); return route.fulfill({ json: { ok: true } }); });
  await open(page, "/dashboard/page");
  await page.locator("[data-section='look'] [data-look]").click();
  const editor = page.locator("[data-mv2='wz'][data-look]");
  await editor.locator("[data-mv2='wz-views'] [data-view='page']").click();
  const stage = editor.locator("[data-mv2='studio-stage']");
  await expect(stage.getByRole("heading", { name: OWNER.fullName })).toBeVisible();
  expect(path(page)).toBe("/dashboard/page");
  await stage.locator("[data-mv2='cp-bio']").first().click();
  await editor.getByRole("textbox", { name: `About ${OWNER.fullName}` }).fill("Coffee from a blue trailer.");
  await expect(stage).toContainText("Coffee from a blue trailer.");
  expect(saves).toHaveLength(0);
  await editor.getByRole("button", { name: "See what changed and put it live" }).click();
  await editor.getByRole("button", { name: "Put it live", exact: true }).click();
  await expect.poll(() => saves.length).toBe(1);
  expect(saves[0]).toMatchObject({ bio: "Coffee from a blue trailer." });
  await expect(editor.getByRole("heading", { name: "That’s you, everywhere" })).toBeVisible();
  // looking at the preview is not a visit: nothing was counted
  expect(world.calls.filter((c) => c.startsWith("listing-taps"))).toEqual([]);
  await editor.getByRole("button", { name: "Done", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("cost, booking, good to know and room for so many: changed on the page, saved beside the event, and shown to visitors", async ({ page }, info) => {
  const world = await openPortalWorld(page, { details: {} });
  await open(page, "/dashboard/events");
  await dialog(page).locator(`[data-manage-card="${EVENTS.soon}"]`).click();
  await page.locator(`[data-manage-event="${EVENTS.soon}"] [data-look]`).click();
  const studio = page.locator("[data-studio='event']");
  await studio.locator("[data-part='cost']").click();
  const cost = dialog(page, "Cost and booking");
  await cost.getByRole("button", { name: "Costs money" }).click();
  await cost.getByRole("textbox", { name: "How much, in a few words" }).fill("R50 at the door");
  await cost.getByRole("textbox", { name: "Page to book on" }).fill("tickets.example/carols");
  await info.attach("studio-cost", { body: await page.screenshot(), contentType: "image/png" });
  await cost.getByRole("button", { name: "Done" }).click();
  await studio.locator("[data-part='know']").click();
  await dialog(page, "Good to know").getByRole("switch", { name: "Parking" }).click();
  await info.attach("studio-know", { body: await page.screenshot(), contentType: "image/png" });
  await dialog(page, "Good to know").getByRole("button", { name: "Done" }).click();
  await expect(studio.locator("[data-fact='cost']")).toContainText("R50 at the door");
  await studio.getByRole("button", { name: "Put 2 changes live" }).click();
  await expect.poll(() => world.details?.[EVENTS.soon]).toMatchObject({ event_id: EVENTS.soon, cost: "paid", cost_words: "R50 at the door", booking_url: "https://tickets.example/carols", know: ["parking"] });
  await page.goto(`/e/${EVENTS.soon}`);
  const says = page.locator("[data-listing]");
  await expect(says.locator("[data-fact='cost'] a")).toHaveAttribute("href", "https://tickets.example/carols");
  await expect(says.locator("[data-section='know']")).toContainText("Parking");
  await info.attach("event-page-cost", { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
});

test("the one share box is on Social: an event update goes out from it (founder, 2026-12-29)", async ({ page }) => {
  const world = await openPortalWorld(page);
  await open(page, "/dashboard/social");
  const box = page.locator("form.me-share");
  await box.locator("textarea").fill("The kettle is on.");
  while ((await box.getAttribute("data-kind-now")) !== "update") await box.locator("[data-turn='on']").click();
  await box.getByRole("button", { name: "Send event update" }).click();
  await expect.poll(() => world.updates).toHaveLength(1);
  await expect(box.locator("textarea")).toHaveValue("");
  await test.info().attach("portal-share", { body: await page.screenshot(), contentType: "image/png" });
});

test("every smaller item is a row with a menu: a post, a connected account (founder, 2026-12-26)", async ({ page }, info) => {
  await openPortalWorld(page);
  await page.route(`${FAKE_PROJECT}/rest/v1/news_posts**`, (route: Route) => (route.request().method() === "OPTIONS" ? route.fallback() : route.fulfill({ headers: FAKE_PROJECT_CORS, json: [{ id: "80000000-0000-4000-8000-000000000001", contributor_id: OWNER.id, title: "A second grinder", body: "The queue moves twice as fast.", image_url: "https://img.example/grinder.svg", post_date: "2026-12-01" }] })));
  await page.route(`**/api/contributor/${SLUG}/social-accounts`, (route: Route) => route.fulfill({ json: {
    can_manage: true, configured: true, automation_on: false, meta_configured: true, tiktok_configured: false, facebook: null, instagram: null, tiktok: null,
    youtube: { title: "Copper Kettle", handle: "@copperkettle", url: "https://www.youtube.com/@copperkettle", status: "active", last_status: "2 recent videos", last_synced_at: new Date().toISOString(), livestreams: false, items: [] },
  } }));

  await open(page, "/dashboard/page");
  await page.getByRole("tab", { name: "Social" }).click();
  await page.locator("[data-account-row='youtube']").click();
  await expect(dialog(page, "YouTube")).toContainText("Copper Kettle");
  await info.attach("menu-account", { body: await page.screenshot(), contentType: "image/png" });
  await page.goBack();
  await page.locator("[data-post]").click();
  await expect(dialog(page, "A second grinder")).toContainText("The queue moves twice as fast.");
  await info.attach("menu-post", { body: await page.screenshot(), contentType: "image/png" });
  await dialog(page).getByRole("button", { name: "Edit", exact: true }).click();
  await expect(dialog(page, "Edit this post").getByLabel("Title")).toHaveValue("A second grinder");
  await info.attach("form-post", { body: await page.screenshot(), contentType: "image/png" });
  await page.goBack();
  await dialog(page).getByRole("button", { name: "See it", exact: true }).click();
  const profile = page.locator('[data-screen="profile"]');
  await expect(profile.getByRole("tab", { name: "Socials" })).toHaveAttribute("aria-selected", "true");
  await profile.locator("[data-social='citizens'] .so-card", { hasText: "A second grinder" }).click();      // a card with a photo shows its title; the words are in the post
  await expect(page.getByRole("dialog", { name: /^Posts from / })).toContainText("The queue moves twice as fast.");
});

test("How others see you: from their page to a place of theirs and back, asking first about what is not live", async ({ page }, info) => {
  await openPortalWorld(page);
  await open(page, "/dashboard/page");
  await page.locator("[data-section='look'] [data-look]").click();
  const editor = page.locator("[data-mv2='wz'][data-look]");
  const which = editor.locator("[data-whose]");
  await expect(which).toHaveText([OWNER.fullName, "The roastery"]);
  await info.attach("look-switch", { body: await page.screenshot(), contentType: "image/png" });
  await which.nth(1).click();
  await expect(which.nth(1)).toHaveAttribute("aria-pressed", "true");
  await editor.locator("[data-to='words']").click();
  const words = editor.getByRole("textbox", { name: "About The roastery" });
  await expect(words).toHaveValue("Watch the beans go in.");
  await words.fill("Smell the beans.");
  await editor.locator("[data-to='look']").click();
  await which.nth(0).click();
  await expect(page.getByRole("heading", { name: "Your changes are not live yet" })).toBeVisible();
  await page.goBack();                                             // Back takes the question away, and they are still here
  await expect(which.nth(1)).toHaveAttribute("aria-pressed", "true");
  await which.nth(0).click();
  await dialog(page).getByRole("button", { name: "Leave them out" }).click();
  await expect(which.nth(0)).toHaveAttribute("aria-pressed", "true");
  // however many were looked at, one Back leaves them all, and focus is where it started
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(path(page)).toBe("/dashboard/page");
  await expect(page.locator("[data-section='look'] [data-look]")).toBeFocused();
});

test("one large way in to how it looks and one to its details, for the page and for a place; the top holds their words and accounts (founder, 2026-12-29)", async ({ page }, info) => {
  await openPortalWorld(page);
  await open(page, "/dashboard/page");
  await expect(page.locator("[data-look], [data-details]")).toHaveCount(2);
  const top = page.locator("[data-mv2='cp-head']").first();
  await expect(top).toContainText("Small-batch coffee from a trailer.");
  await expect(top.getByRole("button")).toHaveCount(0);
  for (const width of [320, 390, 1366]) {
    await page.setViewportSize({ width, height: 844 });
    const [look, details] = [(await page.locator("[data-look]").boundingBox())!, (await page.locator("[data-details]").boundingBox())!];
    expect(look.height).toBeGreaterThanOrEqual(44);
    if (width < 600) expect(details.y).toBeGreaterThan(look.y + look.height); else expect(Math.abs(details.y - look.y)).toBeLessThan(1);
    // share and settings are across from Back, on the same line, and nothing runs off the side
    const [back, last] = [(await page.locator("[data-mv2='cp-back']").first().boundingBox())!, (await page.locator("[data-mv2='cp-tools'] button").last().boundingBox())!];
    expect(Math.abs(back.y - last.y)).toBeLessThan(2);
    expect(last.x + last.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await info.attach(`portal-page-${width}`, { body: await page.screenshot(), contentType: "image/png" });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator(`[data-section='places'] [data-manage-card="${PLACE}"]`).click();
  await expect(dialog(page).locator("[data-look], [data-details]")).toHaveCount(2);
  await info.attach("menu-place", { body: await page.screenshot(), contentType: "image/png" });
  // what is not looks, pressed on the preview, is answered on Details
  await dialog(page).locator("[data-look]").click();
  const editor = page.locator("[data-mv2='wz'][data-look]");
  await editor.locator("[data-mv2='wz-views'] [data-view='page']").click();
  await editor.locator("[data-mv2='wz-stage'] [data-fact='where']").first().click();
  await expect(page.locator("[data-mv2='dt'] [data-line='where']")).toHaveAttribute("data-open", "", { timeout: 20_000 });
});

test("a past event keeps its numbers, can be edited, and takes an update that everyone can read", async ({ page }) => {
  const world = await openPortalWorld(page);
  await open(page, "/dashboard/events");
  await dialog(page).locator(`[data-manage-card="${EVENTS.past}"]`).click();
  const sheet = page.locator(`[data-manage-event="${EVENTS.past}"]`);
  await sheet.getByRole("button", { name: /^Numbers for this event/ }).click();
  await expect(page.locator("[data-counts] [data-metric='open'] b")).toHaveText("31");
  await expect(page.locator("[data-counts] [data-metric='rsvps'] b")).toHaveText("12");
  await page.keyboard.press("Escape");

  await sheet.getByRole("button", { name: /^Thank the people who came/ }).click();
  const box = page.locator(`[data-updates-for="${EVENTS.past}"]`);
  await box.getByLabel("Your update").fill("Thank you for coming.");
  await box.getByRole("button", { name: "Post update" }).click();
  await expect(box.locator("[data-updates='post']")).toContainText("Thank you for coming.");
  await page.keyboard.press("Escape");

  // the editor opens over it, and closing it comes back to this event
  await sheet.locator("[data-look]").click();
  const studio = page.locator("[data-studio='event']");
  await studio.locator("[data-part='name']").click();
  const title = page.locator('input[value="Latte art evening"]');
  await expect(title).toBeVisible();
  await title.focus();
  await expect(title).toBeFocused();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Escape");
  await expect(studio).toHaveCount(0);
  await expect(sheet).toBeVisible();
  await page.goto(`/e/${EVENTS.past}`);
  await page.getByRole("tab", { name: "Socials" }).click();
  await expect(page.locator("[data-section='updates']")).toContainText("Thank you for coming.");
  expect(world.updates).toHaveLength(1);
});

test("the calendar walks back to a past event and offers to add one on a day to come", async ({ page }) => {
  await openPortalWorld(page);
  await open(page);
  const cal = page.locator("[data-mv2='portal-cal']");
  const day = (iso: string) => cal.locator(`[data-day="${iso}"]`);
  const jhb = (days: number) => new Date(Date.now() + days * 86_400_000 + 7_200_000).toISOString().slice(0, 10);
  const past = jhb(-20);
  for (let i = 0; i < 2 && !(await day(past).count()); i++) await cal.getByRole("button", { name: "Previous month" }).click();
  await expect(day(past)).toHaveAttribute("data-has", "");
  await day(past).click();
  await expect(cal.locator(`[data-manage-card="${EVENTS.past}"]`)).toBeVisible();
  await expect(cal.getByRole("button", { name: "Add an event on this day" })).toHaveCount(0);
  const soon = jhb(4);
  for (let i = 0; i < 3 && !(await day(soon).count()); i++) await cal.getByRole("button", { name: "Next month" }).click();
  await day(soon).click();
  await cal.getByRole("button", { name: "Add an event on this day" }).click();
  await sentence(page).fill("Supper");
  await onward(page, "when");       // the time is still to be said, and the day is the one that was pressed
  await expect(wizard(page).getByLabel("Day", { exact: true })).toHaveValue(soon);
});

test("Preferences: events start with only their gallery, places with everything; a choice is saved and the pull-up follows it", async ({ page }) => {
  const world = await openPortalWorld(page);
  await open(page, "/dashboard/preferences");
  const box = dialog(page, "Buttons and rows");
  const show = box.locator("[data-group$='.section']");
  const on = async () => show.getByRole("switch").evaluateAll((l) => l.filter((x) => x.getAttribute("aria-checked") === "true").map((x) => x.textContent));
  await expect(show.getByRole("switch")).toHaveCount(4);
  expect(await on()).toEqual(["Gallery", "Events", "Posts", "Social rows"]);
  await box.getByRole("button", { name: "Events", exact: true }).click();
  await expect.poll(on).toEqual(["Gallery"]);
  await show.getByRole("switch", { name: "Posts" }).click();
  await expect.poll(on).toEqual(["Gallery", "Posts"]);
  await expect.poll(() => world.choices).toEqual([{ surface: "event", part: "section", keys: ["gallery", "posts"] }]);

  // two buttons at most: a third is refused and nothing changes
  const buttons = box.locator("[data-group='event.button']");
  await buttons.getByRole("switch", { name: "Message" }).click();
  await expect(page.getByText("Choose up to 2.").first()).toBeVisible();
  await expect(buttons.getByRole("switch", { name: "Message" })).toHaveAttribute("aria-checked", "false");
  await box.getByRole("button", { name: "Back to the usual choices" }).click();
  await expect.poll(() => world.choices).toEqual([]);
  await expect.poll(on).toEqual(["Gallery"]);
});

test("before the database change is live nothing breaks: preferences and the switch say so", async ({ page }) => {
  await openPortalWorld(page, { applied: false });
  await open(page);
  await expect(page.locator("[data-mv2='pop-switch']")).toContainText("This opens once its database change is live.");
  await page.goto("/dashboard/numbers");
  await expect(page.locator("[data-metric='open']")).toContainText("Not counted yet", { timeout: 20_000 });
  await page.goto("/dashboard/preferences");
  await expect(dialog(page, "Buttons and rows")).toContainText("once the database change is live", { timeout: 20_000 });
});

test("Catch us here: running, it rings the portal and the page, stands on the map, and leaves when switched off", async ({ page }) => {
  const now = Date.now();
  const world = await openPortalWorld(page, {
    popUp: {
      id: "b0000000-0000-4000-8000-000000000001", contributor_id: OWNER.id, spot: "At the north gate", latitude: -25.752, longitude: 28.232,
      started_at: new Date(now).toISOString(), moved_at: new Date(now).toISOString(), ends_at: new Date(now + 3 * 3_600_000).toISOString(), asked_at: null, hidden_at: null,
    },
  });
  await open(page);
  await expect(page.locator("[data-mv2='cp-logo'][data-live]")).toBeVisible();
  const card = page.locator("[data-mv2='pop-switch']");
  await expect(card).toContainText("Here now until");
  await card.getByRole("button", { name: "See it on the map" }).click();
  const pin = page.locator(`.maplibregl-marker[data-cc-id="${OWNER.id}"]`);
  await expect(pin).toHaveCount(1, { timeout: 20_000 });
  await expect(pin).toHaveAttribute("aria-label", /Copper Kettle Coffee.*here now/);
  await expect(page.locator(`[data-near="contributor:${OWNER.id}"]`).first()).toContainText("Out until");

  await open(page);
  await card.getByRole("button", { name: "More about this spot" }).click();
  await expect(page.locator("[data-spot-menu]").getByRole("button", { name: /^(We moved|Finish at another time|Say it as a moment|Share where you are)/ })).toHaveCount(4);
  await page.keyboard.press("Escape");
  await card.getByRole("button", { name: "Switch off" }).click();
  await expect(card).toContainText("Out and about?");
  expect(world.calls).toContain("rpc end_pop_up");
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 20_000 });
  await page.waitForTimeout(1500);
  await expect(pin).toHaveCount(0);
});

test("the pull-up is a real dialog: focus stays in, Escape and Back close it, and the page behind is out of reach", async ({ page }) => {
  await openPortalWorld(page);
  await open(page, "/dashboard/page");
  const row = page.locator(`[data-section='places'] [data-manage-card="${PLACE}"]`);
  await row.click();
  await expect(dialog(page, "The roastery")).toBeVisible();
  expect(await page.evaluate(() => (document.getElementById("root") as HTMLElement & { inert: boolean }).inert)).toBe(true);
  for (let i = 0; i < 12; i++) await page.keyboard.press("Tab");
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role="dialog"]'))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(row).toBeFocused();
  await row.click();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(path(page)).toBe("/dashboard/page");
});

test("Back goes one step at a time through the portal, and what was typed is still there (founder, 2026-12-24)", async ({ page }) => {
  await openPortalWorld(page);
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("dashboard"));
  await expect(hero(page)).toBeVisible();
  await page.getByRole("tab", { name: "Page" }).click();
  // a menu, and the editor over it
  await page.locator(`[data-section='places'] [data-manage-card="${PLACE}"]`).click();
  await dialog(page).locator("[data-look]").click();
  const editor = page.locator("[data-mv2='wz'][data-look]");
  await editor.locator("[data-to='words']").click();
  await editor.getByRole("textbox", { name: "About The roastery" }).fill("Watch the beans come out.");
  await expect(editor.locator("[data-mv2='wz-stage']")).toContainText("Watch the beans come out.");
  // the question comes, goes, and comes again: the editor never slips away underneath it
  for (let i = 0; i < 2; i++) {
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Your changes are not live yet" })).toBeVisible();
    await page.goBack();
    await expect(page.getByRole("heading", { name: "Your changes are not live yet" })).toHaveCount(0);
    await expect(editor).toBeVisible();
  }
  await page.goBack();
  await dialog(page).getByRole("button", { name: "Leave them out" }).click();
  await expect(editor).toHaveCount(0);
  await expect(dialog(page, "The roastery")).toBeVisible();
  await page.goBack();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  expect(path(page)).toBe("/dashboard/page");
  // a page opened from the portal leads back to it
  await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("event", { id }), EVENTS.soon);
  await page.locator('[data-screen="event"]').getByRole("button", { name: "Back", exact: true }).click();
  await expect(page.locator("[data-portal][data-atmosphere='page']")).toBeVisible();
  // words that were not posted wait for their form
  await page.getByRole("tab", { name: "Social" }).click();
  await page.locator("form.me-share textarea").fill("Bring a chair.");
  await page.goBack();
  await expect(page.locator("[data-portal][data-atmosphere='page']")).toBeVisible();
  await page.getByRole("tab", { name: "Social" }).click();
  await expect(page.locator("form.me-share textarea")).toHaveValue("Bring a chair.");
  for (const id of ["page", "today"]) {
    await page.goBack();
    await expect(page.locator(`[data-portal][data-atmosphere="${id}"]`)).toBeVisible();
  }
  await page.goBack();
  await expect(page.locator('[data-screen="discover"]')).toBeVisible();
});

test("a dropped connection on the way to the portal offers to try again", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (r) => { if (/\/app\/later\./.test(r.url())) asked.push(r.url()); });
  let broken = true;
  await page.route("**/app/later.*.js", (route) => (broken ? route.abort() : route.continue()));
  await openPortalWorld(page);
  await page.goto("/dashboard");
  const line = page.locator("[data-mv2='later'][data-state='failed']");
  await expect(line).toContainText("This did not load.", { timeout: 20_000 });
  broken = false;
  await line.getByRole("button", { name: "Try again" }).click();
  await expect(hero(page)).toBeVisible();
  expect(asked.length).toBeGreaterThan(1);
});
