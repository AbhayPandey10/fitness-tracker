import type { Metadata } from "next";
import { AnatomyCredit } from "@/components/credit";
import { PageHeader } from "@/components/page-header";
import { WeekStrip } from "@/components/week-strip";
import { dayIn, formatDay } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Today" };

export default async function Today() {
  const { name, profile } = await requireUser();
  const today = dayIn(profile.timeZone);
  return (
    <>
      <PageHeader title={formatDay(today, { weekday: "long" })} note={formatDay(today, { day: "numeric", month: "long" })} initial={name.charAt(0).toUpperCase()} />
      <WeekStrip today={today} />
      <section className="card relative mt-4 h-[24.5rem] overflow-hidden p-[1.375rem]">
        <div role="img" aria-label="Back view of a muscular figure" className="torso absolute -right-24 top-6 w-[25rem]" />
        <h2 className="relative max-w-[5.5ch] text-[2.25rem] leading-[0.98]">No plan yet</h2>
        <p className="absolute inset-x-[1.375rem] bottom-[1.375rem] rounded-3xl bg-card p-4 text-note text-mute shadow-float">Your workout will show here each day once your plan is set up.</p>
      </section>
      <AnatomyCredit className="mt-6 px-1.5" />
    </>
  );
}
