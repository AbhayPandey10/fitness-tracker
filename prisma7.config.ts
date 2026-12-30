import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations" },
  // An empty address still allows `prisma generate`, for example in CI.
  datasource: { url: process.env.DATABASE_URL ?? "" },
});
