"use server";
import { dayIn } from "@/lib/days";
import { requireUser } from "@/lib/session";
import { getMonth } from "./queries";

/** One more month for the calendar, when someone looks further than the page brought along. */
export async function loadMonth(month: string) {
  const { id, profile } = await requireUser();
  return /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? getMonth(id, month, dayIn(profile.timeZone)) : null;
}
