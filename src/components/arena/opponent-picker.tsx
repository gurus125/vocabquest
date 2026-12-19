"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/feedback";
import { Select } from "@/components/ui/form";
import { useActionRunner } from "@/lib/client/use-action";
import { startBattleAction } from "@/app/actions/practice";
import { availableTtsLanguages } from "@/lib/client/tts";

export interface OpponentCard {
  level: "beginner" | "intermediate" | "expert" | "rival";
  name: string;
  emoji: string;
  blurb: string;
  stats: string;
  locked: string | null;
}

export function OpponentPicker({ opponents, lists }: { opponents: OpponentCard[]; lists: { id: string; name: string }[] }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [level, setLevel] = useState<OpponentCard["level"]>("beginner");
  const [listId, setListId] = useState("");
  const [tts, setTts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void availableTtsLanguages().then(setTts).catch(() => undefined);
  }, []);

  return (
    <div className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <fieldset>
        <legend className="mb-2 text-lg font-semibold">Choose your opponent</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {opponents.map((o) => (
            <label
              key={o.level}
              className={clsx(
                "relative flex cursor-pointer gap-3 rounded-2xl border-2 bg-surface p-4 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus",
                level === o.level ? "border-primary" : "border-border",
                o.locked && "cursor-not-allowed border-dashed bg-surface-2",
              )}
            >
              <input type="radio" name="opponent" value={o.level} className="sr-only" disabled={!!o.locked} checked={level === o.level} onChange={() => setLevel(o.level)} />
              <span className="text-3xl" aria-hidden>{o.emoji}</span>
              <span>
                <span className="flex items-center gap-2 font-semibold">
                  {o.name} {o.locked ? <Badge>Locked</Badge> : null}
                </span>
                <span className="block text-sm text-muted">{o.blurb}</span>
                <span className="mt-1 block text-xs text-muted">{o.locked ?? o.stats}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {lists.length > 1 ? (
        <div>
          <label htmlFor="battle-list" className="mb-1.5 block text-sm font-medium">Words from</label>
          <Select id="battle-list" value={listId} onChange={(e) => setListId(e.target.value)}>
            <option value="">All collections</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
        </div>
      ) : null}
      <Button
        size="lg"
        loading={pending}
        onClick={() => {
          setError(null);
          run(() => startBattleAction({ level, listIds: listId ? [listId] : undefined, ttsLanguages: tts }), {
            onOk: (r) => router.push(`/arena/${r.battleId}`),
            onError: setError,
          });
        }}
      >
        Find a match
      </Button>
    </div>
  );
}
