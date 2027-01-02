import { z } from "zod";

const id = z.string().min(1).max(64);
const moment = z.iso.datetime();
const set = z.object({ amount: z.number().int().min(0).max(7200), loadKg: z.number().min(0).max(1000).nullable(), inReserve: z.number().int().min(0).max(10).nullable(), doneAt: moment, confirmed: z.boolean().optional() });

/** What a phone may send. Names and exercise details are looked up on the server, never taken from here. */
export const sessionSchema = z.object({
  id: z.string().regex(/^[0-9a-f-]{36}$/),
  plannedKey: id.nullable(),
  day: z.iso.date(),
  title: z.string().trim().min(1).max(80),
  location: z.enum(["home", "gym"]),
  status: z.enum(["active", "completed", "partial", "skipped"]),
  notes: z.string().max(2000),
  startedAt: moment,
  finishedAt: moment.nullable(),
  editedAt: moment,
  exercises: z.array(z.object({
    exerciseId: id, targetSets: z.number().int().min(1).max(20), plannedSets: z.number().int().min(1).max(20).optional(), low: z.number().int().min(1).max(600), high: z.number().int().min(1).max(600),
    restSec: z.number().int().min(0).max(900), inReserve: z.number().int().min(0).max(10), sets: z.array(set).max(30),
  })).max(30),
});
export type SessionInput = z.infer<typeof sessionSchema>;
