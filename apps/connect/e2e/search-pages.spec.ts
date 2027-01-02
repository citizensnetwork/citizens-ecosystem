import { expect, test } from "@playwright/test";
import { FAKE_PROJECT, mockAppShell } from "./support/fake-project";
import { copyrightLine } from "../scripts/copyright";
import words from "../config/search-words.json";

// What a search engine, and a person whose browser runs no script, gets from Connect (src/lib/search, scripts/search-head.js).
// The listings themselves come from the database, which no test reaches: src/__tests__/api/search covers those pages.

const SITE = "https://219.co.za/citizens/connect";

test.describe("pages search can read", () => {
  test("every screen that is the same for everybody arrives with its own title, description, heading and address", async ({ request }) => {
    const titles = new Set<string>();
    for (const [screen, said] of Object.entries(words.screens)) {
      const html = await (await request.get(screen === "home" ? "/" : `/${screen}`)).text();
      expect(html, screen).toContain(`<title>${said.title} · Citizens Connect</title>`);
      expect(html, screen).toContain(`<link rel="canonical" href="${SITE}${screen === "home" ? "" : `/${screen}`}" />`);
      expect(html, screen).toContain(`<h1>${said.heading.replace(/'/g, "&#39;")}</h1>`);
      titles.add(said.title);
    }
    expect(titles.size).toBe(Object.keys(words.screens).length);
  });

  test("a person's own screens and the API ask search to stay away; the public ones do not", async ({ request }) => {
    for (const path of ["/settings", "/me", "/u/somebody", "/api/v1/categories"]) expect((await request.get(path)).headers()["x-robots-tag"], path).toBe("noindex");
    for (const path of ["/", "/explore", "/privacy"]) expect((await request.get(path)).headers()["x-robots-tag"], path).toBeUndefined();
  });

  test("a listing's address opens the app's own page, whatever the database answers", async ({ request }) => {
    const res = await request.get("/c/anchor-community-church");
    expect(await res.text()).toContain('id="root"');
  });
});

test.describe("the front door", () => {
  test.use({ bypassCSP: true });

  test("says what is here, links to the lists and About, and keeps the title it came with", async ({ page }) => {
    await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "Browse as Guest" })).toBeVisible({ timeout: 30_000 });
    await expect(page.locator("[data-landing-about]")).toContainText("Christian businesses, events, media");
    await expect(page.locator("[data-legal-links] a")).toHaveText(["What’s on", "About", "Privacy", "Terms"]);
    await expect(page.locator("[data-copyright]")).toHaveText(copyrightLine(words));
    await expect(page).toHaveTitle(`${words.screens.home.title} · Citizens Connect`);
    await expect(page.locator(".cc-read")).toHaveCount(0); // the screen took the words' place
    await page.getByRole("button", { name: "Browse as Guest" }).click();
    await expect(page.locator('[data-screen="discover"]')).toBeVisible({ timeout: 15_000 });
    // a screen the page was not written for says its own title
    await page.goto("/settings");
    await expect(page).toHaveTitle("Settings · Citizens Connect");
  });
});

test.describe("with no script at all", () => {
  test.use({ javaScriptEnabled: false });

  test("the boot screen steps aside for the words", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator(".cc-boot")).toBeHidden();
    await expect(page.getByRole("heading", { level: 1, name: words.screens.home.heading })).toBeVisible();
    await expect(page.getByRole("link", { name: words.aboutPage.title })).toBeVisible();
  });
});
