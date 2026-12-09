import { defineConfig, devices } from "@playwright/test";
import { loadEnvLocal } from "./e2e/helpers/load-env";

loadEnvLocal();

/**
 * Payment e2e requires:
 * - MOLLIE_API_KEY=test_...
 * - E2E_MOD_EMAIL / E2E_MOD_PASSWORD (platform moderator)
 * - E2E_ADMIN_USER / E2E_ADMIN_PASSWORD (pair from ADMIN_USERS)
 * - NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY
 * Optional: E2E_BASE_URL (default http://localhost:3000). When unset, Playwright
 * starts `pnpm dev` and reuses a server that is already running.
 */
const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const startLocalServer = !process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 240_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  globalSetup: "./e2e/global-setup.ts",
  reporter: [["list"]],
  use: {
    baseURL,
    trace: "retain-on-failure",
    viewport: { width: 1280, height: 720 },
    actionTimeout: 20_000,
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: startLocalServer
    ? {
        command: "pnpm dev --turbo",
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      }
    : undefined,
});
