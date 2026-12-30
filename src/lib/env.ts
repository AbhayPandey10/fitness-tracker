import "server-only";
import { z } from "zod";

const schema = z.object({
  DATABASE_URL: z.string().startsWith("postgres"),
  BETTER_AUTH_SECRET: z.string().min(32),
  APP_HOSTS: z.string().min(1).transform((value) => value.split(",").map((host) => host.trim()).filter(Boolean)),
  APP_PROTOCOL: z.enum(["http", "https"]).default("https"),
});

let cached: z.infer<typeof schema> | undefined;

/** Reads settings on first use, so a build does not need them. */
export function env() {
  if (cached) return cached;
  const result = schema.safeParse(process.env);
  if (!result.success) {
    throw new Error(`Check .env: ${result.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  }
  return (cached = result.data);
}
