import { expect, type Page } from "@playwright/test";

/** A new listing (create.tsx): one sentence, then a question for each thing it left out. */
export const wizard = (page: Page) => page.locator("[data-mv2='wz']");
export const sentence = (page: Page) => page.getByLabel("Say it in one sentence");
/** Next, until this question is asked. */
export async function onward(page: Page, to: string) {
  for (let i = 0; i < 9 && (await wizard(page).getAttribute("data-step")) !== to; i++) {
    const was = (await wizard(page).getAttribute("data-step")) ?? "";
    await wizard(page).getByRole("button", { name: "Next" }).click();
    await expect(wizard(page)).not.toHaveAttribute("data-step", was);
  }
  await expect(wizard(page)).toHaveAttribute("data-step", to);
}
