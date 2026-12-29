import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW, PIN_CHOSEN, mapSettled } from "./support/map-v2";
import { touchSession, swipe, flickTouch } from "./support/touch";
import { clearOfCrown, crownOf } from "./support/crown";

// The map home: the crown, the Search button where the account button was, the phone's nav and the rail, the pin mix, and
// Explore's pull-up (founder's drawing, approved 2026-12-26): at rest (the nav alone), low (its name and the kinds) and up.

type Row = Record<string, unknown> & { id: string };
type Seed = { contributors: Row[]; places: Row[]; events: Row[] };
const seedOf = () => makeSeed({ contributors: 6, places: 6, events: 4, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;

async function open(page: Page) {
  const seed = seedOf();
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 5);
  return seed;
}

// A phone (founder, 2026-11-25): no rail; the crown floats top-left (home and reset), and the nav stands at the foot.
const topCrown = (page: Page) => page.locator(".cn-phone-crown-btn");
const dock = (page: Page) => page.locator("[data-mv2='explore-dock']");
const sheet = (page: Page) => page.locator("[data-mv2='explore']");
/** One of its cards; its name (the button that tucks it down), and its handle. */
const near = (page: Page) => sheet(page).locator("[data-near]");
const grab = (page: Page) => sheet(page).locator(".ex-grab");
const listing = (page: Page) => page.locator("[data-mv2='pinpeek'][data-raised]");
/** How much of the pull-up is on screen. */
const shown = (page: Page) => sheet(page).evaluate((e) => Math.round(window.innerHeight - e.getBoundingClientRect().top));
/** Wait until the panel stops moving (its slide is a transform transition). */
async function settled(page: Page) {
  let last = -1;
  for (let i = 0; i < 40; i++) {
    const now = await shown(page);
    if (now === last) return now;
    last = now;
    await page.waitForTimeout(60);
  }
  return last;
}
async function mapIdle(page: Page) {
  await page.waitForFunction(() => {
    const m = (window as unknown as { __ccMap: { isMoving(): boolean; isZooming(): boolean } }).__ccMap;
    return !m.isMoving() && !m.isZooming();
  });
}

test.describe("the map home on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("rests on the nav, the gold-ringed crown top-left, and a Search button top-right; no rail", async ({ page }) => {
    await open(page);
    await expect(page.locator(".cn-rail")).toHaveCount(0);
    await expect(sheet(page)).toHaveAttribute("data-level", "rest");
    await expect(sheet(page)).toBeHidden();
    await expect(dock(page)).toBeVisible();
    await expect(dock(page).locator("[data-nav]")).toHaveCount(4);
    expect(await settled(page)).toBeLessThanOrEqual(0);
    await expect(page.locator("[data-mv2='nav-toggle']")).toHaveCount(0);
    await expect(page.locator("button.gold-gradient")).toHaveCount(0);
    // no person button on the map home: its actions are in Me
    await expect(page.getByRole("button", { name: "Your account" })).toHaveCount(0);
    // the search bar is folded into its button until it is tapped
    await expect(page.locator("[data-mv2='home-search']")).toHaveCount(0);
    const box = (await topCrown(page).boundingBox())!;
    expect(box.x).toBeLessThan(20);
    expect(box.y).toBeLessThan(30);
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.width).toBeLessThan(56);
    // the map keeps the crown alone: the Citizens · Connect words are for the other screens
    await expect(page.locator(".cn-phone-word")).toHaveCount(0);
    const border = await page.locator(".cn-phone-crown").evaluate((e) => getComputedStyle(e).borderTopColor);
    const [r, g, b] = border.match(/\d+/g)!.map(Number);
    expect(r).toBeGreaterThan(200);
    expect(g).toBeGreaterThan(150);
    expect(b).toBeLessThan(90);

    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Search events, places, people…" })).toBeFocused();
    await page.getByRole("button", { name: "Close search" }).click();
    await expect(page.locator("[data-mv2='home-search']")).toHaveCount(0);
  });

  test("Explore in the nav raises the pull-up: its name, the kinds that are near, and at most eight cards; the map shows those alone", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='explore']").click();
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    expect(Math.abs((await settled(page)) - 844 * 0.6)).toBeLessThan(4);
    await expect(sheet(page).getByText("Near you", { exact: true })).toBeVisible();
    expect(await sheet(page).locator("button[data-kind]").count()).toBeGreaterThan(1);
    const ids = await near(page).evaluateAll((cards) => cards.map((c) => (c.getAttribute("data-near") || "").split(":")[1]));
    expect(ids.length).toBeGreaterThan(0);
    expect(ids.length).toBeLessThanOrEqual(8);
    // the pins on the map are the cards' own, and the first card's is the chosen one
    await expect.poll(() => page.locator(".maplibregl-marker[data-cc-id]").evaluateAll((pins) => pins.map((p) => p.getAttribute("data-cc-id")).sort().join())).toBe([...ids].sort().join());
    await expect(near(page).first()).toHaveAttribute("aria-pressed", "true");
    // the nav stays above it and says where you are
    await expect(dock(page).locator("[data-nav='explore']")).toHaveAttribute("aria-current", "page");
    await mapIdle(page);
    // every pin is in the part of the map the pull-up leaves open
    const top = (await sheet(page).boundingBox())!.y;
    for (const id of ids) expect((await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!.y).toBeLessThan(top);
    // Map puts it away and gives the map its pins back
    await dock(page).locator("[data-nav='map']").click();
    await expect(sheet(page)).toHaveAttribute("data-level", "rest");
    await expect.poll(() => page.locator(".maplibregl-marker[data-cc-id]").count()).toBeGreaterThan(ids.length);
  });

  test("a card chooses its pin; pressed again it opens the listing over the map, with Directions; the map behind it still moves", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='explore']").click();
    await settled(page);
    const card = near(page).nth(1);
    const id = (await card.getAttribute("data-near"))!.split(":")[1];
    await card.click();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(`[data-cc-id='${id}'] .is-selected, [data-cc-id='${id}'].is-selected, [data-cc-id='${id}'] .is-lit`).first()).toBeAttached();
    await expect(listing(page)).toHaveCount(0);
    await card.click();
    await expect(listing(page)).toBeVisible();
    await expect(listing(page).getByRole("link", { name: "Directions" })).toHaveAttribute("href", /^https:/);
    await expect(listing(page).getByText("Show on map")).toHaveCount(0);
    // at most two thirds of the screen: the pin stays in view above it
    await mapIdle(page);
    const top = (await listing(page).boundingBox())!.y;
    expect(top).toBeGreaterThan(844 * 0.3);
    expect((await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!.y).toBeLessThan(top);
    await listing(page).getByRole("button", { name: "Close", exact: true }).click();
    await expect(listing(page)).toHaveCount(0);
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
  });

  test("its name tucks it down so the map can be seen, a kind brings it back up, and the second Explore is the whole page", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='explore']").click();
    await sheet(page).getByRole("button", { name: /^Near you/ }).click();
    await expect(sheet(page)).toHaveAttribute("data-level", "low");
    expect(Math.abs((await settled(page)) - 844 * 0.31)).toBeLessThan(4);
    await expect(near(page)).toHaveCount(0);
    await sheet(page).locator("button[data-kind]").last().click();
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    await expect(page).not.toHaveURL(/\/explore$/);
    await expect(page.locator("[data-mv2='xs-edge']")).toHaveCount(0);
    await dock(page).locator("[data-nav='explore']").click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.locator("[data-screen='explore']")).toBeVisible();
  });

  test("Me, then the crown and the app you are in, comes home; Explore pressed on another screen raises the pull-up on the map", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='me']").click();
    await expect(page.locator(".me-page")).toBeVisible();
    // off the map: the same nav and the same crown (founder, 2026-12-27)
    await expect(page.locator(".cn-phone-dock [data-nav='me']")).toHaveAttribute("aria-current", "page");
    await topCrown(page).click();
    await page.getByRole("dialog").getByRole("button", { name: "Connect, back to the map" }).click();
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
    await expect(sheet(page)).toHaveAttribute("data-level", "rest");
    await dock(page).locator("[data-nav='me']").click();
    await page.locator(".cn-phone-dock [data-nav='explore']").click();
    await expect(page).not.toHaveURL(/\/explore$/);
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
  });

  test("the nav stands at the map's height on every screen (founder, 2026-12-24)", async ({ page }) => {
    await open(page);
    await settled(page);
    const nav = page.locator("[data-mv2='explore-dock']:visible");
    const top = async () => Math.round((await nav.boundingBox())!.y);
    const map = await top();
    // what fades under the nav (its own band, or Explore's drawn fade) runs to the foot of the screen, so no line of the page shows beneath it
    const over = () => nav.evaluate((el) => {
      const band = getComputedStyle(el, "::before");
      const fade = [...document.querySelectorAll(".ex-melt")].find((e) => getComputedStyle(e).visibility === "visible");
      return (band.display === "none" && fade ? fade.getBoundingClientRect().bottom : el.getBoundingClientRect().bottom - parseFloat(band.bottom)) - window.innerHeight;
    });
    const same = async (where: string) => {
      await expect.poll(top, { message: where }).toBe(map);
      await expect.poll(over, { message: `${where}: the foot is covered` }).toBeGreaterThanOrEqual(0);
    };
    await same("the map");
    await dock(page).locator("[data-nav='explore']").click();
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    await same("Explore's pull-up");
    for (const [screen, params] of [["explore", {}], ["profile", {}], ["do", {}], ["lets", {}], ["community", {}], ["settings", {}], ["home", {}]] as const) {
      await page.evaluate(([p, q]) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go(p, q), [screen, params] as const);
      await expect(page.locator(`.connect-app[data-page='${screen}']`)).toBeVisible();
      await same(screen);
      // and it can be pressed there: nothing lies over it
      if (screen === "settings") await nav.locator("[data-nav='map']").click({ trial: true });
    }
  });

  for (const width of [390, 320]) {
    test(`the crown is the same one, in the same spot, on the map, Me, Explore and Do, for a guest at ${width} (founder, 2026-12-27)`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await open(page);
      const map = await crownOf(page);
      const go = (screen: string) => page.evaluate((p) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go(p, {}), screen);
      for (const [screen, beside] of [["profile", "[data-me='gear']"], ["explore", "[data-city]"], ["do", "[data-mv2='do-words'] h1"]] as const) {
        await go(screen);
        await expect(page.locator(`.connect-app[data-page='${screen}']`)).toBeVisible();
        await expect(page.locator(beside).first()).toBeVisible();
        expect(await crownOf(page), screen).toEqual(map);
        await page.waitForTimeout(450);   // the page has slid in
        expect(await crownOf(page), screen).toEqual(map);
        await clearOfCrown(page, beside);
        await topCrown(page).click();
        await page.getByRole("dialog").getByRole("button", { name: "Connect, back to the map" }).click();
        await expect(page.locator('[data-screen="discover"]')).toBeVisible();
      }
      // it stays while the page under it scrolls
      await go("profile");
      await expect(page.locator(".me-page")).toBeVisible();
      await page.locator(".connect-scroll").evaluate((e) => { e.scrollTop = 200; });
      expect(await crownOf(page)).toEqual(map);
    });
  }

  test("Do is a page of the nav, and stays the lit one on the pages that open from it", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='do']").click();
    await expect(page.locator('[data-screen="do"]')).toBeVisible();
    await expect(page.locator(".cn-phone-dock [data-nav='do']")).toHaveAttribute("aria-current", "page");
    await page.getByRole("button", { name: /See what became of others/ }).click();
    await expect(page.locator('[data-screen="community"]')).toBeVisible();
    await expect(page.locator(".cn-phone-dock [data-nav='do']")).toHaveAttribute("aria-current", "page");
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("lets"));
    await expect(page.locator('[data-screen="lets"]')).toBeVisible();
    await expect(page.locator(".cn-phone-dock [data-nav='do']")).toHaveAttribute("aria-current", "page");
  });
});

