import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { mockMapNetwork, mockContributorDetail, openMap, openListing, mapSettled, openPinSheet, smallSeed, FIXED_NOW, PIN_LISTING, PIN_NAME, type MapSeed } from "./support/map-v2";
import { touchSession, swipe, type Pt } from "./support/touch";
import { scanTheme } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  A listing opened from the map (founder, 2026-12-27): Explore's own listing, in the panel of its pin. It rests with a third of the map
//  in view above it and opens to the full height; under it stand the founder's lists. A listing opened from another one opens in the
//  same panel, with an arrow back. The clean map (/?view=map) keeps the half sheet with tabs.
//  Hermetic, clock frozen, real touch through CDP.
// ════════════════════════════════════════════════════════════════════

type C = { id: string; contributor_slug: string; physical_longitude: number; physical_latitude: number; full_name: string; cover_photo_urls: unknown };
type L = { id: string; longitude: number; latitude: number; name?: string; title?: string; image_url?: string | null; created_by: string };
type Seed = MapSeed & { contributors: C[]; places: L[]; events: L[] };
type Post = { id: string; contributor_id: string; title: string; body: string; image_url: string | null; post_date: string; created_at: string };

const peek = (page: Page) => page.locator("[data-mv2='pinpeek']");
const sheet = (page: Page) => page.locator(PIN_LISTING);
const half = (page: Page) => page.locator("[data-mv2='sheet']");
const name = (page: Page) => page.locator(PIN_NAME);
const act = (page: Page, key: string) => sheet(page).locator(`[data-act='${key}']`);
const below = (page: Page) => sheet(page).locator(".ex-below > [data-card]").evaluateAll((els) => els.map((e) => e.getAttribute("data-card")));
const body = (page: Page) => page.locator("[data-mv2='pinpeek-body']");
const rowKinds = (page: Page) => sheet(page).locator("[data-row-kind]").evaluateAll((els) => els.map((e) => e.getAttribute("data-row-kind")));
const explore = (page: Page) => page.locator("[data-mv2='explore']");
const tabNames = (page: Page) => half(page).getByRole("tab").allInnerTexts();

type MapHook = { jumpTo: (o: object, d: object) => void };
const jump = (page: Page, lng: number, lat: number) =>
  page.evaluate(([lo, la]) => (window as unknown as { __ccMap: MapHook }).__ccMap.jumpTo({ center: [lo, la], zoom: 15.5 }, { originalEvent: {} }), [lng, lat]);

/** The app reads news_posts with the anon client: a stand-in client answers that table and nothing else. */
async function installNews(page: Page, posts: Post[]) {
  await page.addInitScript((rows) => {
    const chain = (table: string): unknown =>
      new Proxy(function () {}, {
        get: (_t, p) => (p === "then" ? (res: (v: unknown) => void) => res({ data: table === "news_posts" ? rows : [], error: null }) : () => chain(table)),
        apply: () => chain(table),
      });
    (window as unknown as { CC_SUPABASE: unknown }).CC_SUPABASE = {
      from: chain,
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel() {},
    };
  }, posts);
}
const postsFor = (contributorId: string, n: number): Post[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `p${contributorId.slice(-2)}${i}`,
    contributor_id: contributorId,
    title: `Update ${i + 1}`,
    body: "A short note for the fixture.",
    image_url: null,
    post_date: "2026-10-09",
    created_at: new Date(FIXED_NOW - (i + 1) * 3_600_000).toISOString(),
  }));

/**
 * Contributor 0 runs places[0] and events[0], has 6 posts and gallery photos; Contributor 2 has posts only. The first place has a
 * photo of its own. Every photo's address is same-origin, so the app's CSP lets it draw.
 */
