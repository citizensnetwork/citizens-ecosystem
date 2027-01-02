import { test, expect, type Page } from "@playwright/test";
import { mockMapNetwork, mockContributorDetail, openMap, smallSeed, fixtureImageUrl, FIXED_NOW, type MapSeed, openPinSheet } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  The News tab (tracker P1-07 / P1-05). The app reads `news_posts` straight
//  from Supabase with the anon client (public SELECT policy), and this suite
//  has no Supabase, so a stand-in client answers that one table: every query
//  chain resolves to the rows below, every other table to an empty list.
// ════════════════════════════════════════════════════════════════════

type Seed = MapSeed & { contributors: { id: string; physical_longitude: number; physical_latitude: number; contributor_slug: string; full_name: string }[] };

type Post = { id: string; contributor_id: string; title: string; body: string | null; image_url: string | null; post_date: string; created_at: string };

const BODY = [
  "Intro paragraph.",
  "",
  "• Item, 06:00–09:00",
  "See the full line-up: https://example.org/line-up.",
  "http://insecure.example/stay stays plain.",
  "javascript:alert(1) stays plain.",
  "**not markdown**",
].join("\n");

// Older notes, so the list is tall enough to scroll under the reader. Closing must not move that scroll.
const filler = (): Partial<Post>[] => Array.from({ length: 8 }, (_, i) => ({
  id: `pad${i}`,
  title: `Extra note ${i + 1}`,
  body: "Padding so the list can scroll.",
  image_url: null,
  post_date: "2026-09-01",
  created_at: new Date(FIXED_NOW - (20 + i) * 86_400_000).toISOString(),
}));

function postsFor(contributorId: string, extra: Partial<Post>[] = []): Post[] {
  const base = (over: Partial<Post>, i: number): Post => ({
    id: over.id || `n${i}`,
    contributor_id: contributorId,
    title: over.title || `Update ${i}`,
    body: over.body === undefined ? "A short note." : over.body,
    image_url: over.image_url === undefined ? null : over.image_url,
    post_date: over.post_date || "2026-10-10",
    created_at: over.created_at || new Date(FIXED_NOW - 3 * 3_600_000).toISOString(),
  });
  return extra.map((over, i) => base(over, i + 1));
}

async function installNews(page: Page, posts: Post[]) {
  await page.addInitScript((rows) => {
    const chain = (table: string): unknown =>
      new Proxy(function () {}, {
        get: (_t, p) => (p === "then" ? (res: (v: unknown) => void) => res({ data: table === "news_posts" ? rows : [], error: null }) : () => chain(table)),
        apply: () => chain(table),
      });
    (window as unknown as { CC_SUPABASE: unknown }).CC_SUPABASE = {
      from: chain,
      auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) },
      channel: () => ({ on() { return this; }, subscribe() { return this; } }),
      removeChannel() {},
    };
  }, posts);
}

const sheet = (page: Page) => page.locator("[data-mv2='sheet']");
// where every post of an organisation opens (citizens-posts.tsx, posts-view.tsx; founder, 2027-01-02)
const reader = (page: Page) => page.getByRole("dialog", { name: /^Posts from / });
const current = (page: Page) => reader(page).locator(".cz-post[data-on]");
const card = (page: Page) => sheet(page).locator("[data-mv2='card2'][data-news]").first();

async function openSheetNews(page: Page, seed: Seed, posts: Post[]) {
  const c = seed.contributors[2];
  await installNews(page, posts);
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { gallery: 0 });
  await openMap(page, "/?map=v2", 5);
  await page.evaluate(([lo, la]) => (window as unknown as { __ccMap: { jumpTo: (o: object, d: object) => void } }).__ccMap.jumpTo({ center: [lo, la], zoom: 15.5 }, { originalEvent: {} }), [c.physical_longitude, c.physical_latitude]);
  await openPinSheet(page, c.id);
  await expect(sheet(page)).toBeVisible();
  // Half clips the list (the scroller does not scroll there). Full shows the card.
  if (await sheet(page).getAttribute("data-wide") !== "1") {
    await sheet(page).locator("[data-mv2='handle']").click();
    await expect(sheet(page)).toHaveAttribute("data-snap", "full");
  }
  return c;
}

test.use({ viewport: { width: 390, height: 844 } });

