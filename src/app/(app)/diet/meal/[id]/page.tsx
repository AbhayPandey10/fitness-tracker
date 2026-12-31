import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Icon } from "@/components/icons";
import { getDietDay, getMeal } from "@/features/diet/queries";
import { MealDetail } from "@/features/diet/meal-view";
import { exactNutrientsOf } from "@/features/diet/portion";
import { loadRules } from "@/features/diet/server";
import { CUISINES } from "@/features/onboarding/options";
import { dayIn } from "@/lib/days";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Recipe" };

export default async function MealPage({ params, searchParams }: PageProps<"/diet/meal/[id]">) {
  const { id: userId, profile } = await requireUser();
  const [view, rules] = await Promise.all([params.then(({ id }) => getMeal(userId, id)), loadRules(db(), userId)]);
  if (!view) notFound();
  const { meal } = view;
  const asked = await searchParams;
  const today = dayIn(profile.timeZone);
  const day = typeof asked.day === "string" && /^\d{4}-\d{2}-\d{2}$/.test(asked.day) && asked.day <= today ? asked.day : today;
  // The name comes from the person's own meal times, so a made-up address can't log to one that doesn't exist.
  const slot = asked.slot ? (await getDietDay(userId, day))?.slots.find((item) => item.slot.id === asked.slot)?.slot : undefined;
  const portion = Number(asked.portion);
  return (
    <>
      <header className="pb-5 pt-3">
        <Link href={day === today ? "/diet" : { pathname: "/diet", query: { day } }} aria-label="Back to Diet" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 text-balance px-1.5 text-heading">{meal.name}</h1>
        <p className="mt-2 px-1.5 text-note text-mute">{meal.cuisine.endsWith("_indian") ? "Indian" : CUISINES[meal.cuisine]}</p>
      </header>
      <MealDetail view={view} allergies={rules?.allergies ?? []} one={exactNutrientsOf(meal, 1)} start={portion >= meal.least && portion <= meal.most ? portion : 1} log={slot ? { slot: slot.id, name: slot.name, day } : null} />
    </>
  );
}
