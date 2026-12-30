import { test, expect, type Page } from "@playwright/test";
import { onward, sentence, wizard } from "./support/wizard";
import { FAKE_PROJECT, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { EVENTS, PLACE, openPortalWorld } from "./support/portal-world";
import { tagWorld } from "./support/tag-world";
import { lineWorld } from "./support/line-world";
import { scanTheme, setLook } from "./support/theme-scan";

// ════════════════════════════════════════════════════════════════════
//  Every section follows the light and dark look (founder, 2026-12-23):
//  the forms, messages, notifications, projects, the application, the
//  Connect team's pages and the sign-in screen. In the dark look nothing
//  large may stay white or cream; in either look every word must be
//  readable on what is behind it. The code half is themeResponsive.test.ts.
//  Hermetic: invented names and .example hosts only.
// ════════════════════════════════════════════════════════════════════

test.use({ bypassCSP: true, viewport: { width: 390, height: 844 } });

type Hooks = { __cc: { go: (page: string) => void; openCreate: (kind: string) => void } };
const go = (page: Page, to: string) => page.evaluate((p) => (window as unknown as Hooks).__cc.go(p), to);
const create = (page: Page, kind: string) => page.evaluate((k) => (window as unknown as Hooks).__cc.openCreate(k), kind);
const hero = (page: Page) => page.locator("[data-portal] [data-mv2='cp-hero']");

/** A picture for the report, so somebody can look at the screen itself. */
const picture = async (page: Page, name: string, fullPage = false) => test.info().attach(name, { body: await page.screenshot({ fullPage }), contentType: "image/png" });

/** Nothing on this screen ignores the look. The switch's knob and a logo's white plate are meant (theme-scan.ts). */
async function follows(page: Page, where: string, within?: string) {
  await page.waitForTimeout(300); // the screen's own fade-in is over, so half-drawn words are not judged
  await expect.poll(() => scanTheme(page, within), { message: where, timeout: 6_000 }).toEqual([]);
}

for (const look of ["dark", "light"] as const) {
  test.describe(`the ${look} look`, () => {
    test.beforeEach(async ({ page }) => {
      await setLook(page, look);
    });

    test("a new event, every step", async ({ page }) => {
      await openPortalWorld(page, { details: {}, orders: true });
      await page.goto("/dashboard");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      await create(page, "event");
      const seen = async (name: string) => { await follows(page, name); await picture(page, `new-${look}-${name.replace(/\W+/g, "-")}`); };
      await expect(wizard(page)).toBeVisible();
      await seen("start");
      await page.locator(`[data-copy="${EVENTS.past}"]`).click();
      for (const step of ["when", "photo", "words", "find", "extras", "arrange", "ready"]) {
        await onward(page, step);
        if (step === "when") await wizard(page).getByLabel("Day", { exact: true }).fill("2099-02-05");
        await seen(step);
      }
      for (const view of ["On the map", "Full event", "In Explore"]) {
        await wizard(page).locator("[data-mv2='wz-views']").getByRole("button", { name: view, exact: true }).click();
        await seen(`preview ${view}`);
      }
    });

    test("the page editor, every part", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/dashboard");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      const seen = async (name: string) => { await follows(page, name); await picture(page, `edit-${look}-${name.replace(/\W+/g, "-")}`); };
      const top = () => page.getByRole("dialog").last();
      await page.evaluate((id) => { const cc = (window as unknown as { __cc: { openCreate: (k: string, e: object) => void } }).__cc; cc.openCreate("event", { id, title: "Latte art evening", category: "church-services", date: "2099-02-05", time24: "18:00", startsAt: "2099-02-05T16:00:00Z", location: "Hatfield, Pretoria", lat: -25.75, lng: 28.23 }); }, EVENTS.soon);
      const studio = page.locator("[data-studio='event']");
      const parts = await studio.locator("[data-part]").evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.part ?? ""));
      expect(parts.length).toBeGreaterThan(8);
      for (const part of parts) {
        await studio.locator(`[data-part="${part}"]`).click();
        await expect(page.locator("[data-mv2='portal-scrim'][data-over]")).toBeVisible();
        await seen(`part ${part}`);
        await top().getByRole("button", { name: "Done", exact: true }).click();
        await expect(page.locator("[data-mv2='portal-scrim'][data-over]")).toHaveCount(0);
      }
    });

    test("a new place, every step", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/dashboard");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      const seen = async (name: string) => { await follows(page, name); await picture(page, `place-${look}-${name.replace(/\W+/g, "-")}`); };
      await create(page, "place");
      await expect(wizard(page)).toBeVisible();
      await seen("place start");
      await sentence(page).fill("Our tea garden at 12 Burnett Street, Hatfield");
      await onward(page, "when");
      await seen("place hours");
      await onward(page, "where");
      await seen("place pin");
    });

    test("a wide screen: how a page looks, every part side by side with where it is seen", async ({ page }) => {
      await page.setViewportSize({ width: 1366, height: 820 });
      await openPortalWorld(page, { looks: {} });
      await page.goto("/dashboard/page");
      await page.locator("[data-section='look'] [data-look]").click();
      const editor = page.locator("[data-mv2='wz'][data-look]");
      await expect(editor.locator("[data-mv2='pl-mini'][data-see='page'] [data-mv2='cp']")).toBeVisible();
      for (const part of ["look", "photo", "colour", "words", "buttons", "order"]) {
        await editor.locator(`[data-to='${part}']`).click();
        // the editor covers the whole window; the sidebar under it (with the logo's own gold wordmark) is not on show
        await follows(page, `how it looks, ${part}`, "[data-mv2='wz'][data-look]");
        await picture(page, `look-${look}-wide-${part}`);
      }
    });

    for (const [size, viewport] of [["phone", { width: 390, height: 844 }], ["wide", { width: 1366, height: 820 }]] as const) {
      test(`Details, every line open, ${size}`, async ({ page }) => {
        test.slow();
        await page.setViewportSize(viewport);
        await openPortalWorld(page, { details: {} });
        await tagWorld(page);
        await lineWorld(page, { list: { skipped: ["book"], checked: { where: "2026-01-10" } } });
        await page.goto("/dashboard/page");
        await page.locator(`[data-section='places'] [data-manage-card="${PLACE}"]`).click();
        await page.locator("[data-details='place']").click();
        const list = page.locator("[data-mv2='dt-list']");
        await expect(list.locator("[data-line='contact']")).toBeVisible({ timeout: 20_000 });
        await follows(page, `Details, ${size}`, "[data-mv2='dt']");
        for (const id of await list.locator("[data-line]:not(:has(> [role='switch']))").evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset.line!))) {
          await list.locator(`[data-line='${id}'] > [data-mv2='dt-head']`).click();
          await follows(page, `Details, ${id}, ${size}`, "[data-mv2='dt-list']");
        }
        await picture(page, `details-${look}-${size}`);
      });
    }

    test("every item's menu", async ({ page }) => {
      await openPortalWorld(page);
      for (const [address, item] of [["events", EVENTS.soon], ["events", EVENTS.past], ["events", EVENTS.cancelled], ["page", PLACE]] as const) {
        await page.goto(`/dashboard/${address}`);
        await page.locator(address === "page" ? "[data-section='places']" : "[role='dialog']").locator(`[data-manage-card="${item}"]`).click();
        await expect(page.locator("[data-manage-event], [data-manage-place]")).toBeVisible();
        await follows(page, `menu ${item}`);
        await picture(page, `menu-${look}-${item.slice(0, 1)}${item.slice(-1)}`);
      }
      for (const tab of ["today", "page", "social", "people", "numbers"]) {
        await page.goto(`/dashboard/${tab === "today" ? "" : tab}`);
        await expect(hero(page)).toBeVisible({ timeout: 20_000 });
        await follows(page, `portal ${tab}`);
        await picture(page, `portal-${look}-${tab}`, true);
      }
    });

    test("the portal's forms", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/dashboard/about");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      const pull = page.getByRole("dialog").last();
      await expect(pull).toBeVisible();
      // its title and what it is about are in view, with the whole card on the screen (founder, 2026-12-24)
      // (once it has finished sliding up)
      const foot = async () => { const bar = (await pull.locator("[data-mv2='portal-pull-bar'] p").boundingBox())!; return bar.y > 0 ? bar.y + bar.height : 844; };
      await expect.poll(foot).toBeLessThan(844 * 0.6);
      await expect(pull.getByRole("button", { name: "See it" })).toHaveCount(0);
      await follows(page, "longer story");
      await picture(page, `story-${look}-about`);
      await pull.getByRole("button", { name: "Close" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      for (const address of ["automatic", "accounts", "messages", "volunteers"]) {
        await page.goto(`/dashboard/${address}`);
        await expect(page.getByRole("dialog")).toBeVisible({ timeout: 20_000 });
        await follows(page, address);
        await picture(page, `pull-${look}-${address}`);
      }
    });

    test("messages, notifications, projects, the application, and the listings", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/");
      await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 20_000 });
      const screens = {
        messages: "Messages",
        notifications: "Notifications",
        community: "Kingdom Projects",
        apply: "Become a Contributor",
        settings: "Settings",
        do: /Let.s/,
        lets: "Let’s",
      };
      for (const [to, title] of Object.entries(screens)) {
        await go(page, to);
        await expect(page.locator(".connect-app-main").getByRole("heading", { name: title }).first()).toBeVisible();
        await follows(page, to);
      }
      for (const address of [`/e/${EVENTS.soon}`, `/p/${PLACE}`]) {
        await page.goto(address);
        await expect(page.locator(".connect-app-main h1, .connect-app-main h2").first()).toBeVisible({ timeout: 20_000 });
        await follows(page, address);
      }
    });

    test("the Connect team's pages", async ({ page }) => {
      await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
      await signInToFakeProject(page, {
        user: {
          id: "66666666-6666-4666-8666-666666666666",
          email: "admin@citizens.example",
          fullName: "Test Admin",
        },
        profile: { role: "admin", contributor_status: "not_applied" },
      });
      await page.route("**/api/contributor/claim", (route) => route.fulfill({ status: 404, json: { error: "nothing_to_claim" } }));
      await page.route("**/api/admin/contributor-applications", (route) =>
        route.fulfill({
          json: {
            data: ["pending", "approved", "rejected"].map((status, i) => ({
              id: `77777777-7777-4777-8777-77777777777${i}`,
              user_id: `88888888-8888-4888-8888-88888888888${i}`,
              organisation_name: `Example ${status}`,
              category: "food-hospitality",
              status,
              created_at: "2026-12-01T08:00:00.000Z",
            })),
          },
        }),
      );
      await page.goto("/admin");
      await expect(page.getByRole("heading", { name: "Admin Panel" })).toBeVisible({
        timeout: 20_000,
      });
      for (const tab of ["Applications", "Overview", "Contributors", "Citizens", "Reports"]) {
        await page
          .locator("[data-mv2='portal-choice']")
          .first()
          .getByRole("button", { name: new RegExp(`^${tab}`) })
          .click();
        await follows(page, `admin, ${tab}`);
      }
    });

    test("the sign-in screen wears the look", async ({ page }) => {
      await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
      await page.goto("/");
      await expect(page.getByRole("button", { name: "Browse as Guest" })).toBeVisible({
        timeout: 20_000,
      });
      await follows(page, "sign in");
      const wash = await page
        .locator("[data-screen-label='Sign in'] > div")
        .first()
        .evaluate((e) => getComputedStyle(e).backgroundImage);
      expect(wash).toContain(look === "dark" ? "rgb(27, 28, 24)" : "rgb(243, 236, 219)");
    });
  });
}

test("no floating plus button waits behind the navigation on any screen", async ({ page }) => {
  await openPortalWorld(page);
  await page.goto("/dashboard");
  await expect(hero(page)).toBeVisible({ timeout: 20_000 });
  for (const to of ["dashboard", "messages", "notifications", "community", "explore"]) {
    await go(page, to);
    // it was a fixed gold square with no words and no name of its own
    const plus = await page.evaluate(() => [...document.querySelectorAll("button")].filter((b) => !(b.textContent || "").trim() && !b.getAttribute("aria-label") && !!b.closest(".fixed")).length);
    expect(plus, to).toBe(0);
  }
});
