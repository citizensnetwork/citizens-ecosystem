import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { FIXED_NOW, mockMapNetwork, openMap, smallSeed } from "./support/map-v2";

const profiles = [
  { id: "CC-X01-desktop", width: 1280, height: 900, touch: false },
  { id: "CC-X01-mobile", width: 390, height: 844, touch: true },
];

for (const { id, width, height, touch } of profiles) {
  test.describe(id, () => {
    test.use({ viewport: { width, height }, hasTouch: touch, isMobile: touch });

    test("find a listing from the map, return focus, and recover from an empty result", async ({ page, browserName }, info) => {
      const startedAt = new Date().toISOString();
      let pageErrors = 0;
      let failedRequests = 0;
      page.on("pageerror", () => { pageErrors += 1; });
      page.on("requestfailed", () => { failedRequests += 1; });

      await mockMapNetwork(page, smallSeed(FIXED_NOW));
      await openMap(page);
      const files: string[] = [];
      const screenshot = async (name: string) => {
        const filename = `${name}.png`;
        await page.screenshot({ path: info.outputPath(filename), animations: "disabled" });
        files.push(filename);
      };
      await screenshot("01-map");

      const edge = page.locator("[data-mv2='xs-edge'][data-side='right']");
      const target = await edge.boundingBox();
      const started = performance.now();
      if (touch) await edge.tap();
      else await edge.click();
      const explore = page.locator("[data-screen='explore']");
      await expect(explore.getByRole("heading", { level: 1 })).toHaveText("Explore.");
      const exploreVisibleMs = Math.round(performance.now() - started);
      await screenshot("02-explore");

      const card = explore.locator("[data-mv2='xs-card']").first();
      const previewStarted = performance.now();
      if (touch) await card.tap();
      else await card.click();
      const preview = page.locator("[data-mv2='xs-preview']");
      await expect(preview).toBeVisible();
      const previewVisibleMs = Math.round(performance.now() - previewStarted);
      const close = preview.getByRole("button", { name: "Close" });
      await expect(close).toBeFocused();
      await screenshot("03-preview");

      await page.keyboard.press("Escape");
      await expect(preview).toHaveCount(0);
      await expect(card).toBeFocused();
      await screenshot("04-focus-return");

      await explore.getByRole("button", { name: "Events", exact: true }).click();
      const results = explore.locator("[data-mv2='xs-results']");
      await expect(results.getByText("Fixture Gathering 1", { exact: true })).toBeVisible();
      await screenshot("05-event-filter");

      await explore.getByRole("searchbox", { name: "Search Explore" }).fill("no-synthetic-match");
      await expect(results.getByRole("heading", { name: "No matches here" })).toBeVisible();
      await screenshot("06-empty-search");
      await results.getByRole("button", { name: "Clear the search", exact: true }).click();
      await expect(results).toHaveCount(0);
      await screenshot("07-search-recovery");

      const nav = page.getByRole("navigation", { name: "Connect", exact: true });
      await nav.getByRole("button", { name: "Do", exact: true }).click();
      const doMenu = nav.getByRole("menu", { name: "Do", exact: true });
      await expect(doMenu).toBeVisible();
      await screenshot("08-do-menu");
      await doMenu.getByRole("menuitem", { name: "Kingdom Projects", exact: true }).click();
      await expect(page.locator("[data-screen='community']")).toBeVisible();
      await screenshot("09-kingdom-projects");
      await nav.getByRole("button", { name: "Me", exact: true }).click();
      await expect(page.locator(".me-page")).toBeVisible();
      await screenshot("10-me");

      const summary = {
        scenarioId: id,
        outcome: "pass",
        environment: "local-mocked",
        browser: browserName,
        viewport: { width, height, touch },
        revision: process.env.GITHUB_SHA,
        runId: process.env.GITHUB_RUN_ID,
        attempt: process.env.GITHUB_RUN_ATTEMPT,
        playwrightRetry: info.retry,
        startedAt,
        durationMs: Date.now() - Date.parse(startedAt),
        expected: "Open a listing preview, restore card focus, filter events, recover from an empty search, and reach Projects and Me.",
        actual: "The preview opened, Escape restored focus, an event was listed, clearing restored Explore, and Projects and Me opened.",
        interactions: 9,
        exploreVisibleMs,
        previewVisibleMs,
        exploreTargetCssPx: target && { width: target.width, height: target.height },
        pageErrors,
        failedRequests,
        screenshots: files,
      };
      const json = JSON.stringify(summary, null, 2);
      await info.attach("journey.json", { body: json, contentType: "application/json" });
      const output = process.env.CONNECT_QA_EXPERIENCE_DIR;
      if (output) {
        const dir = join(output, id);
        await mkdir(dir, { recursive: true });
        for (const file of files) await copyFile(info.outputPath(file), join(dir, file));
        await writeFile(join(dir, "journey.json"), json + "\n");
      }
      console.log("CONNECT_QA_JOURNEY " + JSON.stringify(summary));
    });
  });
}
