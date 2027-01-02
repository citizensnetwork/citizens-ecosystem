import { test, expect, type Page } from "@playwright/test";
import { morePlace, openPortalWorld, OWNER, PLACE, type World } from "./support/portal-world";
import { tagWorld } from "./support/tag-world";
import { HOLIDAYS } from "../src/__tests__/frontend/support/lineBook";
import { lineWorld, type Lined } from "./support/line-world";
import { HOLIDAYS } from "../src/__tests__/frontend/support/lineBook";
import { drawnAt, tooSmall } from "./support/room";

// ════════════════════════════════════════════════════════════════════
//  Details (founder, 2026-12-29): everything people ask about a place or an organisation on one list, with the real page answering back.
//  Migration 236 in a fake project (support/line-world.ts). A picture of every state is attached to the report.
// ════════════════════════════════════════════════════════════════════

const list = (page: Page) => page.locator("[data-mv2='dt']");
const line = (page: Page, id: string) => list(page).locator(`[data-line='${id}']`);
const stage = (page: Page) => list(page).locator("[data-mv2='studio-stage']");
const go = (page: Page) => list(page).locator("[data-live]").last();
const shot = async (page: Page, name: string) => { await page.waitForTimeout(350); await test.info().attach(name, { body: await page.screenshot(), contentType: "image/png" }); };

async function open(page: Page, of: "place" | "contributor", patch: Partial<Lined> = {}, owns: Partial<World> = {}) {
  await openPortalWorld(page, { details: {}, ...owns });
  await tagWorld(page);
  const world = await lineWorld(page, patch);
  await page.goto("/dashboard/page");
  if (of === "place") await page.locator(`[data-section='places'] [data-manage-card="${PLACE}"]`).click();
  await page.locator(`[data-details='${of}']`).click();
  await expect(line(page, "contact")).toBeVisible({ timeout: 20_000 });
  return world;
}

