import Link from "next/link";
import type { Route } from "next";
import { Icon } from "./icons";

/** The top of a page opened from another one. */
export function BackHeader({ href, label, title, children }: { href: Route; label: string; title: string; children?: React.ReactNode }) {
  return (
    <header className="pb-5 pt-3">
      <Link href={href} aria-label={label} className="press -ml-2 grid size-11 place-items-center"><Icon name="back" /></Link>
      <h1 className="mt-2 px-1.5 text-heading">{title}</h1>
      {children && <div className="mt-2 px-1.5 text-mute">{children}</div>}
    </header>
  );
}
