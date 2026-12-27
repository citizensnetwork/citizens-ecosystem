import { expect, type Page } from "@playwright/test";

// The crown at the top left of a phone is one thing on every screen (founder, 2026-12-27: "exactly like the others"): the shell
// draws it, and no page has one of its own. What of it is on screen now, measured: its place, its size and its look.
export async function crownOf(page: Page) {
  await expect(page.locator(".cn-phone-crown-btn")).toBeVisible();
  // no second one on the page
  await expect(page.locator("img[src*='citizens-crown']").filter({ visible: true })).toHaveCount(1);
  return page.evaluate(() => {
    const pill = document.querySelector(".cn-phone-crown")!;
    const button = document.querySelector(".cn-phone-crown-btn")!;
    const place = (e: Element) => { const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map((n) => Math.round(n * 10) / 10); };
    const s = getComputedStyle(pill);
    return { corner: place(pill).slice(0, 2), height: place(pill)[3], button: place(button), crown: place(button.querySelector("img")!), border: s.borderTopWidth + " " + s.borderTopColor, ground: s.backgroundColor, corners: s.borderTopLeftRadius };
  });
}

/** Nothing stands under it or beside it too close: the pill's box and the other's do not meet. */
export async function clearOfCrown(page: Page, other: string) {
  const a = (await page.locator(".cn-phone-crown").boundingBox())!;
  const b = (await page.locator(other).first().boundingBox())!;
  expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y, `${other} is clear of the crown`).toBe(true);
}
