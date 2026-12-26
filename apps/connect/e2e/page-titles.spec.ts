import { test, expect } from "@playwright/test";
import { mockMapNetwork, openMap } from "./support/map-v2";

// A long page title wraps instead of being cut, and the page's action takes its own row at 400 px or less (QA 2026-11-25, CCQA-0008).

test.describe("phone hierarchy", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const width of [360, 390]) {
    test(`a long page title wraps instead of being cut at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await mockMapNetwork(page);
      await openMap(page, "/", 1);
      await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("community"));
      const header = page.locator("[data-cc='page-header']").first();
      await expect(header).toBeVisible();
      const cut = await header.locator("h2").evaluate((el) => getComputedStyle(el).textOverflow === "ellipsis" && el.scrollWidth > el.clientWidth);
      expect(cut).toBe(false);
      const action = header.locator("[data-cc='page-header-action']");
      if (await action.count()) {
        const a = (await action.boundingBox())!;
        const t = (await header.locator("h2").boundingBox())!;
        expect(a.y).toBeGreaterThanOrEqual(t.y + t.height - 1); // its own row, under the title
      }
    });
  }
});
