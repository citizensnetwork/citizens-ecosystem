import { test, expect, type Page } from "@playwright/test";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, fixtureImageUrl, FIXED_NOW, type MapSeed } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  THE Contributor profile page. Contributors stay a profile state: never a pin.
// ════════════════════════════════════════════════════════════════════

const DAY = 86_400_000;

/** Three Contributors: [0] has a place and an event, [1] has only a PAST event, [2] has nothing at all. */
function seed3(): MapSeed {
  const seed = smallSeed(FIXED_NOW);
  const cs = seed.contributors as { id: string; full_name: string }[];
  (seed.places as { created_by: string }[]).forEach((p) => { p.created_by = cs[0].id; });
  const events = seed.events as unknown as Record<string, unknown>[];
  events.forEach((e) => { e.created_by = cs[0].id; });
  const past: Record<string, unknown> = { ...events[0], id: "e0000000-0000-4000-8000-0000000000aa", title: "Last month's gathering", created_by: cs[1].id, date: new Date(FIXED_NOW - 30 * DAY).toISOString(), end_time: new Date(FIXED_NOW - 30 * DAY + 7_200_000).toISOString() };
  seed.events = [...events, past] as unknown as typeof seed.events;
  (cs[0] as Record<string, unknown>).followers = 1250;
  (cs[0] as Record<string, unknown>).has_moment = true;
  (cs[0] as Record<string, unknown>).gallery_urls = [fixtureImageUrl(1), fixtureImageUrl(2)];
  (cs[1] as Record<string, unknown>).followers = 999;
  return seed;
}

const social = {
  youtube: {
    title: "Fixture TV", url: "https://www.youtube.com/@fixturetv", handle: "fixturetv", verified: true,
    items: [1, 2, 3].map((n) => ({ id: "vid" + n, kind: "video", title: "Sunday sermon " + n, url: "https://www.youtube.com/watch?v=vid" + n, thumbnail: `https://i.ytimg.com/vi/vid${n}/mqdefault.jpg`, published_at: new Date(FIXED_NOW - n * DAY).toISOString(), starts_at: null })),
  },
  instagram: {
    title: "Fixture Insta", url: "https://www.instagram.com/fixtureinsta", handle: "fixtureinsta", verified: false,
    items: [{ id: "ig1", kind: "post", title: "Prayer night", url: "https://www.instagram.com/p/ig1", thumbnail: "https://i.ytimg.com/vi/ig1/mqdefault.jpg", published_at: new Date(FIXED_NOW - 4 * DAY).toISOString(), starts_at: null }],
  },
};

const moment = { id: "m0000000-0000-4000-8000-000000000001", body: "Open air service tonight at 18:00", image_url: null, created_at: new Date(FIXED_NOW - 3_600_000).toISOString(), expires_at: new Date(FIXED_NOW + 20 * 3_600_000).toISOString() };

