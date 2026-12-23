import { test, expect, type Page } from "@playwright/test";
import { FAKE_PROJECT, mockAppShell, signInToFakeProject } from "./support/fake-project";
import { EVENTS, PLACE, openPortalWorld } from "./support/portal-world";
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
const next = (page: Page) => page.locator("[data-overlay]").getByRole("button", { name: "Continue" }).click();

/** Nothing on this screen ignores the look. The switch's knob and a logo's white plate are meant (theme-scan.ts). */
async function follows(page: Page, where: string) {
  await page.waitForTimeout(300); // the screen's own fade-in is over, so half-drawn words are not judged
  await expect.poll(() => scanTheme(page), { message: where, timeout: 6_000 }).toEqual([]);
}

for (const look of ["dark", "light"] as const) {
  test.describe(`the ${look} look`, () => {
    test.beforeEach(async ({ page }) => {
      await setLook(page, look);
    });

    test("the event and place forms, every step", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/dashboard");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      await create(page, "event");
      for (const step of ["The basics", "When & where", "Media & links", "Options & launch"]) {
        await expect(page.getByRole("heading", { name: step })).toBeVisible();
        await follows(page, `event form, ${step}`);
        if (step !== "Options & launch") await next(page);
      }
      await page.locator("[data-overlay]").getByRole("button", { name: "Close" }).click();
      await create(page, "place");
      await expect(page.getByRole("heading", { name: "Add Place" })).toBeVisible();
      await follows(page, "place form");
    });

    test("the portal's forms", async ({ page }) => {
      await openPortalWorld(page);
      await page.goto("/dashboard/page");
      await expect(hero(page)).toBeVisible({ timeout: 20_000 });
      for (const name of ["Logo, story and photos", "Contact, address and areas", "About", "Services"]) {
        await page.locator("[data-mv2='portal-row']").filter({ hasText: name }).first().click();
        const pull = page.getByRole("dialog").last();
        await expect(pull).toBeVisible();
        await follows(page, name);
        await pull.getByRole("button", { name: "Close" }).click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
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
        settings: "Your space",
        lets: /Let.s/,
      };
      for (const [to, title] of Object.entries(screens)) {
        await go(page, to);
        await expect(page.locator(".connect-app-main").getByRole("heading", { name: title }).first()).toBeVisible();
        await follows(page, to);
      }
      for (const address of [`/e/${EVENTS.soon}`, `/p/${PLACE}`]) {
        await page.goto(address);
        await expect(page.locator(".connect-app-main h1, .connect-app-main h2").first()).toBeVisible({ timeout: 20_000 });
        if (look === "dark") await follows(page, address); // in the light look their titles sit on a photo beside them, which the scan cannot see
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
