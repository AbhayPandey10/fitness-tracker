"use client";
import { usePathname } from "next/navigation";
import { useLayoutEffect, useRef } from "react";
import { PAGE_MS, still } from "./collapse";

/**
 * The page being left fades away over the new one, which is already in place and can be used. Its words go first, so two texts are hardly ever seen through each other.
 * The browser's own view transitions were tried first. They crash Playwright's WebKit here, and hold back the next navigation until they end.
 * So the old page leaves a copy behind: what was in view, without scripts, ids or anything that can be tapped or read aloud.
 * A closed shadow root keeps its names and controls away from the real page.
 */

/** The app's styles for the copies. Made once, when the phone has nothing else to do. */
let styles: CSSStyleSheet | undefined;
const readStyles = () => {
  if (styles) return;
  try {
    const text = [...document.styleSheets].flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)).join("\n");
    const made = new CSSStyleSheet();
    // A copy stands still: nothing in it starts its animation again.
    made.replaceSync(`${text}\n* { transition: none !important; } .arrive, .strip, .bar-grow, .animate-pulse { animation: none !important; }`);
    styles = made;
  } catch { /* Without them pages change at once. */ }
};

/** Phones have their own movement for going back, and a second one on top would look broken. */
let travelled = false;
let listening = false;
const listen = () => {
  if (listening) return;
  listening = true;
  addEventListener("popstate", () => { travelled = true; });
  for (const name of ["pointerdown", "keydown"]) addEventListener(name, () => { travelled = false; }, { capture: true, passive: true });
};

/** How deep a page lies. Going deeper moves the old page a little to the left, coming back to the right. */
const DEEPER: [RegExp, number][] = [[/^\/(exercises|settings)$|^\/(plan|log|diet)\/./, 1], [/^\/exercises\/[^/]+$|^\/onboarding$/, 2], [/^\/exercises\/[^/]+\/.|^\/onboarding\/./, 3]];
const depth = (path: string) => DEEPER.find(([pattern]) => pattern.test(path))?.[1] ?? 0;

let copied: Element | null = null;

/** Empties everything that is out of view, so a long list costs no more than a short one. */
function trim(from: Element, to: Element, level: number) {
  for (let index = 0; index < from.children.length; index++) {
    const real = from.children[index] as HTMLElement, copy = to.children[index] as HTMLElement | undefined;
    if (!copy?.style) continue;
    const box = real.getBoundingClientRect();
    if (box.height && (box.bottom < 0 || box.top > innerHeight)) {
      copy.replaceChildren();
      Object.assign(copy.style, { height: `${box.height}px`, minHeight: "0", visibility: "hidden", padding: "0" });
    } else if (level) trim(real, copy, level - 1);
  }
}

function leave(page: HTMLElement, path: string) {
  // The outermost page that leaves takes the ones inside it along.
  if (!styles || copied?.contains(page) || travelled || document.hidden || still()) return;
  copied = page;
  const box = page.getBoundingClientRect();
  const copy = page.cloneNode(true) as HTMLElement;
  trim(page, copy, 5);
  for (const gone of copy.querySelectorAll("video, script, dialog, canvas")) gone.remove();
  const host = document.createElement("div");
  host.inert = true;
  host.ariaHidden = "true";
  host.className = "page-copy";
  const root = host.attachShadow({ mode: "closed" });
  root.adoptedStyleSheets = [styles];
  Object.assign(copy.style, { position: "absolute", top: `${box.top}px`, left: `${box.left}px`, width: `${box.width}px` });
  root.append(copy);
  document.body.append(host);
  queueMicrotask(() => {
    copied = null;
    // Development mounts everything twice, without any page leaving.
    if (page.isConnected) return host.remove();
    requestAnimationFrame(() => {
      const way = Math.sign(depth(location.pathname) - depth(path));
      copy.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: `translateX(${way * -0.75}rem)` }], { duration: PAGE_MS * 0.6, easing: "ease-out", fill: "forwards" });
      const fade = host.animate([{ opacity: 1 }, { opacity: 0 }], { duration: PAGE_MS, easing: "ease-in-out", fill: "forwards" });
      fade.onfinish = fade.oncancel = () => host.remove();
    });
  });
}

/** Used by every `template.tsx`. A layout stays, so it would never leave. */
export function PageChange({ children }: { children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const path = usePathname();
  // A page that leaves is not drawn again, so this still holds its own address.
  const shown = useRef(path);
  useLayoutEffect(() => { shown.current = path; }, [path]);
  useLayoutEffect(() => {
    const page = ref.current!;
    listen();
    const idle = setTimeout(readStyles, 600);
    return () => { clearTimeout(idle); leave(page, shown.current); };
  }, []);
  return <div ref={ref}>{children}</div>;
}
