"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Checkbox, Segmented } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/feedback";
import { Icon, type IconName } from "@/components/ui/icons";
import { useActionRunner } from "@/lib/client/use-action";
import { startSession } from "@/app/actions/practice";
import { availableTtsLanguages } from "@/lib/client/tts";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/practice/types";

type Kind = "due" | "weak" | "new" | "favourites" | "mixed";

export interface SetupProps {
  lists: { id: string; name: string; total: number }[];
  counts: { due: number; weak: number; newAvailable: number; favourites: number; ready: number };
  challenge: string | null;
  defaultListId?: string;
  timerSetting: string;
  types: QuestionType[];
}

export function PracticeSetup({ lists, counts, challenge, defaultListId, timerSetting, types }: SetupProps) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [tts, setTts] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [listIds, setListIds] = useState<string[]>(defaultListId ? [defaultListId] : []);
  const [count, setCount] = useState("10");
  const [difficulty, setDifficulty] = useState<"easy" | "medium" | "hard">("easy");
  const [timed, setTimed] = useState(false);
  const [feedback, setFeedback] = useState<"immediate" | "end">("immediate");
  const [kind, setKind] = useState<Kind>("mixed");
  const [chosenTypes, setChosenTypes] = useState<QuestionType[]>(types);

  useEffect(() => {
    void availableTtsLanguages().then(setTts).catch(() => undefined);
  }, []);

  const go = (input: Parameters<typeof startSession>[0]) => {
    setError(null);
    run(() => startSession({ ...input, ttsLanguages: tts }), { onOk: (r) => router.push(`/practice/${r.sessionId}`), onError: setError });
  };

  const quick: { key: string; title: string; desc: string; icon: IconName; count: number | null; disabled?: boolean; onClick: () => void; badge?: string }[] = [
    {
      key: "review",
      title: "Review due words",
      desc: counts.due ? `${counts.due} word${counts.due === 1 ? "" : "s"} due now` : "Nothing due right now",
      icon: "refresh",
      count: counts.due,
      disabled: counts.due === 0,
      onClick: () => go({ mode: "review", smartKind: "due", count: Math.min(20, Math.max(5, counts.due)), difficulty: "medium" }),
    },
    {
      key: "challenge",
      title: "Daily challenge",
      desc: challenge === "completed" ? "Done for today – back tomorrow" : "10 mixed questions · +25 XP",
      icon: "trophy",
      count: null,
      disabled: challenge === "completed" || challenge === "abandoned",
      badge: challenge === "active" ? "In progress" : undefined,
      onClick: () => go({ mode: "challenge" }),
    },
    {
      key: "weak",
      title: "Weak words",
      desc: counts.weak ? `${counts.weak} word${counts.weak === 1 ? "" : "s"} to strengthen` : "None yet – keep practising",
      icon: "bolt",
      count: counts.weak,
      disabled: counts.weak === 0,
      onClick: () => go({ mode: "normal", smartKind: "weak", count: Math.min(10, Math.max(3, counts.weak)), difficulty: "easy" }),
    },
    {
      key: "new",
      title: "Learn new words",
      desc: counts.newAvailable ? `${counts.newAvailable} new word${counts.newAvailable === 1 ? "" : "s"} available today` : "Today's new-word limit reached",
      icon: "sparkles",
      count: counts.newAvailable,
      disabled: counts.newAvailable === 0,
      onClick: () => go({ mode: "normal", smartKind: "new", count: Math.min(10, Math.max(3, counts.newAvailable)), difficulty: "easy" }),
    },
  ];

  if (counts.ready < 3) {
    return (
      <Alert tone="info" title="Add a few more words to start practising">
        Quizzes need at least 3 words with meanings. You have {counts.ready}.
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <section aria-labelledby="quick-heading">
        <h2 id="quick-heading" className="mb-3 text-lg font-semibold">Quick start</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {quick.map((q) => (
            <li key={q.key}>
              <button
                type="button"
                disabled={q.disabled || pending}
                onClick={q.onClick}
                className={clsx(
                  "flex h-full w-full items-start gap-3 rounded-2xl border border-border bg-surface p-4 text-left shadow-card",
                  q.disabled ? "opacity-60" : "hover:border-primary",
                )}
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-primary-soft text-primary">
                  <Icon name={q.icon} />
                </span>
                <span>
                  <span className="flex items-center gap-2 font-semibold">
                    {q.title} {q.badge ? <Badge tone="info">{q.badge}</Badge> : null}
                  </span>
                  <span className="text-sm text-muted">{q.desc}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>

      <Card>
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            go({
              mode: "normal",
              smartKind: kind,
              listIds,
              count: Number(count),
              difficulty,
              timed,
              feedbackMode: feedback,
              types: chosenTypes,
            });
          }}
        >
          <h2 className="text-lg font-semibold">Custom quiz</h2>
          {lists.length > 1 ? (
            <fieldset>
              <legend className="mb-1.5 text-sm font-medium">Collections (none selected = all)</legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {lists.map((l) => (
                  <Checkbox
                    key={l.id}
                    label={`${l.name} (${l.total})`}
                    checked={listIds.includes(l.id)}
                    onChange={(e) => setListIds((cur) => (e.target.checked ? [...cur, l.id] : cur.filter((x) => x !== l.id)))}
                  />
                ))}
              </div>
            </fieldset>
          ) : null}
          <Segmented<Kind>
            name="kind"
            legend="Words"
            value={kind}
            onChange={setKind}
            options={[
              { value: "mixed", label: "Smart mix" },
              { value: "due", label: "Due" },
              { value: "weak", label: "Weak" },
              { value: "new", label: "New" },
              { value: "favourites", label: `Favourites${counts.favourites ? ` (${counts.favourites})` : ""}` },
            ]}
          />
          <Segmented name="count" legend="Questions" value={count} onChange={setCount} options={["5", "10", "20", "30"].map((v) => ({ value: v, label: v }))} />
          <Segmented
            name="difficulty"
            legend="Difficulty"
            value={difficulty}
            onChange={setDifficulty}
            options={[
              { value: "easy", label: "Easy" },
              { value: "medium", label: "Medium" },
              { value: "hard", label: "Hard" },
            ]}
          />
          <p className="-mt-3 text-xs text-muted">Easy: mostly multiple choice with hints. Hard: more typing, closer distractors, exact spelling.</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <Checkbox
              label={timerSetting === "off" ? "Timer (turned off in Settings)" : `Timed (${timerSetting === "extended" ? 30 : 20}s per question, speed bonus XP)`}
              checked={timed}
              disabled={timerSetting === "off"}
              onChange={(e) => setTimed(e.target.checked)}
            />
            <Checkbox label="Show answers at the end only" checked={feedback === "end"} onChange={(e) => setFeedback(e.target.checked ? "end" : "immediate")} />
          </div>
          <details>
            <summary className="min-h-11 cursor-pointer py-2 text-sm font-medium">Question types ({chosenTypes.length} of {types.length})</summary>
            <div className="grid gap-1 sm:grid-cols-2">
              {types.map((t) => (
                <Checkbox
                  key={t}
                  label={QUESTION_TYPE_LABEL[t] + (t === "listen_spell" && !tts.length ? " (needs a device voice)" : "")}
                  checked={chosenTypes.includes(t)}
                  onChange={(e) => setChosenTypes((cur) => (e.target.checked ? [...cur, t] : cur.length > 1 ? cur.filter((x) => x !== t) : cur))}
                />
              ))}
            </div>
          </details>
          <Button type="submit" size="lg" loading={pending}>
            <Icon name="play" /> Start quiz
          </Button>
        </form>
      </Card>
    </div>
  );
}
