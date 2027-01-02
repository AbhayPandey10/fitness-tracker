import { getWorkoutResult } from "@/features/progress/queries";
import { getRankUps } from "@/features/ranks/queries";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** Records, ranks that went up, numbers to check and exercises ready for a change, for a workout that was just saved. */
export async function GET(_: Request, { params }: RouteContext<"/api/workouts/[id]/result">) {
  const headers = { "Cache-Control": "no-store" };
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401, headers });
  const profile = await db().profile.findUnique({ where: { userId: user.id } });
  const { id } = await params;
  const result = profile && (await getWorkoutResult({ id: user.id, units: profile.units, today: dayIn(profile.timeZone) }, id));
  // A rank is an extra. Without it the rest still comes back.
  const ranks = result ? await getRankUps({ ...user, profile }, id).catch(() => []) : [];
  return result ? Response.json({ ...result, ranks }, { headers }) : Response.json({ error: "Not found" }, { status: 404, headers });
}
