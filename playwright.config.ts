import { defineConfig } from "@playwright/test";

const baseURL = process.env.FPC_ANALYTICS_BASE_URL || "http://127.0.0.1:4173";

export default defineConfig({
  testDir: "./tests/browser",
  timeout: 90000,
  expect: { timeout: 15000 },
  workers: 1,
  use: { baseURL, browserName: "chromium", headless: true },
  webServer: process.env.FPC_ANALYTICS_BASE_URL ? undefined : {
    command: "node tests/static-server.mjs",
    url: baseURL,
    reuseExistingServer: !process.env.CI,
  },
});