test.describe("on a phone", () => {
  test.use({ bypassCSP: true, viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a church: paste it once, look it over, put it live", async ({ page }) => {
    const world = await open(page, "place");
    await shot(page, "phone-1-open");
    await list(page).locator("[data-paste]").click();
    await page.getByRole("textbox", { name: "Paste what you have" }).fill("Family service, Sundays at 09:00. Youth, Fridays 7pm. English and Afrikaans. Nursery and teens. Call or WhatsApp 012 555 0148. Parking and WiFi. We started in 2011 in a school hall.");
    await shot(page, "phone-2-paste");
    await page.getByRole("button", { name: "Sort it into the list" }).click();
    await expect(line(page, "x-services")).toHaveAttribute("data-changed", "");
    await shot(page, "phone-3-sorted");
    await expect(stage(page)).toContainText("Family service");
    await line(page, "x-services").getByRole("button").first().click();
    await shot(page, "phone-4-times");
    await list(page).getByRole("button", { name: /^Explore \d+/ }).click();
    await shot(page, "phone-5-explore");
    await go(page).click();
    await expect(list(page).locator("[data-mv2='dt-made']")).toBeVisible();
    await shot(page, "phone-6-live");
    expect(world.saved).toHaveLength(1);
    expect(world.saved[0]).toMatchObject({ _place: PLACE, _contributor: null, _lines: { services: { times: [{ n: "Family service", d: 6, t: "09:00" }, { n: "Youth", d: 4, t: "19:00" }] }, languages: { picks: ["English", "Afrikaans"] } } });
    expect(world.about).toMatchObject({ history: "We started in 2011 in a school hall." });
  });

  test("the listing and the list: an empty spot opens its line, a holiday closes the day, Back closes the line first", async ({ page }) => {
    const world = await open(page, "place");
    await stage(page).locator("[data-gap='hours']").click();
    const hours = line(page, "hours");
    await expect(hours).toHaveAttribute("data-open", "");
    await hours.getByRole("button", { name: "Mon to Fri" }).click();
    await expect(stage(page).locator("[data-fact='hours']")).toContainText("Mon-Fri 08:00-17:00");
    await hours.getByRole("button", { name: /New Year/ }).click();
    await shot(page, "phone-7-hours");
    await page.goBack();
    await expect(hours).not.toHaveAttribute("data-open", "");
    await expect(list(page)).toBeVisible();
    await go(page).click();
    await expect.poll(() => world.saved.length).toBe(1);
    expect(world.saved[0]).toMatchObject({ _closed: [HOLIDAYS[0].day], _checked: ["hours"] });
    await expect(go(page)).toHaveText("Everything here is live");
    await page.goBack();
    await expect(list(page)).toHaveCount(0);
  });

  // founder, 2026-12-30: "make pull-up expandable with swipe to whole screen as page editor has", "collapsible completely to bottom"
  test("the list swipes to the whole screen and down to a strip, and its switches count what they show", async ({ page }) => {
    await open(page, "place");
    const card = list(page).locator("[data-mv2='dt-list']");
    const swipe = async (by: number) => {
      const at = (await card.locator("[data-mv2='dt-hed'] h2").boundingBox())!;
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
      await page.mouse.down();
      await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2 + by, { steps: 8 });
      await page.mouse.up();
      await page.waitForTimeout(350);
    };
    const top = async () => Math.round((await card.boundingBox())!.y);
    const half = await top();
    await swipe(-160);
    await expect(card).toHaveAttribute("data-full", "");
    expect(await top()).toBe(0);
    await shot(page, "phone-8-whole-screen");
    await page.goBack();
    await expect(card).not.toHaveAttribute("data-full", "");
    await expect.poll(top).toBe(half);
    await swipe(160);
    await expect(card).toHaveAttribute("data-small", "");
    const strip = (await card.boundingBox())!;
    expect(strip.height).toBeLessThan(110);
    expect(Math.round(strip.y + strip.height)).toBe(844);
    await expect(card).toContainText(/\d+ of \d+ complete/);
    await expect(go(page)).toHaveCount(0);
    await shot(page, "phone-9-strip");
    await page.mouse.click(120, strip.y + strip.height - 20);          // all of the strip opens it
    await expect(card).not.toHaveAttribute("data-small", "");
    const empty = card.locator("[data-which='empty']");
    const said = Number(/\d+/.exec((await empty.textContent())!)![0]);
    await empty.click();
    await expect(card.locator("[data-line]")).toHaveCount(said);
    await empty.click();
    expect(await card.locator("[data-line]").count()).toBeGreaterThan(said);
  });

  // founder, 2027-01-01: "more zoomed out to fit more details on one page and not feel overwhelmed"
  for (const [width, height, least] of [[390, 844, 5], [360, 740, 4], [320, 640, 3]] as const) test(`opens with room at ${width}: ${least} answers in view, their page made small, and everything as easy to press`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.setViewportSize({ width, height });
    await open(page, "place");
    const seen = await list(page).locator("[data-mv2='dt-scroll']").evaluate((room) => {
      const r = room.getBoundingClientRect();
      const ends = [...room.querySelectorAll("[data-line]")].map((l) => Math.round(l.getBoundingClientRect().bottom - r.top));
      return { room: Math.round(r.height), ends: ends.slice(0, 8), inView: ends.filter((end) => end <= r.height + 0.5).length };
    });
    expect(seen.inView, `the list is ${seen.room} px tall and its answers end at ${seen.ends.join(", ")}`).toBeGreaterThanOrEqual(least);
    expect(await drawnAt(stage(page))).toBe(0.75);
    expect(await tooSmall(list(page))).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    // what is being answered is in sight on the small page, and still is once the page is as large as people get it
    await line(page, "hours").locator("[data-mv2='dt-head']").click();
    const sight = () => stage(page).evaluate((room) => { const r = room.getBoundingClientRect(); const at = room.querySelector("[data-at]")!.getBoundingClientRect(); return at.top >= r.top - 1 && at.top < r.bottom; });
    await expect.poll(sight).toBe(true);
    await shot(page, `room-${width}`);
    await list(page).getByRole("button", { name: "Fold the list away" }).click();
    expect(await drawnAt(stage(page))).toBe(1);
    await expect.poll(sight).toBe(true);
    await shot(page, `room-${width}-real-size`);
  });

  // founder, 2026-12-30: "some orgs may have only 1 location, but could also have even up to 50"
  test("fifty places: one line says whose list it is, and opens their page and a list to search", async ({ page }) => {
    await open(page, "place", {}, { more: Array.from({ length: 49 }, (_, i) => ({ name: `Kettle ${i + 1}`, address: `${i} Long Road, Menlyn, Pretoria` })) });
    const whose = list(page).locator("[data-mv2='wo-open']");
    await expect(whose).toHaveText("The roastery");
    await whose.click();
    const picker = page.getByRole("dialog", { name: "Which one?" });
    await expect(picker.locator("[data-which]")).toHaveCount(50);
    await shot(page, "phone-11-fifty-places");
    await picker.getByRole("searchbox", { name: "Find a place" }).fill("kettle 48");
    await picker.locator(`[data-which='${morePlace(47)}']`).click();
    await expect(whose).toHaveText("Kettle 48");
    await whose.click();
    await picker.getByRole("button", { name: OWNER.fullName }).click();
    await expect(whose).toHaveText(OWNER.fullName);
    await page.goBack();                                               // one step leaves, however many were looked at
    await expect(list(page)).toHaveCount(0);
  });

  test("the crown's wheel stands under the heading until the list is here", async ({ page }) => {
    await openPortalWorld(page, { details: {} });
    await tagWorld(page);
    await lineWorld(page);
    let letGo = () => {};
    const held = new Promise<void>((done) => { letGo = done; });
    await page.route("**/rest/v1/listing_line_kinds**", async (r) => { await held; await r.fallback(); });
    await page.goto("/dashboard/page");
    await page.locator("[data-details='contributor']").click();
    const waiting = page.getByRole("dialog", { name: "All your details" });
    await expect(waiting.getByRole("status", { name: "Opening" })).toBeVisible({ timeout: 20_000 });
    await expect(waiting.getByRole("button", { name: "Close" })).toBeVisible();
    await expect(waiting).not.toContainText("Opening");
    letGo();
    await expect(line(page, "contact")).toBeVisible();
  });

  test("a service on two days, from one time to another, stands on the place's own page in lines of its own", async ({ page }) => {
    const world = await open(page, "place");
    const times = line(page, "x-services");
    await times.locator("[data-mv2='dt-head']").click();
    await times.getByRole("button", { name: "Add one" }).click();
    await times.getByRole("textbox", { name: "What it\u2019s called" }).fill("Prayer evening");
    await times.getByRole("button", { name: "Tuesday" }).click();
    await times.getByRole("button", { name: "Thursday" }).click();
    await times.getByLabel("Starts at").fill("18:00");
    await times.getByLabel("Ends at").fill("19:30");
    await expect(stage(page).locator("[data-line-of='services']")).toContainText("Tue and Thu, 18:00 to 19:30");
    await shot(page, "phone-10-two-days");
    await go(page).click();
    await expect.poll(() => world.saved.length).toBe(1);
    const saved = [{ n: "Prayer evening", d: 1, t: "18:00", e: "19:30" }, { n: "Prayer evening", d: 3, t: "18:00", e: "19:30" }];
    expect(world.saved[0]).toMatchObject({ _lines: { services: { times: saved } } });
    world.lines.push({ line: "services", times: saved }, { line: "languages", picks: ["English"] });
    await page.goto(`/p/${PLACE}`);
    const row = page.locator("[data-line-of='services'] li").first();
    await expect(row).toBeVisible({ timeout: 20_000 });
    const [name, when] = [(await row.locator("b").boundingBox())!, (await row.locator("span").boundingBox())!];
    expect(when.y).toBeGreaterThanOrEqual(name.y + name.height - 1);
    await shot(page, "phone-11-place-page");
  });

  for (const width of [320, 390]) test(`nothing is cut off or overlaps at ${width}, light and dark, with every line open`, async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width, height: 780 });
    await open(page, "place", { list: { skipped: ["book"], checked: { where: "2026-01-10" } } });
    const wrong: string[] = [];          // all of it in one go: a run takes long
    for (const look of ["light", "dark"]) {
      if ((await page.locator("html").getAttribute("data-theme")) !== look) await list(page).getByRole("button", { name: look === "dark" ? "See it in the dark" : "See it in the light" }).click();
      for (const id of await list(page).locator("[data-line]:not(:has(> [role='switch']))").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.line!))) {
        if ((await line(page, id).getAttribute("data-open")) === null) await line(page, id).locator("[data-mv2='dt-head']").click();
        const wide = await line(page, id).evaluate((el) => Math.max(...[el, ...el.querySelectorAll("*")].map((e) => (e.closest("[data-mv2='portal-choice'], [data-mv2='wz-row']") && !e.matches("[data-mv2='portal-choice'], [data-mv2='wz-row']") ? 0 : e.getBoundingClientRect().right))));
        if (wide > width + 0.5) wrong.push(`${look}, ${id}: ${Math.round(wide)} px wide`);
        const small = await line(page, id).evaluate((el) => [...el.querySelectorAll("button")].filter((b) => { const r = b.getBoundingClientRect(); return r.width > 0 && r.height < 43.5; }).map((b) => b.textContent || b.getAttribute("aria-label")));
        if (small.length) wrong.push(`${look}, ${id}: too small to press: ${small.join(", ")}`);
        if (width === 390 && look === "light") await shot(page, `line-${id}`);
      }
      await shot(page, `phone-${width}-${look}`);
    }
    expect(wrong).toEqual([]);
  });
});

test.describe("on a wide screen", () => {
  test.use({ bypassCSP: true, viewport: { width: 1440, height: 900 } });
  test("an organisation: the list, its page and Explore side by side; a service lands on the page", async ({ page }) => {
    const world = await open(page, "contributor");
    await expect(stage(page)).toBeVisible();
    await expect(list(page).locator("[data-mv2='dt-explore']")).toBeVisible();
    await shot(page, "wide-1-open");
    await line(page, "offers").locator("[data-mv2='dt-head']").click();
    const first = line(page, "offers").locator("[data-mv2='wz-chips'] [data-word]").first();
    const name = (await first.textContent())!.trim();
    await first.click();
    await expect(stage(page).locator("[data-section='services']")).toContainText(name);
    await shot(page, "wide-2-service");
    await go(page).click();
    await expect.poll(() => world.services).toHaveLength(1);
    expect(world.services[0]).toMatchObject({ headline: name, status: "live" });
    // leaving asks nothing when everything is live, and focus goes back to the row it came from
    await list(page).getByRole("button", { name: "Close" }).click();
    await expect(page.locator("[data-details='contributor']")).toBeFocused();
  });
});
