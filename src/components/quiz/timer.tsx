"use client";

import { useEffect, useRef, useState } from "react";
import { clsx } from "clsx";

/** Countdown from the server's serve time, so a refresh never resets it. */
export function Timer({ servedAt, limitMs, paused, onExpire }: { servedAt: string; limitMs: number; paused?: boolean; onExpire: () => void }) {
  const start = new Date(servedAt).getTime();
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  useEffect(() => {
    fired.current = false;
  }, [servedAt]);
  useEffect(() => {
    if (paused) return;
    const id = setInterval(() => setNow(Date.now()), 200);
    return () => clearInterval(id);
  }, [paused]);
  const remaining = Math.max(0, limitMs - (now - start));
  useEffect(() => {
    if (remaining <= 0 && !fired.current && !paused) {
      fired.current = true;
      onExpire();
    }
  }, [remaining, paused, onExpire]);
  const secs = Math.ceil(remaining / 1000);
  const pct = (remaining / limitMs) * 100;
  const low = secs <= 5;
  return (
    <div className="flex items-center gap-3">
      <div className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2" aria-hidden="true">
        <div className={clsx("h-full rounded-full", low ? "bg-danger" : "bg-primary")} style={{ width: `${pct}%` }} />
      </div>
      <span className={clsx("w-14 text-right text-sm font-semibold tabular-nums", low && "text-danger")} role="timer" aria-live={secs === 10 || secs === 5 ? "polite" : "off"}>
        {secs}s
      </span>
    </div>
  );
}
