import { readFileSync } from "node:fs";
import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mockMapNetwork, mockContributorDetail, openMap, openListing, smallSeed, FIXED_NOW, PIN_LISTING, PIN_NAME, type MapSeed } from "./support/map-v2";
import { scanTheme, setLook } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  "Fade" (founder, 2026-12-28): a listing opens with its cover photo, which melts into the card with its name and its own words on it;
//  then its buttons, then its photos and its connected accounts. The words must be readable on any photo, so the photo here is pure white
//  in the dark look and pure black in the light one, the worst each can meet.
//  Two faults of the map found on the way: a distance nobody can use, and "Show on map" for a Contributor the map has no pin for.
//  Hermetic: invented names, and photos drawn here.
// ════════════════════════════════════════════════════════════════════

type Org = { id: string; full_name: string; contributor_slug: string; physical_longitude: number | null; physical_latitude: number | null; cover_photo_urls: unknown; bio?: string | null };
type Listing = { id: string; name?: string; longitude: number; latitude: number; image_url?: string | null; description?: string | null; created_by: string };
type Seed = Omit<MapSeed, "contributors" | "places" | "events"> & { contributors: Org[]; places: Listing[]; events: Listing[] };
const WORDS = "Fixture words about this place, long enough to run over more than one line on a phone, so that what stands on the photo is what a listing really has to say about itself and then some more.";
const peek = (page: Page) => page.locator("[data-mv2='pinpeek']");

// `KD_PICS`: a folder with a.jpg and b.jpg, to look at it with real photos; `KD_SHOTS`: where the pictures go
const pics = process.env.KD_PICS;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function setUp(page: Page, baseURL: string, o: { colour?: string; photo?: boolean; alone?: boolean } = {}) {
  const seed = smallSeed(FIXED_NOW) as Seed;
  const [org] = seed.contributors;
  org.cover_photo_urls = [{ url: `${baseURL}/fade-img/cover.svg`, caption: "" }];
  Object.assign(seed.places[0], { image_url: o.photo === false ? null : `${baseURL}/fade-img/place.svg`, description: WORDS });
  if (o.alone) {
    seed.places = seed.places.filter((p) => p.created_by === org.id);
    seed.events = [];
    Object.assign(seed.contributors[1], { physical_latitude: -25.74, physical_longitude: 28.2 });
  }
  await mockMapNetwork(page, seed as unknown as MapSeed);
  await mockContributorDetail(page, seed as unknown as MapSeed, { gallery: 3, covers: 1, social: { youtube: { handle: "Fixture", url: "https://www.youtube.com/@fixture", items: [1, 2, 3].map((n) => ({ id: `v${n}`, kind: "video", title: `Fixture video ${n}`, url: `https://www.youtube.com/watch?v=fixture${n}`, thumbnail: `https://i.ytimg.com/vi/fixture${n}/hqdefault.jpg`, published_at: new Date(FIXED_NOW - n * 86_400_000).toISOString() })) } } });
  await page.route("**/fade-img/*.svg", (route: Route) => (pics
    ? route.fulfill({ contentType: "image/jpeg", body: readFileSync(`${pics}/${route.request().url().includes("place") ? "a" : "b"}.jpg`) })
    : route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="${o.colour || "#7a5aa0"}"/></svg>` })));
  await openMap(page, "/?map=v2", o.alone ? 1 : 5);
  return seed;
}
const openPin = async (page: Page, l: Listing) => {
  await page.evaluate(([lng, lat]) => (window as unknown as { __ccMap: { jumpTo: (o: object, d: object) => void } }).__ccMap.jumpTo({ center: [lng, lat], zoom: 15.5 }, { originalEvent: {} }), [l.longitude, l.latitude]);
  await openListing(page, l.id);
  await still(page);
};
const still = (page: Page) => expect.poll(() => page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getComputedTiming().iterations !== Infinity).length)).toBe(0);
const openInExplore = async (page: Page, name: string) => {
  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
  await page.getByRole("searchbox", { name: "Search everything in Connect" }).fill(name);
  await page.locator("[data-screen='explore']").getByRole("button", { name: new RegExp(name) }).first().click();
  await expect(page.locator("[data-sheet] .ex-hero")).toBeVisible();
  await still(page);
};
/** The contrast of the words on the photo, against what is really drawn behind them. */
async function contrast(page: Page, root: string) {
  const boxes = await page.locator(root).evaluate((el) => ["h2", ".ex-sheet-top p", "[data-mv2='pull-words']"].map((s) => {
    const e = el.querySelector(s)!;
    const range = document.createRange();
    range.selectNodeContents(e);
    const r = range.getBoundingClientRect();
    return { s, x: r.x, y: r.y, height: r.height, rgb: getComputedStyle(e).color.match(/[\d.]+/g)!.slice(0, 3).map(Number) };
  }));
  const ink = (on: boolean) => page.locator(`${root} .ex-hero :is(h2, p)`).evaluateAll((els, seen) => els.forEach((e) => { (e as HTMLElement).style.color = seen ? "" : "transparent"; }), on);
  await ink(false);
  const png = (await page.screenshot({ animations: "disabled" })).toString("base64");
  await ink(true);
  return page.evaluate(async ({ boxes: list, src }) => {
    const img = new Image();
    img.src = "data:image/png;base64," + src;
    await img.decode();
    const c = document.createElement("canvas");
    c.width = img.width; c.height = img.height;
    const g = c.getContext("2d")!;
    g.drawImage(img, 0, 0);
    const k = img.width / window.innerWidth;
    const lum = (p: number[]) => p.map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((n, v, i) => n + v * [0.2126, 0.7152, 0.0722][i], 0);
    return list.map((b) => {
      const at = [...g.getImageData(Math.round((b.x + 4) * k), Math.round((b.y + 1) * k), 1, 1).data].slice(0, 3);     // the top of the words: the photo is strongest there
      const [hi, lo] = [lum(b.rgb), lum(at)].sort((a, z) => z - a);
      return { s: b.s, ratio: (hi + 0.05) / (lo + 0.05) };
    });
  }, { boxes, src: png });
}

