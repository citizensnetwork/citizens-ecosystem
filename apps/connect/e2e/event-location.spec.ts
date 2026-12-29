import { test, expect, type Page, type Route } from "@playwright/test";
import { onward, sentence } from "./support/wizard";
import { mockMapNetwork, openMap, openPinSheet, smallSeed, FIXED_NOW, type MapSeed } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Event location truth (QA 2026-11-25, CCQA-0009; src/frontend/app/location-lib.tsx).
//  A published event named a Pretoria venue but its pin was the geocoder's first hit near Durban, and its Directions
//  sent people 522 km away. Two promises are checked in the running app:
//    1. Directions never send anyone to a pin that is far from the city the listing's own address names.
//    2. The event form never saves a far geocoder hit unasked: it shows the guess and waits for the owner's yes.
//  Hermetic: the geocoder is answered locally; the coordinates are public geography, the names neutral.
// ════════════════════════════════════════════════════════════════════

const FAR = { lng: 31.0679, lat: -29.7128 }; // near Durban
const ADDRESS = "Woodlands Mall, Olympus, Pretoria";

type Hooks = { setRole: (r: string) => void; openCreate: (kind: string) => void };
type MapHook = { jumpTo: (o: object, d: object) => void };

/** Answer every forward geocode with one confident hit near Durban, whatever was typed. */
async function farGeocoder(page: Page) {
  const asked: string[] = [];
  await page.route("**/api.maptiler.com/geocoding/**", (route: Route) => {
    asked.push(route.request().url());
    return route.fulfill({
      json: { type: "FeatureCollection", features: [{ center: [FAR.lng, FAR.lat], relevance: 1, place_name: "Woodlands, Durban" }] },
    });
  });
  return asked;
}

