import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, FIXED_NOW, mapSettled } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Map-icon behaviour (founder, 2026-12-16):
//   1. a chosen icon comes to the MIDDLE of the screen
//   2. an icon outside a circle (1/6 of the map's shorter side, from the middle) is a dot in its category colour
//   3. Where to…: rotating through the cards only pans (zoom unchanged); the second tap on an icon zooms in and opens the
//      minimized pull-up
//   4. the minimized pull-up tugs twice, rests, and repeats, until the person touches anything
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const panel = (page: Page) => page.locator("[data-mv2='explore']");
const peek = (page: Page) => page.locator("[data-mv2='pinpeek']:not([hidden])");

async function openShop(page: Page) {
  const seed = makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;
  await mockMapNetwork(page, seed);
  await openMap(page, "/", 5);
  await mapSettled(page);
  const nudge = page.locator("[data-mv2='explore-nudge']");
  if (await nudge.count()) await nudge.click();
  await page.getByRole("button", { name: "Shop", exact: true }).click();
  await expect(panel(page)).toHaveAttribute("data-mode", "focus");
  await page.waitForTimeout(600);
}

const zoom = (page: Page) => page.evaluate(() => (window as unknown as { __ccMap: { getZoom(): number } }).__ccMap.getZoom());
/** The camera has stopped: the same centre and zoom three times running, 150 ms apart (an ease starts a frame or two after a tap). */
const settled = async (page: Page) => {
  let last = "", same = 0;
  for (let i = 0; i < 60 && same < 3; i++) {
    const now = await page.evaluate(() => { const m = (window as unknown as { __ccMap: { getCenter(): { lng: number; lat: number }; getZoom(): number; isMoving(): boolean } }).__ccMap; const c = m.getCenter(); return `${m.isMoving()}|${c.lng.toFixed(6)}|${c.lat.toFixed(6)}|${m.getZoom().toFixed(3)}`; });
    same = now === last && now.startsWith("false") ? same + 1 : 0;
    last = now;
    await page.waitForTimeout(150);
  }
};

/** Every drawn pin: its map point's distance from the middle of the map, and whether it is a dot. */
async function pins(page: Page) {
  return page.evaluate(() => {
    const map = document.querySelector(".cc-map") as HTMLElement;
    const box = map.getBoundingClientRect();
    const cx = box.left + box.width / 2, cy = box.top + box.height / 2;
    const r = Number(map.getAttribute("data-cc-focus-r"));
    return {
      r, w: box.width, h: box.height,
      list: [...document.querySelectorAll(".maplibregl-marker[data-cc-id]")].filter((w) => (w as HTMLElement).style.display !== "none").map((w) => {
        const b = w.getBoundingClientRect();
        const pin = w.querySelector(".mv2-pin") as HTMLElement;
        const event = pin.classList.contains("mv2-pin--disc");
        const px = b.left + b.width / 2, py = event ? b.bottom : b.top + b.height / 2;
        return { id: w.getAttribute("data-cc-id")!, dot: pin.hasAttribute("data-dot"), d: Math.hypot(px - cx, py - cy), x: px, y: py, selected: pin.classList.contains("is-selected"), lit: pin.classList.contains("is-lit"), match: pin.hasAttribute("data-match"), dim: pin.hasAttribute("data-dim") };
      }),
    };
  });
}
type PinInfo = Awaited<ReturnType<typeof pins>>["list"][number];
const jumpZoom = async (page: Page, z: number) => {
  await page.evaluate((to) => (window as unknown as { __ccMap: { jumpTo(o: object, d: object): void } }).__ccMap.jumpTo({ zoom: to }, { originalEvent: {} }), z);
  await settled(page);
};
/** Pins ordered by how far each is from its nearest neighbour (loneliest first), so a finger on one cannot land on a neighbour's hit area. */
const lonely = (list: PinInfo[], within: PinInfo[] = list) => {
  const gap = (p: PinInfo) => Math.min(...list.filter((q) => q.id !== p.id).map((q) => Math.hypot(q.x - p.x, q.y - p.y)));
  return within.map((p) => ({ p, g: gap(p) })).filter((e) => e.g > 62).sort((a, b) => b.g - a.g).map((e) => e.p);
};
/** The chosen pin's map point, relative to the middle of the map. */
async function offCentre(page: Page, id: string) {
  const p = (await pins(page)).list.find((q) => q.id === id)!;
  const m = await page.evaluate(() => { const b = document.querySelector(".cc-map")!.getBoundingClientRect(); return { cx: b.left + b.width / 2, cy: b.top + b.height / 2 }; });
  return { dx: p.x - m.cx, dy: p.y - m.cy };
}
const cardIds = (page: Page) => panel(page).locator("[data-row='tile'] [data-mv2='xcard']").evaluateAll((els) => els.map((e) => e.getAttribute("data-explore-id")!));

