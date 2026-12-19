import { expect, test, type Page } from "@playwright/test";
import { answerCurrentQuestion, signUp, uniqueEmail } from "./helpers";

async function quickOnboard(page: Page) {
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Add pack" }).first().click();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeEnabled({ timeout: 30_000 });
  await cont.click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL(/\/home/);
}

test("offline review: answer without a connection, then sync", async ({ page, context }) => {
  await signUp(page, uniqueEmail("offline"));
  await quickOnboard(page);
  await page.goto("/offline-review");
  await page.getByRole("button", { name: "Download review pack" }).click();
  await expect(page.getByText(/0 of \d+ answered/)).toBeVisible();
  const total = Number((await page.getByText(/0 of \d+ answered/).textContent())!.match(/of (\d+)/)![1]);

  await context.setOffline(true);
  await expect(page.getByText("Offline – answers saved on this device")).toBeVisible();
  for (let i = 0; i < total; i++) {
    await expect(page.getByText(new RegExp(`^${i} of ${total} answered`))).toBeVisible();
    await answerCurrentQuestion(page);
  }
  await expect(page.getByRole("heading", { name: "All answered" })).toBeVisible();
  const queued = await page.evaluate(() => JSON.parse(localStorage.getItem("vq-outbox-v1") ?? "[]").length);
  expect(queued).toBe(total);

  await context.setOffline(false);
  await expect(page.getByRole("heading", { name: "Offline review synced" })).toBeVisible({ timeout: 30_000 });
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("vq-outbox-v1") ?? "[]").length)).toBe(0);
  await page.getByRole("link", { name: "See results" }).click();
  await expect(page).toHaveURL(/\/results/);
});

test("settings save, theme applies, and data export downloads", async ({ page }) => {
  await signUp(page, uniqueEmail("settings"));
  await quickOnboard(page);
  await page.goto("/settings");
  await page.getByLabel("Display name").fill("Robin");
  await page.getByText("Dark", { exact: true }).click();
  await page.getByRole("button", { name: "Save settings" }).click();
  await expect(page.getByText("Settings saved")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByLabel("Display name")).toHaveValue("Robin");

  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Export words (CSV)" }).click();
  const file = await download;
  const text = await (await file.createReadStream()).toArray().then((chunks) => Buffer.concat(chunks).toString("utf8"));
  expect(text).toContain('"word","collection"');
  expect(text.split("\n").length).toBeGreaterThan(5);
});
