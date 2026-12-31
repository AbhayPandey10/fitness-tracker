import Link from "next/link";
import { Icon } from "@/components/icons";
import { ExerciseThumb } from "@/features/exercises/exercise-thumb";

/** What Today and Plan show before there is a plan: the way to make one, and the library, which works without it. */
export function SetupCard({ started }: { started: boolean }) {
  return (
    <div className="grid gap-4">
      <section className="card relative h-[27rem] overflow-hidden short:h-[22.5rem] p-[1.375rem]">
        <div role="img" aria-label="Back view of a muscular figure" className="torso absolute -right-32 top-6 w-[25rem] short:-right-28 short:w-[20rem]" />
        <h2 className="relative max-w-[6ch] text-[2.25rem] leading-[0.98] short:text-[1.875rem]">{started ? "Nearly there" : "Let's build your plan"}</h2>
        <div className="absolute inset-x-[1.375rem] bottom-[1.375rem]">
          <p className="mb-3 rounded-3xl bg-card p-4 text-note text-mute shadow-float">{started ? "Your answers so far are saved. Pick up where you stopped." : "Nine short steps about you, your week and your equipment. It takes about three minutes."}</p>
          <Link href="/onboarding" className="pill press">{started ? "Continue" : "Start"}</Link>
        </div>
      </section>
      <Link href="/exercises" className="card press flex items-center gap-4 p-4">
        <ExerciseThumb media={{ kind: "strip", src: "/figures/exercises/pull-up.webp", frames: 8 }} primary={["lats"]} />
        <span className="grow"><span className="block text-title font-semibold tracking-[-0.03em]">All exercises</span><span className="mt-1 block text-note text-mute">Look around and see how each one is done. You don&apos;t need a plan.</span></span>
        <Icon name="back" className="size-5 shrink-0 rotate-180 text-mute" />
      </Link>
    </div>
  );
}