test.describe("event location truth", () => {
  test("Directions send the address text, not a pin 500 km from the city the address names", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as MapSeed;
    const ev = seed.events[0] as Record<string, unknown> & { id: string };
    Object.assign(ev, { location: ADDRESS, longitude: FAR.lng, latitude: FAR.lat });
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 1);
    await page.evaluate(([lo, la]) => (window as unknown as { __ccMap: MapHook }).__ccMap.jumpTo({ center: [lo, la], zoom: 15.5 }, { originalEvent: {} }), [FAR.lng, FAR.lat]);
    await openPinSheet(page, ev.id);

    const dir = page.locator("[data-mv2='sheet']").getByRole("link", { name: "Directions" });
    await expect(dir).toHaveAttribute("href", "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(ADDRESS));
  });

  test("the event form shows a far guess and will not publish until the owner says it is the right spot", async ({ page }) => {
    await mockMapNetwork(page);
    const asked = await farGeocoder(page);
    await openMap(page, "/?map=v2", 1);
    await page.evaluate(() => {
      const cc = (window as unknown as { __cc: Hooks }).__cc;
      cc.setRole("contributor");
      cc.openCreate("event");
    });

    await sentence(page).fill("Evening of worship 5 February 2027 6pm");
    await onward(page, "where");
    await page.getByPlaceholder("Where is it held?").fill("Woodlands Mall");
    await page.getByPlaceholder("Street, suburb, city").fill("Olympus, Pretoria");

    const box = page.locator("[data-cc='pin-confirm']");
    await expect(box).toBeVisible({ timeout: 5000 });
    await expect(box).toContainText("Is this the right spot?");
    await expect(box).toContainText(/The pin is 5\d\d km from Pretoria, which the address names\./);
    expect(asked.some((u) => new URL(u).searchParams.get("limit") === "5")).toBe(true);
    // It cannot reach the map while the pin is in doubt, and the last question leads back to it.
    await onward(page, "ready");
    const go = page.getByRole("button", { name: "Put it on the map now" });
    await expect(go).toBeDisabled();
    await page.getByRole("button", { name: "Check the pin on the map first." }).click();
    await box.getByRole("button", { name: "This is the right spot" }).click();
    await expect(box).toHaveCount(0);
    await onward(page, "find");
    if (await page.locator("[data-kind='worship-prayer']").count()) await page.locator("[data-kind='worship-prayer']").click();
    await onward(page, "ready");
    await expect(go).toBeEnabled();
  });

  test("editing an event whose saved pin is far starts with the question, and new words that find nothing drop the guess", async ({ page }) => {
    await mockMapNetwork(page);
    await page.route("**/api.maptiler.com/geocoding/**", (route: Route) => route.fulfill({ json: { type: "FeatureCollection", features: [] } }));
    await openMap(page, "/?map=v2", 1);
    await page.evaluate(([lng, lat, loc]) => {
      const cc = (window as unknown as { __cc: Hooks & { openCreate: (k: string, e?: object) => void } }).__cc;
      cc.setRole("contributor");
      cc.openCreate("event", { id: "e2e-far-event", title: "Evening of worship", category: "worship-prayer", location: loc, lat, lng });
    }, [FAR.lng, FAR.lat, ADDRESS] as const);

    await page.locator("[data-studio='event'] [data-part='where']").click();
    const box = page.locator("[data-cc='pin-confirm']");
    await expect(box).toBeVisible();
    await expect(box).toContainText(/The pin is 5\d\d km from Pretoria, which the address names\./);

    await expect(page.getByRole("button", { name: "Done" })).toBeDisabled();

    // The owner corrects the words; the geocoder finds nothing for them, so the doubtful old pin is not kept.
    await page.getByPlaceholder("Where is it held?").fill("Community hall, Olympus, Pretoria");
    await expect(box).toHaveCount(0, { timeout: 5000 });
    const hint = page.getByText("Drag the map to drop your pin");
    await expect(hint).toBeVisible();

    // Only a move the person makes places a pin, and a pin placed by hand needs no question.
    const area = await hint.locator("..").boundingBox();
    if (!area) throw new Error("the picker has no box");
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 40, y + 20, { steps: 8 });
    await page.mouse.up();
    await expect(hint).toHaveCount(0);
    await expect(box).toHaveCount(0);
  });

  test("moving a place's pin writes the address of the new spot, and zooming changes nothing (founder, 2026-12-26)", async ({ page }) => {
    await mockMapNetwork(page);
    const read: string[] = [];
    await page.route("**/api.maptiler.com/geocoding/**", (route: Route) => {
      const spot = decodeURIComponent(new URL(route.request().url()).pathname);
      if (/\/-?[\d.]+,-?[\d.]+\.json$/.test(spot)) read.push(spot);
      return route.fulfill({ json: { type: "FeatureCollection", features: [{ center: [28.231, -25.751], relevance: 1, place_name: "9 Long Road, Hatfield, Pretoria" }] } });
    });
    await openMap(page, "/?map=v2", 1);
    await page.evaluate(() => {
      const cc = (window as unknown as { __cc: Hooks & { openCreate: (k: string, e?: object) => void } }).__cc;
      cc.setRole("contributor");
    });
    // whoever asks for that part of a place lands on its line of the Details list
    await page.evaluate(() => { const cc = (window as unknown as { __cc: { openCreate: (k: string, e: object, p: object) => void } }).__cc; cc.openCreate("place", { id: "e2e-place", name: "The old roastery", category: "coffee", address: "12 Park Street, Hatfield, Pretoria", lat: -25.75, lng: 28.23 }, { part: "where" }); });
    const line = page.locator("[data-mv2='dt'] [data-line='where']");
    const address = page.getByPlaceholder("Street, suburb, city");
    await expect(address).toHaveValue("12 Park Street, Hatfield, Pretoria");

    const map = line.locator(".maplibregl-map");
    await map.getByRole("button", { name: "Zoom in" }).click();
    await page.waitForTimeout(800);      // the zoom has ended, and nothing was asked
    expect(read).toHaveLength(0);
    await expect(address).toHaveValue("12 Park Street, Hatfield, Pretoria");

    const area = await map.boundingBox();
    if (!area) throw new Error("the picker has no box");
    const x = area.x + area.width / 2;
    const y = area.y + area.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 30, { steps: 8 });
    await page.mouse.up();
    await expect(address).toHaveValue("9 Long Road, Hatfield, Pretoria");
    await address.fill("Unit 4, 9 Long Road, Hatfield, Pretoria");
    await expect(page.locator("[data-mv2='dt'] [data-mv2='studio-stage']")).toContainText("Unit 4, 9 Long Road");
  });
});
