import "server-only";
import sharp from "sharp";
import { lockUser } from "@/features/plan/save";
import type { Day } from "@/lib/days";
import { db } from "@/lib/db";
import { asDate, asDay } from "./server";
import type { Photos, PhotoView } from "./types";

/** Private progress photos, kept in the database like other uploads and only ever sent to their owner. Adults only. */
export const MAX_PHOTO_BYTES = 20 * 1024 * 1024;
export const MOST_PHOTOS = 200;
/** Enough for a few sets of front, side and back, and a brake on a runaway script. */
const MOST_A_DAY = 24;
const ADULT = 18;
const LARGE = 1600;
const SMALL = 480;
/** Only real photo formats. Others, such as SVG, can point to other files. */
const FORMATS = new Set(["jpeg", "png", "webp", "heif"]);

/** Age comes from the setup answers. Someone whose age isn't known yet isn't treated as an adult. */
export function isAdult(bornOn: Date | null | undefined, today: Day) {
  if (!bornOn) return false;
  const born = asDay(bornOn);
  return Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0) >= ADULT;
}
async function allowed(userId: string, today: Day) {
  const profile = await db().profile.findUnique({ where: { userId }, select: { bornOn: true } });
  return { adult: isAdult(profile?.bornOn, today), known: Boolean(profile?.bornOn) };
}

export async function getPhotos(userId: string, today: Day): Promise<Photos> {
  const { adult, known } = await allowed(userId, today);
  if (!adult) return { allowed: false, note: known ? "Progress photos are for people aged 18 or over." : "Finish your setup first.", photos: [], most: MOST_PHOTOS };
  const rows = await db().progressPhoto.findMany({ where: { userId }, orderBy: [{ day: "desc" }, { createdAt: "desc" }], take: MOST_PHOTOS, select: { id: true, day: true, view: true, width: true, height: true } });
  return { allowed: true, note: null, photos: rows.map((row) => ({ ...row, day: asDay(row.day), view: row.view as PhotoView })), most: MOST_PHOTOS };
}

export const mayUsePhotos = async (userId: string, today: Day) => (await allowed(userId, today)).adult;

/** Draws the picture again, turned the right way up. Nothing else from the file is kept, so place, time and camera details are gone. */
export async function redraw(bytes: Buffer) {
  try {
    const source = sharp(bytes, { limitInputPixels: 60_000_000 });
    const { format } = await source.metadata();
    if (!format || !FORMATS.has(format)) return null;
    const turned = source.rotate();
    const { data, info } = await turned.clone().resize(LARGE, LARGE, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    const small = await turned.clone().resize(SMALL, SMALL, { fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
    return { bytes: data, small, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

export type PhotoResult = { id: string } | "adults" | "unknown" | "full" | "slow";
export async function savePhoto(userId: string, today: Day, { day, view }: { day: Day; view: PhotoView }, file: Buffer): Promise<PhotoResult> {
  if (!(await mayUsePhotos(userId, today))) return "adults";
  const picture = await redraw(file);
  if (!picture) return "unknown";
  return db().$transaction(async (tx) => {
    // Two uploads at once must not both take the last place.
    await lockUser(tx, userId);
    if ((await tx.progressPhoto.count({ where: { userId } })) >= MOST_PHOTOS) return "full" as const;
    if ((await tx.progressPhoto.count({ where: { userId, createdAt: { gt: new Date(Date.now() - 86_400_000) } } })) >= MOST_A_DAY) return "slow" as const;
    const { bytes, small, width, height } = picture;
    return tx.progressPhoto.create({ data: { userId, day: asDate(day), view, type: "image/webp", width, height, bytes: new Uint8Array(bytes), small: new Uint8Array(small) }, select: { id: true } });
  }, { timeout: 30_000 });
}

export async function readPhoto(userId: string, today: Day, id: string, small: boolean) {
  if (!(await mayUsePhotos(userId, today))) return null;
  const row = await db().progressPhoto.findFirst({ where: { id, userId }, select: { type: true, bytes: !small, small } });
  return row && { type: row.type, bytes: (small ? row.small : row.bytes) as Uint8Array };
}

/** Always possible, whatever the age says now. */
export const removePhoto = async (userId: string, id: string) => (await db().progressPhoto.deleteMany({ where: { id, userId } })).count > 0;
