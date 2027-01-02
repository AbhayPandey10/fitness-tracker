import { revalidatePath } from "next/cache";
import { readLimited, removeMedia, saveMedia } from "@/features/exercises/uploads";
import { fromThisSite } from "@/lib/same-origin";
import { getUser } from "@/lib/session";

const reply = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request, { params }: RouteContext<"/api/exercises/[id]/media">) {
  if (!fromThisSite(request)) return reply("Not allowed.", 403);
  const user = await getUser();
  if (!user) return reply("Sign in first.", 401);
  const bytes = await readLimited(request);
  if (!bytes) return reply("That file is over 20 MB. Choose a smaller one or trim the video.", 413);
  const result = await saveMedia(user.id, (await params).id, bytes);
  if (result === "missing") return reply("You can only add pictures to exercises you added.", 404);
  if (result === "unknown") return reply("That file can't be read. Use a JPG, PNG or WebP picture, or an MP4, MOV or WebM video.", 415);
  if (result === "full") return reply("You have reached the limit of 60 pictures and videos.", 409);
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}

export async function DELETE(_: Request, { params }: RouteContext<"/api/exercises/[id]/media">) {
  const user = await getUser();
  if (!user) return reply("Sign in first.", 401);
  await removeMedia(user.id, (await params).id);
  revalidatePath("/", "layout");
  return Response.json({ ok: true });
}
