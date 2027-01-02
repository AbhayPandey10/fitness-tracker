import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Tests that need a database: `npm run test:db`. They use the end-to-end test database and never any other. */
export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/db/**/*.test.ts"], globalSetup: "tests/db/setup.ts", /* One file loads the shared library again while it runs, which would block the others. */ fileParallelism: false, testTimeout: 60_000, hookTimeout: 60_000 },
});