test.describe("focus circle (phone)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("icons outside the circle are dots in their category colour; inside they stay full; the circle is 1/6 of the shorter side", async ({ page }) => {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    await page.evaluate(() => (window as unknown as { __ccMap: { jumpTo(o: object, d: object): void } }).__ccMap.jumpTo({ zoom: 14 }, { originalEvent: {} }));
    await settled(page);
    const s = await pins(page);
    expect(s.r).toBe(Math.round(Math.min(s.w, s.h) / 6));
    const dots = s.list.filter((p) => p.dot), full = s.list.filter((p) => !p.dot);
    expect(dots.length, "some icons are outside the circle").toBeGreaterThan(2);
    expect(full.length, "some icons are inside it").toBeGreaterThan(0);
    for (const p of dots) expect(p.d, `${p.id} is a dot`).toBeGreaterThan(s.r - 2);
    for (const p of full) expect(p.d, `${p.id} is full`).toBeLessThanOrEqual(s.r + 2);

    // the dot wears the category colour (not the neutral cream/charcoal) and the full icon is hidden; inside it is the reverse
    const look = await page.evaluate((ids) => ids.map((id) => {
      const pin = document.querySelector(`.maplibregl-marker[data-cc-id="${id}"] .mv2-pin`) as HTMLElement;
      const body = pin.querySelector("[data-mv2='body']") as HTMLElement;
      return {
        dotBg: getComputedStyle(pin, "::after").backgroundColor, dotOpacity: getComputedStyle(pin, "::after").opacity,
        bodyOpacity: getComputedStyle(body).opacity, hex: pin.style.getPropertyValue("--pin-hex"),
      };
    }), [dots[0].id, full[0].id]);
    expect(look[0].dotOpacity).toBe("1");
    expect(look[0].bodyOpacity).toBe("0");
    expect(look[0].hex).toMatch(/^#[0-9a-f]{6}$/i);
    expect(look[0].dotBg).not.toBe("rgba(0, 0, 0, 0)");
    expect(look[1].dotOpacity).toBe("0");
    expect(look[1].bodyOpacity).toBe("1");
  });

  test("the circle follows a pan live: an icon that crosses into it turns full, one that leaves turns to a dot", async ({ page }) => {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    await page.evaluate(() => (window as unknown as { __ccMap: { jumpTo(o: object, d: object): void } }).__ccMap.jumpTo({ zoom: 14 }, { originalEvent: {} }));
    await settled(page);
    const before = await pins(page);
    const target = lonely(before.list, before.list.filter((p) => p.dot && p.d < before.r + 200))[0]!;
    expect(target).toBeTruthy();
    // pan so the target's map point lands on the middle
    await page.evaluate((t) => {
      const m = (window as unknown as { __ccMap: { unproject(p: number[]): { lng: number; lat: number }; jumpTo(o: object, d: object): void } }).__ccMap;
      const b = document.querySelector(".cc-map")!.getBoundingClientRect();
      const at = m.unproject([t.x - b.left, t.y - b.top]);
      m.jumpTo({ center: [at.lng, at.lat] }, { originalEvent: {} });
    }, target);
    await settled(page);
    const after = await pins(page);
    const t2 = after.list.find((p) => p.id === target.id)!;
    expect(t2.d).toBeLessThan(8);
    expect(t2.dot, "now at the middle: full").toBe(false);
    for (const p of after.list) expect(p.dot, `${p.id} d=${Math.round(p.d)}`).toBe(p.d > after.r + 2 ? true : p.d < after.r - 2 ? false : p.dot);
  });

  test("a dot is still a hit target and still says what it is", async ({ page }) => {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    await page.evaluate(() => (window as unknown as { __ccMap: { jumpTo(o: object, d: object): void } }).__ccMap.jumpTo({ zoom: 15.5 }, { originalEvent: {} }));
    await settled(page);
    const s = await pins(page);
    const dot = lonely(s.list, s.list.filter((p) => p.dot && p.x > 20 && p.x < 370 && p.y > 120 && p.y < 560))[0];
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${dot.id}"]`);
    await expect(wrap).toHaveAttribute("aria-label", /.+/);
    const hit = await wrap.evaluate((el, pt) => { const t = document.elementFromPoint(pt.x, pt.y); return !!t && el.contains(t); }, { x: dot.x, y: dot.y - 4 });
    expect(hit, "a finger on the dot reaches its marker").toBe(true);
    // choosing it makes it full and brings it to the middle
    await page.mouse.click(dot.x, dot.y - 4);
    await expect(wrap.locator(".mv2-pin")).toHaveClass(/is-selected/);
    await expect(wrap.locator(".mv2-pin")).not.toHaveAttribute("data-dot", "");
    await settled(page);
    const c = await offCentre(page, dot.id);
    expect(Math.hypot(c.dx, c.dy)).toBeLessThan(14);
  });

  test("the chosen icon is always full, even when the map is moved away from it", async ({ page }) => {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    await jumpZoom(page, 15);
    const all = (await pins(page)).list;
    const id = lonely(all, all.filter((p) => p.d < 220 && p.x > 20 && p.x < 370 && p.y > 120 && p.y < 560))[0].id;
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${id}"]`);
    await wrap.click({ force: true });
    await expect(wrap.locator(".mv2-pin")).toHaveClass(/is-selected/);
    await page.evaluate(() => (window as unknown as { __ccMap: { panBy(o: number[], x: object, d: object): void } }).__ccMap.panBy([0, -240], { duration: 0 }, { originalEvent: {} }));
    await settled(page);
    await expect(wrap.locator(".mv2-pin")).not.toHaveAttribute("data-dot", "");
  });
});

