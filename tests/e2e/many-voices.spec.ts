import { expect, test } from "@playwright/test";
import { signUp, uniqueEmail } from "./helpers";

// Edge on Windows reports voices for 70+ languages. The list of languages
// the device can speak used to be capped at 20, so every quiz start failed
// there with "Something went wrong".
const LANGS = "af am ar az bg bn bs ca cs cy da de el en es et eu fa fi fil fr ga gl gu he hi hr hu hy id is it ja jv ka kk km kn ko lo lt lv mk ml mn mr ms mt my nb ne nl pl ps pt ro ru si sk sl so sq sr su sv sw ta te th tr uk ur uz vi zh zu".split(" ");

test("@desktop practice quiz starts on a device with many voices", async ({ page }) => {
  test.setTimeout(180_000);
  await page.addInitScript((langs: string[]) => {
    const voices = langs.flatMap((l) => [`${l}-AA`, `${l}-BB`]).map((lang) => ({ lang, name: `Voice ${lang}`, default: false, localService: false, voiceURI: lang }));
    Object.defineProperty(window.speechSynthesis, "getVoices", { value: () => voices });
  }, LANGS);
  await signUp(page, uniqueEmail("voices"));
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Add pack/ }).first().click();
  const cont = page.getByRole("button", { name: "Continue" });
  await expect(cont).toBeEnabled({ timeout: 60_000 });
  await cont.click();
  await page.getByRole("button", { name: "Skip for now" }).click();
  await page.waitForURL(/\/home/);
  await page.goto("/practice");
  await page.waitForTimeout(2000);
  await page.getByText("Medium", { exact: true }).click();
  await page.getByRole("button", { name: "Start quiz" }).click();
  const outcome = await Promise.race([
    page.waitForURL(/\/practice\/[0-9a-f-]{36}/, { timeout: 20_000 }).then(() => "quiz opened"),
    page.getByText("Something went wrong. Please try again.").waitFor({ timeout: 20_000 }).then(() => "Something went wrong"),
  ]);
  expect(outcome).toBe("quiz opened");
});
