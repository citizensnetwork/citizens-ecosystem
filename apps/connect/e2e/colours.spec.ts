import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { A11Y_TAGS } from "./support/a11y";
import { FAKE_PROJECT, FAKE_PROJECT_CORS } from "./support/fake-project";
import { EVENTS, openPortalWorld, OWNER, PLACE, type World } from "./support/portal-world";

// Founder, 2027-01-01: "contrib pages could have editable accent colour combos ... either auto-picked from logos, or set by themselves (option for hex, colour
// table, or selection from a picture, maybe a magnification circle)", and 2027-01-02, of how far they reach: "atmosphere, but even softer". The rules
// behind it: src/__tests__/frontend/palette.test.ts.

test.use({ bypassCSP: true, timezoneId: "Africa/Johannesburg" });
type Fixture = { __cc: { go: (s: string, p: { id: string }) => void; openCreate: (k: string, item?: unknown, preset?: unknown) => void } };
const NONE = { page_colour: null, page_accent: null, page_ground: null };
const RED = { page_colour: "#b80000", page_accent: "#0a0908", page_ground: "#b80000" };
const editor = (page: Page) => page.locator("[data-mv2='wz'][data-look]");
const pageOf = (page: Page) => page.locator("[data-mv2='cp']");
const sent = (world: World, what: string) => world.calls.filter((c) => c.startsWith(what)).map((c) => JSON.parse(c.slice(what.length + 1)) as Record<string, unknown>);

async function start(page: Page, patch: Partial<World> = {}) {
  const world = await openPortalWorld(page, { details: {}, looks: {}, colours: NONE, orders: true, ...patch });
  await page.goto("/");
  await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
  return world;
}
const go = (page: Page, screen: string, id: string) => page.evaluate(([s, i]) => (window as unknown as Fixture).__cc.go(s, { id: i }), [screen, id] as const);
async function design(page: Page, kind: "contributor" | "place") {
  const saved: Record<string, unknown>[] = [];
  await page.route(/\/api\/contributor\/profile$/, (r) => { saved.push(r.request().postDataJSON()); return r.fulfill({ json: { ok: true } }); });
  await page.evaluate(([k, id]) => (window as unknown as Fixture).__cc.openCreate(k, { id, name: "" }, { part: "look" }), [kind, kind === "place" ? PLACE : OWNER.id] as const);
  await editor(page).locator("[data-to='colour']").click();
  return saved;
}
const live = async (page: Page) => { await editor(page).getByRole("button", { name: "See what changed and put it live" }).click(); await editor(page).getByRole("button", { name: "Put it live", exact: true }).click(); };

