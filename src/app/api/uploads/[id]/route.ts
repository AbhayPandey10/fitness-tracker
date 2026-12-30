import { db } from "@/lib/db";
import { getUser } from "@/lib/session";

/** A person's own picture or video, for them only. Safari asks for videos in pieces, so ranges are supported. */
export async function GET(request: Request, { params }: RouteContext<"/api/uploads/[id]">) {
  const user = await getUser();
  const file = user && (await db().upload.findFirst({ where: { id: (await params).id, ownerId: user.id } }));
  if (!file) return new Response(null, { status: 404 });
  const size = file.bytes.length;
  const headers = { "Content-Type": file.type, "Cache-Control": "private, max-age=31536000, immutable", "Accept-Ranges": "bytes", "Content-Security-Policy": "default-src 'none'; sandbox", Vary: "Cookie" };
  const range = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get("range") ?? "");
  if (!range || (!range[1] && !range[2])) return new Response(new Uint8Array(file.bytes), { headers: { ...headers, "Content-Length": `${size}` } });
  const from = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
  const to = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
  if (from > to) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
  return new Response(new Uint8Array(file.bytes.subarray(from, to + 1)), { status: 206, headers: { ...headers, "Content-Length": `${to - from + 1}`, "Content-Range": `bytes ${from}-${to}/${size}` } });
}
