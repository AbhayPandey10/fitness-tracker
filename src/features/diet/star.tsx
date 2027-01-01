"use client";
import { Icon } from "@/components/icons";

/** The outline and the filled star lie on top of each other, so the filling can grow out of the middle. */
export function Star({ on, className = "size-6" }: { on: boolean; className?: string }) {
  return (
    <span className={`relative block ${className}`}>
      <Icon name="star" className="absolute inset-0 size-full" />
      <Icon name="starred" className={`absolute inset-0 size-full transition-[scale,opacity] duration-240 ease-settle ${on ? "" : "scale-30 opacity-0"}`} />
    </span>
  );
}
