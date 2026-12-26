import { test, expect, type Page, type Route } from "@playwright/test";
import { FAKE_PROJECT, mockAppShell, signInToFakeProject } from "./support/fake-project";

// Founder, 2026-12-17: Contact lists Call, Email and WhatsApp as real links plus an in-app Message; Connect on an event opens a
// small pop-up (attend, be told, add to calendar); a device default in Settings can skip it; Add to calendar is one tap.

test.use({ bypassCSP: true });

const EVENT_ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
const PLACE_ID = "1b9d6bcd-bbfd-4b2d-9b5d-ab8dfbbd4bed";
const ORG_ID = "11111111-1111-4111-8111-000000000001";
const ME = { id: "22222222-2222-4222-8222-000000000002", email: "citizen@example.test", fullName: "Test Citizen" };
const start = new Date(Date.now() + 3 * 86_400_000).toISOString();

const EVENT = {
  id: EVENT_ID, title: "Hatfield Sunday Celebration", description: "A weekly gathering.", date: start, end_time: new Date(Date.parse(start) + 7_200_000).toISOString(),
  location: "1186 Burnett Street, Hatfield", category: "church-services", image_url: null, latitude: -25.74, longitude: 28.22, created_by: ORG_ID,
  created_at: new Date().toISOString(), volunteer_openings: false,
};
const place = (extra: Record<string, unknown>) => ({
  id: PLACE_ID, name: "Brooklyn Anchor Campus", description: "Open all week.", address: "212 Justice Mahomed Street", category: "churches-ministries",
  custom_category: null, image_url: null, open_hours: "Mon-Fri 08:00-17:00", latitude: -25.73, longitude: 28.25, created_by: ORG_ID, verified: true,
  status: "published", volunteer_openings: false, ...extra,
});
const CONTRIBUTOR = {
  id: ORG_ID, full_name: "Anchor Community Church", role: "contributor", contributor_kind: "ministry", category: "churches-ministries",
  contributor_slug: "anchor-community-church", bio: "A church family.", logo_url: null, avatar_url: null, contact_email: "hello@example.org",
  physical_address: "212 Justice Mahomed Street", physical_latitude: -25.72, physical_longitude: 28.2, no_fixed_location: false, gallery_urls: [], cover_photo_urls: [],
};

async function open(page: Page, placeRow: Record<string, unknown>) {
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, { user: ME, profile: { role: "citizen", contributor_status: "not_applied" } });
  await page.route("**/api/v1/events**", (r: Route) => r.fulfill({ json: { data: [EVENT], meta: {} } }));
  await page.route(`**/api/v1/events/${EVENT_ID}`, (r: Route) => r.fulfill({ json: { data: { ...EVENT, stats: {} }, meta: {} } }));
  await page.route("**/api/v1/places**", (r: Route) => r.fulfill({ json: { data: [placeRow], meta: {} } }));
  await page.route(/\/api\/v1\/contributors(\?|$)/, (r: Route) => r.fulfill({ json: { data: [CONTRIBUTOR], meta: {} } }));
  await page.route("**/api/v1/contributors/anchor-community-church", (r: Route) =>
    r.fulfill({ json: { data: { profile: CONTRIBUTOR, upcoming_events: [], past_events: [], places: [] } } }));
}

