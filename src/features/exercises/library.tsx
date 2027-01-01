"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Fade, Swap } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { Sheet } from "@/components/sheet";
import { GROUP_NAMES, muscleList, MUSCLES, type Muscle, type MuscleGroup } from "./catalog";
import { TIERS, tierName, type Tier } from "./difficulty";
import { ExerciseThumb } from "./exercise-thumb";
import { searchExercises } from "./search";
import { DifficultyBadge, TierMark } from "./tier-badge";

export type LibraryRow = { id: string; name: string; aliases: string[]; primary: Muscle[]; tier: Tier; score: number; staple: number; media?: { kind: string; src: string; frames: number }; mine: boolean; archived: boolean; fits: boolean };
const SHOW = { all: "Everything", fits: "I have the equipment", mine: "Added by you", plain: "No figure yet", archived: "Archived" } as const;
const SORT = { best: "Most useful", easy: "Easiest first", hard: "Hardest first", name: "A to Z" } as const;
type Filters = { q: string; muscle: string; tier: string; show: keyof typeof SHOW; sort: keyof typeof SORT };
const PAGE = 30;

const keep: Record<keyof typeof SHOW, (row: LibraryRow) => boolean> = { all: (row) => !row.archived, fits: (row) => !row.archived && row.fits, mine: (row) => !row.archived && row.mine, plain: (row) => !row.archived && !row.media, archived: (row) => row.archived };
const order: Record<keyof typeof SORT, (a: LibraryRow, b: LibraryRow) => number> = {
  best: (a, b) => Number(b.mine) - Number(a.mine) || b.staple - a.staple || Number(b.fits) - Number(a.fits) || a.name.localeCompare(b.name),
  easy: (a, b) => a.score - b.score || b.staple - a.staple, hard: (a, b) => b.score - a.score || b.staple - a.staple, name: (a, b) => a.name.localeCompare(b.name),
};

