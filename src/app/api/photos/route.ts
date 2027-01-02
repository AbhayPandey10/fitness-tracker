import { revalidatePath } from "next/cache";
import { z } from "zod";
import { readLimited } from "@/features/exercises/uploads";
import { MAX_PHOTO_BYTES, mayUsePhotos, MOST_PHOTOS, savePhoto } from "@/features/progress/photos";
import { PHOTO_VIEWS } from "@/features/progress/types";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { fromThisSite } from "@/lib/same-origin";
import { getUser } from "@/lib/session";

const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
const PROBLEMS = {
  adults: ["Progress photos are for people aged 18 or over.", 403],
  unknown: ["That file can't be read. Use a JPG, PNG or WebP picture.", 415],
  full: [`You have reached the limit of ${MOST_PHOTOS} photos. Delete one to add another.`, 409],
  slow: ["That's a lot of photos for one day. Try again tomorrow.", 429],
} as const;

/** Adds a progress photo. The body is the file; the day and view are in the address. */
export async function POST(request: Request) {
  if (!fromThisSite(request)) return reply({ error: "Not allowed." }, 403);
  const user = await getUser();
  if (!user) return reply({ error: "Sign in first." }, 401);
  const profile = await db().profile.findUnique({ where: { userId: user.id }, select: { timeZone: true } });
  const today = dayIn(profile?.timeZone ?? "UTC");
  const query = new URL(request.url).searchParams;
  const input = z.object({ day: z.iso.date().refine((day) => day <= today && day >= "1950-01-01"), view: z.enum(PHOTO_VIEWS) }).safeParse({ day: query.get("day"), view: query.get("view") ?? "front" });
  if (!input.success) return reply({ error: "Choose today or an earlier day." }, 422);
  // Checked before the file is read, so nobody under age even sends one in.
  if (!(await mayUsePhotos(user.id, today))) return reply({ error: PROBLEMS.adults[0] }, 403);
  const file = await readLimited(request, MAX_PHOTO_BYTES);
  if (!file) return reply({ error: "That photo is over 20 MB. Choose a smaller one." }, 413);
  const result = await savePhoto(user.id, today, input.data, file);
  if (typeof result === "string") return reply({ error: PROBLEMS[result][0] }, PROBLEMS[result][1]);
  revalidatePath("/progress", "layout");
  return reply({ id: result.id });
}