test("News tab: newest first, with a plain 'posted' time, and the tab appears only because there are posts", async ({ page }) => {
  const seed = smallSeed(FIXED_NOW) as Seed;
  const c = seed.contributors[2]; // no events of its own
  const posts = [
    { id: "n1", contributor_id: c.id, title: "Older update", body: "Last week we cleaned the park.", image_url: null, post_date: "2026-10-03", created_at: new Date(FIXED_NOW - 7 * 86_400_000).toISOString() },
    { id: "n2", contributor_id: c.id, title: "Fresh update", body: "Doors open at nine.", image_url: null, post_date: "2026-10-10", created_at: new Date(FIXED_NOW - 3 * 3_600_000).toISOString() },
  ];
  await page.addInitScript((rows) => {
    const chain = (table: string): unknown =>
      new Proxy(function () {}, {
        get: (_t, p) => (p === "then" ? (res: (v: unknown) => void) => res({ data: table === "news_posts" ? rows : [], error: null }) : () => chain(table)),
        apply: () => chain(table),
      });
    (window as unknown as { CC_SUPABASE: unknown }).CC_SUPABASE = { from: chain, auth: { onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }), getSession: async () => ({ data: { session: null } }) }, channel: () => ({ on() { return this; }, subscribe() { return this; } }), removeChannel() {} };
  }, posts);
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { gallery: 0 });
  await openMap(page, "/?map=v2", 5);
  await page.evaluate(([lo, la]) => (window as unknown as { __ccMap: { jumpTo: (o: object, d: object) => void } }).__ccMap.jumpTo({ center: [lo, la], zoom: 15.5 }, { originalEvent: {} }), [c.physical_longitude, c.physical_latitude]);
  await openPinSheet(page, c.id);
  const sheet = page.locator("[data-mv2='sheet']");
  await expect(sheet).toBeVisible();

  await expect(sheet.getByRole("tab")).toHaveText(["News"]);
  const titles = await sheet.locator("[data-mv2='card2'][data-news] [data-mv2='row-title']").allTextContents();
  expect(titles).toEqual(["Fresh update", "Older update"]);
  await expect(sheet.locator("[data-mv2='card2'][data-news]").first()).toContainText("3 h ago");
  await expect(sheet.locator("[data-mv2='card2'][data-news]").last()).toContainText("3 Oct");
  await expect(sheet.locator("[data-mv2='post-more']").first()).toHaveText("Read more");
});

const rich = (): Partial<Post>[] => [{
  id: "fresh",
  title: "Fresh update",
  body: BODY,
  image_url: fixtureImageUrl(1),
  post_date: "2026-10-10",
  created_at: new Date(FIXED_NOW - 3 * 3_600_000).toISOString(),
}, {
  id: "older",
  title: "Older update",
  body: "Last week we cleaned the park.",
  image_url: null,
  post_date: "2026-10-03",
  created_at: new Date(FIXED_NOW - 7 * 86_400_000).toISOString(),
}];

const histIdx = (page: Page) => page.evaluate(() => {
  const s = history.state as { idx?: number } | null;
  return s && typeof s.idx === "number" ? s.idx : -1;
});

async function openReader(page: Page) {
  const url = page.url();
  const snap = await sheet(page).getAttribute("data-snap");
  const idx = await histIdx(page);
  await card(page).click();
  await expect(reader(page)).toBeVisible();
  expect(page.url()).toBe(url);
  // Scroll while the reader is open. Closing must put nothing back and take nothing away.
  const scroll = await sheet(page).locator("[data-mv2='scroller']").evaluate((el) => {
    el.scrollTop = 48;
    return el.scrollTop;
  });
  return { snap, scroll, url, idx };
}