test.describe("Contributor profile page", () => {
  async function openProfile(page: Page, i = 0) {
    const seed = seed3();
    await mockMapNetwork(page, seed);
    await mockContributorDetail(page, seed, { followers: 1250, social, services: ["Counselling", "Food parcels"], moments: [moment], past: 1 });
    await openMap(page, "/?map=v2", 5);
    await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("profile", { id }), (seed.contributors[i] as { id: string }).id);
    const profile = page.locator("[data-screen='profile']");
    await expect(profile.getByRole("heading", { level: 1, name: `Fixture Fellowship ${i + 1}` })).toBeVisible({ timeout: 15_000 });
    return profile;
  }

  test("the verified mark is a tick in a circle, not a pill", async ({ page }) => {
    const profile = await openProfile(page);
    const tick = profile.locator("[data-mv2='cp-tick']");
    await expect(tick).toHaveAttribute("aria-label", "Verified");
    const box = (await tick.boundingBox())!;
    expect(Math.abs(box.width - box.height)).toBeLessThan(1);
    expect(await tick.evaluate((el) => getComputedStyle(el).borderRadius)).not.toBe("0px");
    await expect(tick).toHaveText("");
  });

  test("Profile: social logos first, then what they own, services and the photos; Socials holds the notes, posts and connected accounts", async ({ page }) => {
    const profile = await openProfile(page);
    const panel = profile.locator("[data-mv2='cp-panel']");
    await expect(panel.locator("> :first-child")).toHaveAttribute("data-mv2", "cp-socials");
    const logos = panel.locator("[data-mv2='cp-social']");
    await expect(logos).toHaveCount(2);
    for (const a of await logos.all()) {
      await expect(a).toHaveAttribute("href", /^https:\/\//);
      await expect(a).toHaveAttribute("rel", "noopener noreferrer");
      await expect(a).toHaveAttribute("target", "_blank");
    }
    await expect(panel.locator("[data-section='services']")).toContainText("Counselling");
    await expect(panel.locator("[data-section='today'], [data-section='social-posts']")).toHaveCount(0);
    const order = await panel.evaluate((el) => Array.from(el.children).map((c) => c.getAttribute("data-section") || c.getAttribute("data-mv2")));
    expect(order.indexOf("cp-socials")).toBeLessThan(order.indexOf("places"));
    expect(order.indexOf("places")).toBeLessThan(order.indexOf("services"));
    await profile.getByRole("tab", { name: "Socials" }).click();
    await expect(panel.locator("[data-section='today']")).toContainText("Open air service tonight");
    const strip = panel.locator("[data-section='social-posts']");
    // each account is folded away behind its own icon and name until somebody opens it (founder, 2026-12-29)
    await expect(strip.locator("[data-mv2='row-fold'][aria-expanded='false'] svg").first()).toBeVisible();
    await expect(strip).not.toContainText("Sunday sermon 1");
    await strip.locator("[data-mv2='row-fold']").first().click();
    await expect(strip).toContainText("Sunday sermon 1");
    await expect(strip.locator("a[href^='https://www.youtube.com/watch']").first()).toHaveAttribute("rel", /noopener/);
    await expect(strip.locator("iframe")).toHaveCount(0);
    await expect(strip.locator("[data-mv2='cp-strip']")).toHaveCount(2);
  });

  test("the activity sits in the profile as quiet rows: nothing to press, no pill", async ({ page }) => {
    const profile = await openProfile(page);
    const list = profile.locator("[data-section='contributions'] [data-mv2='cp-badges']");
    await expect(list).toBeVisible();
    await expect(list.locator("button, a, [role='button']")).toHaveCount(0);
    const li = list.locator("li").first();
    const css = await li.evaluate((el) => { const s = getComputedStyle(el); return { border: s.borderTopWidth, radius: s.borderTopLeftRadius, cursor: s.cursor, bg: s.backgroundColor }; });
    expect(css.border).toBe("0px");
    expect(css.radius).toBe("0px");
    expect(css.cursor).toBe("default");
    expect(css.bg).toBe("rgba(0, 0, 0, 0)");
    await expect(profile.locator("[data-mv2='cp-hero'] [data-mv2='cp-badges']")).toHaveCount(0);
  });

  test("followers: 1.2k from 1,250, and the exact figure is never printed", async ({ page }) => {
    const profile = await openProfile(page);
    await expect(profile.locator("[data-mv2='cp-facts'] [data-mv2='followers']")).toHaveText("1.2k followers");
    expect(await profile.innerText()).not.toMatch(/1,?250/);
  });

  test("the live note rings the logo", async ({ page }) => {
    const profile = await openProfile(page);
    await expect(profile.locator("[data-mv2='cp-logo'] [data-mv2='moment-ring']")).toBeVisible();
  });

  test("the Atmosphere switch: Profile and Socials; the page shows the places, events and photos in one flow", async ({ page }) => {
    const profile = await openProfile(page);
    await expect(profile.getByRole("tab")).toHaveText(["Profile", "Socials"]);
    await expect(profile.getByRole("heading", { name: /^Events \(\d+\)$/ })).toBeVisible();
    await expect(profile.locator("[data-section='places']")).toBeVisible();
    await expect(profile.locator("[data-section='gallery'] [data-mv2='tile-img']")).toHaveCount(2);
    await profile.getByRole("tab", { name: "Profile" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(profile.getByRole("tab", { name: "Socials" })).toBeFocused();
  });

  test("a Contributor with only past events lists them", async ({ page }) => {
    const profile = await openProfile(page, 1);
    await expect(profile.getByRole("heading", { name: "Past events (1)" })).toBeVisible();
    await expect(profile.getByRole("heading", { name: /^Events \(/ })).toHaveCount(0);
    await expect(profile).toContainText("Last month's gathering");
  });

  test("a Contributor with nothing connected shows no empty sections", async ({ page }) => {
    const seed = seed3();
    await mockMapNetwork(page, seed);
    await mockContributorDetail(page, seed, {});
    await openMap(page, "/?map=v2", 5);
    await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("profile", { id }), (seed.contributors[2] as { id: string }).id);
    const profile = page.locator("[data-screen='profile']");
    await expect(profile.getByRole("heading", { level: 1, name: "Fixture Fellowship 3" })).toBeVisible({ timeout: 15_000 });
    for (const s of ["services", "today", "social-posts", "team", "collaborates", "serve"]) await expect(profile.locator(`[data-section='${s}']`)).toHaveCount(0);
    await expect(profile.getByRole("tab")).toHaveCount(0);
    await expect(profile.locator("[data-mv2='followers']")).toHaveCount(0);
    await expect(profile.locator("[data-mv2='cp-socials']")).toHaveCount(0);
  });
});
