import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "./auth";
import { db } from "./db";

export const getUser = cache(async () => {
  const session = await auth().api.getSession({ headers: await headers() });
  return session?.user ?? null;
});

/** The signed-in user with their profile. Call this in every private page, action and route. */
export const requireUser = cache(async () => {
  const user = await getUser();
  if (!user) redirect("/sign-in");
  const profile = await db().profile.upsert({ where: { userId: user.id }, create: { userId: user.id }, update: {} });
  return { id: user.id, name: user.name, email: user.email, profile };
});
