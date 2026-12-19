"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";
import { flushOutbox } from "@/lib/offline/outbox";

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function useOnline() {
  return useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
}

/** Offline banner + automatic sync of answers saved while offline. */
export function OfflineBanner() {
  const online = useOnline();
  useEffect(() => {
    if (online) void flushOutbox();
  }, [online]);
  if (online) return null;
  return (
    <div role="status" className="border-b border-warning/40 bg-warning-soft px-4 py-2 text-center text-sm">
      You&apos;re offline. You can keep reviewing in{" "}
      <Link href="/offline-review" className="font-semibold underline">
        offline review
      </Link>
      ; answers sync when you&apos;re back online.
    </div>
  );
}
