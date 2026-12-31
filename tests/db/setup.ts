import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";

/** The address of the test database. Refuses to go on with anything that might hold real data. */
export function testDatabase() {
  if (existsSync(".env")) process.loadEnvFile(".env");
  const url = process.env.TEST_DATABASE_URL;
  if (!url) throw new Error("TEST_DATABASE_URL is missing. Run: npm run db:setup");
  const { hostname, pathname } = new URL(url);
  if (url === process.env.DATABASE_URL || !pathname.endsWith("_test")) throw new Error('These tests only run on a database whose name ends in "_test", and never on DATABASE_URL.');
  if (!["127.0.0.1", "localhost"].includes(hostname)) throw new Error("The test database must be on this computer.");
  return url;
}

const run = (url: string, ...args: string[]) => execFileSync(process.execPath, args, { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
export const seed = (url: string) => run(url, "node_modules/tsx/dist/cli.mjs", "prisma/seed.ts");

/** Brings the test database up to date before the first test. */
export default function setup() {
  const url = testDatabase();
  run(url, "node_modules/prisma/build/index.js", "migrate", "deploy");
  seed(url);
}
