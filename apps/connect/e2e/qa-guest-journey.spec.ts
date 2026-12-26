import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { mockMapNetwork, openMap, openPinSheet, smallSeed, FIXED_NOW } from "./support/map-v2";

// A guest may look, search, and be told to sign in. Nothing in this journey may write.
// The actions are an allowlist. A POST, PUT, PATCH, or DELETE fails the run.
// The world is the synthetic map. This does not walk the live site.

const WRITES = ["POST", "PUT", "PATCH", "DELETE"];

function watchWrites(page: Page) {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (!WRITES.includes(request.method())) return;
    const path = new URL(request.url()).pathname;
    writes.push(`${request.method()} ${path}`);
  });
  return writes;
}

async function outcome(info: TestInfo, body: Record<string, unknown>) {
  await info.attach("qa-guest-journey.json", {
    body: Buffer.from(JSON.stringify({ schemaVersion: 1, retry: info.retry, ...body })),
    contentType: "application/json",
  });
}

test("CC-01 a guest looks around, a save asks for sign-in, and nothing is written", async ({ page }, info) => {
  const writes = watchWrites(page);
  const seed = smallSeed(FIXED_NOW);
  const placeId = (seed as { places: { id: string }[] }).places[0].id;
  await mockMapNetwork(page, seed);
  await openMap(page);
  await expect(page.locator("[data-screen='discover']")).toBeVisible();

  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("explore"));
  const explore = page.locator("[data-screen='explore']");
  await expect(explore).toBeVisible();
  const search = explore.getByRole("searchbox", { name: "Search everything in Connect" });
  await search.fill("zzqx nothing");
  await expect(explore.getByRole("heading", { name: "Nothing yet" })).toBeVisible();
  await search.fill("");
  await expect(explore.getByRole("heading", { name: "Nothing yet" })).toHaveCount(0);

  await page.evaluate(() => (window as unknown as { __cc: { go: (p: string) => void } }).__cc.go("home"));
  await expect(page.locator("[data-screen='discover']")).toBeVisible();
  await openPinSheet(page, placeId);
  await expect(page.locator("[data-mv2='sheet']")).toBeVisible();
  await page.evaluate(() => { (window as unknown as { CC_AUTH: object }).CC_AUTH = {}; });
  await page.locator("[data-mv2='actions'] [data-mv2='action']", { hasText: /^Save(d)?$/ }).click();
  await expect(page.locator("[role='status']").filter({ hasText: "Sign in to save." })).toBeVisible();

  await page.screenshot({ path: info.outputPath("guest-journey.png"), animations: "disabled" });
  expect(writes, "a guest journey must not write").toEqual([]);
  await outcome(info, {
    scenarioId: "CC-01",
    outcome: "pass",
    actions: ["map", "explore", "empty-search", "clear", "map", "save-refused"],
    writes,
  });
});
