"use client";

import { useEffect } from "react";

/** Once the page has settled, downloads the on-demand parts and saves everything for offline use. */
export function OfflineSupport({ loaders }: { loaders: (() => Promise<unknown>)[] }) {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    const timer = setTimeout(async () => {
      try {
        await navigator.serviceWorker.register("/sw.js");
        const { active } = await navigator.serviceWorker.ready;
        await Promise.all(loaders.map((load) => load()));
        const urls = performance.getEntriesByType("resource").map((e) => e.name);
        const channel = new MessageChannel();
        channel.port1.onmessage = () => {
          document.documentElement.dataset.offline = "ready";
        };
        active?.postMessage({ type: "warm", urls }, [channel.port2]);
      } catch {
        // Offline support is an extra. The app works the same without it.
      }
    }, 2500);
    return () => clearTimeout(timer);
  }, [loaders]);
  return null;
}