async function sheetUnchanged(page: Page, snap: string | null, scroll: number, url: string, idx: number) {
  await expect(reader(page)).toHaveCount(0);
  // A button or Escape close pops its own history entry on the next task. Wait for that
  // before opening the reader again, or the new guard adopts an entry that is about to disappear.
  await expect.poll(() => histIdx(page)).toBe(idx);
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toHaveAttribute("data-snap", snap || "");
  await expect(sheet(page).getByRole("tab", { name: "News" })).toHaveAttribute("aria-selected", "true");
  expect(await sheet(page).locator("[data-mv2='scroller']").evaluate((el) => el.scrollTop)).toBe(scroll);
  expect(scroll).toBeGreaterThan(0);
  expect(page.url()).toBe(url);
  await expect(card(page)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("");
  expect(await page.evaluate(() => document.getElementById("root")?.hasAttribute("inert"))).toBe(false);
}

test("tapping a news card opens that post, and every close leaves the sheet where it was", async ({ page }) => {
  const seed = smallSeed(FIXED_NOW) as Seed;
  const c = seed.contributors[2];
  await openSheetNews(page, seed, postsFor(c.id, rich().concat(filler())));
  await expect(card(page)).toHaveAttribute("aria-haspopup", "dialog");

  const opened = await openReader(page);
  const dialog = reader(page);
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(dialog.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await expect(dialog.locator(".cz-who b")).toHaveText(c.full_name);
  await expect(current(page).locator("h2")).toHaveText("Fresh update");
  const body = await current(page).locator(".so-text").innerText();
  expect(body).toContain("\n\n");
  expect(body).toContain("• Item, 06:00–09:00");
  const link = current(page).locator(".so-text a");
  await expect(link).toHaveCount(1);
  await expect(link).toHaveAttribute("href", "https://example.org/line-up");
  await expect(link).toHaveAttribute("target", "_blank");
  await expect(link).toHaveAttribute("rel", "noopener noreferrer");
  for (const plain of ["http://insecure.example/stay stays plain.", "javascript:alert(1) stays plain.", "**not markdown**"]) expect(body).toContain(plain);
  expect(await page.evaluate(() => document.documentElement.style.overflow)).toBe("hidden");
  expect(await page.evaluate(() => document.getElementById("root")?.inert)).toBe(true);

  // the focus never leaves it: round from the last control to the first and back
  await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  for (let i = 0; i < 40; i++) await page.keyboard.press("Tab");
  expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);

  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await sheetUnchanged(page, opened.snap, opened.scroll, opened.url, opened.idx);

  const again = await openReader(page);
  await page.keyboard.press("Escape");
  await sheetUnchanged(page, again.snap, again.scroll, again.url, again.idx);

  const third = await openReader(page);
  await page.goBack();
  await sheetUnchanged(page, third.snap, third.scroll, third.url, third.idx);
});

const top = (page: Page) => reader(page).locator(".cz-roll").evaluate((el) => {
  const on = el.querySelector<HTMLElement>(".cz-post[data-on]")!;
  return Math.round(on.getBoundingClientRect().top - el.getBoundingClientRect().top);
});

test.describe("on a Contributor's page", () => {
  const P = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
  const four = (): Partial<Post>[] => [1, 2, 3, 4].map((n) => ({ id: P(n), title: `Post ${n}`, body: n === 2 ? "A long line of it. ".repeat(120) : `Words of post ${n}.`, image_url: n === 3 ? fixtureImageUrl(1) : null, post_date: `2026-10-0${9 - n}`, created_at: new Date(FIXED_NOW - n * 86_400_000).toISOString() }));
  async function openPage(page: Page, path = "") {
    const seed = smallSeed(FIXED_NOW) as Seed;
    const c = seed.contributors[2];
    await installNews(page, postsFor(c.id, four()));
    await mockMapNetwork(page, seed);
    await mockContributorDetail(page, seed, { gallery: 0 });
    await page.goto(`/c/${c.contributor_slug}${path}?map=v2`);
    const profile = page.locator("[data-screen='profile']");
    await expect(profile.getByRole("heading", { level: 1, name: c.full_name, includeHidden: true })).toBeVisible({ timeout: 15_000 });
    return { c, profile };
  }

  test("the row is called Citizens Posts, its cards wear the crown, and the one pressed opens with the rest of them under it", async ({ page }) => {
    const { c, profile } = await openPage(page);
    await profile.getByRole("tab", { name: "Socials" }).click();
    await profile.getByRole("button", { name: "Citizens Posts" }).click();
    const cards = profile.locator("[data-social='citizens'] .so-card");
    await expect(cards).toHaveCount(4);
    await expect(cards.locator(".so-crown")).toHaveCount(4);
    await expect(cards.nth(1)).toHaveAttribute("href", `/c/${c.contributor_slug}/posts/${P(2)}`);
    await cards.nth(1).click();
    await expect(current(page).locator("h2")).toHaveText("Post 2");
    await expect.poll(() => top(page)).toBe(0);
    await expect(reader(page).locator(".cz-post")).toHaveCount(4);

    // a long one: what people do with it stays in reach, and an arrow reads on before it goes to the next
    await expect(current(page).getByRole("button", { name: "Share" })).toBeInViewport({ ratio: 1 });
    await page.keyboard.press("ArrowDown");
    await expect(current(page).locator("h2")).toHaveText("Post 2");
    await expect.poll(() => top(page)).toBeLessThan(-50);
    for (let i = 0; i < 12 && (await current(page).locator("h2").textContent()) === "Post 2"; i++) { await page.keyboard.press("ArrowDown"); await page.waitForTimeout(350); }
    await expect(current(page).locator("h2")).toHaveText("Post 3");
    await expect.poll(() => top(page)).toBe(0);
    await page.keyboard.press("ArrowDown");
    await expect(current(page).locator("h2")).toHaveText("Post 4");

    // on their own page already: the name only closes it
    await reader(page).locator(".cz-who").click();
    await expect(reader(page)).toHaveCount(0);
    await expect(cards.nth(1)).toBeFocused();
    expect(new URL(page.url()).pathname).toBe(`/c/${c.contributor_slug}`);
  });

  test("a shared link opens that post over the page, and closing it leaves the page", async ({ page }) => {
    await openPage(page, "/posts/" + P(3));
    await expect(current(page).locator("h2")).toHaveText("Post 3");
    await expect.poll(() => top(page)).toBe(0);
    await page.keyboard.press("Escape");
    await expect(reader(page)).toHaveCount(0);
    await expect(page.locator("[data-screen='profile'] h1")).toBeVisible();
  });

  test.describe("with a finger", () => {
    test.use({ hasTouch: true, isMobile: true, viewport: { width: 360, height: 640 } });
    test("a swipe up goes to the next post and stops there; its edge shows before that", async ({ page }) => {
      await openPage(page, "/posts/" + P(1));
      await expect(current(page).locator("h2")).toHaveText("Post 1");
      const next = reader(page).locator(".cz-post").nth(1);
      await expect(next).toBeInViewport();
      const cdp = await page.context().newCDPSession(page);
      const touch = (type: "touchStart" | "touchMove" | "touchEnd", y?: number) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y === undefined ? [] : [{ x: 180, y }] });
      await touch("touchStart", 540);
      for (let y = 510; y > 180; y -= 30) { await touch("touchMove", y); await page.waitForTimeout(12); }
      await touch("touchEnd");
      await expect(current(page).locator("h2")).toHaveText("Post 2");
      await expect.poll(() => top(page)).toBe(0);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    });
  });
});

