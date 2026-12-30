import { getBundle } from "@/features/workout/server";
import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** A planned workout with everything the phone needs to run it offline. */
export async function GET(_: Request, { params }: RouteContext<"/api/workouts/plan/[key]">) {
  const headers = { "Cache-Control": "no-store" };
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401, headers });
  const profile = await db().profile.findUnique({ where: { userId: user.id } });
  const bundle = profile && (await getBundle({ id: user.id, profile }, (await params).key));
  return bundle ? Response.json(bundle, { headers }) : Response.json({ error: "Not found" }, { status: 404, headers });
}
