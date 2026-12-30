import { z } from "zod";
import { currentZoneName, isTimeZone } from "@/lib/days";

export const timeZoneSchema = z.string().max(64).refine(isTimeZone, "Choose a time zone from the list").transform(currentZoneName);

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(60, "Use 60 characters or fewer"),
  units: z.enum(["METRIC", "IMPERIAL"]),
  timeZone: timeZoneSchema,
});
export type ProfileInput = z.infer<typeof profileSchema>;
