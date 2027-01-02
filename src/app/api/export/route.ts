import { ranksOrNull } from "@/features/ranks/queries";
import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** Photos are read and sent one at a time, so a full album never has to fit in memory. */
function withPhotos(data: object, userId: string, ids: string[]) {
  const encoder = new TextEncoder();
  const text = JSON.stringify(data, null, 2);
  let next = -1;
  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (next === -1) controller.enqueue(encoder.encode(`${text.slice(0, text.lastIndexOf("}")).trimEnd()},\n  "progressPhotos": [`));
      else if (next < ids.length) {
        const photo = await db().progressPhoto.findFirst({ where: { id: ids[next], userId }, select: { day: true, view: true, type: true, width: true, height: true, createdAt: true, bytes: true } });
        // One deleted in the meantime is null.
        const entry = photo && { ...photo, bytes: undefined, base64: Buffer.from(photo.bytes).toString("base64") };
        controller.enqueue(encoder.encode(`${next ? "," : ""}\n    ${JSON.stringify(entry)}`));
      } else {
        controller.enqueue(encoder.encode("\n  ]\n}\n"));
        controller.close();
      }
      next++;
    },
  });
}

/** Everything stored about the signed-in person, without passwords or session tokens. */
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const profile = await db().profile.findUnique({ where: { userId: user.id }, select: { timeZone: true } });
  // Brings the stored ranks up to date first. If that fails, the export still works.
  if (profile) await ranksOrNull({ id: user.id, profile });
  const data = await db().user.findUniqueOrThrow({
    where: { id: user.id },
    select: {
      name: true, email: true, createdAt: true,
      profile: { omit: { userId: true } },
      goals: { omit: { id: true, userId: true } },
      setup: { omit: { userId: true } },
      equipment: { omit: { userId: true } },
      diet: { omit: { userId: true } },
      measurements: { omit: { id: true, userId: true } },
      targets: { omit: { id: true, userId: true }, orderBy: { startsOn: "asc" } },
      foods: { omit: { ownerId: true } },
      meals: { omit: { ownerId: true }, include: { ingredients: { omit: { mealId: true }, orderBy: { position: "asc" } } } },
      mealLogs: { omit: { userId: true }, orderBy: [{ day: "asc" }, { createdAt: "asc" }] },
      mealMarks: { select: { mealId: true, mark: true, createdAt: true, meal: { select: { name: true } } } },
      water: { omit: { userId: true }, orderBy: { day: "asc" } },
      shopping: { select: { foodId: true, grams: true, bought: true, food: { select: { name: true } } } },
      exercises: { omit: { ownerId: true }, include: { media: { select: { kind: true, src: true } } } },
      pauses: { omit: { id: true, userId: true }, orderBy: { startsOn: "asc" } },
      ranks: { omit: { userId: true, stamp: true } },
      offerAnswers: { select: { fromId: true, toId: true, declinedAt: true } },
      workouts: { omit: { userId: true, checkedBy: true, checkedEdit: true }, orderBy: { startedAt: "asc" }, include: { exercises: { omit: { id: true, workoutId: true }, orderBy: { position: "asc" }, include: { sets: { omit: { id: true, exerciseLogId: true }, orderBy: { position: "asc" } } } } } },
      plan: { select: { versions: { omit: { id: true, planId: true }, include: { phases: { omit: { id: true, versionId: true } }, workouts: { omit: { id: true, versionId: true }, include: { exercises: { omit: { id: true, workoutId: true } } } } } } } },
    },
  });
  const photos = await db().progressPhoto.findMany({ where: { userId: user.id }, orderBy: [{ day: "asc" }, { createdAt: "asc" }], select: { id: true } });
  return new Response(withPhotos({ exportedAt: new Date(), version: 1, ...data }, user.id, photos.map(({ id }) => id)), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="fitness-tracker-export.json"', "Cache-Control": "no-store" },
  });
}
