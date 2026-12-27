import { expect, test } from "@playwright/test";
import { FAKE_PROJECT, mockAppShell, signInToFakeProject } from "./support/fake-project";

const title = "Fixture neighbourhood meal support";
const description = "Help neighbours by preparing and sharing a meal together.";
const ideaId = "cc000001-1111-4111-8111-000000000001";
const user = {
  id: "cc000002-1111-4111-8111-000000000002",
  email: "citizen@example.test",
  fullName: "Fixture Citizen",
};

// The production CSP excludes the reserved .test backend; all auth and data
// here belong to the existing fake-project harness.
test.use({ bypassCSP: true });

test("CC-P02 citizen suggests a need and sees a collaboration vote confirmed by the board", async ({ page }) => {
  let published = false;
  await mockAppShell(page, { supabaseUrl: FAKE_PROJECT, anonKey: "e2e-anon-key" });
  await signInToFakeProject(page, {
    user,
    profile: { role: "citizen", contributor_status: "not_applied" },
    rpc: (name) => {
      if (name === "vote_on_idea") return { voted: true, action: "added", vote_count: 2 };
      if (name === "get_community_ideas" && published) {
        return [{
          id: ideaId,
          title,
          body: description,
          tier: "community",
          vote_threshold: 50,
          idea_status: "voting",
          vote_count: 0,
          voted_by_me: false,
          author_name: user.fullName,
        }];
      }
      return [];
    },
  });
  await page.route("**/api/suggestions", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    published = true;
    await route.fulfill({ status: 201, json: { id: ideaId } });
  });

  await page.goto("/community");
  await expect(page.getByRole("heading", { name: "Kingdom Projects" })).toBeVisible({ timeout: 15_000 });
  await page.getByRole("button", { name: "Suggest a need", exact: true }).click();
  const submit = page.getByRole("button", { name: "Suggest it" });
  await page.getByLabel("What is needed?").fill(title);
  await page.getByLabel("How many people would it take?").fill("50");
  await page.getByText("Say more", { exact: true }).click();
  await page.getByLabel("What would it look like?").fill(description);

  const save = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/api/suggestions");
  await submit.click();
  expect((await save).postDataJSON()).toMatchObject({ title, body: description, tier: "community", vote_threshold: 50 });
  await expect(submit).toHaveCount(0);
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
  await expect(page.getByText("0 of 50 people")).toBeVisible();

  const vote = page.waitForRequest((request) => request.method() === "POST" && new URL(request.url()).pathname === "/rest/v1/rpc/vote_on_idea");
  await page.getByRole("button", { name: "Count me in", exact: true }).click();
  expect((await vote).postDataJSON()).toEqual({ p_idea_id: ideaId });
  // The mocked service returns 2, making this distinct from the optimistic +1.
  await expect(page.getByText("2 of 50 people")).toBeVisible();
  await expect(page.getByRole("button", { name: "You’re in", exact: true })).toBeVisible();
});
