"use client";
import { useRef, useState } from "react";
import { QUICK_MS, still } from "@/components/collapse";
import { Icon } from "@/components/icons";
import { readNumber } from "@/lib/number";

type Props = { label: string; note: string; value: number | null; onChange: (value: number | null) => void; step: (value: number | null, direction: 1 | -1) => number | null; decimal?: boolean; most: number };
const DRAG = 26;

/** A number that can be tapped to type, dragged like a wheel, or changed with large buttons. */
export function Drum({ label, note, value, onChange, step, decimal = false, most }: Props) {
  const [typed, setTyped] = useState<string | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const up = step(value, 1);
  const down = step(value, -1);

  const move = (event: React.PointerEvent) => {
    const from = drag.current;
    if (!from || Math.abs(event.clientY - from.y) < DRAG) return;
    if (!from.moved) (event.target as HTMLElement).blur();
    const direction = event.clientY < from.y ? 1 : -1;
    drag.current = { y: event.clientY, moved: true };
    turn(direction);
  };
  const commit = () => {
    if (typed === null) return;
    const number = readNumber(typed);
    if (number === null) onChange(null);
    else if (Number.isFinite(number) && number >= 0) onChange(Math.min(most, decimal ? Math.round(number * 100) / 100 : Math.round(number)));
    setTyped(null);
  };
  /** The number rolls in from the side it was turned from. */
  const roll = (direction: 1 | -1) => { if (!still()) input.current?.animate([{ transform: `translateY(${direction * 0.5}rem)`, opacity: 0.35 }, { transform: "none", opacity: 1 }], { duration: QUICK_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" }); };
  const turn = (direction: 1 | -1) => { const next = step(value, direction); if (next !== value) { onChange(next); roll(direction); } };
  const button = (direction: 1 | -1, name: string) => (
    <button type="button" onClick={() => turn(direction)} aria-label={`${name} ${label}`} className="press grid h-full min-h-[7.5rem] place-items-center short:min-h-20 @max-[7rem]:min-h-14"><Icon name={direction > 0 ? "plus" : "minus"} /></button>
  );
  return (
    <div className="@container">
      {/* With very large text the number gets its own line, above the buttons. */}
      <div className="drum grid grid-cols-[2.875rem_1fr_2.875rem] items-center rounded-[1.625rem] @max-[7rem]:grid-cols-2">
        {button(-1, "Less")}
        <div className="@container relative grid h-[7.5rem] touch-none @max-[7rem]:order-first @max-[7rem]:col-span-2 @max-[7rem]:h-20 place-items-center overflow-hidden short:h-20"
          onPointerDown={(event) => { drag.current = { y: event.clientY, moved: false }; }} onPointerMove={move} onPointerUp={() => { drag.current = null; }} onPointerCancel={() => { drag.current = null; }}>
          <span aria-hidden="true" className="drum-ghost drum-ghost-up">{down !== value && down !== null ? down : ""}</span>
          <input ref={input}
            value={typed ?? value ?? ""} placeholder="–" aria-label={label} inputMode={decimal ? "decimal" : "numeric"} autoComplete="off" enterKeyHint="done"
            onFocus={(event) => { setTyped(event.target.value); event.target.select(); }} onChange={(event) => setTyped(event.target.value)} onBlur={commit}
            onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); if (event.key === "ArrowUp" || event.key === "ArrowDown") { event.preventDefault(); setTyped(null); turn(event.key === "ArrowUp" ? 1 : -1); } }}
            // Longer numbers get smaller, because a cut-off 12.5 would read as 12.
            style={{ fontSize: `min(2.625rem, ${(100 / (Math.max(String(typed ?? value ?? "").length, 2) * 0.62)).toFixed(1)}cqw)` }}
            className="h-14 w-full bg-transparent text-center font-semibold tabular-nums tracking-[-0.05em] outline-offset-[-2px] placeholder:text-mute"
          />
          <span aria-hidden="true" className="drum-ghost drum-ghost-down">{up !== value ? up : ""}</span>
        </div>
        {button(1, "More")}
      </div>
      <p className="mt-1.5 text-center text-sm text-mute">{note}</p>
    </div>
  );
}
