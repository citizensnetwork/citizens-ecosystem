import { expect, test } from "@playwright/test";
import { FIXED_NOW, mockMapNetwork, openMap, showEdgeArrows, smallSeed } from "./support/map-v2";

// The map's side arrows are hidden behind one switch (founder, 2026-12-22); this spec opens Explore or Me with them.
test.beforeEach(async ({ page }) => {
  await showEdgeArrows(page);
});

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

      // "exposed" when the card is clear; otherwise what is wrong, so a failed run says what covers the card and where.
      const unobscured = () => card.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const box = `card ${Math.round(rect.left)},${Math.round(rect.top)} ${Math.round(rect.width)}x${Math.round(rect.height)} ` +
          `in ${window.innerWidth}x${window.innerHeight}`;
        if (rect.width <= 0 || rect.height <= 0 || rect.left < 0 || rect.top < 0 ||
            rect.right > window.innerWidth || rect.bottom > window.innerHeight) return `outside the viewport: ${box}`;
        const x = rect.left + rect.width / 2;
        const name = (node: Element | null) => {
          if (!node) return "nothing";
          const mark = node.getAttribute("data-mv2") || node.getAttribute("data-svc") || (node.getAttribute("class") || "").slice(0, 40);
          const r = node.getBoundingClientRect();
          return `${node.tagName.toLowerCase()}[${mark}] ${Math.round(r.top)}-${Math.round(r.bottom)}`;
        };
        // Sample at top, centre and bottom, inside the card's rounded edges.
        const covered = [rect.top + 4, rect.top + rect.height / 2, rect.bottom - 4]
          .map((y) => ({ y: Math.round(y), hit: document.elementFromPoint(x, y) }))
          .filter(({ hit }) => !element.contains(hit))
          .map(({ y, hit }) => `y ${y}: ${name(hit)}`);
        return covered.length ? `covered: ${box}; ${covered.join("; ")}` : "exposed";
      });
      await expect(card).toBeFocused();
      await expect.poll(unobscured, { message: "the viewport and floating controls leave the final card exposed" }).toBe("exposed");
      await info.attach("explore-scroll-end.png", {
        body: await page.screenshot({ animations: "disabled" }),
        contentType: "image/png",
      });
      await page.keyboard.press("Enter");
      await expect(explore.locator("[data-mv2='xs-preview']")).toBeVisible();
    });
  });
}
