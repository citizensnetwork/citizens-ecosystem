import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, mapSettled, makeSeed, FIXED_NOW, centreOnE2eTown } from "./support/map-v2";

// The map home's levels (founder, 2026-11-18): 0 the crown alone; 1 the search bar open with ONE row of small category
// chips; 2 a pin tapped, its card and its neighbours in the pin carousel; 3 the chosen card tapped again, the carousel
// raised with its details. Each level is one history entry: Back steps back one level and puts the map, the pin and the
// card back. The crown, the carousel's Close and a tap on empty map go straight to level 0 and leave no entry behind.
// PP_SHOTS=<dir> also saves a screenshot of each level (for the pull request).

type Row = Record<string, unknown> & { id: string };
type Seed = { contributors: Row[]; places: Row[]; events: Row[] };
const seedOf = () => makeSeed({ contributors: 6, places: 8, events: 6, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;

type Cam = { lng: number; lat: number; zoom: number };
type MapLike = {
  getCenter(): { lng: number; lat: number }; getZoom(): number; isMoving(): boolean;
  jumpTo(o: object, d: object): void; getContainer(): HTMLElement;
};

async function open(page: Page) {
  const seed = seedOf();
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 5);
  await mapSettled(page);
  // over the middle of the listings, close enough that every pin is drawn, and still for the rest of the test
  const pts = [...seed.places, ...seed.events].filter((r) => typeof r.latitude === "number" && typeof r.longitude === "number");
  const lat = pts.reduce((t, r) => t + (r.latitude as number), 0) / pts.length;
  const lng = pts.reduce((t, r) => t + (r.longitude as number), 0) / pts.length;
  await page.evaluate(([x, y]) => {
    const m = (window as unknown as { __ccMap: MapLike }).__ccMap;
    m.jumpTo({ center: [x, y], zoom: 13.6 }, { originalEvent: {} });
  }, [lng, lat]);
  await idle(page);
}
/**
 * The map has settled: not moving, and its camera unchanged for 300 ms AND across at least three painted frames. A
 * carousel choice starts its ease in the next animation frame (requestAnimationFrame). CI draws the map in software, so
 * frames can be held back for longer than 300 ms while this check's timers keep running: a camera diagnostic showed the
 * time alone passing before the ease had even begun, so the "settled" camera was read just before it moved.
 */
async function idle(page: Page) {
  await page.waitForFunction(() => {
    type W = { __ccMap: MapLike; __idle?: { sig: string; at: number; frame: number }; __frames?: number };
    const w = window as unknown as W;
    // one painted-frame counter per page (a requestAnimationFrame loop, like the app's own eases)
    if (w.__frames === undefined) {
      w.__frames = 0;
      const tick = () => { w.__frames = (w.__frames || 0) + 1; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    }
    const m = w.__ccMap;
    if (m.isMoving()) { w.__idle = undefined; return false; }
    const c = m.getCenter();
    const sig = `${c.lng.toFixed(9)},${c.lat.toFixed(9)},${m.getZoom().toFixed(6)}`;
    const now = performance.now();
    if (!w.__idle || w.__idle.sig !== sig) { w.__idle = { sig, at: now, frame: w.__frames }; return false; }
    return now - w.__idle.at > 300 && w.__frames - w.__idle.frame >= 3;
  }, undefined, { polling: 50, timeout: 15_000 });
}
const cam = (page: Page) => page.evaluate(() => {
  const m = (window as unknown as { __ccMap: MapLike }).__ccMap;
  const c = m.getCenter();
  return { lng: c.lng, lat: c.lat, zoom: m.getZoom() } as Cam;
});
const sameCam = (a: Cam, b: Cam) => {
  expect(Math.abs(a.lng - b.lng)).toBeLessThan(1e-6);
  expect(Math.abs(a.lat - b.lat)).toBeLessThan(1e-6);
  expect(Math.abs(a.zoom - b.zoom)).toBeLessThan(1e-3);
};
/** Our own depth in history (store.tsx writes { cc, idx, guard } into history.state). */
const depth = (page: Page) => page.evaluate(() => {
  const st = window.history.state as { idx?: number; guard?: boolean } | null;
  return { idx: st && typeof st.idx === "number" ? st.idx : 0, guard: !!(st && st.guard), length: window.history.length };
});
/** The pins on screen, clear of the top bar and of the foot (where the crown or the carousel sits). */
async function visiblePins(page: Page) {
  return page.evaluate(() => {
    const out: string[] = [];
    document.querySelectorAll<HTMLElement>(".maplibregl-marker[data-cc-id]").forEach((el) => {
      if (el.style.display === "none") return;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      if (x < 30 || x > window.innerWidth - 30 || y < 120 || y > window.innerHeight - 280) return;
      const hit = document.elementFromPoint(x, y);
      if (hit && el.contains(hit)) out.push(el.getAttribute("data-cc-id")!);
    });
    return out;
  });
}
async function tapPin(page: Page, id: string) {
  const box = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
}
/** A point on bare map (no pin, no control, no panel), in the open part of the map. */
async function bareMap(page: Page) {
  return page.evaluate(() => {
    const canvas = document.querySelector(".maplibregl-canvas");
    for (let y = 140; y < window.innerHeight / 2; y += 23) {
      for (let x = 40; x < window.innerWidth - 40; x += 31) {
        const hit = document.elementFromPoint(x, y);
        if (hit !== canvas) continue;
        // and no pin within reach of a fingertip
        const near = [...document.querySelectorAll<HTMLElement>(".maplibregl-marker")].some((el) => {
          const r = el.getBoundingClientRect();
          return el.style.display !== "none" && x > r.left - 30 && x < r.right + 30 && y > r.top - 30 && y < r.bottom + 30;
        });
        if (!near) return { x, y };
      }
    }
    return null;
  });
}
const peek = (page: Page) => page.locator("[data-mv2='pinpeek']");
const cards = (page: Page) => page.locator("[data-mv2='pinpeek'] [data-mv2='xcard']");
const chosenCard = (page: Page) => page.locator("[data-mv2='pinpeek'] [data-mv2='xcard'][data-selected]");
const pinSelected = (page: Page, id: string) => page.locator(`.maplibregl-marker[data-cc-id="${id}"] .mv2-pin.is-selected`);
async function shot(page: Page, name: string) {
  const dir = process.env.PP_SHOTS;
  if (!dir) return;
  await page.waitForTimeout(450);
  await page.screenshot({ path: `${dir}/${name}.png` });
}
/** Wait for the carousel to stop sliding (it moves by a transform transition). */
async function still(page: Page) {
  // Settled = the same top for four reads in a row (~180 ms). Two equal reads can come before a slide has even begun
  // (a slow CI machine), and a drag started then lands on a handle that is about to move.
  let last = -1;
  let same = 0;
  for (let i = 0; i < 60; i++) {
    const top = await peek(page).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    same = top === last ? same + 1 : 0;
    if (same >= 3) return top;
    last = top;
    await page.waitForTimeout(60);
  }
  return last;
}

for (const size of [{ name: "phone", width: 390, height: 844 }, { name: "desktop", width: 1280, height: 800 }]) {
  test.describe(`map home levels (${size.name})`, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    test("level 1: the search bar's categories are one row of small chips that scrolls sideways", async ({ page }) => {
      await open(page);
      await shot(page, `${size.name}-0-rest`);
      if (size.name === "phone") await page.getByRole("button", { name: "Search", exact: true }).click();
      else await page.getByRole("textbox", { name: "Search events, places, people…" }).click();
      const row = page.getByRole("radiogroup", { name: "Filter the map by category" });
      await expect(row).toBeVisible();
      const chips = row.getByRole("radio");
      expect(await chips.count()).toBeGreaterThanOrEqual(6);
      const boxes = await chips.evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), h: r.height }; }));
      // one row, all the same height, and small (32px to the eye)
      expect(new Set(boxes.map((b) => b.top)).size).toBe(1);
      for (const b of boxes) expect(b.h).toBeLessThanOrEqual(34);
      // the tap target still reaches 44px: the middle of the strip just above a chip is that chip's
      const reach = await chips.first().evaluate((e) => {
        const r = e.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top - 5);
        return !!hit && (hit === e || e.contains(hit));
      });
      expect(reach).toBe(true);
      expect(await row.evaluate((e) => getComputedStyle(e).touchAction)).toBe("pan-x");
      if (size.name === "phone") {
        // sideways: more chips than fit, and the row scrolls (a swipe, or a trackpad's sideways wheel)
        expect(await row.evaluate((e) => e.scrollWidth > e.clientWidth + 20)).toBe(true);
        const box = (await row.boundingBox())!;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.wheel(240, 0);
        await expect.poll(() => row.evaluate((e) => e.scrollLeft)).toBeGreaterThan(0);
      }
      await shot(page, `${size.name}-1-search`);
      // choosing a chip filters the map; Back closes the search (one level) and the chip says what is on
      const last = chips.last();
      await last.scrollIntoViewIfNeeded();
      await last.click();
      await expect(last).toHaveAttribute("aria-checked", "true");
      await page.goBack();
      await expect(row).toHaveCount(0);
      await expect(page.locator("[data-mv2='filter-chip']")).toBeVisible();
    });

    test("level 2: a pin opens the carousel at that pin; arrows and swipes choose its neighbours", async ({ page }) => {
      await open(page);
      const before = await depth(page);
      const pins = await visiblePins(page);
      expect(pins.length).toBeGreaterThanOrEqual(3);
      await tapPin(page, pins[0]);
      await expect(peek(page)).toBeVisible();
      // chosen card is the tapped pin (centred among neighbours); not necessarily the first DOM card
      await expect(chosenCard(page)).toHaveAttribute("data-explore-id", pins[0]);
      await expect(pinSelected(page, pins[0])).toBeAttached();
      expect(await cards(page).count()).toBeGreaterThanOrEqual(3);
      const chosenIdx = await cards(page).evaluateAll((els) => els.findIndex((e) => e.hasAttribute("data-selected")));
      expect(chosenIdx).toBeGreaterThan(0);
      expect(chosenIdx).toBeLessThan((await cards(page).count()) - 1);
      await expect(chosenCard(page).locator("[data-mv2='xcard-cue']")).toBeVisible();
      await expect(page.locator("[data-mv2='pinpeek-count']")).toHaveCount(0);
      // one history entry for the level
      expect((await depth(page)).idx).toBe(before.idx + 1);
      await still(page);
      await shot(page, `${size.name}-2-carousel`);

      // both arrows stay available (wrap); next chooses a neighbour and its pin lights
      await expect(page.getByRole("button", { name: "Previous" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Next" })).toBeVisible();
      await page.getByRole("button", { name: "Next" }).click();
      await expect.poll(async () => (await chosenCard(page).getAttribute("data-explore-id")) !== pins[0], { timeout: 5_000 }).toBe(true);
      const nextId = await chosenCard(page).getAttribute("data-explore-id");
      await expect(pinSelected(page, nextId!)).toBeAttached();
      await expect(pinSelected(page, pins[0])).toHaveCount(0);
      await page.getByRole("button", { name: "Previous" }).click();
      await expect(chosenCard(page)).toHaveAttribute("data-explore-id", pins[0]);

      // a sideways swipe (a trackpad's sideways wheel here) chooses the card it settles on
      const row = page.locator("[data-row='peek']");
      const box = (await row.boundingBox())!;
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(400, 0);
      await expect.poll(async () => (await chosenCard(page).getAttribute("data-explore-id")) !== pins[0], { timeout: 5_000 }).toBe(true);
      const swiped = await chosenCard(page).getAttribute("data-explore-id");
      await expect(pinSelected(page, swiped!)).toBeAttached();
      // the swipe stays on the same level: no new history entry
      expect((await depth(page)).idx).toBe(before.idx + 1);
    });

    test("level 3: a second tap raises the carousel with the card's details; Back restores the camera, pin and card", async ({ page }) => {
      await open(page);
      const start = await depth(page);
      const pins = await visiblePins(page);
      const atTap = await cam(page);
      await tapPin(page, pins[0]);
      await expect(peek(page)).toBeVisible();
      await page.getByRole("button", { name: "Next" }).click();
      const second = (await chosenCard(page).getAttribute("data-explore-id"))!;
      await idle(page);
      const atRaise = await cam(page);
      // the chosen card shows the details cue (SVG + sr text); that tap raises the panel
      await expect(chosenCard(page).locator("[data-mv2='xcard-cue']")).toBeVisible();
      await expect(chosenCard(page)).toContainText("Open details");
      await chosenCard(page).click();
      await expect(peek(page)).toHaveAttribute("data-raised", "");
      const details = page.locator("[data-mv2='pinpeek-details'] [data-mv2='sheet'][data-inline]");
      await expect(details).toBeVisible();
      await expect(details.locator("[data-mv2='name']")).toBeFocused();
      await expect(page.locator("[data-mv2='pinpeek-bar']").getByRole("button", { name: "Back", exact: true })).toBeVisible();
      expect((await depth(page)).idx).toBe(start.idx + 2);
      // raised, the panel rests with a third of the map in view above it (founder, 2026-12-23); the handle opens it to most of the
      // screen and back. Neighbour preview cards hide so only details show
      const restTop = await still(page);
      expect(restTop).toBeGreaterThan(size.height * 0.3);
      expect(restTop).toBeLessThan(size.height * 0.4);
      const handle = page.locator("[data-mv2='pinpeek-bar'] [data-mv2='handle']");
      await expect(handle).toHaveAttribute("aria-expanded", "false");
      await handle.click();
      await expect(handle).toHaveAttribute("aria-expanded", "true");
      expect(await still(page)).toBeLessThan(size.height * 0.2);
      // a change of height is not a level: no entry of its own
      expect((await depth(page)).idx).toBe(start.idx + 2);
      await expect(page.locator("[data-mv2='pinpeek'][data-raised] [data-mv2='xrow-wrap'][data-peek]")).toBeHidden();
      // the body (not the section) is the vertical scroller — tall enough to swipe through the profile
      const body = page.locator("[data-mv2='pinpeek-body']");
      await expect(body).toBeVisible();
      const scrollable = await body.evaluate((el) => ({
        overflowY: getComputedStyle(el).overflowY,
        canScroll: el.scrollHeight > el.clientHeight + 24,
      }));
      expect(scrollable.overflowY).toMatch(/auto|scroll/);
      expect(scrollable.canScroll).toBe(true);
      await body.evaluate((el) => { el.scrollTop = Math.min(180, el.scrollHeight - el.clientHeight); });
      await expect.poll(async () => body.evaluate((el) => el.scrollTop)).toBeGreaterThan(40);
      await shot(page, `${size.name}-3-details`);

      // the person moves the map while reading; Back puts it, the card and the pin back as they were when it rose
      await page.evaluate(() => {
        const m = (window as unknown as { __ccMap: MapLike }).__ccMap;
        const c = m.getCenter();
        m.jumpTo({ center: [c.lng + 0.01, c.lat - 0.01], zoom: m.getZoom() - 1 }, { originalEvent: {} });
      });
      await page.goBack();
      await expect(peek(page)).not.toHaveAttribute("data-raised", "");
      await expect(chosenCard(page)).toHaveAttribute("data-explore-id", second);
      await expect(pinSelected(page, second)).toBeAttached();
      await idle(page);
      sameCam(await cam(page), atRaise);
      // and once more: the carousel closes, nothing is chosen, and the map is where the pin was tapped
      await page.goBack();
      await expect(peek(page)).toHaveCount(0);
      await expect(page.locator(".mv2-pin.is-selected")).toHaveCount(0);
      await idle(page);
      sameCam(await cam(page), atTap);
      expect((await depth(page)).idx).toBe(start.idx);
    });

    test("the raised panel's Back button and a pull down each step back one level", async ({ page }) => {
      await open(page);
      const start = await depth(page);
      const pins = await visiblePins(page);
      await tapPin(page, pins[1]);
      await chosenCard(page).click();
      await expect(peek(page)).toHaveAttribute("data-raised", "");
      await page.locator("[data-mv2='pinpeek-bar']").getByRole("button", { name: "Back", exact: true }).click();
      await expect(peek(page)).not.toHaveAttribute("data-raised", "");
      await expect(chosenCard(page)).toHaveAttribute("data-explore-id", pins[1]);
      await expect.poll(async () => (await depth(page)).idx).toBe(start.idx + 1);
      // a pull down on the handle closes the lowered carousel (card-row drag stays for sideways swipe)
      await still(page);
      const handle = page.locator("[data-mv2='pinpeek-bar'] [data-mv2='handle']");
      const box = (await handle.boundingBox())!;
      const hx = box.x + box.width / 2;
      const hy = box.y + box.height / 2;
      await page.mouse.move(hx, hy);
      await page.mouse.down();
      await page.mouse.move(hx, hy + 180, { steps: 12 });
      await page.mouse.up();
      await expect(peek(page)).toHaveCount(0);
      await expect.poll(async () => (await depth(page)).idx).toBe(start.idx);
    });

    test("the crown and a tap on empty map go straight back to the crown alone, leaving no history behind", async ({ page }) => {
      // a long journey (two full climbs, the pull-up, bare-map taps and a pan): close to the 30 s default on a busy machine
      test.slow();
      await open(page);
      const start = await depth(page);
      const pins = await visiblePins(page);
      const reset = async () => {
        await expect(peek(page)).toHaveCount(0);
        await expect(page.getByRole("radiogroup", { name: "Filter the map by category" })).toHaveCount(0);
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", size.name === "phone" ? "rest" : "low");
        if (size.name === "phone") await expect(page.locator("[data-mv2='home-search']")).toHaveCount(0);
        await expect(page.locator(".mv2-pin.is-selected")).toHaveCount(0);
        // every level's entry is gone: Back from here would leave the map home, not walk through dead entries
        await expect.poll(async () => depth(page)).toEqual(expect.objectContaining({ idx: start.idx, guard: false }));
      };
      const climb = async () => {
        if (size.name === "phone") await page.getByRole("button", { name: "Search", exact: true }).click();
        else await page.getByRole("textbox", { name: "Search events, places, people…" }).click();
        await expect(page.getByRole("radiogroup", { name: "Filter the map by category" })).toBeVisible();
        await tapPin(page, pins[0]);
        await chosenCard(page).click();
        await expect(peek(page)).toHaveAttribute("data-raised", "");
        expect((await depth(page)).idx).toBe(start.idx + 3);
      };

      await climb();
      // raised, the crown is out of the way: the bar's Close goes home
      await peek(page).locator("[data-mv2='pinpeek-close']").click();
      await reset();

      await climb();
      await page.locator("[data-mv2='pinpeek-bar']").getByRole("button", { name: "Back", exact: true }).click();
      await expect(peek(page)).not.toHaveAttribute("data-raised", "");
      // lowered: the whole card a hairline above the screen foot; foot nav hidden so the carousel owns the bottom (founder, 2026-12-16)
      const crown = size.name === "phone" ? page.locator(".cn-phone-crown-btn") : page.locator(".cn-rail-brand");
      if (size.name === "phone") {
        await expect(page.locator("[data-mv2='explore-dock']")).toBeHidden();
        await expect.poll(async () => {
          const card = (await chosenCard(page).boundingBox())!;
          const hours = page.locator("[data-mv2='pinpeek-hours']");
          const foot = (await hours.count()) ? (await hours.boundingBox())! : card;
          const vh = page.viewportSize()!.height;
          // carousel owns the foot: its last content ends --pp-foot (13px: the hairline + 6 + 5, founder 2026-12-23) above
          // the screen bottom, never clipped
          const gap = vh - (foot.y + foot.height);
          return card.y >= 0 && gap >= 11 && gap <= 15;
        }, { timeout: 5_000 }).toBe(true);
      }
      await crown.click();
      await reset();
      // the phone's crown is home and reset (founder, 2026-11-25): it also takes the camera back to the person's place,
      // which in this fixture is the country overview, so come back to the fixture town for the pins
      if (size.name === "phone") await centreOnE2eTown(page);

      // a tap on bare map, from the carousel (re-measure pins: the climb may have moved the camera)
      const openPins = await visiblePins(page);
      expect(openPins.length).toBeGreaterThan(0);
      await tapPin(page, openPins[0]);
      await expect(peek(page)).toBeVisible();
      const spot = await bareMap(page);
      expect(spot).not.toBeNull();
      await page.mouse.click(spot!.x, spot!.y);
      await reset();
      // from Explore's pull-up too (a phone: a wide screen keeps it low beside the map)
      if (size.name === "phone") {
        await page.locator("[data-mv2='explore-nav'][data-nav='explore']").click();
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", "up");
        await idle(page);
        const spot1 = (await bareMap(page))!;
        await page.mouse.click(spot1.x, spot1.y);
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", "rest");
        // with nothing open, the next tap on bare map, whenever it comes, opens the pull-up low, so the map can still be seen (founder,
        // 2026-12-23: "2nd untimed map tap opens the explore pull-up"); past a double tap's gap, so it is a new tap
        await page.waitForTimeout(700);
        await page.mouse.click(spot1.x, spot1.y);
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", "low");
        // ...and a tap on bare map folds it again
        await page.waitForTimeout(700);
        const spot3 = (await bareMap(page))!;
        await page.mouse.click(spot3.x, spot3.y);
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", "rest");
        // a double tap is the map's zoom: it opens nothing
        await page.waitForTimeout(700);
        await page.mouse.dblclick(spot3.x, spot3.y);
        await page.waitForTimeout(600);
        await expect(page.locator("[data-mv2='explore-host']")).toHaveAttribute("data-mode", "rest");
      }
      // a pan is not a tap: it leaves the carousel where it is
      // Re-check pins after the long climb (camera may have drifted; soft-centre / dive centre), once the map is still:
      // a pin measured mid-glide is no longer under that point when it is tapped.
      await idle(page);
      const panPins = await visiblePins(page);
      if (panPins.length === 0) {
        // the camera may have drifted off the fixtures: come back to the fixture town, where the pins are
        await centreOnE2eTown(page);
        await idle(page);
      }
      const panPins2 = panPins.length > 0 ? panPins : await visiblePins(page);
      expect(panPins2.length).toBeGreaterThan(0);
      await tapPin(page, panPins2[0]);
      await expect(peek(page)).toBeVisible();
      const spot2 = (await bareMap(page))!;
      await page.mouse.move(spot2.x, spot2.y);
      await page.mouse.down();
      await page.mouse.move(spot2.x + 60, spot2.y + 40, { steps: 8 });
      await page.mouse.up();
      await expect(peek(page)).toBeVisible();
    });
  });
}
