"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ProgressBar } from "@/components/ui/feedback";
import { QuestionView } from "@/components/quiz/question-view";
import { useOnline } from "@/components/shell/offline-banner";
import { addToOutbox, clearPack, flushOutbox, getOutbox, getPack, OUTBOX_EVENT, savePack, type OfflinePack } from "@/lib/offline/outbox";
import { newIdempotencyKey } from "@/lib/client/use-action";
import type { SubmittedAnswer } from "@/lib/practice/types";

export function OfflineReview() {
  const online = useOnline();
  const [pack, setPack] = useState<OfflinePack | null>(null);
  const [answeredIds, setAnsweredIds] = useState<Set<string>>(new Set());
  const [pendingCount, setPendingCount] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startedAt, setStartedAt] = useState(() => Date.now());
  const [qKey, setQKey] = useState(0);

  const refresh = useCallback(() => {
    const p = getPack();
    setPack(p);
    const queued = getOutbox().filter((i) => i.sessionId === p?.sessionId);
    setPendingCount(queued.length);
    // Answered = still queued, or already synced (kept in the pack record).
    setAnsweredIds(new Set([...queued.map((i) => i.questionId), ...(p?.answered ?? [])]));
    setLoaded(true);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- localStorage, read once after hydration
    refresh();
    // Another component (e.g. the offline banner) may sync the outbox.
    window.addEventListener(OUTBOX_EVENT, refresh);
    return () => window.removeEventListener(OUTBOX_EVENT, refresh);
  }, [refresh]);

  const sync = useCallback(async () => {
    setBusy(true);
    setError(null);
    const r = await flushOutbox();
    setBusy(false);
    if (r.remaining && navigator.onLine) setError("Some answers couldn't be synced yet. We'll keep trying.");
    refresh();
  }, [refresh]);

  // Answers already in the outbox count as done for this pack.
  const remaining = pack?.questions.filter((q) => !answeredIds.has(q.id)) ?? [];
  const current = remaining[0] ?? null;
  const allDone = !!pack && remaining.length === 0;
  // Every answer given and none left in the outbox: the pack has synced
  // (whichever component sent it), and the server has completed the session.
  const syncedSession = allDone && pendingCount === 0 ? pack!.sessionId : null;

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sync with the server when connectivity returns
    if (online && allDone && getOutbox().length > 0) void sync();
  }, [online, allDone, sync]);

  const download = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/offline/pack", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "Couldn't download a pack.");
      savePack({ sessionId: body.sessionId, createdAt: body.createdAt, questions: body.questions });
      setStartedAt(Date.now());
      refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't download a pack.");
    } finally {
      setBusy(false);
    }
  };

  const answer = (a: SubmittedAnswer) => {
    if (!pack || !current) return;
    // Remember the question as answered even after its outbox item syncs.
    const updated = { ...pack, answered: [...(pack.answered ?? []), current.id] };
    savePack(updated);
    setPack(updated);
    addToOutbox({
      sessionId: pack.sessionId,
      questionId: current.id,
      answer: a,
      idempotencyKey: newIdempotencyKey(),
      clientResponseMs: Date.now() - startedAt,
      savedAt: new Date().toISOString(),
    });
    setAnsweredIds((s) => new Set(s).add(current.id));
    setStartedAt(Date.now());
    setQKey((k) => k + 1);
    if (navigator.onLine) void flushOutbox();
  };

  if (!loaded) return null;

  if (syncedSession) {
    return (
      <Card className="space-y-3 text-center">
        <p className="text-4xl" aria-hidden>✅</p>
        <h2 className="text-xl font-semibold">Offline review synced</h2>
        <p className="text-muted">Your answers were checked and your schedule updated.</p>
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonLink href={`/practice/${syncedSession}/results`} onClick={() => clearPack()}>
            See results
          </ButtonLink>
          <Button variant="secondary" onClick={download} loading={busy} disabled={!online}>
            Download another pack
          </Button>
        </div>
      </Card>
    );
  }

  if (!pack) {
    return (
      <Card className="space-y-3">
        <h2 className="text-lg font-semibold">Practise without a connection</h2>
        <p className="text-sm text-muted">
          Download up to 20 review questions now and answer them later – on a flight or the underground. Answers are checked when you&apos;re back online, so you&apos;ll see results after syncing.
        </p>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {!online ? <Alert tone="warning">You&apos;re offline. Connect once to download a pack.</Alert> : null}
        <Button onClick={download} loading={busy} disabled={!online}>
          Download review pack
        </Button>
      </Card>
    );
  }

  const total = pack.questions.length;
  const done = total - remaining.length;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3 text-sm text-muted">
        <span>
          {done} of {total} answered
        </span>
        <span>{online ? "Online" : "Offline – answers saved on this device"}</span>
      </div>
      <ProgressBar value={done} max={total} label="Offline review progress" />
      {error ? <Alert tone="warning">{error}</Alert> : null}
      {current ? (
        <Card>
          <QuestionView key={qKey} question={current} disabled={false} result={null} onAnswer={answer} />
          <p className="mt-4 text-xs text-muted">Answers are checked when you sync.</p>
        </Card>
      ) : (
        <Card className="space-y-3 text-center">
          <h2 className="text-xl font-semibold">All answered</h2>
          <p className="text-muted">{online ? "Syncing your answers…" : "Connect to the internet to sync and see your results."}</p>
          <Button onClick={sync} loading={busy} disabled={!online}>
            Sync now
          </Button>
        </Card>
      )}
      <p className="text-center text-sm">
        <button
          type="button"
          className="min-h-11 text-muted underline-offset-4 hover:underline"
          onClick={() => {
            if (done > 0 && !confirm("Discard this pack? Answers you've already given are kept and will still sync.")) return;
            clearPack();
            refresh();
          }}
        >
          Discard pack
        </button>
        {" · "}
        <Link href="/practice" className="min-h-11 text-muted underline-offset-4 hover:underline">
          Back to Practice
        </Link>
      </p>
    </div>
  );
}