test.describe("Where to… (phone)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("rotating through the cards centres each icon and never changes the zoom", async ({ page }) => {
    await openShop(page);
    const z0 = await zoom(page);
    const ids = (await cardIds(page)).slice(0, 4);
    expect(ids.length).toBeGreaterThan(2);
    for (const id of ids) {
      const card = panel(page).locator(`[data-row='tile'] [data-explore-id="${id}"]`).first();
      await card.scrollIntoViewIfNeeded();
      await card.click();
      await expect(card).toHaveAttribute("data-selected", "");
      await settled(page);
      expect(Math.abs((await zoom(page)) - z0), `zoom after choosing ${id}`).toBeLessThan(0.01);
      const c = await offCentre(page, id);
      expect(Math.abs(c.dx), `${id} horizontally centred`).toBeLessThan(14);
      expect(Math.abs(c.dy), `${id} vertically centred`).toBeLessThan(14);
      await expect(peek(page)).toHaveCount(0);
    }
  });

  test("an event chosen from the raised panel's Events filter comes to the middle, not the top edge (2026-12-23)", async ({ page }) => {
    const seed = makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed;
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    const nudge = page.locator("[data-mv2='explore-nudge']");
    await nudge.click();
    await expect(panel(page)).toHaveAttribute("data-mode", "strip");
    await nudge.click();
    await expect(panel(page)).toHaveAttribute("data-mode", "open");
    await panel(page).getByRole("tab", { name: "Events", exact: true }).click();
    const card = panel(page).locator("[data-mv2='xlist'][data-kind='events'] [data-mv2='xlrow']").first();
    await expect(card).toBeVisible();
    const id = (await card.getAttribute("data-explore-id"))!;
    await card.click();
    await expect(panel(page)).not.toHaveAttribute("data-mode", "open");
    await page.waitForTimeout(600);
    await settled(page);
    const p = (await pins(page)).list.find((q) => q.id === id)!;
    // where the shared rule puts a chosen icon once the panel rests: the middle of the screen, or, when the resting panel
    // covers the middle, the middle of what is left between the top bar and the panel (map.tsx centreOffset)
    const want = await page.evaluate(() => {
      const map = document.querySelector(".cc-map")!.getBoundingClientRect();
      const home = document.querySelector("[data-mv2='home']")!;
      const probe = document.createElement("span");
      probe.style.cssText = "position:absolute;visibility:hidden;width:0;height:var(--explore-h, 0px)";
      home.appendChild(probe);
      const cover = probe.offsetHeight;
      home.removeChild(probe);
      const topEl = document.querySelector("[data-mv2='home-top']");
      const top = topEl ? Math.max(0, topEl.getBoundingClientRect().bottom - map.top) : 0;
      const h = map.height;
      const y = h / 2 + 56 <= h - cover ? h / 2 : (top + h - cover) / 2;
      return { x: map.left + map.width / 2, y: map.top + y, cover };
    });
    expect(want.cover, "the resting panel's cover is known").toBeGreaterThan(0);
    expect(Math.abs(p.x - want.x), "horizontally centred").toBeLessThan(14);
    // never up at the top edge: where the rule says, within the icon's own size
    expect(Math.abs(p.y - want.y), "at the shared height").toBeLessThan(40);
  });

  test("a pin tapped in Where to… is chosen and centred without a zoom; its second tap zooms in and opens the minimized pull-up", async ({ page }) => {
    await openShop(page);
    await jumpZoom(page, 15);
    const z0 = await zoom(page);
    const all = (await pins(page)).list;
    const id = lonely(all, all.filter((p) => p.match && p.x > 20 && p.x < 370 && p.y > 150 && p.y < 520))[0].id;
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${id}"]`);
    await wrap.click({ force: true });
    await expect(wrap.locator(".mv2-pin")).toHaveClass(/is-selected/);
    await settled(page);
    expect(Math.abs((await zoom(page)) - z0)).toBeLessThan(0.01);
    await expect(peek(page)).toHaveCount(0);
    const c = await offCentre(page, id);
    expect(Math.hypot(c.dx, c.dy)).toBeLessThan(14);

    await wrap.click({ force: true });
    await expect(peek(page)).toBeVisible();
    await expect(peek(page)).not.toHaveAttribute("data-raised", "");
    await settled(page);
    expect(await zoom(page)).toBeGreaterThanOrEqual(13.99);
    await expect(peek(page).locator("[data-mv2='xcard'][data-selected]")).toHaveAttribute("data-explore-id", id);
    const c2 = await offCentre(page, id);
    expect(Math.hypot(c2.dx, c2.dy), "still in the middle after the zoom").toBeLessThan(40);
  });

  test("a card's second tap does the same: zoom in, minimized pull-up with that icon's details", async ({ page }) => {
    await openShop(page);
    const z0 = await zoom(page);
    const id = (await cardIds(page))[1];
    const card = panel(page).locator(`[data-row='tile'] [data-explore-id="${id}"]`).first();
    await card.click();
    await settled(page);
    expect(Math.abs((await zoom(page)) - z0)).toBeLessThan(0.01);
    await card.click();
    await expect(peek(page)).toBeVisible();
    await expect(peek(page)).not.toHaveAttribute("data-raised", "");
    await settled(page);
    expect(await zoom(page)).toBeGreaterThanOrEqual(13.99);
    await expect(peek(page).locator("[data-mv2='xcard'][data-selected]")).toHaveAttribute("data-explore-id", id);
  });

  test("outside Where to… (a pin on the plain map) a first tap still opens the lowered carousel as before", async ({ page }) => {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    await openMap(page, "/", 5);
    await mapSettled(page);
    await jumpZoom(page, 15);
    const all = (await pins(page)).list;
    const id = lonely(all, all.filter((p) => p.x > 20 && p.x < 370 && p.y > 150 && p.y < 520))[0].id;
    await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).click({ force: true });
    await expect(peek(page)).toBeVisible();
    await expect(peek(page)).not.toHaveAttribute("data-raised", "");
    await settled(page);
    const c = await offCentre(page, id);
    expect(Math.hypot(c.dx, c.dy), "the icon is in the middle of the screen").toBeLessThan(40);
  });
});

