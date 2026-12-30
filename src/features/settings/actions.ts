"use server";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { profileSchema, timeZoneSchema, type ProfileInput } from "./schema";

export async function saveProfile(input: ProfileInput): Promise<{ ok: true } | { ok: false; message: string }> {
  const user = await requireUser();
  const result = profileSchema.safeParse(input);
  if (!result.success) return { ok: false, message: result.error.issues[0]?.message ?? "Check your details" };
  const { name, units, timeZone } = result.data;
  await db().user.update({ where: { id: user.id }, data: { name, profile: { update: { units, timeZone } } } });
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveTimeZone(value: string) {
  const user = await requireUser();
  const result = timeZoneSchema.safeParse(value);
  if (result.success) await db().profile.update({ where: { userId: user.id }, data: { timeZone: result.data } });
}
