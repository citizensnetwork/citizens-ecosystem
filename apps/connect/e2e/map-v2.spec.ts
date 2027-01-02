import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, smallSeed, FIXED_NOW, openListing, refuseEventIcons, PIN_CHOSEN, PIN_LISTING } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  Map v2 (tracker docs/MAP_UX_TRACKER.md): the only map since the old one was deleted (issue #179).
//  Most specs still pass `?map=v2`: nothing reads it any more, it is the same as no query.
//  Hermetic: the same fake network as the other map specs (no real Supabase
//  or MapTiler), clock frozen. This file grows with each Phase 1 item; the
//  describe blocks are named after the item they guard.
// ════════════════════════════════════════════════════════════════════

type Row = Record<string, unknown>;
type Seed = { contributors: Row[]; places: Row[]; events: Row[] };

const seedWith = (mutate: (s: Seed) => void) => {
  const s = smallSeed(FIXED_NOW) as Seed;
  mutate(s);
  return s;
};
type MapHook = { jumpTo: (o: object, d: object) => void; once: (e: string, f: () => void) => void; isMoving: () => boolean; loaded: () => boolean };
const jump = (page: Page, lng: number, lat: number, zoom: number) =>
  page.evaluate(([lo, la, z]) => (window as unknown as { __ccMap: MapHook }).__ccMap.jumpTo({ center: [lo, la], zoom: z }, { originalEvent: {} }), [lng, lat, zoom]);
const idle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((res) => {
        const m = (window as unknown as { __ccMap: MapHook }).__ccMap;
        if (!m.isMoving() && m.loaded()) return res();
        m.once("idle", () => res());
        setTimeout(res, 3000);
      }),
  );

const theme = (page: Page) => page.evaluate(() => document.documentElement.getAttribute("data-theme"));
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("cc_map_v2"));

// Map v2 is the only map (D15, 2026-10-13; the old one was deleted in issue #179). map-v1-retired.spec.ts covers `?map=v1`.
test.describe("P1-01 Map v2 is the map", () => {
  test("a first visit gets Map v2: tokens loaded, light look on a light phone, nothing written to storage", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await mockMapNetwork(page);
    const css = page.waitForResponse((r) => r.url().includes("/assets/map-v2.css") && r.ok());
    await openMap(page, "/", 5);
    await css;

    await expect(page.locator("#cc-map-v2-badge")).toHaveCount(0); // removed at the founder's request (2026-10-12)
    expect(await theme(page)).toBe("light");
    // the token file is really applied: --accent resolves to gold
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim())).toBe("#f2bd22");
    // a visitor who never chose gets no key written for them
    expect(await stored(page)).toBeNull();
  });

  test("?map=v2 is the same as no query and stores nothing", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    expect(await theme(page)).not.toBeNull();
    expect(await stored(page)).toBeNull();
  });
});

test.describe("P1-03 motion tokens and reduced motion", () => {
  test("durations are 120 / 200 / 320 ms, and collapse to 0 under prefers-reduced-motion", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    const read = () =>
      page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return ["--dur-fast", "--dur-base", "--dur-slow"].map((n) => cs.getPropertyValue(n).trim());
      });
    expect(await read()).toEqual(["120ms", "200ms", "320ms"]);

    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await read()).toEqual(["0ms", "0ms", "0ms"]);
  });
});

