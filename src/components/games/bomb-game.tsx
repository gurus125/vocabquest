"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { useToast } from "@/components/toast";
import { getNextQuestion, submitAnswerAction } from "@/app/actions/practice";
import { finishBombAction } from "@/app/actions/games";
import { newIdempotencyKey } from "@/lib/client/use-action";
import type { AnswerResult, PublicQuestion } from "@/lib/practice/session-types";
import { bombInstruction } from "@/lib/games/instructions";

const WIRES = [
  { name: "red", bar: "bg-[#ef4b5b]" },
  { name: "blue", bar: "bg-[#3b82f6]" },
  { name: "yellow", bar: "bg-[#f6b324]" },
  { name: "green", bar: "bg-[#22b35e]" },
];

function useCountdown(servedAt: string | null, limitMs: number | null, running: boolean, onExpire: () => void) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef<string | null>(null);
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => setNow(Date.now()), 100);
    return () => clearInterval(id);
  }, [running]);
  const remaining = servedAt && limitMs ? Math.max(0, limitMs - (now - Date.parse(servedAt))) : 0;
  useEffect(() => {
    if (running && servedAt && remaining <= 0 && fired.current !== servedAt) {
      fired.current = servedAt;
      onExpire();
    }
  }, [running, servedAt, remaining, onExpire]);
  return remaining;
}

type Phase = "loading" | "armed" | "feedback" | "exploded" | "finishing" | "error";