async function setUp(page: Page, baseURL: string, o: { gallery?: number } = {}) {
  const seed = smallSeed(FIXED_NOW) as Seed;
  seed.contributors[0].cover_photo_urls = [{ url: `${baseURL}/fixture-img/200.svg`, caption: "" }];
  Object.assign(seed.places[0], { image_url: `${baseURL}/fixture-img/201.svg`, gallery_urls: [202, 203].map((n) => `${baseURL}/fixture-img/${n}.svg`) });
  Object.assign(seed.events[0], { bring_items: ["A Bible", "Water to share", "A folding chair", "A hat"] });
  await installNews(page, [...postsFor(seed.contributors[0].id, 6), ...postsFor(seed.contributors[2].id, 2)]);
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { gallery: o.gallery ?? 6 });
  await openMap(page, "/?map=v2", 5);
  return seed;
}

/** The panel's top edge once it has stopped moving. */
async function stillTop(page: Page) {
  let last = NaN;
  let same = 0;
  await expect.poll(async () => {
    const now = await peek(page).evaluate((e) => Math.round(e.getBoundingClientRect().top));
    same = now === last ? same + 1 : 0;
    last = now;
    return same;
  }, { timeout: 8_000, intervals: [80] }).toBeGreaterThanOrEqual(3);
  return last;
}
async function openPull(page: Page, l: { id: string; longitude?: number; latitude?: number; physical_longitude?: number; physical_latitude?: number }, how: "click" | "tap" = "click") {
  await jump(page, (l.longitude ?? l.physical_longitude)!, (l.latitude ?? l.physical_latitude)!);
  await openListing(page, l.id, how);
  await expect(sheet(page)).toHaveAttribute("data-listing", new RegExp(`:${l.id}$`));
  return stillTop(page);
}
const centreOf = async (page: Page, sel: string): Promise<Pt> => {
  const b = (await page.locator(sel).first().boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};

test.describe("the listing pull-up (375 x 812, touch)", () => {
  test.use({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });

  test("a place rests with a third of the map above it: its photo, name, what it is, its buttons and who runs it", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const p = seed.places[0];
    const top = await openPull(page, p);
    expect(top).toBeGreaterThan(812 * 0.3);
    expect(top).toBeLessThan(812 * 0.4);
    await expect(name(page)).toHaveText(p.name!);
    await expect(name(page)).toBeFocused();
    await expect(sheet(page).locator("[data-line='host']")).toContainText(seed.contributors[0].full_name);
    await expect(peek(page).locator(".ex-hero-pic img")).toHaveAttribute("src", /fixture-img\/201\.svg$/);
    // the name and the buttons are in view without a pull
    const row = (await sheet(page).locator(".ex-acts").boundingBox())!;
    expect(row.y + row.height).toBeLessThan(812);
  });

  test("it is the very listing Explore opens: the same name, buttons, facts and rows, in the same order", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const p = seed.places[0];
    const read = (root: string) => page.locator(root).evaluate((e) => ({
      name: e.querySelector("h2")!.textContent,
      acts: [...e.querySelectorAll("[data-act]")].map((x) => x.getAttribute("data-act")).filter((x) => x !== "map" && x !== "directions").sort(),
      lines: [...e.querySelectorAll(".ex-lines [data-line]")].filter((x) => !x.closest(".ex-below")).map((x) => x.getAttribute("data-line")),
      rows: [...e.querySelectorAll("[data-row-kind]")].map((x) => x.getAttribute("data-row-kind")),
      type: getComputedStyle(e.querySelector("h2")!).font,
    }));
    await openPull(page, p);
    await expect.poll(() => rowKinds(page)).toContain("gallery");
    const onMap = await read("[data-mv2='pinpeek']");
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
    await page.getByRole("searchbox", { name: "Search everything in Connect" }).fill(p.name!);
    await page.locator("[data-screen='explore']").getByRole("button", { name: new RegExp(p.name!) }).first().click();
    await expect(page.locator("[data-sheet] [data-row-kind='gallery']")).toBeVisible();
    expect(await read("[data-sheet]")).toEqual(onMap);
  });

  test("each button is at least 44 px and stands on one line; a dialog closes on Escape and on Back, and gives focus back", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    Object.assign(seed.places[0], { website: "https://olive.test", phone: "+27 12 555 0100" });
    await page.reload();
    await mapSettled(page);
    await openPull(page, seed.places[0]);
    await expect(act(page, "contact")).toBeAttached();
    const boxes = await sheet(page).locator(".ex-acts > *").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: Math.round(r.top), w: r.width, h: r.height }; }));
    expect(boxes.length).toBeGreaterThanOrEqual(4);
    expect(new Set(boxes.map((b) => b.top)).size).toBe(1);
    for (const b of boxes) { expect(b.h).toBeGreaterThanOrEqual(44); expect(b.w).toBeGreaterThanOrEqual(44); }
    // more than four: the row goes on sideways and the page does not
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
    const dialog = page.locator("[data-mv2='la-dialog']");
    await act(page, "contact").tap();
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();          // Escape closed the dialog, not the listing under it
    await expect(act(page, "contact")).toBeFocused();
    await act(page, "contact").tap();
    await expect(dialog).toBeVisible();
    await page.goBack();                              // and so does Back
    await expect(dialog).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
  });

  test("under a listing there is always more to go down to, and it all opens in the same panel", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    await openPull(page, seed.places[0]);
    const lists = await below(page);
    const order = ["like", "next", "needs", "biz", "fresh", "news", "online", "lets", "watch"];
    expect(lists.length).toBeGreaterThan(1);
    expect(lists).toEqual(order.filter((o) => lists.includes(o)));
    const like = sheet(page).locator("[data-card='like'] .ex-ncard").first();
    const next = (await like.getAttribute("data-near"))!;
    expect(next).not.toBe(`place:${seed.places[0].id}`);
    await like.scrollIntoViewIfNeeded();
    await like.tap();
    await expect(sheet(page)).toHaveAttribute("data-listing", next);
    await expect(name(page)).toBeFocused();
    expect(await body(page).evaluate((e) => e.scrollTop)).toBe(0);
    await page.locator("[data-mv2='pinpeek-back']").tap();
    await expect(sheet(page)).toHaveAttribute("data-listing", `place:${seed.places[0].id}`);
    const all = sheet(page).getByRole("button", { name: "All of Explore" });
    await all.scrollIntoViewIfNeeded();
    await all.tap();
    await expect(page).toHaveURL(/\/explore$/);
  });

  test("real touch: up opens it, down rests it, down again goes back to the cards; a sideways swipe on a row is the row's", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!, { gallery: 8 });
    const c = seed.contributors[0];
    const rest = await openPull(page, c, "tap");
    const cdp = await touchSession(page);
    await swipe(cdp, await centreOf(page, PIN_NAME), -180, { steps: 12, ms: 300 });
    const open = await stillTop(page);
    expect(open).toBeLessThan(812 * 0.2);
    expect(await body(page).evaluate((e) => e.scrollTop)).toBe(0);   // the swipe moved the panel, not the words in it
    // open, the same swipe reads on
    await swipe(cdp, { x: 180, y: 620 }, -300, { steps: 12, ms: 300 });
    await expect.poll(() => body(page).evaluate((e) => e.scrollTop)).toBeGreaterThan(100);
    expect(await stillTop(page)).toBe(open);
    await body(page).evaluate((e) => { e.scrollTop = 0; });
    // a row keeps its own sideways swipe
    const row = sheet(page).locator("[data-row-kind='gallery'] [data-layout='row']");
    await expect(row.locator("[data-mv2='shot']").first()).toBeVisible();
    await row.scrollIntoViewIfNeeded();
    const on = await centreOf(page, "[data-row-kind='gallery'] [data-mv2='shot']");
    await swipe(cdp, { x: 280, y: on.y }, 0, { dx: -220, steps: 10, ms: 200 });
    await expect.poll(() => row.evaluate((e) => e.scrollLeft)).toBeGreaterThan(50);
    await expect(page.locator("[data-mv2='viewer']")).toHaveCount(0);
    await body(page).evaluate((e) => { e.scrollTop = 0; });
    await swipe(cdp, { x: 180, y: open + 160 }, 150, { steps: 12, ms: 500 });
    expect(await stillTop(page)).toBe(rest);
    // this Contributor was opened from their place's "by" line, so the first step down is that place again
    await swipe(cdp, { x: 180, y: rest + 120 }, 200, { steps: 12, ms: 400 });
    await expect(sheet(page)).toHaveAttribute("data-listing", `place:${seed.places[0].id}`);
    const back = await stillTop(page);
    await swipe(cdp, { x: 180, y: back + 120 }, 200, { steps: 12, ms: 400 });
    await expect(sheet(page)).toHaveCount(0);
    await expect(peek(page)).toBeVisible();
  });

  test("a Contributor opens in the same pull-up from a place, and Back returns to that place, then to the cards", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const p = seed.places[0];
    const c = seed.contributors[0];
    await jump(page, p.longitude, p.latitude);
    const before = await page.evaluate(() => history.length);
    await openListing(page, p.id);
    await expect(name(page)).toHaveText(p.name!);
    expect(await page.evaluate(() => history.length)).toBe(before + 2);
    await expect(page.locator("[data-mv2='pinpeek-back']")).toHaveCount(0);
    await sheet(page).locator("[data-line='host']").click();
    await expect(name(page)).toHaveText(c.full_name);
    await expect(name(page)).toBeFocused();
    await expect(sheet(page)).toHaveCount(1);
    await expect(peek(page).getByRole("button", { name: "Back", exact: true })).toBeVisible();
    await expect.poll(() => rowKinds(page)).toEqual(["gallery", "events", "posts"]);
    await page.goBack();
    await expect(name(page)).toHaveText(p.name!);
    await page.goBack();
    await expect(sheet(page)).toHaveCount(0);
    await expect(peek(page)).toBeVisible();
    await page.goBack();
    await expect(peek(page)).toHaveCount(0);
    expect(new URL(page.url()).pathname).toBe("/");
  });

  test("only what a listing has is drawn: a Contributor with posts alone shows posts alone", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!, { gallery: 0 });
    await openPull(page, seed.contributors[2]);
    await expect.poll(() => rowKinds(page)).toEqual(["posts"]);
  });

  test("a photo opens over the whole screen, and closing it comes back to the pull-up", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    await openPull(page, seed.places[0]);
    await page.locator("[data-mv2='pinpeek-bar'] [data-mv2='handle']").click();
    const shot = sheet(page).locator("[data-mv2='shot']").first();
    await shot.scrollIntoViewIfNeeded();
    await shot.tap();
    await expect(page.locator("[data-mv2='viewer']")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-mv2='viewer']")).toHaveCount(0);
    await expect(sheet(page)).toBeVisible();
    await expect(shot).toBeFocused();
  });

  test("X closes the listing and its cards at once: nothing stays chosen and no history entry is left behind", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const at = () => page.evaluate(() => (history.state as { idx?: number } | null)?.idx ?? 0);
    const before = await at();
    await openPull(page, seed.places[0], "tap");
    await page.locator("[data-mv2='pinpeek-close']").tap();
    await expect(peek(page)).toHaveCount(0);
    await expect(explore(page)).toHaveCount(1);
    await expect(page.locator(".mv2-pin.is-selected")).toHaveCount(0);
    await expect.poll(at).toBe(before);
  });

  test("keyboard: the owner line and the handle work with Enter, and Escape steps back one at a time", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const c = seed.contributors[0];
    await openPull(page, seed.places[0]);
    await page.locator("[data-mv2='pinpeek-bar'] [data-mv2='handle']").focus();
    await page.keyboard.press("Enter");
    expect(await stillTop(page)).toBeLessThan(812 * 0.2);
    await sheet(page).locator("[data-line='host']").focus();
    await page.keyboard.press("Enter");
    await expect(name(page)).toHaveText(c.full_name);
    await page.keyboard.press("Escape");
    await expect(name(page)).toHaveText(seed.places[0].name!);
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(peek(page)).toHaveCount(0);
  });

  test("reduced motion: the panel arrives and changes height at once", async ({ page, baseURL }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const seed = await setUp(page, baseURL!);
    await openPull(page, seed.places[0]);
    expect(await peek(page).evaluate((e) => getComputedStyle(e).transitionDuration)).toBe("0s");
  });
});

