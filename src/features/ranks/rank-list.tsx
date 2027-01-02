import Link from "next/link";
import { Details } from "@/components/details";
import { Icon } from "@/components/icons";
import { GROUP_NAMES, MUSCLE_GROUPS } from "@/features/exercises/catalog";
import { numbersText } from "@/features/progress/text";
import { formatDay, type Day } from "@/lib/days";
import type { Units } from "@/lib/units";
import { NoRankMark, RankMark } from "./rank-mark";
import { missingText, nextStepText } from "./text";
import type { GroupRank, Ranks } from "./types";

const date = (day: Day, today: Day) => formatDay(day, { day: "numeric", month: "short", ...(day.slice(0, 4) !== today.slice(0, 4) && { year: "numeric" }) });
const SURE = { high: null, medium: "A fair estimate. Exercises with free weights or your own body make it surer.", low: "A rough estimate, because these exercises are hard to compare." };

/** Every muscle group with its rank. Opening one says where the rank comes from and what comes next. */
export function RankList({ ranks, units, today }: { ranks: Ranks; units: Units; today: Day }) {
  return (
    <ul className="card @container px-[min(1.25rem,5vw)]">
      {MUSCLE_GROUPS.map((group) => <li key={group} className="border-b border-hair last:border-0"><Row rank={ranks.groups[group]} units={units} today={today} /></li>)}
    </ul>
  );
}

function Row({ rank, units, today }: { rank: GroupRank; units: Units; today: Day }) {
  const { current, highest } = rank;
  const needs = rank.missing.workouts;
  /** More of the same exercises can't reach the next division, so a percentage would promise too much. */
  const capped = rank.nextStep.kind === "other" && rank.nextStep.why === "machines";
  return (
    <Details summaryClass="press min-h-20 gap-[min(1rem,4vw)] py-3" summary={<>
      {/* With very large text the words need the room, and they say the same. */}
      {current ? <RankMark rank={current} className="w-11 @max-[13rem]:hidden" /> : <NoRankMark className="w-11 @max-[13rem]:hidden" />}
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold">{GROUP_NAMES[rank.group]}</span><span className={current ? "font-semibold" : "text-mute"}>{current?.label ?? "Unranked"}</span></span>
        {current ? <span aria-hidden="true" className="rank-bar mt-2"><i style={{ width: `${Math.round(current.progress * 100)}%`, background: `var(--tier-${current.tier})` }} /></span>
          : <span className="block text-note text-mute">{needs ? `${needs} more ${needs === 1 ? "workout" : "workouts"}` : rank.missing.bodyWeight ? "Needs your body weight" : ""}</span>}
      </span>
      <Icon name="back" className="turn size-[min(1rem,5vw)] shrink-0 -rotate-90 text-mute" />
    </>}>
      <div className="grid gap-4 pb-5 pt-1">
        <p>{current ? nextStepText(rank) : missingText(rank) ?? "Log a few workouts with this muscle first."}</p>
        {!current && rank.missing.bodyWeight && <Link href="/progress/body" className="press inline-flex min-h-11 items-center justify-self-start font-semibold underline underline-offset-4">Add your body weight</Link>}
        {current && <p className="text-note text-mute">{current.next && !capped ? `${Math.round(current.progress * 100)}% of the way to ${current.next}. ` : ""}{highest && highest.level > current.level + 0.01 && highest.label !== current.label ? `Your highest so far is ${highest.label}, on ${date(highest.day, today)}.` : "This is your highest so far."}</p>}
        {rank.why.length > 0 && (
          <div>
            <h3 className="font-semibold">{current ? "What it comes from" : "Counted so far"}</h3>
            <ul className="mt-1">
              {rank.why.map((one) => (
                <li key={one.logId + one.exerciseId} className="border-b border-hair last:border-0"><Link href={`/log/${one.logId}`} className="press flex min-h-14 items-center gap-3 py-2"><span className="grow"><span className="block">{one.name}</span><span className="block text-note text-mute">{numbersText(one, one.timed, units)}, {date(one.day, today)}{one.helper ? ". As a helper, so it counts less" : ""}</span></span><Icon name="back" className="size-4 shrink-0 rotate-180 text-mute" /></Link></li>
              ))}
            </ul>
            {rank.sure && SURE[rank.sure] && <p className="mt-2 text-note text-mute">{SURE[rank.sure]}</p>}
          </div>
        )}
        <LeftOut rank={rank} />
        {rank.history.length > 1 && (
          <div>
            <h3 className="font-semibold">Changes</h3>
            <ol className="mt-1.5 grid gap-1.5 text-note">{rank.history.toReversed().slice(0, 8).map((change, index) => <li key={index} className="flex justify-between gap-3"><span>{change.label}<span className="text-mute">{index === rank.history.length - 1 ? ", first rank" : change.up ? ", up" : ", down after a break"}</span></span><span className="shrink-0 text-mute">{date(change.day, today)}</span></li>)}</ol>
          </div>
        )}
      </div>
    </Details>
  );
}

/** Sets that did not count, so nobody has to wonder. */
function LeftOut({ rank: { leftOut } }: { rank: GroupRank }) {
  const words = [
    leftOut.typos && `${leftOut.typos} ${leftOut.typos === 1 ? "set looks" : "sets look"} mistyped and ${leftOut.typos === 1 ? "waits" : "wait"} for your answer on Progress.`,
    leftOut.noLoad && `${leftOut.noLoad} ${leftOut.noLoad === 1 ? "set has" : "sets have"} no weight written down.`,
    ...leftOut.notRated.map(({ name, reason }) => `${name} doesn't count, because ${reason}.`),
  ].filter(Boolean);
  return words.length > 0 && <div><h3 className="font-semibold">Left out</h3>{words.map((text) => <p key={`${text}`} className="mt-1 text-note text-mute">{text}</p>)}</div>;
}