test.describe("strokes, pulls and the province lift on a phone (founder, 2026-11-25)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const centreOf = async (page: Page, sel: string) => {
    const b = (await page.locator(sel).first().boundingBox())!;
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  };

  test("a stroke up on the nav steps the pull-up up; a stroke down steps it back; a tap is still a tap", async ({ page }) => {
    await open(page);
    const cdp = await touchSession(page);
    await swipe(cdp, await centreOf(page, "[data-mv2='explore-dock'] [data-nav='map']"), -90);
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    // the stroke did not press Map (which would have lowered it again)
    await page.waitForTimeout(300);
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    await swipe(cdp, await centreOf(page, "[data-mv2='explore-dock'] [data-nav='explore']"), 34);      // the nav stands at the foot: a thumb has this much room below it
    await expect(sheet(page)).toHaveAttribute("data-level", "low");
    await page.waitForTimeout(400);
    await swipe(cdp, await centreOf(page, "[data-mv2='explore-dock'] [data-nav='explore']"), 34);
    await expect(sheet(page)).toHaveAttribute("data-level", "rest");
    await expect(page).not.toHaveURL(/\/explore$/);
  });

  test("the pull-up follows a finger from its handle and settles on the next height; a flick down from its cards lowers it", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='explore']").click();
    await settled(page);
    const cdp = await touchSession(page);
    const at = await centreOf(page, "[data-mv2='explore'] .ex-grab");
    const top0 = (await sheet(page).boundingBox())!.y;
    await swipe(cdp, at, 50, { hold: true });
    expect((await sheet(page).boundingBox())!.y - top0).toBeGreaterThan(35);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] } as never);
    // a short slow pull springs back
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    await settled(page);
    const card = await centreOf(page, "[data-mv2='explore'] [data-near]");
    await flickTouch(cdp, card, 60);
    await expect(sheet(page)).toHaveAttribute("data-level", "low");
    // and that flick pressed nothing
    await expect(listing(page)).toHaveCount(0);
  });

  test("the raised card details follow a finger pulled down from their top; a flick steps back to the cards", async ({ page }) => {
    await open(page);
    const id = await page.locator(".maplibregl-marker[data-cc-id]").first().getAttribute("data-cc-id");
    await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).evaluate((el) => (el as HTMLElement).click());
    const peek = page.locator("[data-mv2='pinpeek']");
    await expect(peek).toBeVisible();
    await page.locator(PIN_CHOSEN).click();
    await expect(peek).toHaveAttribute("data-raised", "");
    await page.waitForTimeout(500);
    const cdp = await touchSession(page);
    const body = (await peek.locator("[data-mv2='pinpeek-body']").boundingBox())!;
    const at = { x: body.x + body.width / 2, y: body.y + 60 };
    // held: the details move with the finger
    const top0 = (await peek.boundingBox())!.y;
    await swipe(cdp, at, 70, { hold: true });
    expect((await peek.boundingBox())!.y - top0).toBeGreaterThan(50);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] } as never);
    await expect(peek).toHaveAttribute("data-raised", "");
    await page.waitForTimeout(400);
    await flickTouch(cdp, at, 60);
    await expect(peek).not.toHaveAttribute("data-raised", "");
    await expect(peek).toBeVisible();
  });
});

