import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";
import { still } from "@/components/collapse";

/**
 * Moves a list from how it looked to how it looks now.
 * `capture` measures the parts just before a change. `play` runs once the page shows the change: every part grows or shrinks
 * from the height it had, its old content fades out as a copy, and one part can be held still on the screen.
 * The page already has its final content and sizes underneath, so taps work at once and nothing is left over at the end.
 */
const LENGTH = 340;
const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
/** More than this is off the screen anyway, and copying it would cost a slow phone a frame. */
const MOST_NODES = 400;

type Part = { height: number; width: number; content: string; copy: HTMLElement | null; before: string | null };
type Captured = { parts: Map<string, Part> | null; held: { key: string; top: number } | null };

const partsOf = (root: HTMLElement) => [...root.querySelectorAll<HTMLElement>(":scope > [data-part]")];
/** A raised card keeps its shadow while it grows, so the card itself is animated and not the line around it. */
const boxOf = (part: HTMLElement) => part.querySelector<HTMLElement>(":scope > .card") ?? part;
const isSeen = (box: DOMRect) => box.bottom > 0 && box.top < innerHeight;

/** A picture of the old content: nothing in it can be focused, read aloud, tapped or found by name. */
function copyOf(part: HTMLElement) {
  if (part.querySelectorAll("*").length > MOST_NODES) return null;
  const copy = part.cloneNode(true) as HTMLElement;
  for (const ghost of copy.querySelectorAll("[data-ghost]")) ghost.remove();
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>("*")]) {
    for (const name of ["id", "name", "for", "role", "tabindex", "aria-live", "aria-label", "aria-expanded", "aria-pressed"]) el.removeAttribute(name);
    for (const name of Object.keys(el.dataset)) if (name !== "state" && name !== "length") delete el.dataset[name];
  }
  copy.inert = true;
  copy.setAttribute("aria-hidden", "true");
  copy.dataset.ghost = "";
  return copy;
}

function capture(root: HTMLElement | null, touched?: HTMLElement | null, into?: string): Captured | null {
  if (!root) return null;
  const line = touched?.closest<HTMLElement>("[data-part]");
  const held = line ? { key: into ?? line.dataset.part!, top: line.getBoundingClientRect().top } : null;
  if (still()) return { parts: null, held };
  const parts = new Map<string, Part>();
  let before: string | null = null;
  for (const part of partsOf(root)) {
    const box = part.getBoundingClientRect();
    parts.set(part.dataset.part!, { height: box.height, width: box.width, content: part.dataset.look ?? "", copy: isSeen(box) ? copyOf(part) : null, before });
    before = part.dataset.part!;
  }
  return { parts, held };
}

const running = new WeakMap<HTMLElement, () => void>();

/** Keeps an element where it was on the screen while the page around it changes size. A finger on the page takes over at once. */
function hold(el: HTMLElement, top: number, length: number) {
  const root = document.documentElement;
  const until = performance.now() + length;
  let live = true;
  const correct = () => {
    const off = el.getBoundingClientRect().top - top;
    if (Math.abs(off) >= 0.5) scrollBy({ top: off, behavior: "instant" });
  };
  const stop = () => {
    live = false;
    root.style.overflowAnchor = "";
    removeEventListener("touchmove", stop);
    removeEventListener("wheel", stop);
  };
  const step = () => {
    if (!live) return;
    if (!el.isConnected) return stop();
    correct();
    if (performance.now() > until) stop();
    else requestAnimationFrame(step);
  };
  // The browser has its own correction for this, and two of them would pull against each other.
  root.style.overflowAnchor = "none";
  addEventListener("touchmove", stop, { passive: true });
  addEventListener("wheel", stop, { passive: true });
  step();
  return () => { if (live) correct(); stop(); };
}

