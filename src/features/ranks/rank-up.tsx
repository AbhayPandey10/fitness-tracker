import { GROUP_NAMES } from "@/features/exercises/catalog";
import { RankMark } from "./rank-mark";
import type { RankUp } from "./types";

/** Shown once, after saving. The stone settles into place and light crosses it, then everything is still. */
export function RankUps({ ups }: { ups: RankUp[] }) {
  const [first, ...rest] = ups.toSorted((a, b) => b.to.level - a.to.level);
  if (!first) return null;
  return (
    <section aria-label="Your rank" className="card overflow-hidden px-6 pb-6 pt-8 text-center">
      <span className="rank-rise mx-auto block w-28"><RankMark rank={first.to} className="w-28" /></span>
      <h2 className="mt-5 text-heading">{first.to.label}</h2>
      <p className="mt-1 text-mute">{GROUP_NAMES[first.group]}. {first.from ? `Up from ${first.from}.` : "Your first rank here."}</p>
      {rest.length > 0 && (
        <ul className="mt-5 border-t border-hair text-left">
          {rest.map(({ group, from, to }) => <li key={group} className="flex items-center gap-4 border-b border-hair py-3 last:border-0 last:pb-0"><RankMark rank={to} className="w-9" /><span><span className="block font-semibold leading-snug">{GROUP_NAMES[group]}, {to.label}</span><span className="block text-note text-mute">{from ? `Up from ${from}` : "First rank"}</span></span></li>)}
        </ul>
      )}
    </section>
  );
}
