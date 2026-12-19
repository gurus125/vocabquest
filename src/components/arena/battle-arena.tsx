"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ProgressBar } from "@/components/ui/feedback";
import { QuizRunner } from "@/components/quiz/quiz-runner";
import { abandonBattleAction, battleStateAction, finishBattle } from "@/app/actions/practice";
import type { BattleState } from "@/server/battles";

const LEVEL = {
  beginner: { name: "Beginner", emoji: "🐣" },
  intermediate: { name: "Intermediate", emoji: "🦊" },
  expert: { name: "Expert", emoji: "🦉" },
  rival: { name: "Rival", emoji: "🪞" },
} as const;

type Phase = "lobby" | "countdown" | "playing" | "finishing";

export function BattleArena({ initial }: { initial: BattleState }) {
  const router = useRouter();
  const [state, setState] = useState<BattleState>(initial);
  const [phase, setPhase] = useState<Phase>(initial.elapsedMs > 0 ? "playing" : "lobby");
  const [count, setCount] = useState(3);
  const [error, setError] = useState<string | null>(null);
  const [lastAi, setLastAi] = useState<string | null>(null);
  const seenAi = useRef(initial.ai.events.length);
  const opp = LEVEL[state.level];

  const refresh = useCallback(async () => {
    const r = await battleStateAction({ battleId: state.battleId }).catch(() => null);
    if (r?.ok) {
      setState(r.data);
      if (r.data.ai.events.length > seenAi.current) {
        const e = r.data.ai.events[r.data.ai.events.length - 1];
        setLastAi(`${opp.name} answered question ${e.index + 1}${e.correct ? ` (+${e.points})` : " – missed"}`);
        seenAi.current = r.data.ai.events.length;
      }
    }
    return r?.ok ? r.data : null;
  }, [state.battleId, opp.name]);

  const end = useCallback(async () => {
    setPhase("finishing");
    for (let attempt = 0; attempt < 3; attempt++) {
      const r = await finishBattle({ battleId: state.battleId }).catch(() => null);
      if (r?.ok) {
        router.replace(`/arena/${state.battleId}/result`);
        return;
      }
      if (r && !r.ok && r.code === "battle_in_progress") {
        // Still time on the clock and questions left: go back to playing.
        setPhase("playing");
        return;
      }
      if (r && !r.ok) {
        setError(r.error);
        return;
      }
      await new Promise((res) => setTimeout(res, 800));
    }
    setError("Couldn't finish the battle. Check your connection and try again.");
  }, [state.battleId, router]);

  // Opponent updates: poll exactly when the next AI answer is due.
  useEffect(() => {
    if (phase !== "playing" || state.status !== "active") return;
    const wait = state.nextEventInMs === null ? 5000 : Math.min(15000, Math.max(250, state.nextEventInMs + 150));
    const t = setTimeout(() => void refresh(), wait);
    return () => clearTimeout(t);
  }, [phase, state, refresh]);

  // Overall clock: when the battle time is up, wrap up.
  useEffect(() => {
    if (phase !== "playing") return;
    const totalMs = state.questionCount * state.secondsPerQuestion * 1000;
    const left = totalMs - state.elapsedMs + 1500;
    const t = setTimeout(() => void end(), Math.max(1000, left));
    return () => clearTimeout(t);
    // Scheduled once per phase change; elapsedMs is the value at that moment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, state.questionCount, state.secondsPerQuestion, end]);

  useEffect(() => {
    if (phase !== "countdown") return;
    const t = setTimeout(() => (count <= 1 ? setPhase("playing") : setCount(count - 1)), 800);
    return () => clearTimeout(t);
  }, [phase, count]);


  if (error) {
    return (
      <Alert tone="danger" title="Battle problem" action={<Button size="sm" onClick={() => { setError(null); void end(); }}>Try again</Button>}>
        {error}
      </Alert>
    );
  }

  if (phase === "lobby") {
    return (
      <Card className="space-y-5 text-center">
        <div className="flex items-center justify-center gap-6 text-5xl" aria-hidden>
          <span>🙂</span>
          <span className="text-2xl font-bold text-muted">vs</span>
          <span>{opp.emoji}</span>
        </div>
        <div>
          <h2 className="text-2xl font-bold">You vs {opp.name}</h2>
          <p className="text-muted">
            {state.questionCount} questions · {state.secondsPerQuestion}s each · correct answers score 10 points plus a speed bonus.
          </p>
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          <Button size="lg" onClick={() => { setCount(3); setPhase("countdown"); }}>
            I&apos;m ready
          </Button>
          <Button
            variant="ghost"
            onClick={async () => {
              await abandonBattleAction({ battleId: state.battleId });
              router.push("/arena");
            }}
          >
            Back out
          </Button>
        </div>
      </Card>
    );
  }

  if (phase === "countdown") {
    return (
      <Card className="grid min-h-64 place-items-center">
        <p className="animate-pop text-7xl font-bold text-primary" key={count} aria-live="assertive">
          {count}
        </p>
      </Card>
    );
  }

  const lead = state.user.score - state.ai.score;
  return (
    <div className="space-y-4">
      <Card className="space-y-3" aria-label="Scoreboard">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-sm text-muted">You</p>
            <p className="text-2xl font-bold tabular-nums">{state.user.score}</p>
            <ProgressBar value={state.user.answered} max={state.questionCount} label={`You: ${state.user.answered} of ${state.questionCount} answered`} />
          </div>
          <div className="text-right">
            <p className="text-sm text-muted">
              <span aria-hidden>{opp.emoji}</span> {opp.name}
            </p>
            <p className="text-2xl font-bold tabular-nums">{state.ai.score}</p>
            <ProgressBar value={state.ai.answered} max={state.questionCount} label={`${opp.name}: ${state.ai.answered} of ${state.questionCount} answered`} tone="warning" />
          </div>
        </div>
        <p className="text-center text-sm font-medium" aria-live="polite">
          {lead > 0 ? `You lead by ${lead}` : lead < 0 ? `${opp.name} leads by ${-lead}` : "Level!"}
          {lastAi ? <span className="block text-xs font-normal text-muted">{lastAi}</span> : null}
        </p>
      </Card>
      {phase === "finishing" ? (
        <Card className="text-center">
          <p className="font-semibold">Adding up the scores…</p>
        </Card>
      ) : (
        <QuizRunner
          sessionId={state.sessionId}
          mode="battle"
          hideChrome
          autoAdvanceMs={1400}
          onAnswered={() => void refresh()}
          onFinished={() => void end()}
        />
      )}
    </div>
  );
}
