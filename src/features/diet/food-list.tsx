"use client";
import { useEffect, useRef } from "react";
import { plainName, tidy, whole } from "./format";
import type { CommonFood, CommonGroup } from "./view";

const ALL = "all";

/** Everyday foods in groups, each with its usual serving and what is in it. */
export function FoodList({ groups, group, onGroup, onFood }: { groups: CommonGroup[]; group: string; onGroup: (id: string) => void; onFood: (food: CommonFood) => void }) {
  const chips = useRef<HTMLDivElement>(null);
  const shown = groups.filter(({ id }) => group === ALL || id === group);
  // A chip chosen at the edge slides into view, so its neighbours can be reached.
  useEffect(() => {
    const row = chips.current;
    const chip = row?.querySelector<HTMLElement>("[aria-pressed=true]");
    if (row && chip) row.scrollLeft = chip.offsetLeft - (row.clientWidth - chip.offsetWidth) / 2;
  }, [group]);
  const choose = (id: string) => {
    onGroup(id);
    // Further down the list, the new group starts at its first food.
    const row = chips.current;
    const sheet = row?.closest("dialog");
    if (row && sheet && row.getBoundingClientRect().top <= sheet.getBoundingClientRect().top + 1) sheet.scrollTop = row.parentElement!.offsetTop;
  };
  return (
    <div>
      <div ref={chips} role="group" aria-label="Kinds of food" className="chips sticky top-0 z-10 -mx-[min(1.5rem,7.5vw)] flex gap-2 overflow-x-auto bg-card px-[min(1.5rem,7.5vw)] py-3">
        {[{ id: ALL, name: "All" }, ...groups].map(({ id, name }) => (
          <button key={id} type="button" aria-pressed={id === group} onClick={() => choose(id)} className="food-chip press min-h-11 shrink-0 whitespace-nowrap rounded-full px-4 text-note font-semibold">{name}</button>
        ))}
      </div>
      <div key={group} className="fade-in">
        {shown.map(({ id, name, foods }) => (
          <section key={id} className="mb-6 last:mb-2">
            <h3 className="pb-1 pt-2 text-title">{name}</h3>
            <ul>{foods.map((food) => <li key={food.id} className="border-b border-hair last:border-0"><Row food={food} onTap={() => onFood(food)} /></li>)}</ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function Row({ food: { id, name, serving, nutrients }, onTap }: { food: CommonFood; onTap: () => void }) {
  return (
    <button type="button" data-food={id} onClick={onTap} className="press @container flex min-h-14 w-full flex-wrap items-start justify-between gap-x-4 py-3 text-left">
      <span className="grow basis-32">
        <span className="block font-semibold leading-snug">{plainName(name)}</span>
        <span className="mt-0.5 block text-note leading-snug text-mute">{serving.text}, {whole(serving.grams)}&nbsp;g</span>
      </span>
      <span className="shrink-0 tabular-nums @min-[15rem]:text-right">
        <span className="block leading-snug"><span className="font-semibold">{whole(nutrients.kcal)}</span> <span className="text-note text-mute">kcal</span></span>
        <span className="mt-0.5 block text-note leading-snug text-mute">{tidy(nutrients.protein)}&nbsp;g protein</span>
      </span>
      <span className="mt-0.5 w-full text-note leading-snug tabular-nums text-mute">{tidy(nutrients.carbs)}&nbsp;g carbs, {tidy(nutrients.fat)}&nbsp;g fat</span>
    </button>
  );
}
