import { test, expect, type Page } from "@playwright/test";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, openExploreAll, fixtureImageUrl, FIXED_NOW, type MapSeed } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  The Explore kind switch (All / Events / Places / Contributors), the sticky Filter button, and THE Contributor profile page.
//  Contributors stay a profile state: never a pin. A tap on one lights only their places and events; the second tap opens the page.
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

async function openContributorsTab(page: Page, seed: MapSeed = seed3()) {
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { followers: 1250, social, services: ["Counselling", "Food parcels"], moments: [moment], past: 1 });
  await openMap(page, "/?map=v2", 5);
  await openExploreAll(page);
  await page.getByRole("tab", { name: "Contributors" }).click();
  return seed;
}

test.describe("Explore kind switch", () => {
  test("All / Events / Places / Contributors sit in a sticky bar with the round Filter at its right", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    const bar = page.locator("[data-mv2='xsbar']");
    await expect(bar.getByRole("tab")).toHaveText(["All", "Events", "Places", "Contributors"]);
    await expect(bar.getByRole("tab", { name: "All" })).toHaveAttribute("aria-selected", "true");
    const btn = bar.getByRole("button", { name: "Choose a category" });
    await expect(btn).toBeVisible();
    const sw = (await bar.locator("[data-mv2='xswitch']").boundingBox())!;
    const bt = (await btn.boundingBox())!;
    expect(bt.x).toBeGreaterThan(sw.x);
    expect(Math.abs(bt.width - bt.height)).toBeLessThan(1);
  });

  test("on a phone the switch is in the fully raised pull-up: the gold chevron twice (rest, Where to…, switch)", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    const host = page.locator("[data-mv2='explore-host']");
    const nudge = page.locator("[data-mv2='explore-nudge']");
    await expect(host).toHaveAttribute("data-mode", "rest");
    await expect(page.locator("[data-mv2='xswitch']")).toHaveCount(0);
    await nudge.click();
    await expect(host).toHaveAttribute("data-mode", "strip");
    await expect(page.locator("[data-mv2='xswitch']")).toHaveCount(0);
    await nudge.click();
    await expect(host).toHaveAttribute("data-mode", "open");
    await expect(page.locator("[data-mv2='xsbar']").getByRole("tab")).toHaveText(["All", "Events", "Places", "Contributors"]);
  });

  test("the bar rests under Where to… and stays at the top of the panel once the list scrolls under it", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    await page.getByRole("tab", { name: "Places" }).click();
    const scroller = page.locator("[data-mv2='explore-scroll']");
    const before = (await page.locator("[data-mv2='xsbar']").boundingBox())!;
    await page.locator("[data-mv2='xlist']").evaluate((el) => { const pad = document.createElement("div"); pad.style.height = "2000px"; el.appendChild(pad); });
    await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const top = (await scroller.boundingBox())!.y;
    const after = (await page.locator("[data-mv2='xsbar']").boundingBox())!;
    expect(before.y).toBeGreaterThan(top + 40);
    expect(after.y).toBeLessThanOrEqual(top + 2);
  });

  test("Events and Places are vertical lists, never carousels", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    for (const [tab, n] of [["Events", 2], ["Places", 3]] as const) {
      await page.getByRole("tab", { name: tab }).click();
      const rows = page.locator("[data-mv2='xlist'] [data-mv2='xlrow']");
      await expect(rows).toHaveCount(n);
      expect(await page.locator("[data-mv2='xlist'] [data-mv2='xrow']").count()).toBe(0);
      const a = (await rows.nth(0).boundingBox())!;
      const b = (await rows.nth(1).boundingBox())!;
      expect(b.y).toBeGreaterThan(a.y);
      expect(Math.abs(b.x - a.x)).toBeLessThan(2);
    }
  });

  test("the bar, and so the Filter, sits directly under the Where to… strip", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    for (const kind of ["All", "Places", "Contributors"]) {
      await page.getByRole("tab", { name: kind }).click();
      const where = (await page.locator("[data-mv2='where-block']").boundingBox())!;
      const bar = (await page.locator("[data-mv2='xsbar']").boundingBox())!;
      expect(bar.y).toBeGreaterThanOrEqual(where.y + where.height - 1);
      expect(bar.y - (where.y + where.height)).toBeLessThan(40);
      await expect(page.getByRole("button", { name: "Choose a category" })).toBeVisible();
    }
  });

  test("the Filter offers the category groups, the same list as the map's search bar", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await page.getByRole("textbox", { name: "Search events, places, people…" }).click();
    const search = page.getByRole("radiogroup", { name: "Filter the map by category" }).locator("[data-mv2='filter-row']");
    const searchList = await search.evaluateAll((els) => els.map((e) => [e.getAttribute("data-group"), (e.textContent || "").trim()]));
    expect(searchList.length).toBeGreaterThan(3);
    await page.getByRole("button", { name: "Close search" }).click().catch(() => undefined);
    await openExploreAll(page);
    await page.getByRole("button", { name: "Choose a category" }).click();
    const chips = page.locator("[data-mv2='xfilter-row'] [data-mv2='xfilter-chip']");
    const panelList = await chips.evaluateAll((els) => els.slice(1).map((e) => [e.getAttribute("data-group"), (e.textContent || "").trim()]));
    expect(panelList).toEqual(searchList);
    await expect(chips.first()).toContainText("All categories");
  });

  test("the Filter takes the bar's place with the groups and an X; a choice narrows only this panel's list", async ({ page }) => {
    const seed = seed3();
    await mockMapNetwork(page, seed);
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    await page.getByRole("tab", { name: "Places" }).click();
    const rowsLoc = page.locator("[data-mv2='xlist'] [data-mv2='xlrow']");
    const all = await rowsLoc.count();
    const pins = await page.locator(".mv2-pin").count();
    const group = await page.evaluate((cat) => (window as unknown as { MapV2Explore: { groupOf: (i: unknown) => string } }).MapV2Explore.groupOf({ category: cat }), (seed.places[0] as { category: string }).category);
    expect(group).not.toBe("");
    await page.getByRole("button", { name: "Choose a category" }).click();
    const row = page.locator("[data-mv2='xfilter-row']");
    await expect(row).toBeVisible();
    await expect(page.locator("[data-mv2='xswitch']")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Close the category choice" })).toHaveAttribute("aria-expanded", "true");
    await row.locator(`[data-group='${group}']`).click();
    await expect(row).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Places" })).toBeVisible();
    const some = await rowsLoc.count();
    expect(some).toBeGreaterThan(0);
    expect(some).toBeLessThanOrEqual(all);
    await expect(page.locator("[data-mv2='xfilter-note']")).toBeVisible();
    await expect(page.locator("[data-mv2='xfilter-btn'][data-on]")).toHaveCount(1);
    // separate from the map and from Where to…: no pin dimmed or dropped, no map filter chip, no Where to… tile chosen
    expect(await page.locator(".mv2-pin").count()).toBe(pins);
    await expect(page.locator("[data-mv2='filter-chip']")).toHaveCount(0);
    await expect(page.locator("[data-mv2='explore']")).toHaveAttribute("data-open", "");
    await expect(page.locator("[data-mv2='where-block'] [data-mv2='explore-tile'][aria-selected='true']")).toHaveCount(0);
    // a group with nothing says so; the line under the bar clears the choice
    const other = await page.evaluate((g) => (window as unknown as { MapV2Explore: { GROUPS: string[] } }).MapV2Explore.GROUPS.filter((x) => x !== g), group);
    await page.getByRole("button", { name: "Choose a category" }).click();
    for (const g of other) {
      await page.locator(`[data-mv2='xfilter-row'] [data-group='${g}']`).click();
      if ((await rowsLoc.count()) === 0) { await expect(page.locator("[data-mv2='explore-empty']")).toContainText("Nothing in"); break; }
      await page.getByRole("button", { name: "Choose a category" }).click();
    }
    await page.locator("[data-mv2='xfilter-note'] button").click();
    await expect(page.locator("[data-mv2='xfilter-note']")).toHaveCount(0);
    expect(await rowsLoc.count()).toBe(all);
  });

  test("Where to… and the panel's Filter do not touch each other", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    await page.getByRole("button", { name: "Choose a category" }).click();
    await page.locator("[data-mv2='xfilter-row'] [data-group='worship']").click();
    await expect(page.locator("[data-mv2='where-block'] [data-mv2='explore-tile']").first()).toBeVisible();
    await expect(page.locator("[data-mv2='filter-chip']")).toHaveCount(0);
    // choosing a Where to… tile filters the map and leaves the panel's own choice alone
    await page.locator("[data-mv2='where-block'] [data-mv2='explore-tile']").first().click();
    await expect(page.locator("[data-mv2='filter-chip']")).toBeVisible();
    await page.locator("[data-mv2='filter-chip-x']").click();
    await openExploreAll(page);
    await expect(page.locator("[data-mv2='xfilter-btn'][data-on]")).toHaveCount(1);
  });

  test("Escape closes the category choice first, then the panel", async ({ page }) => {
    await mockMapNetwork(page, seed3());
    await openMap(page, "/?map=v2", 5);
    await openExploreAll(page);
    await page.getByRole("button", { name: "Choose a category" }).click();
    await page.keyboard.press("Escape");
    await expect(page.locator("[data-mv2='xfilter-row']")).toHaveCount(0);
    await expect(page.locator("[data-mv2='explore']")).toHaveAttribute("data-open", "");
  });
});