test.describe("P1-04 the pin", () => {
  test("an Event pin is its category's icon on a shadow, in full colour; chosen, it turns over to the photo", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    (seed.events[0] as { image_url: string }).image_url = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='#7040b5'/></svg>");
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string; category: string };
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"]`);
    const pin = wrap.locator(".mv2-pin");
    const icon = pin.locator("[data-mv2='icon-img']");
    const disc = pin.locator("[data-mv2='disc']");
    const css = (l: typeof disc, p: string) => l.evaluate((e, k) => getComputedStyle(e).getPropertyValue(k), p);

    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    await expect(icon).toHaveAttribute("src", new RegExp(`/assets/event-icons/${ev.category}\\.svg`));
    await expect.poll(() => icon.evaluate((e) => (e as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await expect(disc).toBeHidden();
    // the photo is not fetched before a tap
    await expect(pin.locator("[data-mv2='logo']")).not.toHaveAttribute("src", /./);

    await wrap.focus();
    await page.keyboard.press("Enter");
    await expect(pin).toHaveClass(/is-selected/);
    await expect(pin).toHaveClass(/is-loaded/);
    // the turn is over: the photo faces front, the icon is edge-on
    await expect.poll(() => disc.evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a), { timeout: 8_000 }).toBeCloseTo(1, 2);
    expect(await css(disc, "visibility")).toBe("visible");
    await expect.poll(() => pin.locator("[data-mv2='icon']").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeCloseTo(0, 2);
  });

  test("an Event is still until it is tapped; then it moves at once and every 6 s, and rests when it is let go (founder, 2027-01-01)", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    (seed.events[0] as { image_url: string }).image_url = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='#7040b5'/></svg>");
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"]`);
    await expect(wrap.locator(".mv2-pin")).not.toHaveAttribute("data-dot", /.*/);
    await wrap.evaluate((el) => {
      const w = window as unknown as { __turns: number[] };
      w.__turns = [];
      new MutationObserver(() => { if (el.hasAttribute("data-peek") || el.hasAttribute("data-move")) w.__turns.push(performance.now()); }).observe(el, { attributeFilter: ["data-peek", "data-move"] });
    });
    const turns = () => page.evaluate(() => (window as unknown as { __turns: number[] }).__turns);
    await page.waitForTimeout(6_500); // longer than it used to wait between two
    expect(await turns()).toEqual([]);

    await wrap.focus();
    await page.keyboard.press("Enter");
    await expect.poll(async () => (await turns()).length).toBe(1);
    const disc = wrap.locator("[data-mv2='disc']");
    const shape = () => disc.evaluate((e) => { const m = new DOMMatrix(getComputedStyle(e).transform); return { wide: Math.hypot(m.a, m.b), high: m.f }; });
    await expect.poll(async () => (await shape()).wide, { timeout: 8_000 }).toBeCloseTo(1, 2); // the photo is here
    await expect.poll(async () => (await turns()).length, { timeout: 8_000 }).toBe(2);
    expect((await turns())[1] - (await turns())[0]).toBeGreaterThan(5_900);
    await expect.poll(async () => (await shape()).high).toBeLessThan(-3); // on its second turn it is the photo that hops
    await expect(wrap).not.toHaveAttribute("data-move", /.*/, { timeout: 5_000 });
    for (let k = 0; k < 8; k++) expect((await shape()).wide).toBeCloseTo(1, 1); // and it does not turn over again
  });

  test("an Event with no photo keeps its icon when chosen", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    (seed.events[0] as { image_url: string | null }).image_url = null;
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"]`);
    await wrap.focus();
    await page.keyboard.press("Enter");
    const pin = wrap.locator(".mv2-pin");
    await expect(pin).toHaveClass(/is-selected/);
    await expect(pin.locator("[data-mv2='icon-img']")).toBeVisible();
    await expect(pin.locator("[data-mv2='disc']")).toBeHidden();
  });

  test("an Event pin whose icon cannot load wears the disc: a glyph below zoom 15 and a logo at and above it", async ({ page }) => {
    await refuseEventIcons(page);
    const seed = smallSeed(FIXED_NOW) as Seed;
    const photo = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='#7040b5'/></svg>");
    (seed.events[0] as { image_url: string }).image_url = photo;
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    const pin = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"] .mv2-pin`);

    await jump(page, ev.longitude, ev.latitude, 12);
    await idle(page);
    await expect(pin.locator("[data-mv2='logo']")).not.toHaveAttribute("src", /./); // not even requested below the photo zoom
    expect(await pin.locator("[data-mv2='logo-wrap']").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
    await expect(pin.locator("[data-mv2='glyph']")).toBeVisible();

    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    await expect(pin).toHaveClass(/is-loaded/);
    await expect.poll(() => pin.locator("[data-mv2='logo-wrap']").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
  });

  test("the selected Event pin always shows its logo, even at a low zoom, and grows 1.6x", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    (seed.events[0] as { image_url: string }).image_url = "data:image/svg+xml," + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='64' height='64'><rect width='64' height='64' fill='#7040b5'/></svg>");
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    await jump(page, ev.longitude, ev.latitude, 12);
    await idle(page);
    const wrap = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"]`);
    await wrap.focus();
    await page.keyboard.press("Enter");
    const pin = wrap.locator(".mv2-pin");
    await expect(pin).toHaveClass(/is-selected/);
    await expect(pin).toHaveClass(/is-loaded/);
    await expect.poll(() => pin.locator("[data-mv2='logo-wrap']").evaluate((e) => getComputedStyle(e).opacity)).toBe("1");
    await expect.poll(() => pin.locator("[data-mv2='body']").evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).a)).toBeCloseTo(1.6, 2);
  });

  test("a logo that fails to load leaves the category glyph, never a dead image", async ({ page }) => {
    await refuseEventIcons(page);
    const seed = smallSeed(FIXED_NOW) as Seed;
    (seed.events[0] as { image_url: string }).image_url = "https://xyiajtrvhlxaeplsiajj.supabase.co/storage/v1/object/public/missing-logo.png";
    await page.route("**/missing-logo.png", (route) => route.fulfill({ status: 404, body: "" }));
    await mockMapNetwork(page, seed);
    await openMap(page, "/", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    const pin = page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"] .mv2-pin`);
    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    await expect(pin).toHaveClass(/is-broken/);
    await expect(pin).not.toHaveClass(/is-loaded/);
    await expect(pin.locator("[data-mv2='glyph']")).toBeVisible();
    expect(await pin.locator("[data-mv2='logo-wrap']").evaluate((e) => getComputedStyle(e).opacity)).toBe("0");
  });

  test("every pin is a labelled, focusable control", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    const markers = page.locator(".maplibregl-marker");
    const n = await markers.count();
    for (let i = 0; i < n; i++) {
      const m = markers.nth(i);
      await expect(m).toHaveAttribute("role", "button");
      await expect(m).toHaveAttribute("tabindex", "0");
      await expect(m).toHaveAttribute("aria-label", /\S+, \S+/); // "{name}, {category}"
    }
    const labels = await markers.evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
    expect(labels.some((l) => l && l.startsWith("Fixture Fellowship"))).toBe(false);
    expect(labels.some((l) => l && l.startsWith("Fixture Gathering 1, "))).toBe(true);
    expect(labels.some((l) => l && l.startsWith("Fixture Place 1, "))).toBe(true);
  });

  test("a keyboard user can open a pin with Enter and sees a focus ring on it", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    const first = page.locator(".maplibregl-marker").first();
    await first.focus();
    await page.keyboard.press("Tab"); // move away and back with the keyboard so :focus-visible applies
    await page.keyboard.press("Shift+Tab");
    const outline = await first.evaluate((e) => getComputedStyle(e).outlineStyle + " " + getComputedStyle(e).outlineWidth);
    expect(outline).toBe("solid 2px");
    await page.keyboard.press("Enter");
    // founder, 2026-11-18: Enter opens the pin carousel at that pin's card, where the keyboard follows; Enter there raises
    // the carousel with the card's details (Explore's listing), and Escape steps back one level
    await expect(page.locator(PIN_CHOSEN)).toBeVisible();
    await expect.poll(() => page.evaluate(() => !!document.activeElement?.matches("[data-mv2='pinpeek'] .ex-ncard[aria-pressed='true']"))).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page.locator(PIN_LISTING)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-mv2='pinpeek']")).not.toHaveAttribute("data-raised", "");
  });

  test("the tap target of every pin is at least 44 x 44 CSS px", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    await idle(page);
    // the hit area is a transparent ::before, so measure by hit-testing 21 px either side of each pin's centre
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      document.querySelectorAll<HTMLElement>(".maplibregl-marker").forEach((m) => {
        const pin = m.querySelector<HTMLElement>("[data-mv2='body']");
        if (!pin) return;
        const r = pin.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        for (const [dx, dy] of [[-21, 0], [21, 0], [0, -21], [0, 21]]) {
          const hit = document.elementFromPoint(cx + dx, cy + dy);
          if (!hit || hit.closest(".maplibregl-marker") !== m) out.push(`${m.getAttribute("aria-label")} @${dx},${dy}`);
        }
      });
      return out;
    });
    expect(bad).toEqual([]);
  });

  test("only transform and opacity animate; reduced motion removes the transitions", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    const read = () =>
      page.evaluate(() => {
        const body = getComputedStyle(document.querySelector(".mv2-pin--disc [data-mv2='body']") as Element);
        const marker = getComputedStyle(document.querySelector(".mv2-pin") as Element);
        return { body: [body.transitionProperty, body.transitionDuration], marker: [marker.transitionProperty, marker.transitionDuration] };
      });
    expect(await read()).toEqual({ body: ["transform, opacity", "0.2s, 0.2s"], marker: ["opacity", "0.12s"] });
    await page.emulateMedia({ reducedMotion: "reduce" });
    expect(await read()).toEqual({ body: ["transform, opacity", "0s, 0s"], marker: ["opacity", "0s"] });
  });

  test("two pins on the same spot show a +1 on the one with an upcoming event", async ({ page }) => {
    const seed = seedWith((s) => {
      // put the first Place right under the first Event
      s.places[0].latitude = s.events[0].latitude;
      s.places[0].longitude = s.events[0].longitude;
    });
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    const ev = seed.events[0] as { longitude: number; latitude: number; id: string };
    await jump(page, ev.longitude, ev.latitude, 15.5);
    await idle(page);
    // the badge is worked out 150 ms after the map goes quiet, so poll
    await expect.poll(() => page.locator("[data-mv2='count'][data-on]").evaluateAll((els) => els.map((e) => e.textContent))).toEqual(["+1"]);
    // ...and it is the Event's pin (it has an upcoming event), not the Place's
    await expect(page.locator(`.maplibregl-marker[data-cc-id="${ev.id}"] [data-mv2='count'][data-on]`)).toHaveText("+1");
  });

  test("two names that would collide: only one label shows, and it is the sooner event's", async ({ page }) => {
    const seed = seedWith((s) => {
      // two events on the same spot, a few metres apart: their labels land on top of each other
      s.events[1].latitude = s.events[0].latitude;
      s.events[1].longitude = (s.events[0].longitude as number) + 0.00004;
    });
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    const [e0, e1] = seed.events as { longitude: number; latitude: number; id: string }[];
    await jump(page, e0.longitude, e0.latitude, 16);
    await idle(page);
    await expect
      .poll(() =>
        page.evaluate(
          (ids) => ids.map((id) => !document.querySelector(`.maplibregl-marker[data-cc-id="${id}"] [data-mv2='label']`)?.hasAttribute("data-off")),
          [e0.id, e1.id],
        ),
      )
      .toEqual([true, false]); // events[0] starts first, so it keeps its label
  });

  test("the pin hooks other specs rely on are event and place", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    for (const kind of ["event", "place"]) await expect(page.locator(`[data-cc-pin="${kind}"]`).first()).toBeAttached();
    await expect(page.locator("[data-cc-pin='contributor']")).toHaveCount(0);
  });
});

test.describe("E23 and the 12.3 states", () => {
  test("the locate and zoom buttons are 36 px (founder, 2026-10-30)", async ({ page }) => {
    await mockMapNetwork(page);
    await openMap(page, "/?map=v2", 5);
    const size = () => page.locator(".maplibregl-ctrl-group button").evaluateAll((els) => els.map((e) => [Math.round(e.getBoundingClientRect().width), Math.round(e.getBoundingClientRect().height)]));
    for (const wh of await size()) expect(wh).toEqual([36, 36]);
  });

  test("an action has a hover state and a pressed state on top of its focus ring", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    const p = seed.places[0] as { id: string; longitude: number; latitude: number };
    await jump(page, p.longitude, p.latitude, 15.5);
    await openListing(page, p.id);
    const share = page.locator(`${PIN_LISTING} [data-act='share']`);
    await expect(share).toBeVisible();
    await share.hover();
    await expect(share).toHaveCSS("border-top-color", "rgb(131, 97, 0)"); // --accent-ink on hover
    await page.mouse.down();
    await expect.poll(() => share.evaluate((e) => getComputedStyle(e).transform)).not.toBe("none"); // pressed: scale(0.97)
    await page.mouse.up();
  });
});
