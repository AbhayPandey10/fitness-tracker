import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { HEADINGS, Questions } from "@/features/onboarding/questions";
import { StepForm } from "@/features/onboarding/step-form";
import { isComplete, isStep, nextOpenStep, readDraft, STEPS } from "@/features/onboarding/steps";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Set up" };

export default async function OnboardingStep({ params }: PageProps<"/onboarding/[step]">) {
  const user = await requireUser();
  const { step } = await params;
  if (!isStep(step)) notFound();
  const saved = await db().onboardingDraft.findUnique({ where: { userId: user.id } });
  const draft = readDraft(saved?.answers);
  const editing = !!saved?.applied && isComplete(draft);
  const index = STEPS.indexOf(step);
  const open = nextOpenStep(draft);
  // Later questions can depend on earlier answers, so nobody skips ahead.
  if (index > STEPS.indexOf(open)) redirect(`/onboarding/${open}`);
  const library = step === "limits" ? await db().exercise.findMany({ where: { archivedAt: null, OR: [{ ownerId: null }, { ownerId: user.id }] }, select: { id: true, name: true, aliases: true }, orderBy: { name: "asc" } }) : [];
  const previous = STEPS[index - 1];
  const { title, note } = HEADINGS[step];
  return (
    <main className="mx-auto min-h-dvh max-w-lg px-5 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <header className="flex items-center gap-3">
        {editing ? <Link href="/onboarding" aria-label="Back to your answers" className="press -ml-2 grid size-11 shrink-0 place-items-center"><Icon name="back" /></Link> : <>
        {previous ? <Link href={`/onboarding/${previous}`} aria-label="Previous step" className="press -ml-2 grid size-11 shrink-0 place-items-center"><Icon name="back" /></Link> : <span className="-ml-2 size-11 shrink-0" />}
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={STEPS.length} aria-valuenow={index + 1} aria-valuetext={`Step ${index + 1} of ${STEPS.length}`} className="h-1.5 grow overflow-hidden rounded-full bg-hair">
          <div className="h-full rounded-full bg-ink transition-[width] duration-500 ease-settle" style={{ width: `${((index + 1) / STEPS.length) * 100}%` }} />
        </div>
        <Link href="/today" className="press -mr-3 grid min-h-11 place-items-center px-3 text-note font-semibold">Finish later</Link>
        </>}
      </header>
      <h1 className="mt-7 text-heading">{title}</h1>
      {note && <p className="mt-2.5 text-mute">{note}</p>}
      <div className="mt-7"><StepForm key={step} step={step} last={index === STEPS.length - 1} editing={editing}><Questions step={step} draft={draft} library={library} /></StepForm></div>
    </main>
  );
}
