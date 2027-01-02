import Link from "next/link";
import { DayBar } from "./day-bar";
import { getDietDay, getOptions } from "./queries";
import { listed, mealAhead, whole } from "./format";

/** Food on Today: what is left, and what comes next. The whole card opens Diet. */
export async function FoodCard({ userId, today }: { userId: string; today: string }) {
  const data = await getDietDay(userId, today);
  if (!data) return null;
  const slot = data.slots.find((item) => item.slot.id === mealAhead(data))?.slot;
  const next = slot && (await getOptions(userId, today, slot.id, 0))[0];
  const missed = data.slots.filter(({ logs }) => !logs.length).map((item) => item.slot.name);
  const left = Math.round(data.left.kcal);
  const protein = Math.round(data.left.protein);
  return (
    <Link href="/diet" className="card press block p-[min(1.375rem,7vw)]">
      <h2 className="sr-only">Food</h2>
      <span className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="flex flex-wrap items-baseline gap-x-1.5"><span className="text-heading font-semibold tabular-nums tracking-[-0.05em]">{whole(Math.abs(left))}</span><span className="whitespace-nowrap text-note text-mute"> kcal {left < 0 ? "over" : "left"}</span></span>
        {protein > 0 && <span className="text-note text-mute"><span className="font-semibold tabular-nums text-ink">{whole(protein)} g</span> protein<span className="max-[379px]:hidden"> left</span></span>}
      </span>
      <span className="mt-3.5 block"><DayBar slots={data.slots} target={data.targets.kcal} chosen={slot && next ? { slot: slot.id, kcal: next.nutrients.kcal } : null} small /></span>
      <span className="mt-3.5 block leading-snug">{slot ? <><span className="text-mute">{slot.name}{next ? ": " : " is next"}</span>{next && <span className="font-semibold">{next.meal.name}</span>}</> : <span className="text-mute">{missed.length ? `Not logged: ${listed(missed.map((name, index) => (index ? name.toLowerCase() : name)))}` : "Every meal is logged"}</span>}</span>
    </Link>
  );
}
