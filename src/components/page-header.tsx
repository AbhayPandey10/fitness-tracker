import Link from "next/link";

/** Page title with the way into settings, which sits outside the five tabs. */
export function PageHeader({ title, note, initial }: { title: string; note?: string; initial: string }) {
  return (
    <header className="flex flex-wrap-reverse items-center gap-x-4 px-1.5 pb-4 pt-5">
      {/* With very large text the button moves above the title instead of onto it. */}
      <div className="min-w-min flex-1">
        <h1 className="text-heading">{title}</h1>
        {note && <p className="mt-1.5 text-note text-mute">{note}</p>}
      </div>
      <Link href="/settings" aria-label="Settings" className="press ml-auto grid size-11 shrink-0 place-items-center rounded-full bg-card font-semibold shadow-float">{initial}</Link>
    </header>
  );
}
