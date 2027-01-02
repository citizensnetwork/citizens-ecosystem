import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { A11Y_TAGS } from "./support/a11y";
import { drawnAt, tooSmall } from "./support/room";
import { morePlace, openPortalWorld, OWNER, PLACE, type World } from "./support/portal-world";

// Founder, 2026-12-29: how an organisation and each of its places look, changed in one editor that shows every place people see them, from "Your page on
// Connect": "easy to look great", and places "need their own relationship and personality". The rules behind it: src/__tests__/frontend/pageLook.test.ts.

test.use({ bypassCSP: true, timezoneId: "Africa/Johannesburg" });
const editor = (page: Page) => page.locator("[data-mv2='wz'][data-look]");
const tab = (page: Page, name: string) => editor(page).locator(`[data-to='${name}']`).click();
const stage = (page: Page) => editor(page).locator("[data-mv2='wz-stage']");
const button = (page: Page, name: string) => editor(page).getByRole("button", { name, exact: true });
/** Their colour by its code. */
const hex = async (page: Page, code: string) => { await editor(page).getByRole("button", { name: "Hex" }).click(); await editor(page).getByRole("textbox", { name: "Main colour, hex code" }).fill(code); };
const LIVE = "See what changed and put it live";
const see = (page: Page, view: string) => editor(page).locator(`[data-mv2='wz-views'] [data-view='${view}']`).click();
/** What was sent to a table, newest last. */
const sent = (world: World, what: string) => world.calls.filter((c) => c.startsWith(what)).map((c) => JSON.parse(c.slice(what.length + 1)) as Record<string, unknown>);

async function open(page: Page, kind: "contributor" | "place", patch: Partial<World> = {}) {
  const world = await openPortalWorld(page, { details: {}, looks: {}, ...patch });
  const saved: { path: string; body: Record<string, unknown> }[] = [];
  await page.route(/\/api\/contributor\/(profile|cover-photos)$/, (r) => { saved.push({ path: r.request().url().split("/contributor/")[1], body: r.request().postDataJSON() }); return r.fulfill({ json: { ok: true, photos: [] } }); });
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
  await page.evaluate(([k, id]) => (window as unknown as { __cc: { openCreate: (k: string, item: unknown, preset: unknown) => void } }).__cc.openCreate(k, { id, name: "" }, { part: "look" }), [kind, kind === "place" ? PLACE : OWNER.id] as const);
  await expect(editor(page)).toBeVisible();
  return { world, saved };
}
const live = async (page: Page) => { await button(page, LIVE).click(); await button(page, "Put it live").click(); };

// Founder, 2026-12-29: "two hero buttons ... and have the rest of the buttons interchangeable", and the preview "can go all the way up" (migration 237).
test("two main buttons beside Connect, the others in any order, and the preview all the way up", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { world } = await open(page, "contributor", { orders: true });
  await tab(page, "buttons");
  const main = editor(page).locator("[data-mv2='pl-main']");
  const acts = stage(page).locator(".ex-acts button, .ex-acts a");
  const first = async (n: number) => (await acts.allInnerTexts()).slice(0, n).map((t) => t.trim());
  await expect(main.locator("[data-main]")).toHaveText(["Save", "Directions"]);
  expect((await first(3)).slice(1)).toEqual(["Save", "Directions"]);
  // the first place, then the button that belongs there: what stood there goes back among the others
  await main.locator("[data-main]").first().click();
  await editor(page).locator("[data-mv2='pl-lift'][data-button='website']").click();
  await expect(main.locator("[data-main]")).toHaveText(["Website", "Directions"]);
  await expect.poll(async () => (await first(4)).slice(1)).toEqual(["Website", "Directions", "Save"]);
  await editor(page).getByRole("button", { name: "Move Share" }).focus();
  await page.keyboard.press("ArrowUp");
  await expect.poll(async () => (await first(5)).slice(1)).toEqual(["Website", "Directions", "Share", "Save"]);
  await editor(page).getByRole("switch", { name: "Show Save" }).click();
  await expect.poll(() => first(20)).not.toContain("Save");

  // all the way up and down again, by its handle, a pull and Back
  const seen = editor(page).locator("[data-mv2='wz-seen']");
  const grab = editor(page).locator("[data-mv2='wz-grab']");
  await grab.click();
  await expect(seen).toHaveAttribute("data-full", "");
  await expect.poll(async () => Math.round((await seen.boundingBox())!.y)).toBe(0);
  await page.goBack();
  await expect(seen).not.toHaveAttribute("data-full");
  await expect(editor(page)).toBeVisible();
  await expect.poll(async () => { const a = (await grab.boundingBox())!.y; await page.waitForTimeout(120); return a > 200 && a === (await grab.boundingBox())!.y; }).toBe(true);     // down again, and still
  const at = (await grab.boundingBox())!;
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
  await page.mouse.down();
  await page.mouse.move(at.x + at.width / 2, at.y - 160, { steps: 8 });
  await page.mouse.up();
  await expect(seen).toHaveAttribute("data-full", "");
  await grab.click();
  await expect(seen).not.toHaveAttribute("data-full");

  await live(page);
  await expect.poll(() => sent(world, "POST contributor_display").map((c) => [c.surface, c.part].join())).toEqual(["contributor,button", "contributor,rest", "profile,button"]);
  const [button, rest] = sent(world, "POST contributor_display");
  expect(button.keys).toEqual(["website", "directions"]);
  expect((rest.keys as string[]).indexOf("save")).toBe(-1);
});

