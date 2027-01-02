import { sessionSchema } from "@/features/workout/schema";
import { getLog, saveSession } from "@/features/workout/server";
import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

const STATUS = { saved: 200, older: 200, missing: 404, invalid: 422 };
const reply = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/** The phone sends the whole workout each time, so a lost reply can simply be sent again. */
export async function PUT(request: Request, { params }: RouteContext<"/api/workouts/[id]">) {
  const user = await getUser();
  if (!user) return reply({ error: "Sign in first" }, 401);
  // Someone else may have signed in on this phone since the workout was done.
  if (request.headers.get("x-owner") !== user.id) return reply({ error: "Another account" }, 409);
  const body = await request.text();
  if (body.length > 200_000) return reply({ error: "Too large" }, 413);
  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return reply({ error: "Not valid" }, 422);
  }
  const input = sessionSchema.safeParse(json);
  if (!input.success || input.data.id !== (await params).id) return reply({ error: "Not valid" }, 422);
  const result = await saveSession(user.id, input.data);
  // An older copy was not saved. The newer one goes back, so the phone can put them together instead of losing its sets.
  return reply({ result, ...(result === "older" && { session: await getLog(user.id, input.data.id) }) }, STATUS[result]);
}

export async function DELETE(_: Request, { params }: RouteContext<"/api/workouts/[id]">) {
  const user = await getUser();
  if (!user) return reply({ error: "Sign in first" }, 401);
  await db().workoutLog.deleteMany({ where: { id: (await params).id, userId: user.id } });
  return reply({ result: "deleted" });
}
