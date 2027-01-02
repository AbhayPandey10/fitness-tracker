"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "./icons";

const tabs = [
  { href: "/today", label: "Today", icon: "today" },
  { href: "/plan", label: "Plan", icon: "plan", also: "/exercises" },
  { href: "/diet", label: "Diet", icon: "diet" },
  { href: "/progress", label: "Progress", icon: "progress" },
  { href: "/coach", label: "Coach", icon: "coach" },
] as const satisfies readonly { href: string; label: string; icon: IconName; also?: string }[];

/** A floating bar in thumb reach on phones, and a rail on the left on wide screens. */
export function TabBar() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-3.5 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 mx-auto grid max-w-md grid-cols-5 rounded-[2.125rem] bg-card px-1.5 shadow-float lg:inset-x-auto lg:bottom-auto lg:left-6 lg:top-1/2 lg:w-24 lg:-translate-y-1/2 lg:grid-cols-1 lg:px-0 lg:py-2"
    >
      {tabs.map(({ href, label, icon, ...tab }) => {
        // The history of an exercise is progress, although it lives under the exercise.
        const at = /^\/exercises\/[^/]+\/history$/.test(pathname) ? "/progress" : pathname;
        const current = [href, "also" in tab ? tab.also : href].some((path) => at === path || at.startsWith(`${path}/`));
        return (
          <Link
            key={href}
            href={href}
            aria-current={current ? "page" : undefined}
            className={`press grid h-[4.125rem] content-center justify-items-center gap-1 rounded-3xl text-[min(0.8125rem,4.1vw)] leading-none lg:text-[0.8125rem] lg:h-20 ${current ? "font-semibold text-ink" : "text-mute"}`}
          >
            <Icon name={icon} className="size-[1.4375rem]" />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