test.describe("a wide screen with a fine pointer", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("it stands in the middle, with a button for the one before and the next", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    const c = seed.contributors[2];
    await openSheetNews(page, seed, postsFor(c.id, rich()));
    await expect(sheet(page)).toHaveAttribute("data-wide", "1");
    await card(page).click();
    const geom = await reader(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, right: window.innerWidth - r.right, width: r.width, bottom: window.innerHeight - r.bottom };
    });
    expect(Math.abs(geom.left - geom.right)).toBeLessThan(2);
    expect(geom.width).toBeLessThanOrEqual(520);
    expect(geom.bottom).toBeGreaterThanOrEqual(0);
    await expect(reader(page).getByRole("button", { name: "The one before" })).toBeDisabled();
    await reader(page).getByRole("button", { name: "The next one" }).click();
    await expect(current(page).locator("h2")).toHaveText("Older update");
    await page.mouse.click(6, 400);
    await expect(reader(page)).toHaveCount(0);
    await expect(sheet(page)).toHaveAttribute("data-wide", "1");
    await expect(card(page)).toBeFocused();
  });
});

test.describe("awkward posts at a phone width", () => {
  test.use({ viewport: { width: 375, height: 812 } });

  test("no image, a broken image, an empty body and a 5,000-character body stay inside the screen", async ({ page }) => {
    const seed = smallSeed(FIXED_NOW) as Seed;
    const c = seed.contributors[2];
    const long = ("Line of the weekly note. ".repeat(250)).slice(0, 5000);
    await page.route("**/broken-news.png", (route) => route.abort());
    await openSheetNews(page, seed, postsFor(c.id, [
      { id: "empty", title: "Empty body", body: "", image_url: null },
      { id: "plain", title: "No picture", body: "Just the words.", image_url: null },
      { id: "broken", title: "Broken picture", body: "The picture failed.", image_url: "https://broken.example/broken-news.png" },
      { id: "long", title: "A very long note", body: long, image_url: null },
    ]));

    const openNamed = async (title: string) => {
      await sheet(page).locator("[data-mv2='card2'][data-news]", { hasText: title }).click();
      await expect(current(page).locator("h2")).toHaveText(title);
    };

    await openNamed("Empty body");
    await expect(current(page).locator(".so-text, img")).toHaveCount(0);
    await page.keyboard.press("Escape");

    await openNamed("No picture");
    await expect(current(page).locator("img")).toHaveCount(0);
    await expect(current(page).locator(".so-text")).toHaveText("Just the words.");
    await page.keyboard.press("Escape");

    await openNamed("Broken picture");
    await expect(current(page).locator("img")).toHaveCount(0);
    await expect(current(page).locator("h2")).toBeVisible();
    await page.keyboard.press("Escape");

    await openNamed("A very long note");
    const fit = await reader(page).evaluate((el) => ({ bottom: el.getBoundingClientRect().bottom, view: window.innerHeight, wide: el.scrollWidth <= el.clientWidth, body: el.querySelector(".cz-post[data-on] .so-text")!.textContent!.length }));
    expect(fit.bottom).toBeLessThanOrEqual(fit.view + 1);
    expect(fit.wide).toBe(true);
    expect(fit.body).toBe(5000 - 1);      // the space at its end is not words
    await page.keyboard.press("Escape");
    await expect(sheet(page)).toBeVisible();
  });
});