test.describe("the clean map keeps the half sheet", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("there a pin still opens the sheet at half, with the avatar header and the handle", async ({ page, baseURL }) => {
    const seed = await setUp(page, baseURL!);
    const c = seed.contributors[0];
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("home", { view: "map" }));
    await expect(explore(page)).toHaveCount(0);
    // a Contributor has no pin: its place's pin opens the half sheet, and the place's owner line opens theirs, still at half
    await openPinSheet(page, c.id);
    await expect(half(page)).toHaveAttribute("data-snap", "half");
    await expect(half(page).locator("[data-mv2='handle']")).toBeVisible();
    await expect(peek(page)).toHaveCount(0);
    await expect.poll(() => tabNames(page)).toEqual(["Events", "News", "Gallery"]);
  });
});

// ────────────────────────────────────────────────────────────────────
// Pictures of every kind, resting and open, and of the two full pages. They are kept in the Playwright report, so a change to the
// design can be looked at without a deployment.
test.describe("pictures for the report", () => {
  for (const look of ["light", "dark"] as const) {
    test(`375 px, ${look}`, async ({ browser, baseURL }, info) => {
      test.slow();
      const ctx: BrowserContext = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, colorScheme: look, baseURL });
      const page = await ctx.newPage();
      const keep = async (name: string) => {
        await page.waitForTimeout(500);
        await info.attach(`${name}-${look}`, { body: await page.screenshot(), contentType: "image/png" });
      };
      const seed = await setUp(page, baseURL!);
      for (const [kind, l] of [["place", seed.places[0]], ["event", seed.events[0]], ["contributor", seed.contributors[0]]] as const) {
        await openPull(page, l);
        if (kind === "event") {
          await expect(sheet(page).locator("[data-fact='bring']")).toContainText("A Bible, Water to share, A folding chair and 1 more");
          await expect(sheet(page).locator("[data-fact='who']")).toHaveCount(0);   // a visitor cannot count who is connected
        }
        await keep(`${kind}-rest`);
        await page.locator("[data-mv2='pinpeek-bar'] [data-mv2='handle']").click();
        await stillTop(page);
        await keep(`${kind}-open`);
      }
      for (const [path, screen, id] of [["p", "place", seed.places[0].id], ["e", "event", seed.events[0].id]] as const) {
        await page.goto(`/${path}/${id}`);
        await expect(page.locator(`[data-screen='${screen}'] h1`)).toBeVisible({ timeout: 15_000 });
        await keep(`${screen}-page`);
        const last = page.locator(`[data-screen='${screen}'] [role='tab']`).last();
        await last.click();
        await last.scrollIntoViewIfNeeded();
        await keep(`${screen}-page-last-part`);
        expect(await scanTheme(page, `[data-screen='${screen}']`), `${screen}, last part`).toEqual([]);
      }
      await page.route("**/api/citizens/*", (route) => route.fulfill({ json: { data: {
        id: "c0000000-0000-4000-8000-0000000000c1", full_name: "Fixture Citizen", avatar_url: `${baseURL}/fixture-img/200.svg`, bio: "A fictional person used only for this picture.",
        handle: "fixture_citizen", discoverable: true, profile_video_url: null, is_self: false,
        moments: [{ id: "m1", body: "A short note for the fixture.", image_url: null, created_at: new Date(FIXED_NOW - 3_600_000).toISOString(), expires_at: new Date(FIXED_NOW + 3_600_000).toISOString() }],
      } } }));
      await page.goto("/u/fixture_citizen");
      await expect(page.locator("[data-citizen='fixture_citizen'] h1")).toBeVisible({ timeout: 15_000 });
      await keep("citizen-page");
      expect(await scanTheme(page, "[data-citizen='fixture_citizen']"), "citizen").toEqual([]);
      // it starts below the crown, as every page does: Back is in reach (Me itself is the one that floats over the map)
      await page.locator("[data-citizen='fixture_citizen']").getByRole("button", { name: "Back", exact: true }).click();
      await expect.poll(() => new URL(page.url()).pathname).toBe("/");
      await ctx.close();
    });
  }
});
