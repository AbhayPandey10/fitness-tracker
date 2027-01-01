"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Hold, useMoving } from "./collapse";
import { Icon } from "./icons";

/** A quick flick closes the sheet, however short it was. In pixels per millisecond. */
const FLICK = 0.5;

/**
 * Bottom sheet on phones, centred panel on wide screens. Native dialog, so focus and Escape are handled by the browser.
 * The dialog really closes at once, so the page behind can be used while the sheet is still sliding away.
 */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const id = useId();
  const leaving = useMoving(open, ref) && !open;
  // Every opening starts fresh, even one that interrupts the closing.
  const [turn, setTurn] = useState({ open, count: 0 });
  if (turn.open !== open) setTurn({ open, count: turn.count + (open ? 1 : 0) });
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      // The browser would choose the close button. A sheet that starts with typing marks its field.
      dialog.querySelector<HTMLElement>("[data-autofocus]")?.focus({ preventScroll: true });
      // Reading the size makes the browser note where the sheet starts from.
      dialog.getBoundingClientRect();
    }
    if (!open && dialog.open) dialog.close();
    for (const element of [dialog, scrim.current!]) element.toggleAttribute("data-shown", open);
  }, [open]);

  // Dragging the top of the sheet down closes it. Upwards, or once the sheet is scrolled, the finger scrolls as usual.
  useEffect(() => {
    const dialog = ref.current!, handle = head.current!, shade = scrim.current!;
    let from: { x: number; y: number } | null = null, moved = 0, speed = 0, at = 0, dragging = false;
    const start = (event: TouchEvent) => {
      const [touch] = event.touches;
      from = touch && event.touches.length === 1 && dialog.scrollTop <= 0 && innerWidth < 640 ? { x: touch.clientX, y: touch.clientY } : null;
    };
    const move = (event: TouchEvent) => {
      const [touch] = event.touches;
      if (!from || !touch) return;
      if (!dragging) {
        const down = touch.clientY - from.y, aside = Math.abs(touch.clientX - from.x);
        if (Math.hypot(down, aside) < 6) return;
        if (down < aside || !event.cancelable) { from = null; return; }
        dragging = true;
        moved = speed = 0;
        at = event.timeStamp;
        from.y = touch.clientY;
        dialog.dataset.dragged = shade.dataset.dragged = "";
      }
      event.preventDefault();
      const next = Math.max(0, touch.clientY - from.y);
      speed = (next - moved) / Math.max(1, event.timeStamp - at);
      at = event.timeStamp;
      moved = next;
      dialog.style.transform = `translateY(${next}px)`;
      shade.style.opacity = String(1 - next / dialog.offsetHeight);
    };
    const end = (event: TouchEvent) => {
      from = null;
      if (!dragging) return;
      dragging = false;
      const flicked = event.timeStamp - at < 80 && speed > FLICK;
      if (event.type === "touchend" && (flicked || moved > dialog.offsetHeight * 0.35)) close.current();
      // By the next frame the sheet knows whether it is closing, and goes on from under the finger, or back up.
      requestAnimationFrame(() => {
        for (const element of [dialog, shade]) { delete element.dataset.dragged; element.style.transform = element.style.opacity = ""; }
      });
    };
    handle.addEventListener("touchstart", start, { passive: true });
    handle.addEventListener("touchmove", move, { passive: false });
    handle.addEventListener("touchend", end);
    handle.addEventListener("touchcancel", end);
    return () => {
      handle.removeEventListener("touchstart", start);
      handle.removeEventListener("touchmove", move);
      handle.removeEventListener("touchend", end);
      handle.removeEventListener("touchcancel", end);
    };
  }, []);

  return (
    <>
      <div ref={scrim} aria-hidden="true" className="sheet-scrim" />
      <dialog
        ref={ref}
        aria-labelledby={id}
        inert={!open}
        aria-hidden={!open || undefined}
        data-leaving={leaving || undefined}
        // Our own closing reports here too. Only what the browser closed is news: Escape, or the back gesture.
        onClose={() => { if (open) onClose(); }}
        onClick={(event) => event.target === ref.current && onClose()}
        className="sheet m-0 mx-auto mt-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-[2.25rem] bg-card text-ink shadow-card backdrop:bg-transparent sm:my-auto sm:rounded-card"
      >
        <div className="p-[min(1.5rem,7.5vw)] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {/* With very large text the close button moves above the title. The padding makes the whole top edge easy to grab. */}
          <div ref={head} className="-mx-[min(1.5rem,7.5vw)] -mt-[min(1.5rem,7.5vw)] mb-4 flex flex-wrap-reverse items-start gap-x-4 px-[min(1.5rem,7.5vw)] pt-[min(1.5rem,7.5vw)]">
            <h2 id={id} className="grow basis-32 pt-1.5 text-[1.625rem] leading-tight"><Hold on={leaving}>{title}</Hold></h2>
            <button type="button" onClick={onClose} aria-label="Close" className="press ml-auto grid size-11 shrink-0 place-items-center rounded-full bg-well"><Icon name="close" className="size-5" /></button>
          </div>
          {(open || leaving) && <Hold key={turn.count} on={leaving}>{children}</Hold>}
        </div>
      </dialog>
    </>
  );
}
