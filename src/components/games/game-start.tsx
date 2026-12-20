"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { useActionRunner } from "@/lib/client/use-action";
import { availableTtsLanguages } from "@/lib/client/tts";
import { startBombAction, startRainAction } from "@/app/actions/games";

export function StartBomb({ unlockedLevel, secondsFor }: { unlockedLevel: number; secondsFor: Record<number, number> }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [level, setLevel] = useState(unlockedLevel);
  const [error, setError] = useState<string | null>(null);
  const [tts, setTts] = useState<string[]>([]);
  useEffect(() => {
    void availableTtsLanguages().then(setTts).catch(() => undefined);
  }, []);
  const levels = Array.from({ length: unlockedLevel }, (_, i) => i + 1);
  return (
    <div className="space-y-3">
      {levels.length > 1 ? (
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium">Level</legend>
          <div className="flex flex-wrap gap-2">
            {levels.map((l) => (
              <button
                key={l}
                type="button"
                aria-pressed={l === level}
                onClick={() => setLevel(l)}
                className={clsx("min-h-10 min-w-10 rounded-xl border px-3 text-sm font-semibold", l === level ? "border-primary bg-primary-soft text-primary" : "border-border hover:bg-surface-2")}
              >
                {l}
              </button>
            ))}
          </div>
        </fieldset>
      ) : null}
      {error ? <Alert tone="warning">{error}</Alert> : null}
      <Button
        size="lg"
        loading={pending}
        onClick={() => {
          setError(null);
          run(() => startBombAction({ level, ttsLanguages: tts }), { onOk: (r) => router.push(`/games/bomb/${r.sessionId}`), onError: setError });
        }}
      >
        💣 Play level {level} · {secondsFor[level]}s per bomb
      </Button>
    </div>
  );
}

export function StartRain() {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {error ? <Alert tone="warning">{error}</Alert> : null}
      <Button
        size="lg"
        loading={pending}
        onClick={() => {
          setError(null);
          run(() => startRainAction(), { onOk: (r) => router.push(`/games/rain/${r.sessionId}`), onError: setError });
        }}
      >
        🌧️ Play Word Rain
      </Button>
    </div>
  );
}
