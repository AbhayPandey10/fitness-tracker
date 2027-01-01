"use client";
import { useLayoutEffect, useRef } from "react";
import { MOVE_MS, still } from "@/components/collapse";

/** Every step is a page of its own, so the bar has to remember how full it was. */
let last: number | null = null;

export function Progress({ step, steps }: { step: number; steps: number }) {
  const bar = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const from = last;
    last = step / steps;
    if (from !== null && from !== last && !still()) bar.current!.animate([{ width: `${from * 100}%` }, { width: `${last * 100}%` }], { duration: MOVE_MS * 1.5, easing: "cubic-bezier(0.3, 0.1, 0.1, 1)" });
  }, [step, steps]);
  return (
    <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={steps} aria-valuenow={step} aria-valuetext={`Step ${step} of ${steps}`} className="h-1.5 grow overflow-hidden rounded-full bg-hair">
      <div ref={bar} className="h-full rounded-full bg-ink" style={{ width: `${(step / steps) * 100}%` }} />
    </div>
  );
}