export function BombGame({ sessionId, level, totalBombs, shields }: { sessionId: string; level: number; totalBombs: number; shields: number }) {
  const router = useRouter();
  const toast = useToast();
  const [phase, setPhase] = useState<Phase>("loading");
  const [question, setQuestion] = useState<PublicQuestion | null>(null);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [cut, setCut] = useState<string | null>(null);
  const [answered, setAnswered] = useState(0);
  const [mistakes, setMistakes] = useState(0);
  const [lights, setLights] = useState<("ok" | "bad")[]>([]);
  const [error, setError] = useState<string | null>(null);
  const keyRef = useRef("");
  const busy = useRef(false);
  const live = useRef<HTMLParagraphElement>(null);

  const say = (text: string) => {
    if (live.current) live.current.textContent = text;
  };

  const finish = useCallback(async () => {
    setPhase("finishing");
    const r = await finishBombAction({ sessionId }).catch(() => null);
    if (r && !r.ok) toast(r.error, "danger");
    router.replace(`/games/${sessionId}/result`);
  }, [sessionId, router, toast]);

  const load = useCallback(async () => {
    setPhase("loading");
    const r = await getNextQuestion({ sessionId }).catch(() => null);
    if (!r || !r.ok) {
      setError(r && !r.ok ? r.error : "Couldn't load the next bomb. Check your connection.");
      setPhase("error");
      return;
    }
    const { session, question: q, progress } = r.data;
    setAnswered(progress.answered);
    setMistakes(progress.answered - progress.correct);
    setLights((prev) => (prev.length === progress.answered ? prev : [...Array(progress.correct).fill("ok"), ...Array(progress.answered - progress.correct).fill("bad")]));
    if (session.status === "completed") {
      router.replace(`/games/${sessionId}/result`);
      return;
    }
    if (session.status === "abandoned") {
      setError("This game expired. Start a new one from Games.");
      setPhase("error");
      return;
    }
    if (!q) {
      if (session.game?.exploded) setPhase("exploded");
      void finish();
      return;
    }
    keyRef.current = newIdempotencyKey();
    setResult(null);
    setCut(null);
    setQuestion(q);
    setPhase("armed");
    say(`Bomb ${progress.answered + 1}. ${bombInstruction(q).label} ${bombInstruction(q).subject ?? ""}`);
  }, [sessionId, router, finish]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load the first bomb on mount
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const answer = useCallback(
    async (optionId: string | null) => {
      if (!question || busy.current || phase !== "armed") return;
      busy.current = true;
      setCut(optionId);
      let r: Awaited<ReturnType<typeof submitAnswerAction>> | null = null;
      for (let attempt = 0; attempt < 3 && !r; attempt++) {
        r = await submitAnswerAction({ sessionId, questionId: question.id, answer: { kind: "option", optionId }, idempotencyKey: keyRef.current }).catch(() => null);
        if (!r) await new Promise((res) => setTimeout(res, 500 * (attempt + 1)));
      }
      busy.current = false;
      if (!r || !r.ok) {
        toast(r && !r.ok ? r.error : "Couldn't send your cut. Check your connection.", "danger");
        if (r && !r.ok && r.code === "game_over") void finish();
        setCut(null);
        return;
      }
      const res = r.data.result;
      const wrong = r.data.progress.answered - r.data.progress.correct;
      setResult(res);
      setAnswered(r.data.progress.answered);
      setMistakes(wrong);
      setLights((l) => [...l, res.isCorrect ? "ok" : "bad"]);
      const exploded = wrong > shields;
      if (exploded) {
        setPhase("exploded");
        say(`Boom! ${res.timedOut ? "Time ran out." : "Wrong wire."} The answer was ${res.correctAnswer}.`);
        setTimeout(() => void finish(), 2200);
        return;
      }
      setPhase("feedback");
      say(res.isCorrect ? "Defused!" : `${res.timedOut ? "Time's up" : "Wrong wire"} – a shield saved you. The answer was ${res.correctAnswer}.`);
      setTimeout(() => void load(), res.isCorrect ? 1100 : 2200);
    },
    [question, phase, sessionId, shields, toast, finish, load],
  );

  const remaining = useCountdown(question?.servedAt ?? null, question?.timeLimitMs ?? null, phase === "armed", () => void answer(null));
  const secs = Math.ceil(remaining / 1000);
  const shieldsLeft = Math.max(0, shields - mistakes);
  const instruction = question ? bombInstruction(question) : null;

  if (phase === "error") {
    return (
      <Alert tone="danger" title="Something stopped the game" action={<Button variant="secondary" onClick={() => void load()}>Try again</Button>}>
        {error}
      </Alert>
    );
  }

  return (
    <div className="mx-auto w-full max-w-sm">
      <div
        className={clsx(
          "relative overflow-hidden rounded-[2.2rem] border-[10px] border-[#151515] bg-[#262626] p-4 shadow-card",
          "bg-[repeating-linear-gradient(135deg,#262626_0,#262626_18px,#2c2c2c_18px,#2c2c2c_36px)]",
          phase === "exploded" && "vq-shake",
        )}
      >
        {phase === "exploded" ? <div className="vq-flash pointer-events-none absolute inset-0 z-10" aria-hidden="true" /> : null}
        <div className="flex items-center justify-between text-sm font-bold text-white">
          <span className="rounded-full bg-white/10 px-3 py-1.5">💣 Bomb {Math.min(totalBombs, answered + (phase === "armed" ? 1 : 0)) || 1} / {totalBombs}</span>
          <span className={clsx("rounded-full bg-white/10 px-3 py-1.5", phase === "feedback" && result && !result.isCorrect && "vq-shake")}>
            🛡️ {shieldsLeft} left
          </span>
        </div>

        <div className="mt-4 rounded-2xl border border-white/10 bg-gradient-to-b from-[#5a5d64] to-[#3c3e44] p-3 shadow-inner">
          <div className="rounded-xl bg-[#0b120c] py-3 text-center" role="timer" aria-label={`${secs} seconds left`}>
            <span
              className={clsx(
                "font-mono text-5xl font-bold tracking-[0.2em] text-[#ff3b3b] [text-shadow:0_0_14px_rgb(255_59_59/0.7)] tabular-nums",
                phase === "armed" && secs <= 5 && "vq-blink",
              )}
            >
              {phase === "exploded" ? "BOOM" : `00:${String(phase === "loading" || phase === "finishing" ? 0 : secs).padStart(2, "0")}`}
            </span>
          </div>
          <div className="mt-3 flex justify-center gap-1.5" role="img" aria-label={`${lights.filter((l) => l === "ok").length} bombs defused, ${mistakes} mistakes`}>
            {Array.from({ length: totalBombs }, (_, i) => (
              <span
                key={i}
                className={clsx(
                  "size-2.5 rounded-full",
                  lights[i] === "ok" ? "bg-[#22c55e] shadow-[0_0_6px_#22c55e]" : lights[i] === "bad" ? "bg-[#ef4444] shadow-[0_0_6px_#ef4444]" : "bg-black/50",
                )}
              />
            ))}
          </div>
          <div className="mt-3 space-y-2.5" role="group" aria-label="Wires">
            {(question?.options ?? []).map((o, i) => {
              const wire = WIRES[i % WIRES.length];
              const isCut = cut === o.id;
              const reveal = result && phase !== "armed";
              const right = reveal && result.correctOptionId === o.id;
              const wrongCut = reveal && isCut && !result.isCorrect;
              return (
                <button
                  key={o.id}
                  type="button"
                  disabled={phase !== "armed"}
                  onClick={() => void answer(o.id)}
                  aria-label={`Cut the ${wire.name} wire: ${o.text}`}
                  className="group relative flex min-h-12 w-full items-center gap-2 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#93b4ff] disabled:cursor-default"
                >
                  <span className="h-6 w-4 shrink-0 rounded-sm bg-[#c9ccd3]" aria-hidden="true" />
                  <span className="relative flex h-2.5 flex-1 items-center" aria-hidden="true">
                    {isCut ? (
                      <>
                        <span className={clsx("h-full w-[16%] origin-left rotate-[8deg] rounded-l-full", wire.bar)} />
                        <span className="w-[10%] text-center text-xs leading-none text-[#fcd34d]">✂</span>
                        <span className={clsx("h-full flex-1 origin-right -rotate-[3deg] rounded-r-full opacity-80", wire.bar)} />
                      </>
                    ) : (
                      <span className={clsx("h-full w-full rounded-full transition-transform group-enabled:group-hover:scale-y-150", wire.bar)} />
                    )}
                  </span>
                  <span
                    className={clsx(
                      "absolute left-1/2 -translate-x-1/2 rounded-md px-3 py-1 text-sm font-bold shadow",
                      right ? "bg-[#dcfce7] text-[#14532d] ring-2 ring-[#22c55e]" : wrongCut ? "bg-[#fee2e2] text-[#7f1d1d] ring-2 ring-[#ef4444]" : "bg-white text-[#111]",
                    )}
                  >
                    {o.text}
                  </span>
                  <span className="h-6 w-4 shrink-0 rounded-sm bg-[#c9ccd3]" aria-hidden="true" />
                </button>
              );
            })}
            {phase === "loading" ? <div className="h-[13rem] animate-pulse rounded-lg bg-black/20" aria-hidden="true" /> : null}
          </div>
        </div>

        <div className="mt-4 rounded-2xl bg-white px-4 py-3 text-center text-[#111] shadow">
          {phase === "exploded" ? (
            <p className="font-bold">💥 Boom! {result?.correctAnswer ? <>The safe wire was “{String(result.correctAnswer)}”.</> : null}</p>
          ) : phase === "feedback" && result ? (
            <p className="font-bold">{result.isCorrect ? "✅ Defused!" : `🛡️ ${result.timedOut ? "Time's up" : "Wrong wire"} – a shield saved you. It was “${String(result.correctAnswer)}”.`}</p>
          ) : instruction ? (
            <>
              <p className="text-xs font-bold uppercase tracking-wider text-[#c2410c]">⚠ {instruction.label}</p>
              {instruction.subject ? <p className="mt-1 font-bold">{instruction.subject}</p> : null}
            </>
          ) : (
            <p className="font-medium">{phase === "finishing" ? "Checking the damage…" : "Arming the next bomb…"}</p>
          )}
        </div>
        <p className="mt-3 text-center text-xs font-medium text-white/70">Level {level}</p>
      </div>
      <p ref={live} className="sr-only" aria-live="assertive" />
      <div className="mt-4 flex justify-center">
        <Button variant="ghost" size="sm" disabled={phase === "finishing"} onClick={() => void finish()}>
          Stop and see results
        </Button>
      </div>
    </div>
  );
}
