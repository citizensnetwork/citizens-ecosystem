import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, mapSettled, makeSeed, routeCoverFixtures, COVER_FIXTURE_URL, FIXED_NOW, PIN_CHOSEN, PIN_LISTING } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  A Moment opened from the map (founder, 2026-12-27). Hermetic, clock frozen, a guest.
//  A second press on a pin opens it over everything; the ring goes grey once it was seen and it can be opened again; the picture beside a
//  name opens a new one at once, and asks which once it was seen.
// ════════════════════════════════════════════════════════════════════
type Seed = Parameters<typeof mockMapNetwork>[1];
type Row = { id: string; contributor_slug?: string; logo_url?: string };
const seed = makeSeed({ contributors: 4, places: 5, events: 4, now: FIXED_NOW, spread: 0.02 }) as unknown as { contributors: Row[]; places: Row[]; events: Row[] };
// place i and event i are run by Contributor i
const RUNS = seed.contributors[2];
RUNS.logo_url = COVER_FIXTURE_URL;
const WITH = seed.places[2].id;
const EVENT = seed.events[2].id;
const WITHOUT = seed.places[1].id;
const note = (id: string, body: string, ageH: number) => ({ id, body, image_url: null, contributor_id: RUNS.id, created_at: new Date(FIXED_NOW - ageH * 3_600_000).toISOString(), expires_at: new Date(FIXED_NOW + 9 * 3_600_000).toISOString() });
const NOTES = [note("m-new", "Doors open at six.", 1), note("m-old", "Fresh bread this morning.", 2)];

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

const pin = (page: Page, id: string) => page.locator(`.maplibregl-marker[data-cc-id='${id}'] .mv2-pin`);
const press = (page: Page, id: string) => page.locator(`.maplibregl-marker[data-cc-id='${id}']`).evaluate((e) => (e as HTMLElement).click());
const view = (page: Page) => page.locator(".mo");
/** `late`: the places answer after what is up is known. */
async function start(page: Page, late = false) {
  await mockMapNetwork(page, seed as unknown as Seed, async (p) => {
    await routeCoverFixtures(p);
    await p.route("**/api/v1/moments/live**", (r) => r.fulfill({ json: { data: { moments: NOTES } } }));
    await p.route(`**/api/v1/contributors/${RUNS.contributor_slug}**`, (r) => r.fulfill({ json: { data: { profile: {}, moments: NOTES, past_events: [], social: null, counts: {} } } }));
    await p.route("**/rest/v1/moments**", (r) => r.abort());
    if (late) {
      const known = p.waitForResponse("**/api/v1/moments/live**");
      await p.route("**/api/v1/places?**", async (r) => { await known; await new Promise((done) => setTimeout(done, 500)); await r.fallback(); });
    }
  });
  await openMap(page, "/", 3);
  await mapSettled(page);
  await expect(pin(page, WITH)).toHaveAttribute("data-moment-unread", "");
}

test("a second press on the pin opens the Moment over everything, and its ring goes grey once all of it was seen", async ({ page }) => {
  await start(page);
  await press(page, WITH);
  await expect(page.locator(PIN_CHOSEN)).toBeVisible();
  await expect(view(page)).toHaveCount(0);                                    // the first press opens its card
  await press(page, WITH);
  await expect(view(page).getByText("Doors open at six.")).toBeVisible();
  // above everything, with the map blurred behind it
  expect(await page.evaluate(() => { const e = document.elementFromPoint(195, 60); return !!(e && e.closest(".mo")); })).toBe(true);
  expect(await view(page).locator(".mo-dim").evaluate((e) => getComputedStyle(e).backdropFilter)).toContain("blur");
  await expect(pin(page, WITH)).toHaveAttribute("data-moment-unread", "");    // the second one was not seen yet
  await view(page).getByRole("button", { name: "The next one" }).click();
  await expect(view(page).getByText("Fresh bread this morning.")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(view(page)).toHaveCount(0);
  await expect(page.locator(PIN_CHOSEN)).toBeVisible();                       // only the Moment closed

  // the pin, the event they run, and the picture on the card say the same
  await expect(pin(page, WITH)).toHaveAttribute("data-moment-seen", "");
  await expect(pin(page, EVENT)).toHaveAttribute("data-moment-seen", "");
  await expect(page.locator(`${PIN_CHOSEN} .ex-portrait`)).toHaveAttribute("data-ring", "seen");

  // seen, it can be looked at again; Back closes it alone
  await press(page, WITH);
  await expect(view(page).getByText("Doors open at six.")).toBeVisible();
  await page.goBack();
  await expect(view(page)).toHaveCount(0);
  await expect(page.locator(PIN_CHOSEN)).toBeVisible();

  // and it is still grey after a reload (the helper that opens the map clears what this device kept, so it is put back)
  const kept = await page.evaluate(() => localStorage.getItem("cc_moment_seen_v1"));
  expect(JSON.parse(kept || "[]").sort()).toEqual(["m-new", "m-old"]);
  await page.addInitScript((was) => localStorage.setItem("cc_moment_seen_v1", was || ""), kept);
  await page.reload();
  await mapSettled(page);
  await expect(pin(page, WITH)).toHaveAttribute("data-moment-seen", "");
});

test("the picture beside the name opens a new Moment at once, and asks which once it was seen", async ({ page }) => {
  await start(page);
  await press(page, WITH);
  await page.locator(`${PIN_CHOSEN} .ex-ncard-face`).click();
  await expect(view(page).getByText("Doors open at six.")).toBeVisible();
  await view(page).getByRole("button", { name: "The next one" }).click();
  await view(page).locator(".mo-top").getByRole("button", { name: "Close" }).click();
  await page.locator(PIN_CHOSEN).click();
  await expect(page.locator(PIN_LISTING)).toBeVisible();
  await page.locator("[data-mv2='pinpeek'] .ex-portrait-go").click();
  await expect(view(page).getByText("Moment or picture?")).toBeVisible();
  await view(page).getByRole("button", { name: "Picture", exact: true }).click();
  await expect(view(page).locator(".mo-photo img")).toBeVisible();
  await view(page).locator(".mo-top").getByRole("button", { name: "Close" }).click();
  await page.locator("[data-mv2='pinpeek'] .ex-portrait-go").click();
  await view(page).getByRole("button", { name: "Moment", exact: true }).click();
  await expect(view(page).getByText("Doors open at six.")).toBeVisible();
});

test("a pin with no Moment does what it did: pressed again, its card stays", async ({ page }) => {
  await start(page);
  await press(page, WITHOUT);
  await expect(page.locator(PIN_CHOSEN)).toBeVisible();
  await press(page, WITHOUT);
  await page.waitForTimeout(300);
  await expect(view(page)).toHaveCount(0);
  await expect(page.locator(PIN_CHOSEN)).toBeVisible();
});

test("a place that arrives after the Moments wears its ring all the same", async ({ page }) => {
  await start(page, true);
  await expect(pin(page, WITHOUT)).not.toHaveAttribute("data-moment-unread", "");
});