for (const [look, colour] of [["light", "#000"], ["dark", "#fff"]] as const) {
  test(`its name and its words stand readable on the fading photo, on the map and in Explore (${look})`, async ({ page, baseURL }, info) => {
    await setLook(page, look);
    const seed = await setUp(page, baseURL!, { colour });
    const p = seed.places[0];
    const shot = async (name: string) => {
      await info.attach(`${look}-${name}`, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
      if (process.env.KD_SHOTS) await page.screenshot({ path: `${process.env.KD_SHOTS}/${look}-${name}.png`, animations: "disabled" });
    };
    const check = async (root: string, name: string) => {
      await shot(name);
      const found = await new AxeBuilder({ page }).include(root).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      if (!pics) for (const c of await contrast(page, root)) expect(c.ratio, `${name} ${c.s}`).toBeGreaterThan(4.5);
    };
    await openPin(page, p);
    await expect(page.locator(PIN_NAME)).toBeFocused();
    const top = (await peek(page).boundingBox())!;
    const photo = (await peek(page).locator(".ex-hero-pic").boundingBox())!;
    expect(Math.abs(photo.y - top.y)).toBeLessThanOrEqual(1);         // from the panel's own top edge
    expect(photo.width).toBe(390);
    const order = await page.locator(PIN_LISTING).evaluate((el) => [".ex-hero", ".ex-acts", "[data-row-kind='youtube']", "[data-line='hours'], .ex-pair", "[data-line='host']"].map((s) => el.querySelector(s)?.getBoundingClientRect().top ?? NaN));
    expect(order, "the photo and the words, the buttons, the rows, the rest").toEqual([...order].sort((a, b) => a - b));
    expect(order.every(Number.isFinite)).toBe(true);
    await expect(page.locator("[data-row-kind='youtube'] h3 [data-mv2='row-brand'] svg")).toBeVisible();
    expect((await page.locator(".ex-acts").boundingBox())!.y).toBeLessThan(844 - 80);     // the buttons are in view without a pull
    await check("[data-mv2='pinpeek']", "map");
    await page.locator("[data-mv2='pinpeek-body']").evaluate((e) => { e.scrollTop = 260; });
    await expect(peek(page)).toHaveAttribute("data-scrolled", "");
    await expect(page.getByRole("button", { name: "Close", exact: true })).toBeVisible();              // the way out stays
    await shot("map-scrolled");
    await openInExplore(page, p.name!);
    await check("[data-sheet]", "sheet");
    if (!pics) await expect.poll(() => scanTheme(page, "[data-sheet] .ex-pair"), { timeout: 6_000 }).toEqual([]);
  });
}

test("pressing the photo shows all of it; one photo makes no row; a place without a photo shows its organisation's", async ({ page, baseURL }) => {
  const seed = await setUp(page, baseURL!);
  await openPin(page, seed.places[0]);
  await expect(page.locator("[data-row-kind='gallery']")).toHaveCount(0);
  await page.getByRole("button", { name: /^Open photo 1|^Photo 1/ }).click();
  await expect(page.locator("[data-mv2='viewer']")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("[data-mv2='viewer']")).toHaveCount(0);
  await expect(page.locator(PIN_LISTING)).toBeVisible();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  const bare = await setUp(page, baseURL!, { photo: false });
  await openPin(page, bare.places[0]);
  await expect(peek(page).locator(".ex-hero-pic img")).toHaveAttribute("src", /cover\.svg$/);
  await expect(peek(page).locator(`.ex-ncard[data-near$='${bare.places[0].id}'] .ex-fill`)).toHaveAttribute("src", /cover\.svg$/);     // and so does its card
  await expect(page.locator("[data-row-kind='gallery'] [data-mv2='shot']").first()).toBeVisible();
});

test("on the map a distance is only said from where the person is, never from where the map was looking", async ({ page, baseURL }) => {
  const seed = await setUp(page, baseURL!);
  await page.evaluate(() => (window as unknown as { __ccMap: { jumpTo: (o: object, d: object) => void } }).__ccMap.jumpTo({ center: [22, -31], zoom: 5 }, { originalEvent: {} }));
  await openInExplore(page, seed.places[0].name!);
  await page.locator("[data-sheet]").getByRole("button", { name: "Show on map" }).click();
  await expect(page.locator(PIN_NAME)).toHaveText(seed.places[0].name!);
  await expect(page.locator("[data-mv2='pinpeek-head'] .ex-sheet-top p")).not.toContainText("km");
});

test("a Contributor with a spot and no place of theirs has no pin, so nothing offers to show them on the map", async ({ page, baseURL }) => {
  const seed = await setUp(page, baseURL!, { alone: true });
  const [placed, lone] = seed.contributors;
  await openInExplore(page, lone.full_name);
  await expect(page.locator("[data-sheet]").getByRole("button", { name: "Share" })).toBeVisible();
  await expect(page.locator("[data-sheet]").getByRole("button", { name: "Show on map" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await openInExplore(page, placed.full_name);
  await page.locator("[data-sheet]").getByRole("button", { name: "Show on map" }).click();
  await expect(page.locator(PIN_NAME)).toHaveText(seed.places[0].name!);          // the first of their places is where they are
});
