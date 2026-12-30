"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { generatePlan } from "@/features/plan/engine";
import { loadLibrary, savePlan } from "@/features/plan/save";
import type { PlanInput } from "@/features/plan/types";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";
import { checkStep, crossCheck, isComplete, isStep, nextOpenStep, readDraft, STEPS, type Answers, type Entries, type Errors } from "./steps";

/** Saves one step, then moves on. The last step builds the plan. */
export async function saveStep(step: string, form: Entries): Promise<{ errors: Errors }> {
  const user = await requireUser();
  if (!isStep(step)) return { errors: { form: "That step doesn't exist." } };
  const saved = await db().onboardingDraft.findUnique({ where: { userId: user.id } });
  const draft = readDraft(saved?.answers);
  const result = checkStep(step, form, draft);
  if (!result.ok) return { errors: result.errors };
  const answers = { ...draft, [step]: result.value };
  await db().onboardingDraft.upsert({ where: { userId: user.id }, create: { userId: user.id, answers }, update: { answers } });

  const next = STEPS[STEPS.indexOf(step) + 1];
  if (next) redirect(`/onboarding/${next}`);
  if (!isComplete(answers)) redirect(`/onboarding/${nextOpenStep(answers)}`);
  const problem = crossCheck(answers);
  if (problem) redirect(`/onboarding/${problem.step}`);

  await complete(user.id, dayIn(user.profile.timeZone), answers);
  revalidatePath("/", "layout");
  redirect("/plan/ready");
}

async function complete(userId: string, today: string, { you, shape, goal, level, week, place, limits, food, meals }: Answers) {
  const day = new Date(`${today}T00:00:00Z`);
  const bornOn = new Date(day);
  bornOn.setUTCFullYear(bornOn.getUTCFullYear() - you.age);
  const gymDays = place.location === "gym" ? week.days : place.location === "both" ? place.gymDays.filter((item) => week.days.includes(item)) : [];
  const equipment = [
    ...(place.location === "gym" ? [] : place.home.map((item) => ({ item, location: "home" }))),
    ...(place.location === "home" ? [] : place.gym.map((item) => ({ item, location: "gym" }))),
  ];

  await db().$transaction(
    async (tx) => {
      // One person finishing twice at once must not mix two plans.
      await tx.$queryRaw`SELECT 1 FROM "user" WHERE id = ${userId} FOR UPDATE`;
      const repeat = (await tx.plan.count({ where: { userId } })) > 0;
      const library = await loadLibrary(tx, userId);
      const known = new Set(library.map((exercise) => exercise.id));
      const avoid = limits.avoid.filter((id) => known.has(id));

      await tx.profile.update({ where: { userId }, data: { units: you.units, sex: you.sex, bornOn, heightCm: you.heightCm, physique: shape.physique, experience: level.experience, activity: level.activity, onboardedAt: new Date() } });
      const measured = { weightKg: you.weightKg, waistCm: shape.waistCm, bodyFatPct: shape.bodyFatPct };
      await tx.measurement.upsert({ where: { userId_day: { userId, day } }, create: { userId, day, ...measured }, update: measured });
      await tx.goal.create({ data: { userId, type: goal.goal, priorityGroups: goal.priorityGroups, targetWeightKg: goal.targetWeightKg } });
      const setup = { location: place.location, days: week.days, gymDays, minutes: week.minutes, limitations: limits.limitations, avoidExerciseIds: avoid };
      await tx.trainingSetup.upsert({ where: { userId }, create: { userId, ...setup }, update: setup });
      await tx.userEquipment.deleteMany({ where: { userId } });
      await tx.userEquipment.createMany({ data: equipment.map(({ item, location }) => ({ userId, item, location, kg: location === "home" && item in place.kg ? place.kg[item as keyof typeof place.kg] : [] })) });
      const diet = { ...food, ...meals };
      await tx.dietProfile.upsert({ where: { userId }, create: { userId, ...diet }, update: diet });

      const input: PlanInput = {
        age: you.age, experience: level.experience, goal: goal.goal, priorityGroups: goal.priorityGroups, minutes: week.minutes, startsOn: today, avoid, limitations: limits.limitations,
        days: week.days.map((weekday) => ({ weekday, place: gymDays.includes(weekday) ? "gym" : "home" })),
        equipment: { home: place.home, gym: place.gym }, bandKg: place.home.includes("band") ? place.kg.band : [],
      };
      await savePlan(tx, userId, generatePlan(input, library), today, repeat ? "You changed your answers" : "Your first plan");
    },
    { timeout: 20_000 },
  );
}
