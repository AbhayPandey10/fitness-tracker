import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** Everything stored about the signed-in person, without passwords or session tokens. */
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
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
      exercises: { omit: { ownerId: true }, include: { media: { select: { kind: true, src: true } } } },
      workouts: { omit: { userId: true }, orderBy: { startedAt: "asc" }, include: { exercises: { omit: { id: true, workoutId: true }, orderBy: { position: "asc" }, include: { sets: { omit: { id: true, exerciseLogId: true }, orderBy: { position: "asc" } } } } } },
      plan: { select: { versions: { omit: { id: true, planId: true }, include: { phases: { omit: { id: true, versionId: true } }, workouts: { omit: { id: true, versionId: true }, include: { exercises: { omit: { id: true, workoutId: true } } } } } } } },
    },
  });
  return new Response(JSON.stringify({ exportedAt: new Date(), version: 1, ...data }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="fitness-tracker-export.json"', "Cache-Control": "no-store" },
  });
}
