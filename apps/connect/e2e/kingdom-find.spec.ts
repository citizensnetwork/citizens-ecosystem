import { expect, test, type Page, type Route } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { FAKE_PROJECT, FAKE_PROJECT_CORS, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { scanTheme, setLook } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  Find it in the Kingdom, against the founder's pick of three drawings ("Bubble, strip, square", 2026-12-28): the tray that grows out
//  of the bar, and the asks as one shape that opens twice. In the light and the dark look, at a phone's width, with axe on each state.
//  Hermetic: invented names and .example hosts only.
// ════════════════════════════════════════════════════════════════════

const DAY = 86_400_000;
const id = (n: number) => `d1000000-1111-4111-8111-00000000000${n}`;
const area = (n: number, name: string, level: string, parent: string | null) => ({ id: id(n), name, level, parent_id: parent, centroid_lat: -25.75, centroid_lng: 28.23 });
const CITY = area(1, "Pretoria", "place", null);
const SUBURB = area(2, "Hatfield", "suburb", CITY.id);
const event = (n: number, title: string, description: string, extra = {}) => ({
  id: id(n), title, description, date: new Date(Date.now() + (n + 1) * DAY).toISOString(), location: "Fixture hall, Hatfield, Pretoria", category: "education-equipping",
  image_url: "https://img.example/a.svg", latitude: -25.75, longitude: 28.23, status: "published", visibility: "public", ...extra,
});
const ask = (n: number, what: string, extra = {}) => ({
  id: id(n), contributor_id: null, what, more: null, author_name: "Fixture", created_by: id(9), closes_at: new Date(Date.now() + 20 * DAY).toISOString(),
  area: { name: "Hatfield", centroid_lat: -25.75, centroid_lng: 28.23 }, ...extra,
});

// the production CSP excludes the reserved .test backend
test.use({ bypassCSP: true, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

async function openExplore(page: Page) {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: { id: id(8), email: "citizen@example.test", fullName: "Fixture Citizen" }, profile: { role: "citizen", contributor_status: "not_applied" } });
  let asks = [ask(3, "A lift on Sundays", { more: "From the station, two of us" }), ask(4, "Somebody to fix a gate"), ask(5, "A keyboard player")];
  const posted: unknown[] = [];
  await page.route(`${FAKE_PROJECT}/rest/v1/search_words**`, (route: Route) => route.fulfill({ headers: FAKE_PROJECT_CORS, json: [
    { id: "learning", icon: "book", words: ["teach", "tutor", "course", "workshop"] }, { id: "getting-there", icon: "bus", words: ["lift"] }, { id: "music", icon: "music", words: ["keyboard"] },
  ] }));
  await page.route(`${FAKE_PROJECT}/rest/v1/asks**`, (route: Route) => {
    const how = route.request().method();
    if (how === "OPTIONS") return route.fallback();
    if (how === "GET") return route.fulfill({ json: asks, headers: FAKE_PROJECT_CORS });
    const row = route.request().postDataJSON();
    posted.push(row);
    asks = [ask(6, row.what, { created_by: id(8) }), ...asks];
    return route.fulfill({ status: 201, json: { id: id(6) }, headers: FAKE_PROJECT_CORS });
  });
  await page.route("**/api/v1/events**", (route: Route) => route.fulfill({ json: { data: [
    event(1, "Fixture woodwork morning", "A course for beginners"), event(2, "Fixture budget evening", "A workshop for two", { image_url: "https://img.example/b.svg" }), event(7, "Fixture lawn picnic", "Bring a blanket", { category: "culture-social" }),
  ], meta: {} } }));
  await page.route("**/api/v1/service-areas**", (route: Route) => route.fulfill({ json: { data: route.request().url().includes("parent=") ? [SUBURB] : [CITY] } }));
  await page.route("https://img.example/**", (route: Route) => route.fulfill({ contentType: "image/svg+xml", body: '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect width="80" height="80" fill="#7a5aa0"/></svg>' }));
  await page.addInitScript(() => window.sessionStorage.setItem("cc_ex_city", "Pretoria"));
  await page.goto("/explore");
  await expect(page.locator("[data-card='kingdom'] .kd-asks")).toBeVisible({ timeout: 20_000 });
  return posted;
}
const kingdom = (page: Page) => page.locator("[data-card='kingdom']");
/** Where something stands once every movement in and around it is over. */
const still = async (page: Page, sel: string) => {
  await expect.poll(() => page.locator("[data-card='kingdom']").evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState !== "finished").length)).toBe(0);
  return (await page.locator(sel).boundingBox())!;
};

