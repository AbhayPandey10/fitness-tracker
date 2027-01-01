"use client";
import { useRef } from "react";
import { MOVE_MS, still } from "./collapse";

/** A native `<details>` whose content opens and closes by height. Until scripts run, the browser opens it by itself. */
export function Details({ summary, summaryClass = "", className = "", open = false, children }: { summary: React.ReactNode; summaryClass?: string; className?: string; open?: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const running = useRef<Animation>(undefined);

  const toggle = (event: React.MouseEvent) => {
    event.preventDefault();
    const details = box.current!, content = body.current!;
    const opening = !details.open || details.hasAttribute("data-closing");
    // A second tap turns it around from where it is.
    const from = details.open ? content.offsetHeight : 0;
    running.current?.cancel();
    details.open = true;
    details.toggleAttribute("data-closing", !opening);
    const end = () => {
      running.current = undefined;
      content.style.overflow = "";
      if (!opening) { details.open = false; details.removeAttribute("data-closing"); }
    };
    if (still()) return end();
    content.style.overflow = "hidden";
    const full = content.offsetHeight;
    const move = content.animate([{ height: `${from}px`, opacity: from / full }, { height: `${opening ? full : 0}px`, opacity: opening ? 1 : 0 }], { duration: MOVE_MS, easing: "cubic-bezier(0.3, 0.1, 0.1, 1)", fill: "forwards" });
    running.current = move;
    move.onfinish = () => { end(); move.cancel(); };
  };
  return (
    <details ref={box} className={`group ${className}`} open={open}>
      <summary onClick={toggle} className={`flex cursor-pointer list-none items-center [&::-webkit-details-marker]:hidden ${summaryClass}`}>{summary}</summary>
      <div ref={body}>{children}</div>
    </details>
  );
}
