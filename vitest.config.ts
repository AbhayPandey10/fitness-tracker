import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  // Some tests try thousands of made-up people, which takes longer on a busy computer.
  test: { include: ["tests/unit/**/*.test.ts"], testTimeout: 30_000 },
});
