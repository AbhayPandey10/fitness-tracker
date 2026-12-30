import "server-only";
import type { Joint, MuscleGroup } from "@/features/exercises/catalog";
import type { Prisma } from "@/generated/prisma/client";
import type { Day } from "@/lib/days";
import type { Experience, Goal } from "./options";
import type { PlanInput } from "./types";

/** Rebuilds the engine's input from what is saved about a person, or null before onboarding. */
export async function loadPlanInput(tx: Prisma.TransactionClient, userId: string, today: Day): Promise<PlanInput | null> {
  const user = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { profile: true, setup: true, equipment: true, goals: { orderBy: { createdAt: "desc" }, take: 1 } } });
  const { profile, setup, equipment } = user;
  const goal = user.goals[0];
  if (!profile?.bornOn || !profile.experience || !setup || !goal) return null;
  const at = (place: string) => equipment.filter((item) => item.location === place).map((item) => item.item);
  const born = profile.bornOn.toISOString().slice(0, 10);
  const age = Number(today.slice(0, 4)) - Number(born.slice(0, 4)) - (today.slice(5) < born.slice(5) ? 1 : 0);
  return {
    age, experience: profile.experience as Experience, goal: goal.type as Goal, priorityGroups: goal.priorityGroups as MuscleGroup[], minutes: setup.minutes, startsOn: today,
    days: setup.days.map((weekday) => ({ weekday, place: setup.location === "gym" || (setup.location === "both" && setup.gymDays.includes(weekday)) ? "gym" : "home" })),
    equipment: { home: at("home"), gym: at("gym") }, bandKg: equipment.find((item) => item.location === "home" && item.item === "band")?.kg ?? [],
    limitations: setup.limitations as Joint[], avoid: setup.avoidExerciseIds,
  };
}