test("their logo's colours in one tap, one of them changed from a picture under a glass, and all three go live", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });      // what opens comes into sight at once, so the picture stands still under the mouse
  await page.setViewportSize({ width: 390, height: 844 });
  await start(page);
  const saved = await design(page, "contributor");
  const sets = editor(page).getByRole("group", { name: "Colours that go together" }).first();
  await expect(sets.getByRole("button")).toHaveText(["Your logo", "Swapped", "With your photo"]);
  await expect(editor(page).getByRole("button", { name: "Connect’s gold" })).toHaveAttribute("aria-pressed", "true");
  await sets.getByRole("button", { name: "Your logo" }).click();
  await expect(sets.getByRole("button", { name: "Your logo" })).toHaveAttribute("aria-pressed", "true");
  // the preview wears it at once: a button, the small things, and the air behind it
  await editor(page).locator("[data-mv2='wz-views'] [data-view='page']").click();
  await expect(editor(page).locator("[data-mv2='wz-stage'] [data-mv2='cp']")).toHaveAttribute("data-air", "");

  // the background from their picture: the glass follows the finger, and letting go picks
  await editor(page).locator("[data-well='ground']").click();
  const lens = editor(page).getByRole("application", { name: /^Your background colour/ });
  await expect(lens).toBeInViewport();
  const a11y = await new AxeBuilder({ page }).include("[data-mv2='pk']").withTags([...A11Y_TAGS]).analyze();
  expect(a11y.violations.map((v) => v.id + ": " + v.nodes.map((n) => n.target.join(" ")).join(", "))).toEqual([]);
  const box = (await lens.locator("canvas").first().boundingBox())!;
  const before = await editor(page).locator("[data-well='ground']").getAttribute("style");
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height * 0.33, { steps: 4 });
  const glass = lens.locator("[data-mv2='pk-glass']");
  await expect(glass).toBeVisible();
  await expect(glass).toHaveText(/^#[0-9a-f]{6}$/);
  const seen = (await glass.innerText()).trim();
  expect(await editor(page).locator("[data-well='ground']").getAttribute("style")).toBe(before);      // nothing is picked while it moves
  await page.mouse.up();
  await expect(editor(page).locator("[data-well='ground']")).toHaveAttribute("style", new RegExp(seen));
  // and without a mouse
  await lens.focus();
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Shift+ArrowDown");
  await page.keyboard.press("Enter");
  const picked = (await lens.locator("output").innerText()).trim();
  await expect(editor(page).locator("[data-well='ground']")).toHaveAttribute("style", new RegExp(picked));

  // the accent out of the table, the main one by its code
  await editor(page).locator("[data-well='accent']").click();
  await editor(page).getByRole("button", { name: "Table" }).click();
  await editor(page).getByRole("group", { name: "Table" }).getByRole("button").nth(30).click();
  await editor(page).locator("[data-well='colour']").click();
  await editor(page).getByRole("button", { name: "Hex" }).click();
  await editor(page).getByRole("textbox", { name: "Main colour, hex code" }).fill("#1F5F66");
  await expect(editor(page)).toHaveAttribute("style", /--own:\s*#1f5f66/);
  expect(saved).toEqual([]);
  await live(page);
  await expect.poll(() => saved.length).toBe(1);
  expect(saved[0]).toMatchObject({ page_colour: "#1f5f66", page_ground: picked });
  expect(saved[0].page_accent).toMatch(/^#[0-9a-f]{6}$/);
});

test("a place is as its organisation until it picks, and keeps its own three in its look", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await start(page, { colours: RED });
  await go(page, "place", PLACE);
  await expect(pageOf(page)).toHaveAttribute("style", /--own:\s*#b80000/);
  await expect(pageOf(page)).toHaveAttribute("data-air", "");
  await design(page, "place");
  await expect(editor(page).getByRole("button", { name: `Like ${OWNER.fullName}` })).toHaveAttribute("aria-pressed", "true");
  // somebody who followed starts from what they followed: only the background is another
  await editor(page).locator("[data-well='ground']").click();
  await editor(page).getByRole("button", { name: "Hex" }).click();
  await editor(page).getByRole("textbox", { name: "Background colour, hex code" }).fill("#1f5f66");
  await live(page);
  await expect.poll(() => sent(world, "POST place_looks").at(-1)).toMatchObject({ place_id: PLACE, colour: "#b80000", accent: "#0a0908", ground: "#1f5f66" });
});

test("a new event can take its colours from its poster, and is as they are until then", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const world = await start(page, { colours: RED });
  const NEW = "0f8fad5b-d9cb-469f-a165-70867728950e";
  await page.route(`${FAKE_PROJECT}/rest/v1/events**`, (r) => (r.request().method() === "POST" ? r.fulfill({ json: { ...(r.request().postDataJSON() as object), id: NEW }, headers: FAKE_PROJECT_CORS }) : r.fallback()));
  await page.evaluate(() => (window as unknown as Fixture).__cc.openCreate("event"));
  const wizard = page.locator("[data-mv2='wz']");
  await page.getByLabel("Say it in one sentence").fill("Friday games night at The roastery 6pm, free");
  await wizard.getByRole("button", { name: "Next" }).click();
  await expect(wizard).toHaveAttribute("data-step", "photo");
  const colours = wizard.locator("[data-mv2='pk-event']");
  await expect(colours.getByRole("button", { name: `Like ${OWNER.fullName}` })).toHaveAttribute("aria-pressed", "true");
  await wizard.getByRole("button", { name: /^Use / }).first().click();
  await colours.getByRole("button", { name: "Your poster" }).click();
  await expect(wizard.locator("[data-mv2='wz-stage'] .ex-hero")).toHaveAttribute("data-air", "");
  for (let i = 0; i < 9 && (await wizard.getAttribute("data-step")) !== "ready"; i++) await wizard.getByRole("button", { name: "Next" }).click();
  await wizard.locator("[data-mv2='wz-go']").click();
  await expect.poll(() => sent(world, "POST listing_details").length).toBe(1);
  const row = sent(world, "POST listing_details")[0];
  expect(row).toMatchObject({ event_id: NEW });
  for (const k of ["colour", "accent", "ground"]) expect(row[k]).toMatch(/^#[0-9a-f]{6}$/);
  expect(row.colour).not.toBe(RED.page_colour);
});

test("without room for them in the database there is the one colour there always was, and no page has any air", async ({ page }) => {
  await start(page, { colours: null });
  await design(page, "contributor");
  await expect(editor(page).locator("[data-mv2='pk-wells']")).toHaveCount(0);
  await expect(editor(page).locator("[data-mv2='pk-sets'] button").first()).toHaveAttribute("aria-label", /^Colour #/);
  await page.evaluate(() => (window as unknown as Fixture).__cc.openCreate("event"));
  await expect(page.locator("[data-mv2='pk-event']")).toHaveCount(0);
});

for (const dark of [false, true]) test(`their page, a place and an event of their own can be read ${dark ? "by night" : "by day"}, and let go of the colour further down`, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce", colorScheme: dark ? "dark" : "light" });
  await page.setViewportSize({ width: 360, height: 740 });
  await start(page, { colours: RED, details: { [EVENTS.soon]: { event_id: EVENTS.soon, cost: "", cost_words: "", booking_url: "", know: [], colour: "#1f5f66", accent: "#f2a33a", ground: "#1f5f66" } } });
  await page.evaluate((d) => document.documentElement.setAttribute("data-theme", d ? "dark" : "light"), dark);
  for (const [screen, id] of [["profile", OWNER.id], ["place", PLACE], ["event", EVENTS.soon]] as const) {
    await go(page, screen, id);
    await expect(page.locator(`[data-mv2='cp'][data-listing$='${id}']`)).toHaveAttribute("data-air", "");
    const found = await new AxeBuilder({ page }).include("[data-mv2='cp']").withRules(["color-contrast"]).analyze();
    expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), screen).toEqual([]);
    expect(await pageOf(page).evaluate((el) => (el.parentElement as HTMLElement).scrollWidth - (el.parentElement as HTMLElement).clientWidth), screen).toBeLessThanOrEqual(0);
  }
  await expect(pageOf(page)).toHaveAttribute("style", /--own:\s*#1f5f66/);      // the event wears its own, not theirs
});
