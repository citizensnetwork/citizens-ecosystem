import { copyFile, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import { a11yReport, guardProblems, scanA11y, type A11yScan } from "./support/a11y";
import { expectMapDetail, expectSnapshotDetail, mockMapFixture } from "./support/map-fixture";
import { FIXED_NOW, mockMapNetwork, openMap, showEdgeArrows, smallSeed } from "./support/map-v2";

// The map's side arrows are hidden behind one switch (founder, 2026-12-22); this spec opens Explore or Me with them.
test.beforeEach(async ({ page }) => {
  await showEdgeArrows(page);
});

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
      // a representative synthetic base map on the same MapTiler URLs (support/map-fixture.ts), so the screenshots can
      // be judged over streets and labels rather than a flat colour
      // fixtureMs: the fixture's own work (glyphs, routes, checks), not the map opening every run already waits for
      let fixtureMs = 0;
      const timed = async <T>(work: () => Promise<T>) => {
        const t0 = performance.now();
        try { return await work(); } finally { fixtureMs += performance.now() - t0; }
      };
      await timed(() => mockMapFixture(page));
      await openMap(page);
      const mapFixture = await timed(() => expectMapDetail(page));
      const files: string[] = [];
      const screenshot = async (name: string) => {
        const filename = `${name}.png`;
        await page.screenshot({ path: info.outputPath(filename), animations: "disabled" });
        files.push(filename);
      };
      // accessibility sampling: three states a profile, recorded (support/a11y.ts); advisory except the guarded rules,
      // which are asserted at the very end, after the evidence is written
      const scans: A11yScan[] = [];
      let axeEngine: string | null = null;
      const scan = async (state: string) => {
        const { scan: s, engine } = await scanA11y(page, state);
        scans.push(s);
        axeEngine ??= engine;
      };
      await screenshot("01-map");
      await scan("map");

      const edge = page.locator("[data-mv2='xs-edge'][data-side='right']");
      const target = await edge.boundingBox();
      const started = performance.now();
      if (touch) await edge.tap();
      else await edge.click();
      const explore = page.locator("[data-screen='explore']");
      await expect(explore.getByRole("heading", { level: 1 })).toHaveText("Explore.");
      const exploreVisibleMs = Math.round(performance.now() - started);
      const exploreSnapshot = await timed(() => expectSnapshotDetail(page));
      await screenshot("02-explore");
      await scan("explore");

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
      await scan("preview");
      // the scan must not have moved focus: the Escape below relies on it
      await expect(close).toBeFocused();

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
      const doPage = page.locator("[data-screen='lets']");
      await expect(doPage.getByRole("button", { name: "Put it on the map", exact: true })).toBeVisible();
      await screenshot("08-do");
      await doPage.getByRole("button", { name: /See what became of others/ }).click();
      await expect(page.locator("[data-screen='community']")).toBeVisible();
      await screenshot("09-kingdom-projects");
      await nav.getByRole("button", { name: "Me", exact: true }).click();
      await expect(page.locator(".me-page")).toBeVisible();
      await screenshot("10-me");

      const a11y = a11yReport(id, axeEngine, scans);
      const guard = guardProblems(scans);
      const summary = {
        scenarioId: id,
        // everything above passed; only the accessibility guard, asserted last, can still fail the run
        outcome: guard.length ? "fail" : "pass",
        environment: "local-mocked",
        // the base map is a labelled substitute, never MapTiler's tiles: see support/map-fixture.ts
        mapSource: "synthetic-fixture",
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
        mapFixture: { ...mapFixture, ...exploreSnapshot, ms: Math.round(fixtureMs) },
        accessibility: { file: "accessibility.json", ...a11y.summary },
      };
      const json = JSON.stringify(summary, null, 2);
      const a11yJson = JSON.stringify(a11y.report, null, 2);
      await info.attach("journey.json", { body: json, contentType: "application/json" });
      await info.attach("accessibility.json", { body: a11yJson, contentType: "application/json" });
      const output = process.env.CONNECT_QA_EXPERIENCE_DIR;
      if (output) {
        const dir = join(output, id);
        await mkdir(dir, { recursive: true });
        for (const file of files) await copyFile(info.outputPath(file), join(dir, file));
        await writeFile(join(dir, "journey.json"), json + "\n");
        await writeFile(join(dir, "accessibility.json"), a11yJson + "\n");
      }
      console.log("CONNECT_QA_JOURNEY " + JSON.stringify(summary));
      expect(guard, "a guarded accessibility rule came back (see accessibility.json)").toEqual([]);
    });
  });
}
