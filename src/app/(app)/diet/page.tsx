import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { NewDay } from "@/components/new-day";
import { DayArrow } from "@/features/diet/day-arrow";
import { DietDayView } from "@/features/diet/diet-day";
import { getDietDay, getOptions } from "@/features/diet/queries";
import { addDays, dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Diet" };

export default async function DietPage({ searchParams }: PageProps<"/diet">) {
  const { id, name, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  const { day = today, added } = await searchParams;
  // A future or mistyped day goes back to today.
  if (typeof day !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day)) || day > today) redirect("/diet");
  const data = await getDietDay(id, day);
  const options = data?.nextSlotId ? await getOptions(id, day, data.nextSlotId, 0) : [];
  const near = day === today ? "Today" : day === addDays(today, -1) ? "Yesterday" : formatDay(day, { weekday: "short" });
  return (
    <>
      <NewDay day={day} timeZone={profile.timeZone} home={day === today ? "/diet" : undefined} />
      <header className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-1.5 pb-4 pt-5 snug:pb-3 short:pb-2 short:pt-3">
        <div>
          <h1 className="text-heading short:text-[1.75rem]">Diet</h1>
          <p className="mt-1.5 short:mt-0.5 text-note text-mute">{near}, {formatDay(day, { day: "numeric", month: "short" })}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {data && (
            <nav aria-label="Days" className="flex rounded-full bg-card shadow-float">
              <DayArrow to={addDays(day, -1)} />
              {day < today ? <DayArrow next to={day === addDays(today, -1) ? null : addDays(day, 1)} /> : <span aria-hidden="true" className="grid size-11 place-items-center opacity-25"><Icon name="back" className="size-5 rotate-180" /></span>}
            </nav>
          )}
          <Link href="/settings" aria-label="Settings" className="press grid size-11 shrink-0 place-items-center rounded-full bg-card font-semibold shadow-float">{name.charAt(0).toUpperCase()}</Link>
        </div>
      </header>
      {data ? <DietDayView key={day} day={day} today={today} data={data} options={options} units={profile.units} added={typeof added === "string" ? added : undefined} /> : (
        <section className="card p-6">
          <h2 className="text-title">First, a few answers</h2>
          <p className="mt-2 text-mute">Your meals are chosen from your diet, your allergies and your goal. Finish your setup and today&apos;s meals appear here.</p>
          <Link href="/onboarding" className="pill press mt-5">Set up my plan</Link>
        </section>
      )}
    </>
  );
}
