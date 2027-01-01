"use client";
import { useLayoutEffect, useRef } from "react";
import { PAGE_MS, still } from "@/components/collapse";

/** The finished page fades in where this was. On a first visit the browser shows the page before any of this runs, so nothing moves. */
export default function Loading() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = ref.current!.parentElement!;
    return () => void requestAnimationFrame(() => {
      if (still() || !page.isConnected) return;
      // A live figure draws by itself, so it is left alone.
      for (const part of page.children) if (!part.matches("[data-figure]") && !part.querySelector("[data-figure]")) part.animate({ opacity: [0, 1] }, { duration: PAGE_MS, easing: "ease-out" });
    });
  }, []);
  return (
    <div ref={ref} role="status" aria-label="Loading" className="animate-pulse">
      <div className="mb-6 ml-1.5 mt-6 h-8 w-44 rounded-xl bg-hair" />
      <div className="h-96 rounded-card bg-hair" />
    </div>
  );
}
