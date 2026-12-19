import { expect, test } from "@playwright/test";
import { expectNoSeriousA11yViolations, playQuiz, signUp, uniqueEmail } from "./helpers";

/**
 * The success loop from section 24, on a phone: sign up → onboarding →
 * capture words (mock AI profiles) → first quiz → results → home.
 */
test("new learner completes the core loop", async ({ page }) => {
  await signUp(page, uniqueEmail("loop"));

  // Step 1: name and purpose.
  await page.getByLabel(/What should we call you/).fill("Sam");
  await page.getByText("Reading", { exact: false }).first().click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 2: daily goal.
  await expect(page.getByRole("heading", { name: "Set a small daily goal" })).toBeVisible();
  await page.getByText("Questions", { exact: true }).click();
  await page.getByText("10", { exact: true }).click();
  await page.getByRole("button", { name: "Continue" }).click();

  // Step 3: add words; the mock provider returns recorded profiles.
  await expect(page.getByRole("heading", { name: "Add your first words" })).toBeVisible();
  await page.getByText("Paste a list").click();
  await page.getByLabel("Words").fill("ephemeral\ncandid\nmeticulous\nresilient\nubiquitous\npragmatic");
  await page.getByRole("button", { name: /^Add 6 words/ }).click();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeEnabled({ timeout: 60_000 });
  await cont.click();

  // Step 4: first quiz.
  await page.getByRole("button", { name: "Start my first quiz" }).click();
  await page.waitForURL(/\/practice\/[0-9a-f-]{36}\?first=1/);
  await playQuiz(page, /\/results/);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByText(/XP/).first()).toBeVisible();

  // Home shows streak and goal progress.
  await page.goto("/home");
  await expect(page.getByRole("heading", { name: /Good (morning|afternoon|evening), Sam/ })).toBeVisible();
  await expect(page.getByText("Day streak")).toBeVisible();
  await expect(page.getByText("1", { exact: true }).first()).toBeVisible();

  // Word profiles are visible and editable.
  await page.goto("/vocabulary");
  await page.getByRole("link", { name: /My words/ }).first().click();
  await page.getByRole("link", { name: "ephemeral" }).click();
  await expect(page.getByText(/lasting for only a very short time/i).first()).toBeVisible();

  // Key screens have no serious accessibility problems.
  for (const path of ["/home", "/vocabulary", "/practice", "/progress", "/arena", "/settings"]) {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    await expectNoSeriousA11yViolations(page);
  }
});

test("signed-out visitors are sent to log in", async ({ page }) => {
  await page.goto("/practice");
  await expect(page).toHaveURL(/\/login\?next=%2Fpractice/);
  await expectNoSeriousA11yViolations(page);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /Turn the words you collect/ })).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