test.describe("pull-up hint (phone)", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  async function openLowered(page: Page) {
    await mockMapNetwork(page, makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 }) as unknown as Seed);
    // the hint is on for this spec (the shared mock turns it off)
    await page.addInitScript(() => localStorage.removeItem("cc_pp_hint"));
    await openMap(page, "/", 5);
    await mapSettled(page);
    await jumpZoom(page, 15);
    const all = (await pins(page)).list;
    const id = lonely(all, all.filter((p) => p.x > 20 && p.x < 370 && p.y > 150 && p.y < 520))[0].id;
    await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).click({ force: true });
    await expect(peek(page)).toBeVisible();
  }
  const lift = (page: Page) => peek(page).evaluate((el) => getComputedStyle(el).translate);

  test("the lowered carousel tugs up twice, rests, then tugs again; any touch stops it for good", async ({ page }) => {
    await openLowered(page);
    await expect(peek(page)).toHaveAttribute("data-hint", "");
    // sample the panel's lift for one full cycle (delay 1.2 s, then two tugs, then a rest)
    const samples: number[] = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 6500) {
      const v = await lift(page);
      samples.push(v === "none" ? 0 : Math.abs(parseFloat(v.split(" ")[1] ?? "0")));
      await page.waitForTimeout(40);
    }
    const peaks = samples.reduce((n, v, i) => (v > 4 && (i === 0 || samples[i - 1] <= 4) ? n + 1 : n), 0);
    expect(peaks, "at least two tugs, then a rest, then the next cycle's tugs").toBeGreaterThanOrEqual(3);
    expect(Math.max(...samples)).toBeGreaterThan(6);
    expect(Math.max(...samples)).toBeLessThanOrEqual(12.5);
    expect(samples.slice(-1)[0]).toBeLessThan(12.5);

    await page.keyboard.press("Shift");
    await expect(peek(page)).not.toHaveAttribute("data-hint", "");
    await page.waitForTimeout(300);
    const v = await lift(page);
    expect(v === "none" || parseFloat(v.split(" ")[1] ?? "0") === 0).toBe(true);
  });

  test("raising the pull-up means the hint is learned: it does not come back", async ({ page }) => {
    await openLowered(page);
    await expect(peek(page)).toHaveAttribute("data-hint", "");
    await peek(page).locator("[data-mv2='xcard'][data-selected]").first().click();
    await expect(peek(page)).toHaveAttribute("data-raised", "");
    await expect(peek(page)).not.toHaveAttribute("data-hint", "");
    expect(await page.evaluate(() => Number(localStorage.getItem("cc_pp_hint")))).toBeGreaterThan(4);
  });

  test("reduced motion: no tugging at all", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openLowered(page);
    await expect(peek(page)).not.toHaveAttribute("data-hint", "");
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("dots outside the circle, a centred chosen icon, Where to… without zoom, second tap zooms and minimizes", async ({ page }) => {
    await openShop(page);
    const s = await pins(page);
    expect(s.r).toBe(Math.round(Math.min(s.w, s.h) / 6));
    for (const p of s.list) expect(p.dot, `${p.id} d=${Math.round(p.d)}`).toBe(p.d > s.r + 2 ? true : p.d < s.r - 2 ? false : p.dot);
    const z0 = await zoom(page);
    const id = (await cardIds(page))[1];
    const card = panel(page).locator(`[data-row='tile'] [data-explore-id="${id}"]`).first();
    await card.click();
    await settled(page);
    expect(Math.abs((await zoom(page)) - z0)).toBeLessThan(0.01);
    const c = await offCentre(page, id);
    expect(Math.hypot(c.dx, c.dy)).toBeLessThan(16);
    await card.click();
    await expect(peek(page)).toBeVisible();
    await expect(peek(page)).not.toHaveAttribute("data-raised", "");
    await settled(page);
    expect(await zoom(page)).toBeGreaterThanOrEqual(13.99);
  });
});
