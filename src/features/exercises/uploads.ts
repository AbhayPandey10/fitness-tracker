import "server-only";
import sharp from "sharp";
import { db } from "@/lib/db";

export const MAX_BYTES = 20 * 1024 * 1024;
const MOST_PER_PERSON = 60;

/** The real type, from the file's first bytes. The name and type a browser sends can't be trusted. */
export function videoType(bytes: Uint8Array): "video/mp4" | "video/quicktime" | "video/webm" | null {
  const text = Buffer.from(bytes.subarray(0, 12)).toString("latin1");
  if (text.slice(4, 8) === "ftyp") return text.slice(8, 10) === "qt" ? "video/quicktime" : "video/mp4";
  return bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3 ? "video/webm" : null;
}

/** Reads a request without ever holding more than the limit. Null means it was too big. */
export async function readLimited(request: Request, limit = MAX_BYTES) {
  if (Number(request.headers.get("content-length")) > limit) return null;
  const parts: Uint8Array[] = [];
  let size = 0;
  for await (const part of (request.body ?? []) as AsyncIterable<Uint8Array>) {
    size += part.length;
    if (size > limit) return null;
    parts.push(part);
  }
  return Buffer.concat(parts);
}

/** Replaces the picture of one of the person's own exercises. Pictures are redrawn, which also drops the place and camera details phones hide in them. */
export async function saveMedia(userId: string, exerciseId: string, bytes: Buffer): Promise<"saved" | "missing" | "unknown" | "full"> {
  if (!(await db().exercise.count({ where: { id: exerciseId, ownerId: userId } }))) return "missing";
  let type: string | null = videoType(bytes);
  if (!type) {
    const image = await sharp(bytes, { limitInputPixels: 60_000_000 }).rotate().resize(1280, 1280, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer().catch(() => null);
    if (!image) return "unknown";
    [bytes, type] = [image, "image/webp"];
  }
  return db().$transaction(async (tx) => {
    if ((await tx.upload.count({ where: { ownerId: userId, exerciseId: { not: exerciseId } } })) >= MOST_PER_PERSON) return "full" as const;
    await tx.upload.deleteMany({ where: { exerciseId } });
    await tx.exerciseMedia.deleteMany({ where: { exerciseId } });
    const upload = await tx.upload.create({ data: { ownerId: userId, exerciseId, type, bytes: new Uint8Array(bytes) }, select: { id: true } });
    await tx.exerciseMedia.create({ data: { exerciseId, kind: type.startsWith("video") ? "video" : "image", src: `/api/uploads/${upload.id}`, credit: "Added by the person who uses it", licence: "Private" } });
    return "saved" as const;
  }, { timeout: 30_000 });
}

export async function removeMedia(userId: string, exerciseId: string) {
  if (!(await db().exercise.count({ where: { id: exerciseId, ownerId: userId } }))) return;
  await db().$transaction([db().upload.deleteMany({ where: { exerciseId } }), db().exerciseMedia.deleteMany({ where: { exerciseId } })]);
}