test("an organisation: every place at once, and one button puts all of it live", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { world, saved } = await open(page, "contributor");
  await expect(editor(page).locator("[data-mv2='pl-mini']")).toHaveCount(7);
  // a press anywhere on a small one opens it
  await editor(page).locator("[data-mv2='pl-mini'][data-see='card']").click({ position: { x: 30, y: 30 } });
  await expect(stage(page)).toHaveAttribute("data-view", "cards");
  await see(page, "all");
  await expect(button(page, LIVE)).toHaveCount(0);           // nothing changed: the tick only closes
  await expect(button(page, "Done")).toBeVisible();
  await tab(page, "photo");
  await editor(page).getByRole("group", { name: "What should they see first?" }).getByRole("button", { name: "Photo 2" }).click();
  await editor(page).getByRole("button", { name: /^What matters in the photo/ }).focus();
  await page.keyboard.press("ArrowRight");
  await tab(page, "colour");
  await hex(page, "#1f5f66");
  await expect(editor(page)).toHaveAttribute("style", /--own:\s*#1f5f66/);
  await tab(page, "words");
  await editor(page).getByRole("textbox", { name: `About ${OWNER.fullName}` }).fill("Come for coffee.");
  await expect(stage(page).locator("[data-mv2='pull-words']")).toHaveText("Come for coffee.");
  await tab(page, "order");
  await editor(page).getByRole("button", { name: /^Move What’s on/ }).focus();
  await page.keyboard.press("ArrowUp");
  await editor(page).getByRole("textbox", { name: "Your own name for What’s on" }).fill("On the stove");
  await expect(stage(page).getByRole("heading", { name: /On the stove/ })).toBeVisible();
  // nothing left this screen before the button
  expect(saved).toEqual([]);
  expect(sent(world, "POST contributor_display")).toEqual([]);
  // one change put back by itself
  await button(page, LIVE).click();
  await button(page, "Put Colour back").click();
  await expect(button(page, "Put Colour back")).toHaveCount(0);
  await editor(page).getByRole("button", { name: "Undo" }).click();
  await button(page, "Put it live").click();
  await expect(editor(page).getByRole("heading", { name: "That’s you, everywhere" })).toBeVisible();
  expect(saved.map((s) => s.path)).toEqual(["cover-photos", "profile"]);
  expect(saved[0].body.photos).toMatchObject([{ url: "https://img.example/g1.svg", focus: { y: expect.any(Number) } }, { url: "https://img.example/cover.svg" }]);
  expect(saved[1].body).toMatchObject({ bio: "Come for coffee.", page_colour: "#1f5f66", page_plain: false, contributor_contact_email: "hello@kettle.example" });
  const rows = sent(world, "POST contributor_display");
  expect(rows.map((r) => r.surface)).toEqual(["page", "contributor"]);
  expect(rows[0]).toMatchObject({ keys: expect.arrayContaining(["events", "places"]), titles: { events: "On the stove" } });
  expect((rows[0].keys as string[])[0]).toBe("events");
});

