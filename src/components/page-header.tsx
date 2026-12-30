import Link from "next/link";

/** Page title with the way into settings, which sits outside the five tabs. */
export function PageHeader({ title, note, initial }: { title: string; note?: string; initial: string }) {
  return (
    <header className="flex items-center justify-between gap-4 px-1.5 pb-4 pt-5">
      <div className="min-w-0">
        <h1 className="text-heading">{title}</h1>
        {note && <p className="mt-1.5 text-note text-mute">{note}</p>}
      </div>
      <Link href="/settings" aria-label="Settings" className="press grid size-11 shrink-0 place-items-center rounded-full bg-card font-semibold shadow-float">{initial}</Link>
    </header>
  );
}
