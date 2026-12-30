"use client";
import { useEffect } from "react";

export function ServiceWorker() {
  useEffect(() => {
    // Needs HTTPS or localhost. Skipped in development, where cached files would hide changes.
    if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);
  return null;
}
