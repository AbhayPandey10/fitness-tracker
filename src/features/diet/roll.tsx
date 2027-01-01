"use client";
import { useState } from "react";

/** A short text that rolls to its next value: up when `order` rises, down when it falls. Nothing moves when it first appears. */
export function Roll({ order, children }: { order: number; children: React.ReactNode }) {
  const [now, setNow] = useState({ order, way: "" });
  if (now.order !== order) setNow({ order, way: order > now.order ? "roll-up" : "roll-down" });
  return <span key={order} className={`inline-block ${now.way}`}>{children}</span>;
}
