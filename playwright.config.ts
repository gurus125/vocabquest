import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end tests run against a production build with the local Supabase
 * stack and the mock AI provider (AI_PROVIDER=mock is a test double that the
 * app refuses in production unless ALLOW_MOCK_AI=1 – set only here).
 *
 *   npx supabase start && npm run build && npm run test:e2e
 */
const PORT = Number(process.env.E2E_PORT ?? 3000);

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 120_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    // Use a preinstalled Chromium when the bundled one isn't downloaded.
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {},
    trace: "off",
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "mobile", use: { ...devices["Pixel 7"] }, grepInvert: /@desktop/ },
    { name: "desktop", use: { ...devices["Desktop Chrome"] }, grep: /@desktop/ },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
    env: { AI_PROVIDER: "mock", ALLOW_MOCK_AI: "1", CRON_SECRET: process.env.CRON_SECRET ?? "local-dev-cron-secret" },
  },
});
