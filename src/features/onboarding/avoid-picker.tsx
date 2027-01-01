"use client";
import { useId, useState } from "react";
import { Collapse } from "@/components/collapse";
import { Icon } from "@/components/icons";

type Item = { id: string; name: string; aliases: string[] };

/** Search the library by any name and pick exercises to leave out. */
export function AvoidPicker({ library, initial }: { library: Item[]; initial: string[] }) {
  const id = useId();
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState(initial.filter((item) => library.some((exercise) => exercise.id === item)));
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = words.length ? library.filter((item) => !chosen.includes(item.id) && words.every((word) => [item.name, ...item.aliases].join(" ").toLowerCase().includes(word))).slice(0, 6) : [];
  const nameOf = (item: string) => library.find((exercise) => exercise.id === item)?.name;
  return (
    <div>
      {chosen.map((item) => <input key={item} type="hidden" name="avoid" value={item} />)}
      {chosen.length > 0 && (
        <ul className="mb-3 flex flex-wrap gap-2">
          {chosen.map((item) => (
            <li key={item} className={initial.includes(item) ? "" : "arrive"}>
              <button type="button" onClick={() => setChosen(chosen.filter((other) => other !== item))} className="press inline-flex min-h-12 items-center gap-2 rounded-3xl bg-action pl-4.5 pr-3 font-medium text-on-action">
                <span className="sr-only">Remove </span>{nameOf(item)}<Icon name="close" className="size-4" />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={id} className="sr-only">Search exercises to avoid</label>
      <input id={id} type="search" enterKeyHint="search" className="field" placeholder="Search exercises" autoComplete="off" value={query} onChange={(event) => setQuery(event.target.value)} onKeyDown={(event) => event.key === "Enter" && event.preventDefault()} />
      <div aria-live="polite">
        <Collapse open={found.length > 0}>{found.length > 0 && (
          <div className="pt-2"><ul className="card overflow-hidden">
            {found.map((item) => (
              <li key={item.id} className="border-b border-hair last:border-0">
                <button type="button" onClick={() => { setChosen([...chosen, item.id]); setQuery(""); }} className="flex min-h-13 w-full items-center px-5 text-left font-medium">{item.name}</button>
              </li>
            ))}
          </ul></div>
        )}</Collapse>
        {words.length > 0 && found.length === 0 && <p className="mt-3 text-note text-mute">No exercise with that name.</p>}
      </div>
    </div>
  );
}