test.describe("Contact on a place", () => {
  test("lists Call, Email and WhatsApp as real links with the in-app Message last", async ({ page }) => {
    await open(page, place({ phone: "+27 12 555 0100", whatsapp_url: "https://wa.me/27125550100" }));
    await page.goto(`/p/${PLACE_ID}`);
    const screen = page.locator('[data-screen="place"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("button", { name: "Contact" }).click();
    const list = page.locator("[data-mv2='la-dialog']");
    await expect(list.getByRole("link", { name: "Call" })).toHaveAttribute("href", "tel:+27125550100");
    await expect(list.getByRole("link", { name: "Email" })).toHaveAttribute("href", "mailto:hello@example.org");
    const wa = list.getByRole("link", { name: "WhatsApp" });
    await expect(wa).toHaveAttribute("href", /^https:\/\/wa\.me\//);
    await expect(wa).toHaveAttribute("rel", /noopener/);
    const items = list.locator("li");
    await expect(items.last()).toContainText("Message in the app");
    await expect(items.last().getByRole("link")).toHaveCount(0);
  });

  test("a place with one link and no owner to message opens it directly", async ({ page }) => {
    await open(page, place({ phone: "+27 12 555 0100", created_by: null }));
    await page.goto(`/p/${PLACE_ID}`);
    const screen = page.locator('[data-screen="place"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await expect(screen.getByRole("link", { name: "Contact" })).toHaveAttribute("href", "tel:+27125550100");
    await expect(page.locator("[data-mv2='la-dialog']")).toHaveCount(0);
  });
});

test.describe("Connect on an event", () => {
  test("opens the pop-up; OK connects, and a calendar file downloads with the reminder", async ({ page }) => {
    await open(page, place({}));
    const rsvps: string[] = [];
    await page.route("**/api/rsvp", (r: Route) => { rsvps.push(r.request().method()); return r.fulfill({ json: { success: true } }); });
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("button", { name: "Connect", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Connect to this event" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("button").first()).toHaveText("OK");
    await dialog.getByLabel(/Add to my calendar/).check();
    await dialog.getByLabel("Remind me").selectOption("1d");
    const download = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "OK" }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("hatfield-sunday-celebration.ics");
    const text = (await (await file.createReadStream()).toArray()).map((b) => b.toString()).join("");
    expect(text).toContain("SUMMARY:Hatfield Sunday Celebration");
    expect(text).toContain("TRIGGER:-P1D");
    await expect(dialog).toHaveCount(0);
    await expect(screen.getByRole("button", { name: "Connected" })).toBeVisible();
    expect(rsvps).toEqual(["POST"]);
  });

  test("Escape closes the pop-up without connecting; a connected event disconnects in one tap", async ({ page }) => {
    await open(page, place({}));
    const rsvps: string[] = [];
    await page.route("**/api/rsvp", (r: Route) => { rsvps.push(r.request().method()); return r.fulfill({ json: { success: true } }); });
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.locator("[data-cc='dialog']")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-cc='dialog']")).toHaveCount(0);
    await expect(screen).toBeVisible();
    expect(rsvps).toEqual([]);
    await screen.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByRole("button", { name: "OK" }).click();
    await expect(screen.getByRole("button", { name: "Connected" })).toBeVisible();
    await screen.getByRole("button", { name: "Connected" }).click();
    await expect(page.locator("[data-cc='dialog']")).toHaveCount(0);
    await expect(screen.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
    expect(rsvps).toEqual(["POST", "DELETE"]);
  });

  test("'Do this every time' skips the pop-up next time, and Settings can turn the question back on", async ({ page }) => {
    await open(page, place({}));
    await page.route("**/api/rsvp", (r: Route) => r.fulfill({ json: { success: true } }));
    const prefPatches: unknown[] = [];
    await page.route("**/api/notifications/preferences", async (r: Route) => {
      if (r.request().method() === "PATCH") {
        prefPatches.push(r.request().postDataJSON());
        return r.fulfill({
          json: { success: true, updated: { notification_prefs: r.request().postDataJSON()?.notification_prefs || {} } },
        });
      }
      return r.fulfill({ json: { success: true } });
    });
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("button", { name: "Connect", exact: true }).click();
    await page.getByLabel(/Do this every time/).check();
    await page.getByRole("button", { name: "OK" }).click();
    await expect(screen.getByRole("button", { name: "Connected" })).toBeVisible();
    await expect.poll(() => prefPatches.length).toBeGreaterThan(0);
    expect(prefPatches.some((p) => (p as { notification_prefs?: { connect_ask?: boolean } }).notification_prefs?.connect_ask === false)).toBe(true);
    await screen.getByRole("button", { name: "Connected" }).click();
    await expect(screen.getByRole("button", { name: "Connect", exact: true })).toBeVisible();
    await screen.getByRole("button", { name: "Connect", exact: true }).click();
    await expect(page.locator("[data-cc='dialog']")).toHaveCount(0);
    await expect(screen.getByRole("button", { name: "Connected" })).toBeVisible();

    await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("settings"));
    await page.locator("[data-group='connect']").click();
    const row = page.locator("[data-setting='connect-default']");
    await expect(row).toBeVisible();
    await row.getByRole("switch", { name: "Ask me each time" }).click();
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem("cc_connect_pref_v1") || "{}").ask)).toBe(true);
    await expect.poll(() =>
      prefPatches.some((p) => (p as { notification_prefs?: { connect_ask?: boolean } }).notification_prefs?.connect_ask === true),
    ).toBe(true);
  });

  test("Add to calendar stands under More on the event page", async ({ page }) => {
    await open(page, place({}));
    await page.goto(`/e/${EVENT_ID}`);
    const screen = page.locator('[data-screen="event"]');
    await expect(screen).toBeVisible({ timeout: 15_000 });
    await screen.getByRole("button", { name: "More", exact: true }).click();
    const download = page.waitForEvent("download");
    await page.locator("[data-mv2='la-dialog']").getByRole("button", { name: "Add to calendar" }).click();
    expect((await download).suggestedFilename()).toMatch(/\.ics$/);
  });
});
