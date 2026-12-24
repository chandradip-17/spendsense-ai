import { defineConfig } from "@playwright/test";
import base from "./playwright.config";

const PORT = 3310;
const NEON = "http://localhost:3311/neondb";

/**
 * Tests accounts and syncing against a local stand-in for Neon. Makes its own
 * production build first, because whether accounts exist is decided at build time.
 * E2E_RUNNING=1 uses servers that are already up.
 */
export default defineConfig({
  ...base,
  testDir: "tests/accounts",
  use: { ...base.use, baseURL: `http://localhost:${PORT}` },
  webServer: process.env.E2E_RUNNING ? undefined : [
    {
      command: "node tests/neon/server.mjs",
      url: "http://localhost:3311/codes",
      reuseExistingServer: false,
      env: { NEON_PORT: "3311", APP_ORIGIN: `http://localhost:${PORT}` },
    },
    {
      command: `npx next build && npx next start -p ${PORT}`,
      url: `http://localhost:${PORT}`,
      reuseExistingServer: false,
      timeout: 240_000,
      env: {
        AI_PROVIDER: "none",
        NEON_AUTH_BASE_URL: `${NEON}/auth`,
        NEON_DATA_API_URL: `${NEON}/rest/v1`,
        NEON_AUTH_COOKIE_SECRET: "only-for-tests-only-for-tests-only-for-tests",
      },
    },
  ],
});
