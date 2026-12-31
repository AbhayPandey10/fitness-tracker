"use client";
import { acceptReview, declineReview } from "./actions";
import { whole } from "./format";
import { Problem, useSave } from "./use-save";
import type { DietDay } from "./view";

/** A suggested change of target. Nothing changes until the person accepts it. */
export function ReviewCard({ review, now }: { review: NonNullable<DietDay["review"]>; now: DietDay["targets"] }) {
  const { busy, error, save } = useSave();
  // Sometimes the honest answer is a doctor, not a different number.
  if (review.targets.kcal === now.kcal) {
    return (
      <section className="card p-[1.375rem]">
        <h2 className="text-title">About your weight</h2>
        <p className="mt-2">{review.message}</p>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => save(declineReview)} className="pill-quiet press mt-4 w-full aria-busy:opacity-60">Okay</button>
        <Problem>{error}</Problem>
      </section>
    );
  }
  return (
    <section className="card p-[1.375rem]">
      <h2 className="text-title">A small change to your targets?</h2>
      <p className="mt-2 text-mute">{review.message}</p>
      <dl className="mt-4 grid grid-cols-2">
        {[{ label: "Now", kcal: now.kcal, quiet: true }, { label: "Suggested", kcal: review.targets.kcal, quiet: false }].map(({ label, kcal, quiet }) => (
          <div key={label} className="flex flex-col-reverse justify-end border-l border-hair pl-3.5 first:border-0 first:pl-0"><dt className="text-note text-mute">{label}, kcal</dt><dd className={`text-[1.625rem] font-semibold leading-tight tracking-[-0.045em] tabular-nums ${quiet ? "text-mute" : ""}`}>{whole(kcal)}</dd></div>
        ))}
      </dl>
      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <button type="button" disabled={busy} onClick={() => save(declineReview)} className="press min-h-12 rounded-3xl font-semibold text-mute">Not now</button>
        <button type="button" disabled={busy} aria-busy={busy} onClick={() => save(acceptReview)} className="pill-quiet press aria-busy:opacity-60">Accept</button>
      </div>
      <Problem>{error}</Problem>
    </section>
  );
}
