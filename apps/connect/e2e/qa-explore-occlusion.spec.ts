import { expect, test } from "@playwright/test";
import { FIXED_NOW, mockMapNetwork, openMap, smallSeed } from "./support/map-v2";

for (const viewport of [{ width: 320, height: 740 }, { width: 390, height: 844 }]) {
  test.describe(`Explore at ${viewport.width}px`, () => {
    test.use({ viewport, hasTouch: true, isMobile: true });

    test("CC-06 the final Explore card is reachable at the end of the list", async ({ page }, info) => {
      await mockMapNetwork(page, smallSeed(FIXED_NOW));
      await openMap(page);
      await page.locator("[data-mv2='xs-edge'][data-side='right']").tap();
      const explore = page.locator("[data-screen='explore']");
      await expect(explore.getByRole("heading", { level: 1 })).toHaveText("Explore.");
      const card = explore.locator("[data-mv2='xs-card']").last();
      await expect(card).toBeVisible();
      await explore.locator("[data-mv2='xs-scroll']").evaluate((scroller) => { scroller.scrollTop = scroller.scrollHeight; });
      await card.focus();

      const unobscured = () => card.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0 || rect.left < 0 || rect.top < 0 ||
            rect.right > window.innerWidth || rect.bottom > window.innerHeight) return false;
        const x = rect.left + rect.width / 2;
        // Sample at top, centre and bottom, inside the card's rounded edges.
        return [rect.top + 4, rect.top + rect.height / 2, rect.bottom - 4]
          .every((y) => element.contains(document.elementFromPoint(x, y)));
      });
      await expect(card).toBeFocused();
      await expect.poll(unobscured, { message: "the viewport and floating controls leave the final card exposed" }).toBe(true);
      await info.attach("explore-scroll-end.png", {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      await page.keyboard.press("Enter");
      await expect(explore.locator("[data-mv2='xs-preview']")).toBeVisible();
    });
  });
}
