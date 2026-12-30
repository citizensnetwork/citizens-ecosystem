import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, mapSettled, makeSeed, FIXED_NOW, PIN_CHOSEN } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  The ring of an unread Moment on the map, and the buttons of a listing (founder, 2026-12-27). Hermetic, clock frozen.
//  The ring closes with its icon to a dot with a ring, grows with it, and sits on its exact centre at every size.
// ════════════════════════════════════════════════════════════════════
type Seed = Parameters<typeof mockMapNetwork>[1];
type Ids = { id: string }[];
const seed = makeSeed({ contributors: 4, places: 5, events: 4, now: FIXED_NOW, spread: 0.02 }) as unknown as { contributors: Ids; places: Ids; events: Ids };
const about = (rows: Ids, key: string) => rows.map((r) => ({ id: "m-" + r.id, contributor_id: seed.contributors[0].id, [key]: r.id }));

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function start(page: Page) {
  await mockMapNetwork(page, seed as unknown as Seed, async (p) => {
    await p.route("**/api/v1/moments/live**", (r) => r.fulfill({ json: { data: { moments: [...about(seed.places, "about_place_id"), ...about(seed.events, "about_event_id")] } } }));
  });
  await openMap(page, "/", 3);
  await mapSettled(page);
  await expect(page.locator(".mv2-pin[data-moment-unread]")).toHaveCount(seed.places.length + seed.events.length);
}
/** Every pin: how far the ring stands from the middle of what it goes round, how wide both are, and what a dot wears. */
const rings = (page: Page, sel: string) => page.locator(sel).evaluateAll((pins) => pins.map((pin) => {
  const mid = (el: Element) => { const b = el.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2, w: b.width }; };
  const ring = mid(pin.querySelector("[data-mv2='pin-moment-ring'] circle")!);
  const art = mid(pin.querySelector("[data-mv2='icon'], [data-mv2='body'] > svg:not([data-mv2='pin-moment-ring'])")!);
  return { off: Math.max(Math.abs(ring.x - art.x), Math.abs(ring.y - art.y)), ring: ring.w, art: art.w, dot: pin.hasAttribute("data-dot"), seen: getComputedStyle(pin.querySelector("[data-mv2='body']")!).opacity, halo: getComputedStyle(pin, "::after").boxShadow };
}));

test("a Moment's ring closes to a dot with a ring, grows with the icon, and is dead centre at every size", async ({ page }) => {
  await start(page);
  const all = await rings(page, ".mv2-pin[data-moment-unread]");
  const dots = all.filter((r) => r.dot);
  expect(dots.length).toBeGreaterThan(0);
  for (const r of all) expect(r.off).toBeLessThan(0.1);
  for (const r of dots) {
    expect(r.seen).toBe("0");                                   // no big ring is left standing round a small dot
    expect(r.halo.split("rgb").length - 1).toBe(2);             // its edge, and the gold round it
  }
  for (const rows of [seed.events, seed.places]) {
    const id = rows[0].id;
    const before = (await rings(page, `.maplibregl-marker[data-cc-id='${id}'] .mv2-pin`))[0];
    await page.locator(`.maplibregl-marker[data-cc-id='${id}']`).evaluate((e) => (e as HTMLElement).click());
    await expect(page.locator(PIN_CHOSEN)).toBeVisible();
    const chosen = async () => (await rings(page, `.maplibregl-marker[data-cc-id='${id}'] .mv2-pin.is-selected`))[0];
    await expect.poll(async () => (await chosen())?.ring || 0).toBeGreaterThan(before.ring);
    await expect.poll(async () => (await chosen()).off).toBeLessThan(0.1);
    const now = await chosen();
    expect(now.ring / now.art).toBeCloseTo(before.ring / before.art, 1);
  }
});

test("the buttons of a listing are the size and the shape of the full page's, with the icon and the word in the middle", async ({ page }) => {
  await start(page);
  await page.locator(`.maplibregl-marker[data-cc-id='${seed.events[0].id}']`).evaluate((e) => (e as HTMLElement).click());
  await page.locator(PIN_CHOSEN).click();
  await expect(page.locator("[data-mv2='pinpeek'] .ex-tile[data-act='share']")).toBeVisible();
  await expect(page.locator("[data-mv2='pinpeek'] .ex-tile[data-wait]")).toHaveCount(0);   // the owner's choice of buttons has come
  const shape = (sel: string) => page.locator(sel).filter({ visible: true }).evaluateAll((els) => els.map((e) => {
    const b = e.getBoundingClientRect(), c = getComputedStyle(e);
    const parts = Array.from(e.children).map((k) => k.getBoundingClientRect());
    const top = Math.min(...parts.map((p) => p.top)), foot = Math.max(...parts.map((p) => p.bottom));
    return { tall: b.height, corner: c.borderTopLeftRadius, edge: c.borderTopWidth, text: c.fontSize, icon: parts[0].width, across: Math.max(...parts.map((p) => Math.abs(p.left + p.width / 2 - b.left - b.width / 2))), down: Math.abs((top + foot) / 2 - b.top - b.height / 2) };
  }));
  const tiles = await shape("[data-mv2='pinpeek'] .ex-tile[data-act]");
  expect(tiles.length).toBeGreaterThan(2);
  for (const t of tiles) { expect(t.across).toBeLessThanOrEqual(0.6); expect(t.down).toBeLessThanOrEqual(0.6); }
  await page.locator("[data-mv2='pinpeek']").getByRole("button", { name: "Full event" }).click();
  await expect(page.locator("[data-mv2='hero-tile']").first()).toBeVisible();
  const [full] = await shape("[data-mv2='hero-tile']");
  for (const t of tiles) expect([t.tall, t.corner, t.edge, t.text, t.icon]).toEqual([full.tall, full.corner, full.edge, full.text, full.icon]);
});