test("a place: starts as its organisation, gets a look of its own, and its details stay where they were", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const { world } = await open(page, "place");
  await expect(editor(page).locator("[data-whose]")).toHaveText([OWNER.fullName, "The roastery"]);
  for (const name of ["Your main page", "Places"]) await expect(editor(page).getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(editor(page).getByRole("heading", { name: "Design this place" })).toBeVisible();
  await tab(page, "colour");
  await expect(editor(page).getByRole("button", { name: `Like ${OWNER.fullName}` })).toHaveAttribute("aria-pressed", "true");
  await hex(page, "#c83a2a");
  await see(page, "cards");
  await expect(stage(page).locator(".ex-ncard[data-brand]").first()).toHaveAttribute("style", /#c83a2a/);
  await tab(page, "photo");
  await expect(editor(page).getByText(`Without one it wears ${OWNER.fullName}’s.`)).toBeVisible();
  await tab(page, "buttons");
  await editor(page).locator("[data-button='message']").click();
  await live(page);
  await expect(editor(page).getByRole("heading", { name: "That’s The roastery, everywhere" })).toBeVisible();
  // only the look was changed, so only the look is written; what is still the organisation's stays theirs
  expect(sent(world, "PATCH places")).toEqual([]);
  expect(sent(world, "POST place_looks")).toEqual([{ place_id: PLACE, logo_url: null, colour: "#c83a2a", plain: false, focus: null, sections: null, titles: {}, buttons: ["message", "contact"] }]);      // in the place that was waiting
  expect(sent(world, "POST contributor_display")).toEqual([]);
  // the address is a detail, not a look: a press on it goes to its line on Details
  await button(page, "Keep changing it").click();
  await see(page, "page");
  await stage(page).locator("[data-fact='where']").click();
  await expect(page.locator("[data-mv2='dt'] [data-line='where']")).toHaveAttribute("data-open", "", { timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test("Before, undo and leaving: nothing is lost and nothing is kept quietly", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { saved } = await open(page, "contributor");
  await tab(page, "words");
  const words = editor(page).getByRole("textbox", { name: `About ${OWNER.fullName}` });
  await words.fill("New words.");
  const said = stage(page).locator("[data-mv2='pull-words']");
  await expect(said).toHaveText("New words.");
  const before = editor(page).getByRole("button", { name: "Hold to see it before" });
  await before.focus();
  await page.keyboard.down("Space");
  await expect(said).toHaveText("Small-batch coffee from a trailer.");
  await page.keyboard.up("Space");
  await expect(said).toHaveText("New words.");
  await button(page, "Undo").click();
  await expect(words).toHaveValue("Small-batch coffee from a trailer.");
  await words.fill("Newer words.");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Your changes are not live yet" })).toBeVisible();
  await page.getByRole("button", { name: "Leave them out" }).click();
  await expect(editor(page)).toHaveCount(0);
  expect(saved).toEqual([]);
});

test("before the database change only what already works is offered", async ({ page }) => {
  await open(page, "contributor", { looks: null });
  await expect(editor(page).locator("[data-to='colour']")).toHaveCount(0);
  await expect(editor(page).locator("[data-to='photo']")).toBeVisible();
  await page.evaluate(([id]) => (window as unknown as { __cc: { openCreate: (k: string, item: unknown, preset: unknown) => void } }).__cc.openCreate("place", { id, name: "" }, { part: "look" }), [PLACE]);
  await expect(editor(page).locator("[data-whose][aria-pressed='true']")).toHaveText("The roastery");
  for (const t of ["colour", "buttons", "order"]) await expect(editor(page).locator(`[data-to='${t}']`)).toHaveCount(0);
});

// Founder, 2026-12-30: a heading with an X and a tick over the tabs, all sticky, and a tick on the preview that "saves what's being worked on and moves to the next tab".
test("the tick finishes a part and goes to the next; what is ticked is there again, and only the rest is asked about", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const { world, saved } = await open(page, "contributor");
  const top = editor(page).locator("[data-mv2='tf-top']");
  const next = editor(page).locator("[data-mv2='wz-next']");
  const at = () => editor(page).locator("[data-to][aria-current='true']");
  await expect(top.getByRole("heading", { name: "Design your page" })).toBeVisible();
  await tab(page, "words");
  const words = editor(page).getByRole("textbox", { name: `About ${OWNER.fullName}` });
  await words.fill("Ticked words.");
  await expect(top.locator("[data-to='words']")).toHaveAttribute("data-mark", "changed");
  await expect(next).toHaveAccessibleName("Keep it and go to Buttons");
  await next.click();
  await expect(at()).toHaveText(/^Buttons/);
  await expect(top.locator("[data-to='words']")).toHaveAttribute("data-mark", "done");
  await next.click();
  // the top stays where it is while the part under it scrolls
  const y = (await top.boundingBox())!.y;
  await editor(page).locator("[data-mv2='wz-ask']").evaluate((el) => { el.scrollTop = 400; });
  expect((await top.boundingBox())!.y).toBe(y);
  await expect(next).toHaveAccessibleName("Keep it and get ready to go live");
  // all of it is ticked: leaving asks nothing, and says that it is not live
  await editor(page).getByRole("button", { name: "Close" }).click();
  await expect(editor(page)).toHaveCount(0);
  await expect(page.getByText("Kept on this device. It’s not live yet.")).toBeVisible();
  expect(saved).toEqual([]);

  const again = () => page.evaluate(([id]) => (window as unknown as { __cc: { openCreate: (k: string, item: unknown, preset: unknown) => void } }).__cc.openCreate("contributor", { id, name: "" }, { part: "look" }), [OWNER.id]);
  await again();
  await expect(editor(page).getByText("Carrying on where you were")).toBeVisible();
  await tab(page, "words");
  await expect(words).toHaveValue("Ticked words.");
  // not ticked: it asks, and leaving that out keeps what was ticked before
  await words.fill("Half a thou");
  await page.goBack();
  await expect(page.getByRole("dialog", { name: "Your changes are not live yet" })).toBeVisible();
  await page.getByRole("button", { name: "Leave them out" }).click();
  await again();
  await tab(page, "words");
  await expect(words).toHaveValue("Ticked words.");
  await words.fill("Later words.");
  await page.goBack();
  await page.getByRole("button", { name: "Keep them for later" }).click();
  await again();
  await tab(page, "words");
  await expect(words).toHaveValue("Later words.");
  // it goes live, and then nothing is waiting any more
  await live(page);
  await expect(editor(page).getByRole("heading", { name: "That’s you, everywhere" })).toBeVisible();
  expect(saved.map((s) => s.body.bio)).toEqual(["Later words."]);
  expect(sent(world, "POST contributor_display")).toEqual([]);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("cc_kept:")))).toEqual([]);
});