function play(root: HTMLElement | null, was: Captured | null) {
  if (!root || !was) return;
  running.get(root)?.();
  const rows = partsOf(root);
  const row = rows.find((part) => part.dataset.part === was.held?.key);
  if (!was.parts) {
    if (row) scrollBy({ top: row.getBoundingClientRect().top - was.held!.top, behavior: "instant" });
    return;
  }
  const moving: Animation[] = [];
  const ghosts: HTMLElement[] = [];
  const clipped: HTMLElement[] = [];
  const gap = Number.parseFloat(getComputedStyle(root).rowGap) || 0;
  const move = (el: HTMLElement, frames: Keyframe[], timing: KeyframeAnimationOptions = {}) => moving.push(el.animate(frames, { duration: LENGTH, easing: EASE, fill: "both", ...timing }));
  const now = new Map(rows.map((part) => [part.dataset.part!, part]));
  // Everything is measured first and changed afterwards, so the browser lays the page out once.
  const sizes = new Map([...now].map(([key, part]) => [key, { part: part.getBoundingClientRect().height, box: boxOf(part).getBoundingClientRect().height }]));

  for (const [key, part] of now) {
    const old = was.parts.get(key);
    const size = sizes.get(key)!;
    const same = old && old.content === (part.dataset.look ?? "");
    if (same && Math.abs(old.height - size.part) < 1) continue;
    const box = boxOf(part);
    const from = Math.max(0, (old?.height ?? 0) - (size.part - size.box));
    if (Math.abs(from - size.box) >= 1) {
      if (box === part) part.style.clipPath = "inset(0 -1.5rem)";
      else box.style.overflow = "clip";
      clipped.push(box);
      move(box, [{ height: `${from}px`, ...(!old && { marginBottom: `${-gap}px` }) }, { height: `${size.box}px`, ...(!old && { marginBottom: "0px" }) }]);
    }
    if (same) continue;
    for (const child of box.children) if (!(child as HTMLElement).dataset.ghost) move(child as HTMLElement, [{ opacity: 0 }, { opacity: 1 }], { duration: LENGTH - 70, delay: 70, easing: "ease-out" });
    if (!old?.copy) continue;
    const ghost = old.copy;
    Object.assign(ghost.style, { position: "absolute", top: "0", left: "0", width: `${old.width}px`, margin: "0", pointerEvents: "none", zIndex: "1" });
    part.append(ghost);
    ghosts.push(ghost);
    move(ghost, [{ opacity: 1 }, { opacity: 0 }], { duration: 130, easing: "ease-out" });
  }
  // What is gone closes up where it was.
  for (const [key, old] of was.parts) {
    if (now.has(key) || !old.copy) continue;
    const ghost = old.copy;
    const before = old.before === null ? null : (now.get(old.before) ?? null);
    if (before) before.after(ghost);
    else root.prepend(ghost);
    ghosts.push(ghost);
    Object.assign(ghost.style, { clipPath: "inset(0 -1.5rem)", pointerEvents: "none" });
    move(ghost, [{ height: `${old.height}px`, marginBottom: "0px", opacity: 1 }, { opacity: 0, offset: 0.6 }, { height: "0px", marginBottom: `${-gap}px`, opacity: 0 }]);
  }

  const release = row ? hold(row, was.held!.top, LENGTH + 60) : null;
  const end = () => {
    running.delete(root);
    for (const animation of moving) animation.cancel();
    for (const ghost of ghosts) ghost.remove();
    for (const el of clipped) { el.style.clipPath = ""; el.style.overflow = ""; }
    release?.();
  };
  running.set(root, end);
  void Promise.allSettled(moving.map((animation) => animation.finished)).then(() => { if (running.get(root) === end) end(); });
}

/**
 * Returns a function to call just before a change. The change is animated in the first commit where `when` holds, so it can wait for new data.
 * The page around it needs `overflow-anchor: none`: WebKit would otherwise scroll to keep some other line still.
 * The touched part is held still. If another part takes its place, `into` names that one.
 * The parts are direct children with `data-part`, a name that stays the same, and `data-look`, which changes with the content. They need `position: relative`.
 */
export function useMorph<Data = null>(root: RefObject<HTMLElement | null>, now: Data) {
  const waiting = useRef<{ was: Captured; when: (now: Data) => boolean } | null>(null);
  const scrolled = useRef(0);
  useEffect(() => {
    const see = () => { scrolled.current = scrollY; };
    see();
    addEventListener("scroll", see, { passive: true });
    return () => removeEventListener("scroll", see);
  }, []);
  useLayoutEffect(() => {
    if (!waiting.current?.when(now)) return;
    // While the old rows are out and the new ones not yet in, the page is short, and WebKit cuts the scroll to fit at once.
    if (scrollY < scrolled.current) scrollTo({ top: scrolled.current, behavior: "instant" });
    const { was } = waiting.current;
    waiting.current = null;
    play(root.current, was);
  });
  return (touched?: HTMLElement | null, when: (now: Data) => boolean = () => true, into?: string) => {
    const was = capture(root.current, touched, into);
    waiting.current = was && { was, when };
  };
}
