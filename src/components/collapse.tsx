"use client";
import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";

/** Keep these equal to `--quick`, `--move` and `--page-change` in globals.css. */
export const QUICK_MS = 180;
export const MOVE_MS = 280;
export const PAGE_MS = 200;

export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * True from the moment `open` changes until the element's own movement has ended, however slowly the phone draws it.
 * Changing back in between starts the wait again.
 */
export function useMoving(open: boolean, ref: React.RefObject<HTMLElement | null>) {
  const [was, setWas] = useState(open);
  const [moving, setMoving] = useState(false);
  if (was !== open) {
    setWas(open);
    setMoving(true);
  }
  useEffect(() => {
    if (!moving) return;
    let live = true;
    // After the other effects of this change, which may be what starts the movement.
    queueMicrotask(async () => {
      await Promise.allSettled((ref.current?.getAnimations() ?? []).map((movement) => movement.finished));
      if (live) setMoving(false);
    });
    return () => { live = false; };
  }, [moving, open, ref]);
  return moving;
}

/** Keeps showing its last children while `on`, so something on its way out does not go blank first. */
export const Hold = memo(function Hold({ children }: { on: boolean; children: React.ReactNode }) {
  return children;
}, (_, next) => next.on);

/**
 * Opens and closes its children by height. Closed children can't be seen, focused or read out.
 * - Starts as it is told, without moving. `appear` makes something added to the page later open itself.
 * - `{thing && <Thing />}` works as children: it stays until the closing ends, then everything is removed.
 * - Spacing belongs inside it, as padding. A margin on it, or a gap around it, would stay behind or jump.
 */
export function Collapse({ open, appear = false, className = "", children, ...rest }: { open: boolean; appear?: boolean; className?: string; children: React.ReactNode } & Pick<React.ComponentProps<"div">, "id" | "role" | "aria-live">) {
  const ref = useRef<HTMLDivElement>(null);
  const moving = useMoving(open, ref);
  const [there] = useState(open);
  // Nothing to show, and nothing that has to stay for screen readers.
  if (!open && !moving && !children && !rest.role && !rest["aria-live"]) return null;
  return (
    <div {...rest} ref={ref} className={`collapse-y ${className}`} data-open={open || undefined} data-moving={moving || undefined} data-appear={appear || !there || undefined} inert={!open}>
      <div><Hold on={!open && moving}>{children}</Hold></div>
    </div>
  );
}

/** A small thing that fades in and out where it stands, such as a button beside a title. */
export function Fade({ open, className = "", children }: { open: boolean; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const moving = useMoving(open, ref);
  const [there] = useState(open);
  if (!open && !moving) return null;
  return <div ref={ref} className={`fade ${className}`} data-open={open || undefined} data-appear={!there || undefined} inert={!open}><Hold on={!open}>{children}</Hold></div>;
}

/** What happened, or what went wrong. The outer part stays, so screen readers notice new words. It takes no room while empty. */
export function Message({ role = "status", className = "", children }: { role?: "status" | "alert"; className?: string; children: React.ReactNode }) {
  return <div role={role} className="empty:absolute"><Collapse open={!!children}>{children && <p className={className}>{children}</p>}</Collapse></div>;
}

/** Fades its content in again when `id` changes. What is there at first does not move, and nothing is built anew. */
export function Swap({ id, as: Tag = "span", className, children }: { id: string | number; as?: "span" | "div"; className?: string; children: React.ReactNode }) {
  const ref = useRef<HTMLElement>(null);
  const shown = useRef(id);
  useLayoutEffect(() => {
    if (shown.current === id) return;
    shown.current = id;
    if (!still()) ref.current?.animate([{ opacity: 0, transform: "translateY(0.375rem)" }, { opacity: 1, transform: "none" }], { duration: MOVE_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
  }, [id]);
  return <Tag ref={ref as React.Ref<HTMLDivElement & HTMLSpanElement>} className={Tag === "span" ? `inline-block max-w-full ${className ?? ""}` : className}>{children}</Tag>;
}
