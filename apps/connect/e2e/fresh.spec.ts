import { test, expect, type Page } from "@playwright/test";
import { mockAppShell } from "./support/fake-project";

// ════════════════════════════════════════════════════════════════════
//  Always the newest Connect (founder, 2027-01-02: "I sometimes see the old Connect page showing up on screen").
//
//  A browser may show a page it kept, or one that was never closed. src/frontend/fresh.js asks for version.json when Connect opens or comes
//  back, and loads again when the server has another version: once, on the same screen, and never while somebody is in the middle of something.
//  The build writes the page's own version (scripts/page-version.js); here the server's answer is swapped for another one.
// ════════════════════════════════════════════════════════════════════

const NEWER = "bbbbbbbbbb";
const A_MINUTE = 61_000;

/** The app as a guest sees it, with a server whose version this test sets. `loads` counts how often the page was loaded. */
async function open(page: Page, at = "/", newest: string | null = null) {
  const server = { version: newest, down: false, asked: 0 };
  const seen = { loads: 0 };
  await mockAppShell(page, { supabaseUrl: "", anonKey: "" });
  await page.route("**/version.json", async (route) => {
    server.asked += 1;
    if (server.down) return route.abort();
    return server.version ? route.fulfill({ json: { version: server.version } }) : route.fallback();
  });
  page.on("request", (r) => { if (r.isNavigationRequest() && r.frame() === page.mainFrame()) seen.loads += 1; });
  await page.addInitScript(() => sessionStorage.setItem("cc_guest_browse_v1", "1"));
  await page.clock.install();
  await page.goto(at);
  await expect(page.locator("[data-screen]")).toBeVisible();
  await expect.poll(() => server.asked).toBeGreaterThan(0);
  return { server, seen };
}
/** They were somewhere else for a minute, and look at Connect again. */
async function comeBack(page: Page) {
  await page.clock.fastForward(A_MINUTE);
  await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
}
const screen = (page: Page) => page.locator("[data-screen]").getAttribute("data-screen");
/** A field of a form on the screen they are on: what fresh.js minds is that somebody typed in it. */
const addField = (page: Page) => page.evaluate(() => {
  const field = document.createElement("textarea");
  field.setAttribute("aria-label", "A form");
  field.style.cssText = "position:fixed;top:0;left:0;z-index:99999";
  document.body.appendChild(field);
});
/** Long enough for an answer and a load that should not happen. */
const quiet = (page: Page) => page.waitForTimeout(700);

test.describe("an old page finds the newest Connect", () => {
  test("the page carries the version the server answers, so nothing loads twice", async ({ page }) => {
    const { server, seen } = await open(page);
    const mine = await page.locator('meta[name="cc-version"]').getAttribute("content");
    expect(mine).toMatch(/^[0-9a-f]{10}$/);
    expect(await (await page.request.get("/version.json")).json()).toEqual({ version: mine });
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
  });

  test("an old copy loads again by itself, once, on the screen they were on", async ({ page }) => {
    const { server, seen } = await open(page, "/explore", NEWER);
    await expect.poll(() => seen.loads).toBe(2);
    await expect(page.locator("[data-screen]")).toBeVisible();
    expect(new URL(page.url()).pathname).toBe("/explore");
    // the server still says so (here it always will): the page does not go round and round
    await comeBack(page);
    await expect.poll(() => server.asked).toBeGreaterThan(1);
    await quiet(page);
    expect(seen.loads).toBe(2);
  });

  test("a page left open loads again when they come back to it", async ({ page }) => {
    const { server, seen } = await open(page);
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => seen.loads).toBe(2);
  });

  test("a page the browser kept in memory (Back from another app) does too", async ({ page }) => {
    const { server, seen } = await open(page);
    server.version = NEWER;
    await page.clock.fastForward(A_MINUTE);
    await page.evaluate(() => { window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true })); });
    await expect.poll(() => seen.loads).toBe(2);
  });

  test("it asks once a minute at most, and no connection changes nothing", async ({ page }) => {
    const { server, seen } = await open(page);
    await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await quiet(page);
    expect(server.asked).toBe(1);
    server.version = NEWER;
    server.down = true;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
    // the connection is back: the next time they look, without waiting another minute
    server.down = false;
    await page.evaluate(() => { document.dispatchEvent(new Event("visibilitychange")); });
    await expect.poll(() => seen.loads).toBe(2);
  });

  test("an old page whose own scripts are gone still gets to the newest one", async ({ page }) => {
    const { server, seen } = await open(page);
    server.version = NEWER;
    await page.evaluate(() => {
      const gone = document.createElement("script");
      gone.src = "app/bundle.0000000000.js";
      document.head.appendChild(gone);
    });
    await expect.poll(() => seen.loads).toBe(2);
  });
});

