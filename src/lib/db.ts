import "server-only";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { env } from "./env";

const store = globalThis as unknown as { prisma?: PrismaClient };

/** One shared client, created on first use and kept across development reloads. */
export function db() {
  return (store.prisma ??= new PrismaClient({ adapter: new PrismaPg({ connectionString: env().DATABASE_URL }) }));
}
