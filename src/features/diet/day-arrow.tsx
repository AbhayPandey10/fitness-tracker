"use client";
import Link, { useLinkStatus } from "next/link";
import { Icon } from "@/components/icons";

const Arrow = ({ next }: { next: boolean }) => {
  const { pending } = useLinkStatus();
  return <><Icon name="back" className={`size-5 transition-opacity ${next ? "rotate-180" : ""} ${pending ? "animate-pulse opacity-40" : ""}`} />{pending && <span role="status" className="sr-only">Loading that day</span>}</>;
};

/** One day back or forward. `to` is null for the current day. */
export const DayArrow = ({ to, next = false }: { to: string | null; next?: boolean }) => (
  <Link href={to ? { pathname: "/diet", query: { day: to } } : "/diet"} aria-label={next ? "Day after" : "Day before"} className="press grid size-11 place-items-center"><Arrow next={next} /></Link>
);