test.describe("never under somebody's hands", () => {
  test("what they typed stays, until it is sent or taken out", async ({ page }) => {
    const { server, seen } = await open(page);
    await addField(page);
    await page.getByLabel("A form").fill("Half a sentence");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
    await expect(page.getByLabel("A form")).toHaveValue("Half a sentence");
    await page.getByLabel("A form").fill("");
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await comeBack(page);
    await expect.poll(() => seen.loads).toBe(2);
  });

  test("an empty field they stand in counts as typing", async ({ page }) => {
    const { server, seen } = await open(page);
    await addField(page);
    await page.getByLabel("A form").click();
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
  });

  test("a form that went on to its next step (an emailed code) is still a form", async ({ page }) => {
    const { server, seen } = await open(page);
    await addField(page);
    await page.getByLabel("A form").fill("me@example.com");
    await page.evaluate(() => document.querySelector('[aria-label="A form"]')!.remove());
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
  });

  test("words kept for them after the form closed still count, on another screen too", async ({ page }) => {
    const { server, seen } = await open(page);
    await addField(page);
    await page.getByLabel("A form").fill("Kept words");
    await page.evaluate(() => {
      document.querySelector('[aria-label="A form"]')!.remove();
      const kept = (window as unknown as { useKept: { holds: (typed: string[]) => boolean } }).useKept;
      kept.holds = (typed) => typed.includes("Kept words");
      (window as unknown as { __cc: { go: (page: string) => void } }).__cc.go("explore");
    });
    await expect.poll(() => screen(page)).toBe("explore");
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
  });

  test("an open dialog stays open", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const { server, seen } = await open(page);
    await page.locator(".cn-phone-crown-btn").click();
    await expect(page.getByRole("dialog")).toBeVisible();
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
    await expect(page.getByRole("dialog")).toBeVisible();
  });

  test("something that is being sent arrives first, and then it loads", async ({ page }) => {
    const { server, seen } = await open(page);
    let answer = () => {};
    await page.route("**/api/slow", async (route) => { await new Promise<void>((done) => { answer = done; }); await route.fulfill({ json: {} }); });
    const arrived = page.waitForRequest("**/api/slow");
    await page.evaluate(() => { void fetch("/api/slow", { method: "POST", body: "a photo" }); });
    await arrived;
    server.version = NEWER;
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await quiet(page);
    expect(seen.loads).toBe(1);
    answer();
    await expect.poll(() => seen.loads).toBe(2);
  });

  test("a sign-in that is being finished is left alone", async ({ page }) => {
    const { seen } = await open(page, "/?code=abc", NEWER);
    await quiet(page);
    expect(seen.loads).toBe(1);
  });

  test("they pressed something before the answer came: it goes with their next screen", async ({ page }) => {
    const { server, seen } = await open(page);
    let answer = () => {};
    await page.route("**/version.json", async (route) => { server.asked += 1; await new Promise<void>((done) => { answer = done; }); await route.fulfill({ json: { version: NEWER } }); });
    await comeBack(page);
    await expect.poll(() => server.asked).toBe(2);
    await page.mouse.move(640, 300);
    await page.mouse.wheel(0, 40);
    answer();
    await quiet(page);
    expect(seen.loads).toBe(1);
    await page.getByRole("button", { name: "Explore", exact: true }).first().click();
    await expect.poll(() => seen.loads).toBe(2);
    await expect.poll(() => screen(page)).toBe("explore");
  });
});
