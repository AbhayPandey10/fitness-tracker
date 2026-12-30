import Link from "next/link";

export function SetupCard({ started }: { started: boolean }) {
  return (
    <section className="card relative h-[27rem] overflow-hidden p-[1.375rem]">
      <div role="img" aria-label="Back view of a muscular figure" className="torso absolute -right-24 top-6 w-[25rem]" />
      <h2 className="relative max-w-[6ch] text-[2.25rem] leading-[0.98]">{started ? "Nearly there" : "Let's build your plan"}</h2>
      <div className="absolute inset-x-[1.375rem] bottom-[1.375rem]">
        <p className="mb-3 rounded-3xl bg-card p-4 text-note text-mute shadow-float">{started ? "Your answers so far are saved. Pick up where you stopped." : "Nine short steps about you, your week and your equipment. It takes about three minutes."}</p>
        <Link href="/onboarding" className="pill press">{started ? "Continue" : "Start"}</Link>
      </div>
    </section>
  );
}
