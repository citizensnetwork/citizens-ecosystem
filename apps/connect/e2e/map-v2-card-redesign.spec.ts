import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, openMap, makeSeed, withCoverFixtures, routeCoverFixtures, FIXED_NOW } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  One preview card everywhere (founder, 2026-12-16): Where-to / Near-and-now carousels and a pin's card are the same
//  component. No "Tap again" words over the title; the whole card (rounded foot included) sits a hairline above the
//  screen edge and above the home indicator; the top row is glyph · distance · Details button; a cover photo is the
//  card's backdrop and fades out behind the text block on the lowest edge.
// ════════════════════════════════════════════════════════════════════

type Seed = Parameters<typeof mockMapNetwork>[1];
const panel = (page: Page) => page.locator("[data-mv2='explore']");
// the air under a foot card row: --card-foot, the 2 px hairline + 6 px (founder, 2026-12-23: raise the cards about 6 px)
const HAIR = 8;
// the pin carousel's foot: --pp-foot, 5 px higher still (founder, 2026-12-23)
const PIN_FOOT = 13;

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function openShop(page: Page, withPhotos: boolean) {
  const base = makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 });
  const seed = (withPhotos ? withCoverFixtures(base) : base) as unknown as Seed;
  await mockMapNetwork(page, seed, routeCoverFixtures);
  await openMap(page, "/", 5);
  await page.locator("[data-mv2='explore-nudge']").click();
  await page.getByRole("button", { name: "Shop", exact: true }).click();
  await expect(panel(page)).toHaveAttribute("data-mode", "focus");
  await page.waitForTimeout(600);
}

const rect = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const b = el.getBoundingClientRect();
  return { top: b.top, bottom: b.bottom, left: b.left, right: b.right, height: b.height, width: b.width };
});

test.describe("preview cards (phone)", () => {
  test("Where-to carousel card: whole card a hairline above the foot, same layout as a pin's card, no Tap again", async ({ page }) => {
    await openShop(page, true);
    const card = panel(page).locator("[data-row='tile'] [data-mv2='xcard']").nth(1);
    await card.click();
    await expect(card).toHaveAttribute("data-selected", "");
    await expect(panel(page).getByText("Tap again")).toHaveCount(0);
    await expect(card.locator("[data-mv2='xcard-badge']")).toHaveCount(0);
    await expect(card.locator("[data-mv2='xcard-cue']")).toBeVisible();

    const vh = page.viewportSize()!.height;
    const b = (await card.boundingBox())!;
    expect(vh - (b.y + b.height), "hairline above the screen foot").toBeGreaterThanOrEqual(HAIR - 0.5);
    expect(vh - (b.y + b.height)).toBeLessThanOrEqual(HAIR + 1);
    expect(b.width).toBeLessThanOrEqual(168.5);
    expect(b.height).toBeLessThanOrEqual(168.5);

    // top row: glyph left, distance in the middle, Details right; glyph and Details are the same box
    const glyph = await card.locator("[data-mv2='xcard-glyph']").boundingBox();
    const cue = await card.locator("[data-mv2='xcard-cue']").boundingBox();
    const dist = await card.locator("[data-mv2='xcard-dist']").boundingBox();
    expect(Math.abs(glyph!.width - cue!.width)).toBeLessThan(0.6);
    expect(Math.abs(glyph!.height - cue!.height)).toBeLessThan(0.6);
    expect(Math.abs(glyph!.y - cue!.y)).toBeLessThan(0.6);
    expect(glyph!.x).toBeLessThan(dist!.x);
    expect(dist!.x + dist!.width).toBeLessThan(cue!.x);
    expect(Math.abs((dist!.x + dist!.width / 2) - (b.x + b.width / 2))).toBeLessThan(2);

    // the text block rests on the card's lowest edge; the photo is the backdrop and covers the whole card
    const body = (await card.locator("[data-mv2='xcard-body']").boundingBox())!;
    expect(b.y + b.height - (body.y + body.height)).toBeLessThan(2);
    const img = (await card.locator("[data-mv2='xcard-img']").boundingBox())!;
    expect(Math.abs(img.height - b.height), "fills the card inside its 1px border").toBeLessThanOrEqual(2.5);
    expect(Math.abs(img.width - b.width)).toBeLessThanOrEqual(2.5);
    await expect(card.locator("[data-mv2='xcard-img'] img")).toHaveJSProperty("complete", true);
  });

  test("a card without a photo draws no photo layer and keeps the same top row", async ({ page }) => {
    await openShop(page, false);
    const card = panel(page).locator("[data-row='tile'] [data-mv2='xcard']").first();
    await expect(card.locator("[data-mv2='xcard-img']")).toHaveCount(0);
    await expect(card).not.toHaveAttribute("data-has-img", "");
    await expect(card.locator("[data-mv2='xcard-glyph'] svg")).toBeVisible();
    await expect(card.locator("[data-mv2='xcard-dist']")).toBeVisible();
  });

  test("a notched phone: the card clears the home indicator and keeps its hairline", async ({ page }) => {
    await openShop(page, true);
    await page.evaluate(() => document.documentElement.style.setProperty("--safe-bottom", "34px"));
    await page.waitForTimeout(800);
    const card = panel(page).locator("[data-row='tile'] [data-mv2='xcard']").first();
    const vh = page.viewportSize()!.height;
    const b = (await card.boundingBox())!;
    const gap = vh - (b.y + b.height);
    expect(gap).toBeGreaterThanOrEqual(34 + HAIR - 0.5);
    expect(gap).toBeLessThanOrEqual(34 + HAIR + 1);
    const row = await rect(page, "[data-mv2='xfocus'] [data-mv2='xrow']");
    expect(row.bottom).toBeLessThanOrEqual(vh);
  });

  test("a pin's lowered card: the same card, the whole of it, a hairline above the foot", async ({ page }) => {
    await mockMapNetwork(page, withCoverFixtures(makeSeed({ contributors: 10, places: 40, events: 20, now: FIXED_NOW, spread: 0.02, seed: 23 })) as unknown as Seed, routeCoverFixtures);
    await openMap(page, "/", 5);
    const id = await page.evaluate(() => {
      const ms = [...document.querySelectorAll(".maplibregl-marker[data-cc-id]")];
      return (ms.find((m) => m.getAttribute("data-cc-id")!.startsWith("d0")) ?? ms[0]).getAttribute("data-cc-id")!;
    });
    const mk = (await page.locator(`.maplibregl-marker[data-cc-id="${id}"]`).boundingBox())!;
    await page.mouse.click(mk.x + mk.width / 2, mk.y + mk.height / 2);
    const card = page.locator("[data-mv2='pinpeek'] [data-mv2='xcard'][data-selected]").first();
    await expect(card).toBeVisible();
    await expect(card.locator("[data-mv2='xcard-cue']")).toBeVisible();
    await expect(card.locator("[data-mv2='xcard-badge']")).toHaveCount(0);
    const hours = page.locator("[data-mv2='pinpeek-hours']");
    const vh = page.viewportSize()!.height;
    await page.waitForTimeout(700);
    const foot = (await hours.count()) ? (await hours.boundingBox())! : (await card.boundingBox())!;
    const gap = vh - (foot.y + foot.height);
    expect(gap).toBeGreaterThanOrEqual(PIN_FOOT - 0.5);
    expect(gap).toBeLessThanOrEqual(PIN_FOOT + 1);
  });
});
