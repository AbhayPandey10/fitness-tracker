import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

if (existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.TEST_DATABASE_URL;
if (!url) throw new Error("TEST_DATABASE_URL is missing. Run: npm run db:setup");
if (url === process.env.DATABASE_URL) throw new Error("The test database must not be your real one.");

const port = 3100;
const phone = { viewport: { width: 390, height: 844 } };

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: true,
  workers: 6,
  timeout: 30_000,
  reporter: [["list"]],
  use: { baseURL: `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [
    { name: "chromium", use: { ...devices["Pixel 7"], ...phone } },
    { name: "webkit", use: { ...devices["iPhone 14"], ...phone } },
  ],
  // Tests the real production build. Run `npm run build` first.
  webServer: {
    command: `npx prisma migrate deploy && npx tsx prisma/seed.ts && npx next start -p ${port}`,
    url: `http://localhost:${port}/offline`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { DATABASE_URL: url, APP_HOSTS: `localhost:${port}`, APP_PROTOCOL: "http" },
  },
});
