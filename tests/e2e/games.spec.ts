import { expect, test, type Page } from "@playwright/test";
import { expectNoSeriousA11yViolations, signUp, uniqueEmail } from "./helpers";

/** A new learner with a starter pack (no AI needed), on the Games page. */
async function learnerOnGamesPage(page: Page, label: string) {
  await signUp(page, uniqueEmail(label));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Add pack/ }).first().click();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeEnabled({ timeout: 60_000 });
  await cont.click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL(/\/home/);
  await page.getByRole("navigation", { name: "Main" }).getByRole("link", { name: "Games" }).first().click();
  await page.waitForURL(/\/games$/);
  await expect(page.getByRole("heading", { name: "Defuse the Bomb" })).toBeVisible();
}

const RESULT = /\/games\/[0-9a-f-]{36}\/result$/;

test("defuse the bomb: cut wires until the level ends, then see results", async ({ page }) => {
  test.setTimeout(180_000);
  await learnerOnGamesPage(page, "bomb");
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("button", { name: /Play level 1 · 20s per bomb/ }).click();
  await page.waitForURL(/\/games\/bomb\/[0-9a-f-]{36}$/);
  const wires = page.getByRole("group", { name: "Wires" }).getByRole("button");
  await expect(wires.first()).toBeEnabled();
  await expect(page.getByText(/^⚠ Cut the (synonym of|antonym of|word that means|odd one out)/i)).toBeVisible();
  await expect(page.getByText("🛡️ 2 left")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  for (let i = 0; i < 12; i++) {
    await Promise.race([page.waitForURL(RESULT, { timeout: 30_000 }), wires.first().and(page.locator(":enabled")).waitFor({ timeout: 30_000 })]).catch(() => undefined);
    if (RESULT.test(page.url())) break;
    await wires.first().click();
    await expect(page.getByText(/Defused!|a shield saved you|Boom!/).first()).toBeVisible();
  }
  await page.waitForURL(RESULT);
  await expect(page.getByRole("heading", { level: 1, name: /Level 1 cleared|Boom! The bomb went off/ })).toBeVisible();
  await expect(page.getByText("Bombs defused")).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  await page.getByRole("link", { name: "Play again" }).click();
  await expect(page.getByText(/Recent games/)).toBeVisible();
  await expect(page.getByRole("link", { name: /💣 Level 1 – (cleared|boom)/ })).toBeVisible();
});

test("word rain: drops fall, taps are judged by the server, stop shows results", async ({ page }) => {
  test.setTimeout(180_000);
  await learnerOnGamesPage(page, "rain");
  await page.getByRole("button", { name: "🌧️ Play Word Rain" }).click();
  await page.waitForURL(/\/games\/rain\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Wave 1", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Floor at 100 percent" })).toBeVisible();

  const words = page.getByRole("group", { name: "Words" }).getByRole("button");
  await expect(words).toHaveCount(4);
  await expect(words.first()).toBeEnabled({ timeout: 15_000 }); // after the wave banner
  await expect(page.getByRole("group", { name: "Falling meanings" }).locator("div").first()).toBeVisible();
  await expectNoSeriousA11yViolations(page);

  // A tap is either a hit (score goes up) or a wrong word (combo lost, short lockout).
  await words.first().click();
  await expect(page.getByRole("img", { name: /^Score [1-9]/ }).or(page.getByText("Wrong word – combo lost"))).toBeVisible();

  await page.getByRole("button", { name: "Stop" }).click();
  await page.waitForURL(RESULT);
  await expect(page.getByRole("heading", { level: 1, name: /Word Rain stopped on wave 1|The floor broke/ })).toBeVisible();
  await expect(page.getByText("Best combo")).toBeVisible();
  await expectNoSeriousA11yViolations(page);
});
