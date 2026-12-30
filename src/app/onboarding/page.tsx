import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Icon } from "@/components/icons";
import { changedSteps } from "@/features/onboarding/apply";
import { describe } from "@/features/onboarding/describe";
import { HEADINGS } from "@/features/onboarding/questions";
import { isComplete, nextOpenStep, readDraft, STEPS } from "@/features/onboarding/steps";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/session";

export const metadata: Metadata = { title: "Your answers" };

/** Before the first plan, this picks up where the person stopped. After that, it lists every answer so one can be changed by itself. */
export default async function Onboarding() {
  const user = await requireUser();
  const saved = await db().onboardingDraft.findUnique({ where: { userId: user.id } });
  const draft = readDraft(saved?.answers);
  if (!isComplete(draft)) redirect(`/onboarding/${nextOpenStep(draft)}`);
  if (!saved?.applied) redirect("/onboarding/you");
  const changed = changedSteps(saved.answers, saved.applied);
  return (
    <main className="mx-auto min-h-dvh max-w-lg px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
      <Link href="/settings" aria-label="Back to settings" className="press -ml-1 grid size-11 place-items-center"><Icon name="back" /></Link>
      <h1 className="mt-2 px-1.5 text-heading">Your answers</h1>
      <p className="mt-2.5 px-1.5 text-mute">Change what you like. Nothing happens to your plan until you&apos;ve seen the effect and applied it.</p>
      <ul className="card mt-6 px-5">
        {STEPS.map((step) => (
          <li key={step} className="border-b border-hair last:border-0">
            <Link href={`/onboarding/${step}`} className="press flex min-h-16 items-center gap-3 py-3">
              <span className="grow"><span className="flex flex-wrap items-center gap-x-2 gap-y-1 font-semibold leading-snug">{HEADINGS[step].title}{changed.includes(step) && <span className="rounded-full bg-action px-2.5 py-0.5 text-sm text-on-action">Changed</span>}</span><span className="mt-0.5 block text-note text-mute">{describe(step, draft)}</span></span>
              <Icon name="back" className="size-4 shrink-0 rotate-180 text-mute" />
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/onboarding/review" className={changed.length ? "pill press mt-6" : "press mt-3 grid min-h-13 place-items-center font-semibold"}>{changed.length ? "See what changes" : "Start a new plan"}</Link>
    </main>
  );
}
