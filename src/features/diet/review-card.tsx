"use client";
import { acceptReview, declineReview } from "./actions";
import { whole } from "./format";
import { Problem, useSave } from "./use-save";
import type { DietDay } from "./view";

/** A suggested change of target. Nothing changes until the person accepts it. */
export function ReviewCard({ review, now, onAnswer }: { review: NonNullable<DietDay["review"]>; now: DietDay["targets"]; onAnswer: (words: string) => void }) {
  const { busy, error, save } = useSave();
  // Sometimes the honest answer is a doctor, not a different number.
  if (review.targets.kcal === now.kcal) {
    return (
      <section className="card p-[min(1.375rem,7vw)]">
        <h2 className="text-title">About your weight</h2>
        <p className="mt-2">{review.message}</p>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => save(declineReview, () => onAnswer("Noted."))} className="pill-quiet press mt-4 w-full aria-busy:opacity-60">Okay</button>
        <Problem>{error}</Problem>
      </section>
    );
  }
  return (
    <section className="card p-[min(1.375rem,7vw)]">
      <h2 className="text-title">A small change to your targets?</h2>
      <p className="mt-2 text-mute">{review.message}</p>
      <div className="mt-4 overflow-hidden">
        <dl className="-ml-[0.9375rem] grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-y-3">
          {[{ label: "Now", targets: now, quiet: true }, { label: "Suggested", targets: review.targets, quiet: false }].map(({ label, targets, quiet }) => (
            <div key={label} className={`border-l border-hair pl-3.5 ${quiet ? "text-mute" : ""}`}>
              <dt className="text-note text-mute">{label}</dt>
              <dd className="text-[1.625rem] font-semibold leading-tight tracking-[-0.045em] tabular-nums">{whole(targets.kcal)} <span className="text-note font-normal tracking-normal text-mute">kcal</span></dd>
              <dd className="mt-0.5 text-note tabular-nums"><span className="font-semibold">{whole(targets.protein)}&nbsp;g</span> protein</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="mt-3 text-note text-mute">{now.protein === review.targets.protein ? "Only energy, carbs and fat change." : "Protein, carbs and fat change with it."} With &ldquo;Not now&rdquo;, this asks again in two weeks.</p>
      <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(min(7rem,100%),1fr))] gap-2.5">
        <button type="button" disabled={busy} onClick={() => save(declineReview, () => onAnswer("Your targets stay as they are."))} className="press min-h-12 rounded-3xl font-semibold text-mute">Not now</button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => save(acceptReview, () => onAnswer(`Your target is now ${whole(review.targets.kcal)} kcal.`))} className="pill-quiet press aria-busy:opacity-60">Accept</button>
      </div>
      <Problem>{error}</Problem>
    </section>
  );
}
