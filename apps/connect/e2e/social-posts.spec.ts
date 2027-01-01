import { test, expect, type Page } from "@playwright/test";
import { smallSeed, mockMapNetwork, mockContributorDetail, openMap, FIXED_NOW } from "./support/map-v2";

// ════════════════════════════════════════════════════════════════════
//  A connected account's posts and videos, in the row and opened (social-posts.tsx, social-view.tsx; founder, 2027-01-01): every
//  picture whole, in its own shape, and a video that plays in Connect, in the one frame the page's CSP lets its platform have.
// ════════════════════════════════════════════════════════════════════

const ago = (days: number) => new Date(FIXED_NOW - days * 86_400_000).toISOString();
const picture = (name: string) => `https://scontent.xx.fbcdn.net/${name}.svg`;
const social = {
  facebook: {
    title: "Fixture Page", url: "https://www.facebook.com/fixture", handle: "fixture", verified: true,
    items: [
      { id: "1_1", kind: "post", title: "Daily Thought", text: "Daily Thought\n\nBe still.\nKeep watering.", url: "https://www.facebook.com/1/posts/1", thumbnail: picture("400x500"), published_at: ago(1), starts_at: null },
      { id: "1_2", kind: "post", title: "Words on their own", url: "https://www.facebook.com/1/posts/2", thumbnail: null, published_at: ago(2), starts_at: null },
      { id: "1_3", kind: "video", title: "Good morning", url: "https://www.facebook.com/reel/3/", thumbnail: picture("360x640"), published_at: ago(3), starts_at: null },
    ],
  },
  youtube: {
    title: "Fixture TV", url: "https://www.youtube.com/@fixturetv", handle: "fixturetv", verified: false,
    items: ["aaaaaaaaaaa", "bbbbbbbbbbb"].map((id, n) => ({ id, kind: "video", title: "Sunday sermon " + (n + 1), url: "https://www.youtube.com/watch?v=" + id, thumbnail: picture("640x360"), published_at: ago(n + 1), starts_at: null })),
  },
};

async function openSocials(page: Page) {
  const seed = smallSeed(FIXED_NOW);
  await page.route("https://scontent.xx.fbcdn.net/**", (route) => {
    const [, w, h] = /(\d+)x(\d+)\.svg/.exec(route.request().url())!;
    return route.fulfill({ contentType: "image/svg+xml", body: `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="#456"/></svg>` });
  });
  for (const player of ["https://www.youtube-nocookie.com/embed/**", "https://www.facebook.com/plugins/video.php**"]) await page.route(player, (route) => route.fulfill({ contentType: "text/html", body: "<p>The player</p>" }));
  await mockMapNetwork(page, seed);
  await mockContributorDetail(page, seed, { social });
  await openMap(page, "/?map=v2", 5);
  await page.evaluate((id) => (window as unknown as { __cc: { go: (p: string, q: object) => void } }).__cc.go("profile", { id }), (seed.contributors[0] as { id: string }).id);
  await page.getByRole("tab", { name: "Socials" }).click();
  const posts = page.locator("[data-section='social-posts']");
  for (const fold of await posts.locator("[data-mv2='row-fold']").all()) await fold.click();
  return posts;
}
const opened = (page: Page) => page.getByRole("dialog", { name: /^From / });

for (const view of [{ width: 360, height: 640 }, { width: 1366, height: 768 }]) test.describe(`at ${view.width} wide`, () => {
  test.use({ viewport: view });

  test("every card has the height of its row and its picture's own shape, and only what plays has the play disc", async ({ page }) => {
    const posts = await openSocials(page);
    const facebook = posts.locator("[data-social='facebook'] .so-card");
    await expect(facebook).toHaveCount(3);
    const shape = (n: number) => facebook.nth(n).locator(".so-pic").evaluate((el) => { const r = el.getBoundingClientRect(); return { ratio: Math.round((r.width / r.height) * 100) / 100, height: Math.round(r.height) }; });
    await expect.poll(() => shape(0)).toEqual({ ratio: 0.8, height: 216 });
    await facebook.nth(2).scrollIntoViewIfNeeded();
    await expect.poll(() => shape(2)).toEqual({ ratio: 0.56, height: 216 });
    await expect(facebook.locator(".so-play")).toHaveCount(1);
    await expect(posts.locator("iframe, video")).toHaveCount(0);
  });

  test("a post opens with its whole picture and all its words, and goes back where it was", async ({ page }) => {
    const posts = await openSocials(page);
    const card = posts.getByRole("link", { name: /^Daily Thought/ });
    await card.click();
    await expect(opened(page)).toContainText("Keep watering.");
    const fits = await opened(page).evaluate((el) => {
      const img = el.querySelector(".so-shots img")!.getBoundingClientRect(), box = el.getBoundingClientRect(), foot = el.querySelector(".so-foot")!.getBoundingClientRect();
      return { wide: img.left >= box.left && img.right <= box.right, tall: img.bottom <= foot.top, whole: Math.abs(img.width / img.height - 0.8) < 0.02, sideways: el.scrollWidth <= el.clientWidth };
    });
    expect(fits).toEqual({ wide: true, tall: true, whole: true, sideways: true });
    await expect(opened(page).getByRole("link", { name: "See on Facebook" })).toHaveAttribute("href", "https://www.facebook.com/1/posts/1");
    await opened(page).getByRole("button", { name: "The next one" }).click();
    await expect(opened(page)).toContainText("Words on their own");
    await page.goBack();
    await expect(opened(page)).toHaveCount(0);
    await expect(card).toBeFocused();
  });

  test("a video plays in Connect, and the next one takes its place", async ({ page }) => {
    const posts = await openSocials(page);
    await posts.getByRole("link", { name: /^Sunday sermon 1/ }).click();
    const player = opened(page).locator("iframe");
    await expect(player).toHaveAttribute("src", /^https:\/\/www\.youtube-nocookie\.com\/embed\/aaaaaaaaaaa\?/);
    await expect(player.contentFrame().getByText("The player")).toBeVisible();
    const box = (await player.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(200);
    expect(box.height).toBeGreaterThanOrEqual(200);      // the least YouTube allows
    await opened(page).getByRole("button", { name: "Sunday sermon 2" }).click();
    await expect(player).toHaveCount(1);
    await expect(player).toHaveAttribute("src", /\/bbbbbbbbbbb\?/);
    await page.keyboard.press("Escape");
    await expect(page.locator("iframe[data-player]")).toHaveCount(0);
  });
});
