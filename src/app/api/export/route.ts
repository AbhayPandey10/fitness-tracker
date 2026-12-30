import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** Everything stored about the signed-in person, without passwords or session tokens. */
export async function GET() {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in first" }, { status: 401 });
  const data = await db().user.findUniqueOrThrow({
    where: { id: user.id },
    select: { name: true, email: true, createdAt: true, profile: { select: { units: true, timeZone: true, createdAt: true, updatedAt: true } } },
  });
  return new Response(JSON.stringify({ exportedAt: new Date(), version: 1, ...data }, null, 2), {
    headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="fitness-tracker-export.json"', "Cache-Control": "no-store" },
  });
}
