import { defineConfig, devices } from "@playwright/test";

/** E2E_BASE_URL=https://... tests a deployed site instead of the local build. */
const REMOTE = process.env.E2E_BASE_URL;
const PORT = Number(process.env.E2E_PORT) || 3210;

/**
 * Tests the production build, so run `npm run build` first.
 * PW_CHANNEL=msedge (or chrome) uses a browser that is already installed.
 */
export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  forbidOnly: !!process.env.CI,
  timeout: 45_000,
  expect: { timeout: 10_000 },
  reporter: "list",
  use: {
    baseURL: REMOTE || `http://localhost:${PORT}`,
    channel: process.env.PW_CHANNEL || undefined,
    screenshot: "only-on-failure",
    reducedMotion: "reduce",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL || undefined }, testIgnore: /mobile/ },
    { name: "mobile", use: { ...devices["Pixel 7"], channel: process.env.PW_CHANNEL || undefined }, testMatch: /mobile/ },
  ],
  webServer: REMOTE ? undefined : {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    // These tests cover local mode, whatever is in .env.local.
    env: { AI_PROVIDER: "none", NEON_AUTH_BASE_URL: "", NEON_DATA_API_URL: "", NEON_AUTH_COOKIE_SECRET: "" },
  },
});
