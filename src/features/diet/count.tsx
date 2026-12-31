"use client";
import { useEffect, useRef, useState } from "react";
import { whole } from "./format";

/** A number that moves to its new value instead of jumping. Screen readers only get the final one. */
export function Count({ value }: { value: number }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  useEffect(() => {
    const start = from.current;
    if (start === value) return;
    const length = matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 600;
    const began = performance.now();
    let frame = requestAnimationFrame(function move(now) {
      const part = length ? Math.min(1, Math.max(0, now - began) / length) : 1;
      from.current = start + (value - start) * (1 - (1 - part) ** 3);
      setShown(from.current);
      if (part < 1) frame = requestAnimationFrame(move);
    });
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <><span aria-hidden="true" className="tabular-nums">{whole(shown)}</span><span className="sr-only">{whole(value)}</span></>;
}
