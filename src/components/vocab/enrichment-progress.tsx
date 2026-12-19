"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { getWordStatuses } from "@/app/actions/vocabulary";
import { ProgressBar } from "@/components/ui/feedback";
import { EnrichmentBadge } from "./badges";
import { Icon } from "@/components/ui/icons";

type Row = { id: string; text: string; status: string; note: string | null };

/** Live progress while word profiles are prepared in the background. */
export function EnrichmentProgress({ wordIds, onDone, compact = false }: { wordIds: string[]; onDone?: (rows: Row[]) => void; compact?: boolean }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [stalled, setStalled] = useState(false);
  const doneRef = useRef(false);
  useEffect(() => {
    if (!wordIds.length) return;
    let stop = false;
    const started = Date.now();
    const tick = async () => {
      if (stop) return;
      const r = await getWordStatuses({ ids: wordIds.slice(0, 500) }).catch(() => null);
      if (r?.ok) {
        setRows(r.data);
        const busy = r.data.some((w) => w.status === "queued" || w.status === "processing");
        const deferred = r.data.every((w) => w.status !== "processing") && r.data.some((w) => w.status === "queued" && w.note);
        if ((!busy || deferred) && !doneRef.current) {
          doneRef.current = true;
          onDone?.(r.data);
          return;
        }
      }
      if (Date.now() - started > 180_000) {
        setStalled(true);
        return;
      }
      setTimeout(tick, 1500);
    };
    void tick();
    return () => {
      stop = true;
    };
  }, [wordIds, onDone]);

  const done = rows.filter((r) => r.status !== "queued" && r.status !== "processing").length;
  const deferredNote = rows.find((r) => r.status === "queued" && r.note)?.note;
  return (
    <div className="space-y-3">
      <div aria-live="polite">
        <p className="text-sm font-medium">
          {rows.length === 0 ? "Preparing word profiles…" : done === rows.length ? "All word profiles are ready." : `Preparing word profiles… ${done} of ${rows.length} done`}
        </p>
        {deferredNote === "ai_not_configured" ? (
          <p className="text-sm text-warning">AI isn&apos;t configured on this server, so profiles will be built once it is. Words with your own meanings can be practised now.</p>
        ) : null}
        {deferredNote === "quota_reached" ? <p className="text-sm text-warning">You&apos;ve reached today&apos;s limit for new word profiles. The rest will be prepared tomorrow.</p> : null}
        {stalled ? <p className="text-sm text-muted">This is taking a while – we&apos;ll keep working in the background.</p> : null}
      </div>
      <ProgressBar value={done} max={Math.max(1, rows.length || wordIds.length)} label="Word profiles prepared" />
      {!compact ? (
        <ul className="divide-y divide-border rounded-xl border border-border bg-surface">
          {rows.map((r) => (
            <li key={r.id} className="flex min-h-11 items-center justify-between gap-3 px-3 py-2 text-sm">
              <Link href={`/vocabulary/word/${r.id}`} className="font-medium text-primary hover:underline">
                {r.text}
              </Link>
              <span className="flex items-center gap-2">
                {r.status === "ready" ? (
                  <span className="inline-flex items-center gap-1 text-success">
                    <Icon name="check" className="size-4" /> Ready
                  </span>
                ) : (
                  <EnrichmentBadge status={r.status} />
                )}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