test.describe("Contributors list", () => {
  test("lists everyone: with a place, with only past events, and with nothing yet", async ({ page }) => {
    const seed = await openContributorsTab(page);
    const rows = page.locator("[data-mv2='xlist'] [data-mv2='xcrow']");
    await expect(rows).toHaveCount(seed.contributors.length);
    const by = (i: number) => page.locator(`[data-mv2='xcrow'][data-explore-id='${(seed.contributors[i] as { id: string }).id}']`);
    await expect(by(0)).toContainText("3 places");
    await expect(by(1)).toContainText("1 past event");
    await expect(by(1)).not.toContainText("upcoming");
    await expect(by(2)).toContainText("No places or events yet");
    await expect(page.locator("[data-mv2='xlist-note']")).toContainText(/Nearest/);
  });

  test("followers show from 1,000 only, abbreviated; the live note rings the avatar", async ({ page }) => {
    const seed = await openContributorsTab(page);
    const by = (i: number) => page.locator(`[data-mv2='xcrow'][data-explore-id='${(seed.contributors[i] as { id: string }).id}']`);
    await expect(by(0).locator("[data-mv2='followers']")).toHaveText("1.2k followers");
    await expect(by(1).locator("[data-mv2='followers']")).toHaveCount(0);
    await expect(by(0).locator("[data-mv2='moment-ring']")).toHaveCount(1);
    await expect(by(1).locator("[data-mv2='moment-ring']")).toHaveCount(0);
    expect(await page.locator("[data-mv2='xlist']").innerText()).not.toMatch(/1,?250|\b999\b/);
  });

  test("a Contributor is never a pin", async ({ page }) => {
    await openContributorsTab(page);
    await expect(page.locator("[data-cc-pin='contributor']")).toHaveCount(0);
  });

  test("first tap lights only their places and events; the second opens the profile page", async ({ page }) => {
    const seed = await openContributorsTab(page);
    const id = (seed.contributors[0] as { id: string }).id;
    await page.locator(`[data-mv2='xcrow'][data-explore-id='${id}']`).click();
    const explore = page.locator("[data-mv2='explore']");
    await expect(explore).toHaveAttribute("data-mode", "focus");
    const focus = page.locator("[data-mv2='xfocus'][data-focus='contrib']");
    await expect(focus).toContainText("Tap again to open the profile");
    await expect(focus).toContainText("lit on the map");
    await expect(page.locator("[data-mv2='filter-chip']")).toContainText("Fixture Fellowship 1");
    await focus.locator("[data-mv2='xcrow']").click();
    await expect(page.locator("[data-screen='profile']").getByRole("heading", { level: 1, name: "Fixture Fellowship 1" })).toBeVisible({ timeout: 15_000 });
  });

  test("a Contributor with nothing on the map says so, and Back returns to the list", async ({ page }) => {
    const seed = await openContributorsTab(page);
    const id = (seed.contributors[2] as { id: string }).id;
    await page.locator(`[data-mv2='xcrow'][data-explore-id='${id}']`).click();
    const focus = page.locator("[data-mv2='xfocus'][data-focus='contrib']");
    await expect(focus).toContainText("Nothing of theirs is on the map");
    await focus.locator("[data-mv2='xfocus-back']").click();
    await expect(page.locator("[data-mv2='explore']")).toHaveAttribute("data-open", "");
    await expect(page.locator("[data-mv2='xlist'] [data-mv2='xcrow']")).toHaveCount(seed.contributors.length);
  });
});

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