// Founder, 2026-12-30: "some orgs may have only 1 location, but could also have even up to 50 ... simple and obvious, but also scalable".
test("fifty places: one line opens a list to search, and one look goes to the others and back", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const more = Array.from({ length: 49 }, (_, i) => ({ name: i === 0 ? "The roastery" : `Kettle ${i}`, address: `${i} Long Road, ${i % 2 ? "Menlyn" : "Arcadia"}, Pretoria` }));
  const { world } = await open(page, "place", { more });
  const line = editor(page).locator("[data-mv2='wo-open']");
  await expect(line).toContainText("The roastery, Hatfield");       // two are called that, so it says where
  await expect(line).toContainText("All 50");
  await expect(editor(page).locator("[data-mv2='tf-name'] p")).toHaveText("The roastery, Hatfield");
  await line.click();
  const list = page.getByRole("dialog", { name: "Pick a place" });
  await expect(list.locator("[data-which]")).toHaveCount(50);
  await list.getByRole("searchbox", { name: "Find a place" }).fill("menlyn 7");
  await expect(list.locator("[data-which]")).toHaveCount(5);          // 7, 17, 27, 37 and 47
  await list.getByRole("searchbox", { name: "Find a place" }).fill("nowhere");
  await expect(list.getByText("No place called that.")).toBeVisible();
  await list.getByRole("searchbox", { name: "Find a place" }).fill("kettle 48");
  await list.locator("[data-which]").first().click();
  await expect(line).toContainText("Kettle 48");
  await tab(page, "colour");
  await hex(page, "#1f5f66");
  await live(page);
  await editor(page).getByRole("button", { name: "Use this look on other places" }).click();
  const which = page.getByRole("dialog", { name: "Which places?" });
  await expect(which.getByRole("button", { name: "Pick a place" })).toBeDisabled();
  await which.getByRole("checkbox", { name: /^Kettle 1\b/ }).click();
  await which.getByRole("checkbox", { name: /^Kettle 2\b/ }).click();
  await which.getByRole("button", { name: "Use it on 2 places" }).click();
  await expect(editor(page).getByText("2 other places look like this now.")).toBeVisible();
  const looks = () => sent(world, "POST place_looks").map((r) => [r.place_id, r.colour]);
  expect(looks()).toEqual([[morePlace(48), "#1f5f66"], [morePlace(1), "#1f5f66"], [morePlace(2), "#1f5f66"]]);
  await editor(page).getByRole("button", { name: "Put them back" }).click();
  await expect.poll(() => looks().slice(3)).toEqual([[morePlace(1), null], [morePlace(2), null]]);
});

