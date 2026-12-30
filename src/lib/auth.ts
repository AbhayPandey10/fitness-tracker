import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { db } from "./db";
import { env } from "./env";
import { MAX_PASSWORD, MIN_PASSWORD } from "./password";

function create() {
  const { APP_HOSTS, APP_PROTOCOL, BETTER_AUTH_SECRET } = env();
  return betterAuth({
    appName: "Fitness Tracker",
    secret: BETTER_AUTH_SECRET,
    baseURL: { allowedHosts: APP_HOSTS, protocol: APP_PROTOCOL },
    database: prismaAdapter(db(), { provider: "postgresql" }),
    emailAndPassword: { enabled: true, minPasswordLength: MIN_PASSWORD, maxPasswordLength: MAX_PASSWORD },
    user: { deleteUser: { enabled: true } },
    rateLimit: { enabled: true, storage: "database" },
    advanced: { useSecureCookies: APP_PROTOCOL === "https" },
    plugins: [nextCookies()],
  });
}

let instance: ReturnType<typeof create> | undefined;
export const auth = () => (instance ??= create());
