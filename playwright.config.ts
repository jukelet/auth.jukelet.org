import { defineConfig, devices } from "@playwright/test";

// The pages of public/ in a real browser. Each test answers the browser from the page's file at its address, so
// there is no server to start; `npm run test:workers` checks how the Workers runtime serves them.
export default defineConfig({
  testDir: "tests",
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    trace: "retain-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