test("the crown's wheel stands under the heading until the choices are here", async ({ page }) => {
  await openPortalWorld(page, { details: {}, looks: {} });
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
  let letGo = () => {};
  const held = new Promise<void>((done) => { letGo = done; });
  await page.route("**/rest/v1/display_options**", async (r) => { await held; await r.fallback(); });
  await page.evaluate(([id]) => (window as unknown as { __cc: { openCreate: (k: string, item: unknown, preset: unknown) => void } }).__cc.openCreate("contributor", { id, name: "" }, { part: "look" }), [OWNER.id]);
  const waiting = page.getByRole("dialog", { name: "Design your page" });
  await expect(waiting.getByRole("status", { name: "Opening" })).toBeVisible();
  await expect(waiting.getByRole("button", { name: "Close" })).toBeVisible();
  await expect(waiting).not.toContainText("Opening");
  letGo();
  await expect(editor(page).getByRole("heading", { name: "Pick a look" })).toBeVisible();
});

// Founder, 2027-01-01: "more zoomed out to fit more details on one page and not feel overwhelmed or claustrophobically close when they enter".
for (const [width, height, least] of [[390, 844, 65], [360, 740, 45], [320, 640, 20]] as const) test(`opens with room at ${width}: every place they are seen is large enough to look at, and everything as easy to press`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width, height });
  await open(page, "contributor", { orders: true });
  // their page and their places stand beside each other
  const [mine, places] = [(await editor(page).getByRole("heading", { name: "Your main page" }).boundingBox())!, (await editor(page).getByRole("heading", { name: "Places", exact: true }).boundingBox())!];
  expect(Math.abs(mine.y - places.y)).toBeLessThan(2);
  expect(places.x).toBeGreaterThan(mine.x + mine.width);
  const small = editor(page).locator("[data-mv2='pl-mini'][data-see='page'] [data-mv2='pl-small']");
  await expect.poll(async () => (await small.boundingBox())!.width).toBeGreaterThan(least);
  const wrong: string[] = [];
  for (const t of ["look", "photo", "colour", "words", "buttons", "order"]) {
    await tab(page, t);
    wrong.push(...(await tooSmall(editor(page))).map((x) => `${t}: ${x}`));
    const wide = await editor(page).locator("[data-mv2='wz-ask']").evaluate((el) => el.scrollWidth - el.clientWidth);
    if (wide > 1) wrong.push(`${t}: ${wide} px too wide`);
    await test.info().attach(`room-${width}-${t}`, { body: await page.screenshot(), contentType: "image/png" });
  }
  expect(wrong).toEqual([]);
  expect(await drawnAt(stage(page).locator("[data-mv2='studio-stage']"))).toBe(0.75);
  await editor(page).locator("[data-mv2='wz-grab']").click();
  expect(await drawnAt(stage(page).locator("[data-mv2='studio-stage']"))).toBe(1);
});

for (const theme of ["light", "dark"] as const) test(`can be read and used by everybody, ${theme}`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });      // scanned at rest, not half way through a fade
  await page.setViewportSize({ width: 1366, height: 768 });
  await open(page, "contributor");
  if (theme === "dark") await editor(page).getByRole("button", { name: "See it in the dark" }).click();
  for (const t of ["look", "photo", "colour", "words", "buttons", "order"]) {
    await tab(page, t);
    // the preview is the app's own pages, scanned by their own tests
    const found = await new AxeBuilder({ page }).include("[data-mv2='wz'][data-look]").exclude("[data-mv2='wz-stage']").exclude("[data-mv2='pl-small']").withTags([...A11Y_TAGS]).analyze();
    expect(found.violations.map((v) => `${t}: ${v.id} ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  }
});