for (const look of ["light", "dark"] as const) {
  test(`the search and the asks, each state in turn (${look})`, async ({ page }, info) => {
    await setLook(page, look);
    const posted = await openExplore(page);
    const k = kingdom(page);
    const check = async (name: string) => {
      await k.evaluate((el) => el.scrollIntoView({ block: "start" }));
      await still(page, "[data-card='kingdom']");
      await info.attach(`${look}-${name}`, { body: await page.screenshot({ animations: "disabled" }), contentType: "image/png" });
      if (process.env.KD_SHOTS) await page.screenshot({ path: `${process.env.KD_SHOTS}/${look}-${name}.png`, animations: "disabled" });
      const found = await new AxeBuilder({ page }).include("[data-card='kingdom']").withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      expect(found.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`), name).toEqual([]);
      await expect.poll(() => scanTheme(page, "[data-card='kingdom']"), { timeout: 6_000 }).toEqual([]);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), name).toBeLessThanOrEqual(390);
    };

    // the asks stand under the bar, not behind it: a bubble, a strip, a rounded square
    const bubble = await still(page, ".kd-shape");
    expect(bubble).toMatchObject({ width: 72, height: 72 });
    const under = (await k.locator(".kd-bar").boundingBox())!;
    expect(bubble.y).toBeGreaterThanOrEqual(under.y + under.height + 8);
    await check("bubble");
    await k.getByRole("button", { name: "What people are looking for, 3 open" }).click();
    expect(await still(page, ".kd-shape")).toMatchObject({ width: 350, height: 72 });
    await check("strip");
    await k.getByRole("button", { name: /^A lift on Sundays/ }).click();
    const square = await still(page, ".kd-shape");
    expect(square.width).toBe(350);
    expect(square.height).toBeGreaterThan(200);
    await check("square");
    await page.goBack();
    await expect(k.locator(".kd-asks")).toHaveAttribute("data-shape", "strip");
    await page.goBack();
    await expect(k.locator(".kd-asks")).toHaveAttribute("data-shape", "bubble");

    // the search: found, only close, then asked for
    const bar = k.getByRole("searchbox");
    await bar.fill("beginner");
    await expect(k.getByRole("button", { name: /Fixture woodwork morning/ })).toBeVisible();
    const tray = await still(page, ".kd-tray");
    const line = (await k.locator(".kd-bar").boundingBox())!;
    expect(tray.y).toBeLessThan(line.y + line.height);          // it comes out from behind the bar...
    expect(tray.x).toBe(line.x + 12);                           // ...and is a little narrower
    await check("found");
    await k.getByRole("button", { name: /Fixture woodwork morning/ }).click();
    await expect(page.locator("[data-sheet]")).toBeVisible();
    await page.goBack();
    await expect(page.locator("[data-sheet]")).toHaveCount(0);
    await expect(bar).toHaveValue("beginner");                  // one Back for the listing, and the next one for the search
    await page.goBack();
    await expect(bar).toHaveValue("");
    // the other way round: somebody who plays finds who needs them, one press from "I can help"
    await bar.fill("keyboard");
    await check("needs");
    await k.locator(".kd-tray").getByRole("button", { name: /^A keyboard player/ }).click();
    await expect(k.locator(".kd-asks")).toHaveAttribute("data-shape", "square");
    await expect(k.getByRole("button", { name: "I can help" })).toBeVisible();
    await bar.fill("maths tutor");
    await expect(k.getByRole("heading", { name: "No maths tutor here yet" })).toBeVisible();
    await check("close");
    await k.getByRole("button", { name: "Ask for it" }).click();
    await expect(k.getByRole("combobox")).toHaveValue(CITY.id);
    await check("ask");
    await k.getByRole("button", { name: "Ask everyone as Fixture" }).click();
    await expect(k.getByRole("button", { name: "What people are looking for, 4 open" })).toBeVisible();
    expect(posted).toEqual([{ created_by: id(8), contributor_id: null, what: "maths tutor", more: null, area_id: CITY.id }]);
    await expect(bar).toHaveValue("");
    await check("posted");
  });
}
