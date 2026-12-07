import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mockMapNetwork, openMap, openPinSheet, smallSeed, FIXED_NOW } from "./support/map-v2";

// Geographic oracle for issue 438. Known city pairs, city scope, a denied location,
// directions that refuse a far pin, and a focused pin that stays on screen.
// keyboard-focus.spec.ts remains the full Tab sweep. This records the retry so a flake is visible.

const PRETORIA = { lat: -25.7479, lng: 28.2293 };
const CENTURION = { lat: -25.8603, lng: 28.1894 };
const DURBAN = { lat: -29.7128, lng: 31.0679 };

type Oracle = {
  toCenturion: number;
  toJoburg: number;
  centurion: string;
  joburg: string;
  online: string;
  trustedDestination: string;
  farBy: string;
  farDestination: string;
};

function denyLocation(page: Page) {
  return page.addInitScript(() => {
    const denied = {
      getCurrentPosition: (_ok: unknown, err?: (e: { code: number }) => void) => err?.({ code: 1 }),
      watchPosition: () => 0,
      clearWatch: () => {},
    };
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: denied });
  });
}

async function oracle(page: Page): Promise<Oracle> {
  return page.evaluate(({ pretoria, centurion, durban }) => {
    const L = (window as unknown as {
      CCLocation: {
        CITIES: { name: string; lat: number; lng: number }[];
        haversineKm: (a: { lat: number; lng: number }, b: { lat: number; lng: number }) => number;
        cityScope: (item: unknown, city: { lat: number; lng: number }) => string;
        directionsFor: (item: unknown) => { url: string; by: string };
      };
    }).CCLocation;
    const joburg = L.CITIES.find((c) => c.name === "Johannesburg")!;
    const destination = (url: string) => decodeURIComponent(new URL(url).searchParams.get("destination") ?? "");
    const trusted = L.directionsFor({ ...centurion, location: "Centurion, Pretoria" });
    const far = L.directionsFor({ ...durban, location: "Woodlands Mall, Olympus, Pretoria" });
    return {
      toCenturion: L.haversineKm(pretoria, centurion),
      toJoburg: L.haversineKm(pretoria, joburg),
      centurion: L.cityScope(centurion, pretoria),
      joburg: L.cityScope(joburg, pretoria),
      online: L.cityScope({ location: "Online fellowship" }, pretoria),
      trustedDestination: destination(trusted.url),
      farBy: far.by,
      farDestination: destination(far.url),
    };
  }, { pretoria: PRETORIA, centurion: CENTURION, durban: DURBAN });
}

test("CC-03 known places, 35 km scope, and directions that refuse a far pin", async ({ page }, info: TestInfo) => {
  await denyLocation(page);
  const seed = smallSeed(FIXED_NOW);
  const placeId = (seed as { places: { id: string }[] }).places[0].id;
  await mockMapNetwork(page, seed);
  await openMap(page);
  await expect(page.locator("[data-screen='discover']")).toBeVisible();

  const found = await oracle(page);
  expect(found.toCenturion).toBeGreaterThan(10);
  expect(found.toCenturion).toBeLessThan(20);
  expect(found.toJoburg).toBeGreaterThan(50);
  expect(found.toJoburg).toBeLessThan(60);
  expect(found.centurion).toBe("in");
  expect(found.joburg).toBe("out");
  expect(found.online).toBe("nopin");
  expect(found.trustedDestination).toBe(`${CENTURION.lat},${CENTURION.lng}`);
  expect(found.farBy).toBe("address");
  expect(found.farDestination).toBe("Woodlands Mall, Olympus, Pretoria");
  expect(found.farDestination).not.toContain(String(DURBAN.lat));

  await openPinSheet(page, placeId);
  const href = await page.getByRole("link", { name: "Directions" }).getAttribute("href");
  expect(href).toMatch(/^https:\/\/www\.google\.com\/maps\/dir\/\?api=1&destination=/);

  let offscreen = 0;
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press("Tab");
    const pinInside = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el?.closest(".maplibregl-marker")) return null;
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const y = r.top + r.height / 2;
      return x >= 0 && y >= 0 && x <= window.innerWidth && y <= window.innerHeight;
    });
    if (pinInside === false) offscreen += 1;
  }
  expect(offscreen, "a focused pin must stay on screen").toBe(0);

  await info.attach("qa-geo.json", {
    body: Buffer.from(JSON.stringify({
      schemaVersion: 1,
      scenarioId: "CC-03",
      outcome: "pass",
      retry: info.retry,
      location: "denied",
      ...found,
      offscreenFocusedPins: offscreen,
    })),
    contentType: "application/json",
  });
});