test.describe("Me on a phone (founder, 2026-11-25)", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the cover has no 'Change cover' pill on it, and the cover and the photo stay tappable (founder, 2026-12-16)", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='me']").click();
    const cover = page.locator(".me-page .cn-cover");
    await expect(cover).toBeVisible();
    await expect(cover.getByText(/^(Change|Add) cover$/)).toHaveCount(0);
    await expect(page.locator(".me-page .mc-chip")).toHaveCount(0);
    await expect(cover).toHaveAccessibleName(/(Change your|Add a) cover photo/);
    await expect(page.locator(".me-page .me-avatar")).toHaveAccessibleName("Change your profile photo");
  });

  test("one column that fits the screen, and the month calendar one press away", async ({ page }) => {
    await open(page);
    await dock(page).locator("[data-nav='me']").click();
    await expect(page.locator(".me-page")).toBeVisible();
    const fits = await page.locator(".connect-scroll").evaluate((e) => e.scrollWidth <= e.clientWidth + 1);
    expect(fits).toBe(true);
    // the picture reaches the top and both sides, under the crown (founder, 2026-12-26 and 2026-12-27)
    const coverBox = async () => (await page.locator(".me-page .cn-cover").boundingBox())!;
    await expect.poll(async () => { const c = await coverBox(); return [Math.round(c.x), Math.round(c.y), Math.round(c.width)]; }).toEqual([0, 0, 390]);   // once Me has slid in
    const crownBox = (await topCrown(page).boundingBox())!;
    const cover = await coverBox();
    expect(crownBox.y + crownBox.height).toBeLessThan(cover.y + cover.height);
    await page.locator(".me-part").filter({ hasText: "Coming up" }).getByRole("button", { name: "Calendar" }).click();
    await expect(page.locator(".mc-cal-month")).toHaveCount(12);
    await expect(page.locator(".mc-cal-month h3").first()).toHaveText("October");
    await expect(page.locator(".mc-cal-day[aria-current='date']")).toHaveAttribute("data-day", "2026-10-10");
    await page.locator("[data-me='back']").click();
    await expect(page.locator(".me-person")).toBeVisible();
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("the rail stands beside the map with no Central; the pull-up stands low at the map's left, clear of its middle", async ({ page }) => {
    await open(page);
    await expect(page.locator(".cn-rail")).toHaveAttribute("data-open", "false");
    await expect(page.locator("aside")).toHaveCount(0);
    await expect(page.locator("[data-mv2='nav-toggle']")).toHaveCount(0);
    await expect(sheet(page)).toHaveAttribute("data-level", "low");
    const rail = (await page.locator(".cn-rail").boundingBox())!;
    const mark = (await page.locator(".cn-rail-brand").boundingBox())!;
    expect(rail.width).toBeLessThan(80);
    expect(mark.x).toBeGreaterThanOrEqual(rail.x - 2);
    expect(mark.x + mark.width).toBeLessThanOrEqual(rail.x + rail.width + 8);
    const panel = (await sheet(page).boundingBox())!;
    expect(panel.x).toBeGreaterThan(rail.x + rail.width);
    expect(panel.x + panel.width).toBeLessThan(rail.width + (1280 - rail.width) / 2);
    expect(await page.locator("[data-rail-item]").evaluateAll((l) => l.map((x) => x.getAttribute("data-rail-item")))).toEqual(["me", "map", "do", "explore"]);
    await expect(page.getByRole("button", { name: "Your account" })).toHaveCount(0);

    // up, it is a panel at the map's left edge, as tall as the screen (founder, 2026-12-28), and a listing opened there stands in its place
    await grab(page).click();
    await expect(sheet(page)).toHaveAttribute("data-level", "up");
    await expect.poll(async () => (await sheet(page).boundingBox())!.x).toBeCloseTo(rail.x + rail.width, -1);
    const side = (await sheet(page).boundingBox())!;
    expect(side.height).toBe(800);
    await mapSettled(page);
    await near(page).first().click();
    await expect(listing(page)).toBeVisible();
    await expect.poll(async () => Math.abs((await listing(page).boundingBox())!.x - side.x)).toBeLessThan(3);
    await listing(page).getByRole("button", { name: "Close", exact: true }).click();

    await page.locator("[data-rail-item='me']").click();
    await expect(page.locator(".me-page")).toBeVisible();
    await expect(page.locator(".cn-rail")).toHaveAttribute("data-open", "true");

    await page.locator("[data-rail-item='map']").click();
    await expect(page.locator('[data-screen="discover"]')).toBeVisible();
    await page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Search events, places, people…" })).toBeFocused();

    await page.locator("[data-rail-item='explore']").click();
    await expect(page).toHaveURL(/\/explore$/);
    await expect(page.locator("[data-screen='explore']")).toBeVisible();
  });
});

test.describe("pin mix", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("events wear the disc, places wear the filled circle, and contributors are not pinned", async ({ page }) => {
    await open(page);
    await expect(page.locator(".mv2-pin--event [data-mv2='disc']").first()).toBeAttached();
    await expect(page.locator(".mv2-pin--event [data-mv2='tail']").first()).toBeAttached();
    await expect(page.locator("[data-cc-pin='place']").first()).toBeAttached();
    await expect(page.locator(".mv2-pin--place [data-mv2='ink']")).toHaveCount(0);
    await expect(page.locator("[data-cc-pin='contributor']")).toHaveCount(0);
    const ring = await page.locator(".mv2-pin--event [data-mv2='disc']").first().evaluate((e) => parseFloat(getComputedStyle(e).borderTopWidth));
    const placeRing = await page.locator("[data-cc-pin='place'] [data-mv2='shape']").first().evaluate((e) => parseFloat(getComputedStyle(e).strokeWidth));
    expect(ring).toBeGreaterThan(2);
    expect(ring).toBeLessThan(4);
    expect(placeRing).toBeGreaterThan(0.5);
    expect(placeRing).toBeLessThan(2);
  });
});
