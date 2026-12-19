import { expect, test } from "@playwright/test";
import { playQuiz, signUp, uniqueEmail } from "./helpers";

test("a learner battles the Beginner opponent @desktop", async ({ page }) => {
  await signUp(page, uniqueEmail("battle"));
  // Fast path through onboarding with a starter pack.
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Add pack" }).first().click();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeEnabled({ timeout: 30_000 });
  await cont.click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL(/\/home/);

  await page.goto("/arena");
  await expect(page.getByText("Rival")).toBeVisible();
  await expect(page.getByText(/Unlocks after 3 more battles/)).toBeVisible();
  await page.getByRole("button", { name: "Find a match" }).click();
  await page.waitForURL(/\/arena\/[0-9a-f-]{36}$/);
  await page.getByRole("button", { name: "I'm ready" }).click();
  await expect(page.getByLabel("Scoreboard")).toBeVisible({ timeout: 10_000 });
  await playQuiz(page, /\/arena\/[0-9a-f-]{36}\/result/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/won|draw/i);
  await expect(page.getByText("Question by question")).toBeVisible();
});
