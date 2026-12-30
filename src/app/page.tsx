import Link from "next/link";
import { redirect } from "next/navigation";
import { AnatomyCredit } from "@/components/credit";
import { getUser } from "@/lib/session";

export default async function Landing() {
  if (await getUser()) redirect("/today");
  return (
    <main className="mx-auto grid min-h-dvh max-w-6xl grid-rows-[auto_1fr_auto] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="relative z-10 flex items-center justify-between">
        <p className="font-semibold tracking-tight">Fitness Tracker</p>
        <Link href="/sign-in" className="press -mr-3 grid min-h-11 place-items-center px-3 font-semibold">Sign in</Link>
      </header>
      <div className="relative -mx-5 grid content-end overflow-clip px-5 lg:grid-cols-2 lg:content-center lg:overflow-visible">
        <div role="img" aria-label="Back view of a muscular figure with the working back muscles in red" className="torso absolute left-1/2 top-2 w-[min(108%,33rem)] -translate-x-1/2 lg:left-auto lg:right-0 lg:top-1/2 lg:w-[36rem] lg:translate-x-0 lg:-translate-y-1/2" />
        <div className="relative pt-[min(104vw,46svh)] lg:pt-0">
          <h1 className="text-display">Train. Eat.<br />Adjust.</h1>
          <p className="mt-4 max-w-sm text-mute">Your workouts and meals in one place, each adjusting to what you logged last.</p>
          <Link href="/sign-up" className="pill press mt-7 max-w-md">Create account</Link>
        </div>
      </div>
      <footer className="mt-8 grid gap-1.5">
        <p className="text-xs text-mute">General fitness guidance, not medical advice.</p>
        <AnatomyCredit />
      </footer>
    </main>
  );
}
