"use client";
import { useEffect, useState } from "react";
import { all } from "./store";

/** Offers the workout stored on this phone when nothing else can be opened. */
export function OfflineWorkout() {
  const [title, setTitle] = useState("");
  const [key, setKey] = useState("");
  useEffect(() => {
    void Promise.all([all("bundles"), all("sessions")]).then(([bundles, sessions]) => {
      const active = sessions.find(({ session }) => session.status === "active")?.session.plannedKey;
      const done = new Set(sessions.filter(({ session }) => session.status !== "active").map(({ session }) => session.plannedKey));
      const bundle = bundles.find((item) => item.key === active) ?? bundles.find((item) => !done.has(item.key));
      if (!bundle) return;
      setKey(bundle.key);
      setTitle(bundle.title);
    }).catch(() => {});
  }, []);
  // A plain link, because the router needs a connection.
  return key ? <a href={`/workout?key=${encodeURIComponent(key)}`} className="pill press mt-7">Open {title}</a> : <span className="block h-4" />;
}
