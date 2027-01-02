import { test, expect, type Page } from "@playwright/test";
import { openPortalWorld, SLUG } from "./support/portal-world";
import { scanTheme, setLook } from "./support/theme-scan";
import { COURSE, PLAYLIST, RECORDING, seriesWorld, uuid, type SeriesWorld } from "./support/series-world";

// ════════════════════════════════════════════════════════════════════
//  Courses, playlists and recordings on an organisation's page (founder, 2027-01-01; series-*.tsx), against migration 240 in a fake
//  project (support/series-world.ts). A picture of every state is attached to the report.
// ════════════════════════════════════════════════════════════════════

const screen = (page: Page, look: string) => page.locator(`[data-screen='series'][data-look='${look}']`);
const shot = async (page: Page, name: string) => { await page.waitForTimeout(350); await test.info().attach(name, { body: await page.screenshot(), contentType: "image/png" }); };
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), "nothing runs off the side").toBeLessThanOrEqual(0);
async function open(page: Page, path: string, patch: Partial<SeriesWorld> = {}) {
  await openPortalWorld(page);
  const world = await seriesWorld(page, patch);
  await page.goto(path);
  return world;
}

for (const view of [{ width: 360, height: 740 }, { width: 1366, height: 768 }]) test.describe(`at ${view.width} wide`, () => {
  test.use({ bypassCSP: true, viewport: view });

  test("an organisation's page shows what there is, and a course opens, plays and is marked as done", async ({ page }) => {
    const world = await open(page, `/c/${SLUG}`);
    const shelf = page.getByRole("button", { name: /Open your table/ }).first();
    await expect(shelf).toBeVisible({ timeout: 20_000 });
    await shelf.scrollIntoViewIfNeeded();
    await shot(page, `${view.width}-1-shelf`);
    await shelf.click();
    await expect(page).toHaveURL(new RegExp(`/s/${COURSE}$`));
    await expect(screen(page, "course").getByRole("heading", { level: 1, name: "Open your table" })).toBeVisible();
    await fits(page);
    await shot(page, `${view.width}-2-course`);
    await page.getByRole("button", { name: "Start", exact: true }).click();
    await expect(page).toHaveURL(new RegExp(`/s/${COURSE}/${uuid(1)}$`));
    await expect(page.locator("iframe")).toHaveCount(0);
    await shot(page, `${view.width}-3-lesson`);
    await page.getByRole("button", { name: "Play Why we eat together" }).click();
    const player = screen(page, "lesson").locator("iframe");
    await expect(player).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/fixture0001\?/);
    const box = (await player.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(200);      // the least YouTube allows
    await page.getByRole("button", { name: "Mark as done" }).click();
    await expect(page.getByRole("button", { name: "Done", exact: true })).toHaveAttribute("aria-pressed", "true");
    expect(world.marks.find((m) => m.item_id === uuid(1))?.done_at).toBeTruthy();
    await fits(page);
    await page.goBack();
    await expect(page.getByRole("button", { name: "Carry on, lesson 2" })).toBeVisible();
    await expect(page.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "33");
  });

  test("a playlist keeps its player in sight and plays the next one in it", async ({ page }) => {
    await open(page, `/s/${PLAYLIST}`);
    await expect(screen(page, "playlist").getByRole("heading", { level: 1 })).toHaveText("Rest is not a reward", { timeout: 20_000 });
    await shot(page, `${view.width}-4-playlist`);
    await page.getByRole("button", { name: /Money without shame/ }).click();
    await expect(page.locator("iframe")).toHaveCount(1);
    await expect(page.locator("iframe")).toHaveAttribute("src", /fixture0012/);
    await fits(page);
  });

  test("a recording plays, goes on to the next chapter, and follows to another screen", async ({ page }) => {
    const world = await open(page, `/s/${RECORDING}`);
    const listen = screen(page, "listen");
    await expect(listen.getByText("World English Bible")).toBeVisible({ timeout: 20_000 });
    await expect(listen.getByText("In the beginning was the Word.")).toBeVisible();
    await shot(page, `${view.width}-5-listen`);
    expect(await scanTheme(page, "[data-look='listen']")).toEqual([]);
    await page.getByRole("button", { name: "Play Chapter 1" }).click();
    await expect(listen.getByRole("heading", { level: 1 })).toHaveText("Chapter 2", { timeout: 10_000 });
    expect(world.marks.find((m) => m.item_id === uuid(21))?.done_at).toBeTruthy();
    await fits(page);
    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("explore", {}));
    const bar = page.getByRole("region", { name: "Playing" });
    await expect(bar).toBeVisible();
    await shot(page, `${view.width}-6-bar`);
    await bar.getByRole("button", { name: "Stop and close" }).click();
    await expect(bar).toHaveCount(0);
  });

  test("the portal: paste a playlist, look at it, put it on the page", async ({ page }) => {
    const world = await open(page, "/dashboard/page");
    const section = page.locator("[data-section='series']");
    await expect(section.getByText("3 lessons, 12 started, 4 finished")).toBeVisible({ timeout: 20_000 });
    await section.scrollIntoViewIfNeeded();
    await shot(page, `${view.width}-7-portal`);
    await section.getByRole("button", { name: "Add one" }).click();
    const tool = page.locator("[data-series='new']");
    await tool.getByLabel("Paste a YouTube link").fill("https://www.youtube.com/playlist?list=PLfixture0000001");
    await tool.getByRole("button", { name: "Look it up" }).click();
    await expect(tool.getByRole("button", { name: "Change The second pot" })).toBeVisible();
    await shot(page, `${view.width}-8-parts`);
    await tool.locator("[data-mv2='wz-go']").click();
    await expect(tool.locator("[data-mv2='se-card']").getByText("Kitchen stories")).toBeVisible();
    await shot(page, `${view.width}-9-look`);
    await tool.getByRole("button", { name: "Put it on your page" }).click();
    await expect(tool).toHaveCount(0);
    expect(world.saved).toHaveLength(1);
    expect(world.saved[0]).toMatchObject({ _series: { kind: "playlist", title: "Kitchen stories", live: true }, _items: [{ youtube_id: "pasted00001" }, { youtube_id: "pasted00002" }] });
    await expect(section.getByText("Kitchen stories")).toBeVisible();
  });
});

for (const look of ["light", "dark"] as const) test(`every screen follows the ${look} look`, async ({ browser }) => {
  const context = await browser.newContext({ bypassCSP: true, viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await setLook(page, look);
  await open(page, `/s/${COURSE}`, { marks: [{ item_id: uuid(1), done_at: "2027-01-01T00:00:00Z" }] });
  await expect(page.getByRole("button", { name: "Carry on, lesson 2" })).toBeVisible({ timeout: 20_000 });
  await shot(page, `${look}-course`);
  expect(await scanTheme(page, "[data-screen='series']")).toEqual([]);
  await page.goto(`/s/${COURSE}/${uuid(2)}`);
  await expect(page.getByRole("link", { name: "Luke 14:12-14" })).toBeVisible({ timeout: 20_000 });
  await shot(page, `${look}-words`);
  expect(await scanTheme(page, "[data-screen='series']")).toEqual([]);
  await page.goto("/dashboard/page");
  await page.locator("[data-section='series']").getByRole("button", { name: "Add one" }).click({ timeout: 20_000 });
  await expect(page.getByLabel("Paste a YouTube link")).toBeVisible();
  await shot(page, `${look}-tool`);
  expect(await scanTheme(page, "[data-series='new']")).toEqual([]);
  await context.close();
});
