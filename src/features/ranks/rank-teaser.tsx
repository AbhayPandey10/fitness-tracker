import Link from "next/link";
import { Icon } from "@/components/icons";
import { GROUP_NAMES } from "@/features/exercises/catalog";
import { RankMap } from "./rank-map";
import { RankMark } from "./rank-mark";
import { ranksOrNull } from "./queries";
import { tiersByGroup } from "./text";

/** Your rank in short, for Progress. It loads by itself, so the rest of the page never waits for it, and leaves no gap if it fails. */
export async function RankTeaser({ user }: { user: Parameters<typeof ranksOrNull>[0] }) {
  const ranks = await ranksOrNull(user);
  if (!ranks) return null;
  const top = Object.values(ranks.groups).filter((rank) => rank.current).sort((a, b) => b.current!.level - a.current!.level).slice(0, 3);
  return (
    <section className="mt-10">
      <Link href="/progress/ranks" aria-labelledby="ranks" className="press block">
        <span className="flex items-center justify-between px-1.5"><h2 id="ranks" className="text-title">Your rank</h2><Icon name="back" className="size-5 rotate-180 text-mute" /></span>
        <RankMap tiers={tiersByGroup(ranks)} className="mx-auto mt-3 w-full max-w-sm" />
        {top.length ? (
          <ul className="mt-3 flex flex-wrap justify-center gap-x-5 gap-y-2 px-1.5">{top.map(({ group, current }) => <li key={group} className="flex items-center gap-2"><RankMark rank={current!} className="w-7" /><span className="text-note"><span className="block font-semibold leading-tight">{GROUP_NAMES[group]}</span><span className="text-mute">{current!.label}</span></span></li>)}</ul>
        ) : <p className="mt-2 px-1.5 text-mute">A muscle gets its first rank after three days of training it.</p>}
      </Link>
    </section>
  );
}

/** Keeps the room, so nothing below jumps when the ranks arrive. */
export const RankTeaserWaiting = () => <div aria-hidden="true" className="mt-10"><div className="h-7" /><div className="mx-auto mt-3 aspect-[1116/1028] w-full max-w-sm" /><div className="mt-3 h-11" /></div>;