export function Library({ rows }: { rows: LibraryRow[] }) {
  const params = useSearchParams();
  const known = <T extends object>(name: string, from: T, other: keyof T) => { const value = params.get(name) ?? ""; return (value in from ? value : other) as keyof T; };
  const [filters, setFilters] = useState<Filters>(() => ({ q: params.get("q") ?? "", muscle: known("muscle", { "": 1, ...GROUP_NAMES }, ""), tier: TIERS.find((tier) => tier === params.get("tier")) ?? "", show: known("show", SHOW, "all"), sort: known("sort", SORT, "best") }));
  const [open, setOpen] = useState(false);
  const [shown, setShown] = useState(PAGE);
  const set = (change: Partial<Filters>) => { setFilters({ ...filters, ...change }); setShown(PAGE); };

  // Kept in the address, so going back from an exercise returns to the same list. Browsers limit how often this may run.
  const remember = () => {
    const query = new URLSearchParams(Object.entries(filters).filter(([name, value]) => value && value !== { show: "all", sort: "best" }[name]));
    if (query.toString() !== location.search.slice(1)) history.replaceState(null, "", query.size ? `?${query}` : location.pathname);
  };
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => {
    timer.current = setTimeout(remember, 300);
    return () => clearTimeout(timer.current);
  });

  const late = useDeferredValue(filters);
  // Kept between draws, so opening the filters does not search and draw the whole list again first.
  const list = useMemo(() => {
    const filtered = rows.filter((row) => keep[late.show](row) && (!late.muscle || row.primary.some((muscle) => MUSCLES[muscle].group === late.muscle)) && (!late.tier || row.tier === late.tier)).sort(order[late.sort]);
    // While searching, the closest name comes first unless another order was chosen.
    return late.q.trim() && late.sort === "best" ? searchExercises(late.q, filtered) : filtered.filter((row) => !late.q.trim() || searchExercises(late.q, [row]).length);
  }, [rows, late]);
  const items = useMemo(() => list.slice(0, shown).map((row) => (
      <li key={row.id} className="border-b border-hair last:border-0">
        <Link href={`/exercises/${row.id}`} prefetch={false} className="press flex items-center gap-4 py-3">
          <ExerciseThumb media={row.media} primary={row.primary} />
          <span>
            <span className="block font-semibold leading-snug">{row.name}</span>
            <span className="mt-0.5 block text-note text-mute">{muscleList(row.primary)}</span>
            <span className="mt-1 flex flex-wrap items-center gap-x-3"><DifficultyBadge tier={row.tier} />{row.mine && <span className="text-note font-medium">Added by you</span>}</span>
          </span>
        </Link>
      </li>
  )), [list, shown]);
  const active = [filters.muscle && GROUP_NAMES[filters.muscle as MuscleGroup], filters.tier && tierName(filters.tier as Tier), filters.show !== "all" && SHOW[filters.show], filters.sort !== "best" && SORT[filters.sort]].filter(Boolean);
  const fresh = filters.q.trim() ? `/exercises/new?name=${encodeURIComponent(filters.q.trim())}` as const : "/exercises/new" as const;

  return (
    // Changing the address after a link was tapped would cancel the tap, so it happens first.
    <div onClickCapture={(event) => { if ((event.target as Element).closest("a")) { clearTimeout(timer.current); remember(); } }}>
      <div className="flex gap-2.5">
        <label className="relative grow">
          <span className="sr-only">Search exercises</span>
          <Icon name="search" className="pointer-events-none absolute left-4.5 top-1/2 size-5 -translate-y-1/2 text-mute" />
          <input type="search" enterKeyHint="search" autoComplete="off" className="field pl-12" placeholder="Search" value={filters.q} onChange={(event) => set({ q: event.target.value })} />
        </label>
        <button type="button" onClick={() => setOpen(true)} aria-label={active.length ? `Filter and sort, ${active.length} chosen` : "Filter and sort"} className={`press relative grid size-14 shrink-0 place-items-center rounded-[1.25rem] ${active.length ? "bg-action text-on-action" : "bg-card shadow-float"}`}><Icon name="filter" /></button>
      </div>
      <div className="flex min-h-11 items-center justify-between gap-3 px-1.5 pt-1">
        <p role="status" className="text-note text-mute">{list.length} {list.length === 1 ? "exercise" : "exercises"}{active.length > 0 && `: ${active.join(", ").toLowerCase()}`}</p>
        <Fade open={active.length > 0} className="shrink-0"><button type="button" className="press min-h-11 font-semibold" onClick={() => set({ muscle: "", tier: "", show: "all", sort: "best" })}>Clear</button></Fade>
      </div>

      {/* Only a filter fades the list. While typing, that would flicker with every letter. */}
      <Swap as="div" id={[late.muscle, late.tier, late.show, late.sort].join()}>{list.length > 0 && (
        <ul className="card mt-1 px-5">
          {items}
        </ul>
      )}</Swap>
      {list.length > shown && <button type="button" className="pill-quiet press mt-4 w-full bg-card shadow-float" onClick={() => setShown(shown + PAGE * 2)}>Show more</button>}
      <div className="mt-6 px-1.5">
        <p className="text-mute">{list.length ? "Can't find it?" : "Nothing matches. Try another name, clear the filters, or add it yourself."}</p>
        <Link href={fresh} className={`${list.length ? "pill-quiet bg-card shadow-float" : "pill"} press mt-3`}>{filters.q.trim() && filters.q.trim().length <= 24 ? `Add “${filters.q.trim()}”` : "Add an exercise"}</Link>
      </div>

      <Sheet open={open} onClose={() => setOpen(false)} title="Filter and sort">
        <div className="grid gap-6">
          <Pick legend="Muscle" name="muscle" value={filters.muscle} onPick={(muscle) => set({ muscle })} options={[["", "Any"], ...Object.entries(GROUP_NAMES)]} />
          <Pick legend="Difficulty" name="tier" value={filters.tier} onPick={(tier) => set({ tier })} options={[["", "Any"], ...TIERS.map((tier): [string, string] => [tier, tierName(tier)])]} mark={(tier) => tier && <TierMark tier={tier as Tier} />} />
          <Pick legend="Show" name="show" value={filters.show} onPick={(show) => set({ show: show as Filters["show"] })} options={Object.entries(SHOW).filter(([show]) => show !== "archived" || rows.some((row) => row.archived))} />
          <Pick legend="Order" name="sort" value={filters.sort} onPick={(sort) => set({ sort: sort as Filters["sort"] })} options={Object.entries(SORT)} />
          <button type="button" className="pill press" onClick={() => setOpen(false)}>Show {list.length} {list.length === 1 ? "exercise" : "exercises"}</button>
        </div>
      </Sheet>
    </div>
  );
}

function Pick({ legend, name, options, value, onPick, mark }: { legend: string; name: string; options: [string, string][]; value: string; onPick: (value: string) => void; mark?: (value: string) => React.ReactNode }) {
  return (
    <fieldset>
      <legend className="mb-2.5 font-semibold">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([option, label]) => (
          <label key={option} className="press relative inline-flex min-h-11 min-w-11 cursor-pointer items-center justify-center gap-2 rounded-3xl bg-well px-4 text-note font-medium has-checked:bg-action has-checked:text-on-action has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink">
            <input type="radio" name={name} checked={value === option} onChange={() => onPick(option)} className="absolute inset-0 cursor-pointer appearance-none outline-none" />
            {mark?.(option)}{label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}
