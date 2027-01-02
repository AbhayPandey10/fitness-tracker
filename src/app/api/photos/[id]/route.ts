import { revalidatePath } from "next/cache";
import { readPhoto, removePhoto } from "@/features/progress/photos";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { fromThisSite } from "@/lib/same-origin";
import { getUser } from "@/lib/session";

/** Never stored anywhere on the way, and never shown inside another site. */
const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cross-Origin-Resource-Policy": "same-origin", Vary: "Cookie" };

/** A progress photo, for its owner only. Someone else's looks exactly like one that doesn't exist. */
export async function GET(request: Request, { params }: RouteContext<"/api/photos/[id]">) {
  const user = await getUser();
  const profile = user && (await db().profile.findUnique({ where: { userId: user.id }, select: { timeZone: true } }));
  const photo = profile && (await readPhoto(user.id, dayIn(profile.timeZone), (await params).id, new URL(request.url).searchParams.get("size") === "small"));
  if (!photo) return new Response(null, { status: 404, headers });
  return new Response(new Uint8Array(photo.bytes), { headers: { ...headers, "Content-Type": photo.type, "Content-Length": `${photo.bytes.length}` } });
}

export async function DELETE(request: Request, { params }: RouteContext<"/api/photos/[id]">) {
  if (!fromThisSite(request)) return new Response(null, { status: 403, headers });
  const user = await getUser();
  if (!user) return new Response(null, { status: 401, headers });
  // Deleting one that is already gone is fine.
  await removePhoto(user.id, (await params).id);
  revalidatePath("/progress", "layout");
  return Response.json({ ok: true }, { headers });
}
