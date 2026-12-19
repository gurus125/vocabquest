import { expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

export function uniqueEmail(label: string) {
  return `vq-e2e-${label}-${Date.now()}-${Math.floor(Math.random() * 1e6)}@example.com`;
}

export async function signUp(page: Page, email: string, password = "correct-horse-42") {
  await page.goto("/signup");
  await page.getByRole("textbox", { name: "Email" }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /create account|sign up/i }).click();
  await page.waitForURL(/\/onboarding/);
}

function answerables(page: Page) {
  return {
    typed: page.locator("main form input[type='text']:enabled, main form input:not([type]):enabled").first(),
    radios: page.locator("[role='radiogroup'] button[role='radio']:enabled"),
    matchWords: page.getByRole("list", { name: "Words" }).locator("button:enabled"),
  };
}

/** Answer whatever question is on screen (not necessarily correctly). */
export async function answerCurrentQuestion(page: Page) {
  const { typed, radios, matchWords } = answerables(page);
  if (await matchWords.count()) {
    const meanings = page.getByRole("list", { name: "Meanings" }).locator("button");
    const n = await matchWords.count();
    for (let i = 0; i < n; i++) {
      await matchWords.nth(i).click();
      await meanings.nth(i).click();
    }
    await page.getByRole("button", { name: "Check matches" }).click();
  } else if (await radios.count()) {
    await radios.first().click();
  } else {
    await typed.fill("answer");
    await page.getByRole("button", { name: "Check" }).click();
  }
}

/** Play a quiz to the end, returning when `resultsUrl` loads. */
export async function playQuiz(page: Page, resultsUrl: RegExp, max = 40) {
  for (let i = 0; i < max; i++) {
    const { typed, radios, matchWords } = answerables(page);
    const ready = typed.or(radios.first()).or(matchWords.first());
    await Promise.race([page.waitForURL(resultsUrl, { timeout: 30_000 }), ready.waitFor({ state: "visible", timeout: 30_000 })]).catch(() => undefined);
    if (resultsUrl.test(page.url())) return;
    try {
      await answerCurrentQuestion(page);
    } catch (err) {
      if (resultsUrl.test(page.url())) return;
      throw err;
    }
    // Normal quizzes wait for "Next"; battles also move on by themselves.
    await page
      .getByRole("button", { name: /^(Next|See results)/ })
      .click({ timeout: 5_000 })
      .catch(() => undefined);
  }
  await page.waitForURL(resultsUrl);
}

export async function expectNoSeriousA11yViolations(page: Page) {
  const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = results.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(", ")}`)).toEqual([]);
}
