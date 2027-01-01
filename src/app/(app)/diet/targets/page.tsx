import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { getDietDay } from "@/features/diet/queries";
import { litres, whole } from "@/features/diet/format";
import { dayIn } from "@/lib/days";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your targets" };

const NEVER = [
  "A day below your energy at rest, or below 1,500 kcal for men and 1,200 for women",
  "Eating less than you use if you are under 18 or underweight",
  "Fasting, or skipping a meal to make up for another",
  "Extra exercise to undo something you ate",
  "Food that breaks your diet or allergy answers",
];

export default async function TargetsPage() {
  const { id, profile } = await requireUser();
  const data = await getDietDay(id, dayIn(profile.timeZone));
  if (!data) redirect("/diet");
  const { targets, working, notes } = data;
  return (
    <>
      <header className="pb-5 pt-3">
        <Link href="/diet" aria-label="Back to Diet" className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
        <h1 className="mt-2 px-1.5 text-heading">Your targets</h1>
      </header>
      <section className="card p-[min(1.375rem,7vw)]">
        <h2 className="tracking-[-0.011em]"><span className="block text-display font-semibold tabular-nums tracking-[-0.055em]">{whole(targets.kcal)}</span> <span className="mt-1.5 block font-normal text-mute">kcal a day</span></h2>
        <dl className="mt-5 grid grid-cols-4 gap-3 border-t border-hair pt-4">
          {(["protein", "carbs", "fat", "fibre"] as const).map((key) => <div key={key} className="flex flex-col-reverse"><dt className="text-note text-mute">{key}</dt><dd className="whitespace-nowrap text-xl font-semibold tabular-nums tracking-[-0.03em]">{whole(targets[key])} g</dd></div>)}
        </dl>
        <p className="mt-4 text-note text-mute">And about {litres(Math.round(targets.waterMl / 100) * 100)} of water.</p>
      </section>

      <section className="mt-8 px-1.5">
        <h2 className="text-title">How it&apos;s worked out</h2>
        <ol className="mt-2">
          {working.map((step) => (
            <li key={step.label} className="border-b border-hair py-3.5 last:border-0">
              <p className="flex items-baseline justify-between gap-4"><span className="font-semibold">{step.label}</span><span className="shrink-0 font-semibold tabular-nums">{step.value}</span></p>
              <p className="mt-1 max-w-prose text-note text-mute">{step.detail}</p>
            </li>
          ))}
        </ol>
        {notes.length > 0 && <div className="mt-3 grid gap-3 border-l-2 border-ink pl-4">{notes.map((note) => <p key={note}>{note}</p>)}</div>}
        <p className="mt-5 text-mute">The app may suggest a small change once you have weighed yourself for two weeks or more. Nothing changes until you accept it.</p>
      </section>

      <section className="card mt-8 p-[min(1.375rem,7vw)]">
        <h2 className="text-title">What it will never suggest</h2>
        <ul className="mt-2">{NEVER.map((item) => <li key={item} className="border-b border-hair py-3 last:border-0">{item}</li>)}</ul>
      </section>

      <section className="mt-8 px-1.5">
        <p className="text-mute">If food or your weight is worrying you, please talk to a doctor or someone you trust. You don&apos;t need to follow any numbers here.</p>
        <Link href="/onboarding" className="pill-quiet press mt-5 bg-card shadow-float">Change my answers</Link>
      </section>
    </>
  );
}
