"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Segmented } from "@/components/ui/form";
import { Alert, ProgressBar } from "@/components/ui/feedback";
import { useActionRunner } from "@/lib/client/use-action";
import { finishOnboarding, saveGoal } from "@/app/actions/profile";
import { startSession } from "@/app/actions/practice";
import { AddWords } from "@/components/vocab/add-words";
import { EnrichmentProgress } from "@/components/vocab/enrichment-progress";
import { StarterPackButtons, type PackSummary } from "@/components/vocab/starter-pack-buttons";
import { availableTtsLanguages } from "@/lib/client/tts";

type Purpose = "exam" | "reading" | "language" | "work" | "other";
const PURPOSES: { value: Purpose; label: string; hint: string }[] = [
  { value: "exam", label: "Exam prep", hint: "GRE, SAT, IELTS, TOEFL…" },
  { value: "reading", label: "Reading", hint: "Words from books and articles" },
  { value: "language", label: "Learning a language", hint: "Build everyday vocabulary" },
  { value: "work", label: "Work", hint: "Professional and business words" },
  { value: "other", label: "Something else", hint: "Just curious" },
];

export function OnboardingWizard({
  listId,
  packs,
  aiConfigured,
  existingWords,
  initial,
}: {
  listId: string;
  packs: PackSummary[];
  aiConfigured: boolean;
  existingWords: number;
  initial: { displayName: string; purpose: string | null; goalType: "minutes" | "questions"; goalValue: number };
}) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [name, setName] = useState(initial.displayName);
  const [purpose, setPurpose] = useState<Purpose>((initial.purpose as Purpose) ?? "reading");
  const [goalType, setGoalType] = useState<"minutes" | "questions">(initial.goalType);
  const [goalValue, setGoalValue] = useState(initial.goalValue);
  const [timezone, setTimezone] = useState("UTC");
  const [wordIds, setWordIds] = useState<string[]>([]);
  const [readyCount, setReadyCount] = useState(existingWords >= 3 ? 3 : 0);
  const [packAdded, setPackAdded] = useState(false);
  const { pending, run } = useActionRunner();

  useEffect(() => {
    try {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read once after hydration
      setTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC");
    } catch {
      /* keep UTC */
    }
  }, []);

  const onEnriched = useCallback((rows: { status: string }[]) => {
    setReadyCount((c) => Math.max(c, rows.filter((r) => r.status === "ready" || r.status === "needs_review").length));
  }, []);

  const startFirstQuiz = () =>
    run(
      async () => {
        const f = await finishOnboarding({ remindersEnabled: false });
        if (!f.ok) return f;
        const tts = await availableTtsLanguages().catch(() => []);
        return startSession({ mode: "normal", smartKind: "mixed", count: 5, difficulty: "easy", ttsLanguages: tts, types: ["meaning_mcq", "reverse_mcq", "synonym_mcq", "fill_blank"] });
      },
      {
        onOk: (r) => router.push(`/practice/${r.sessionId}?first=1`),
      },
    );

  const steps = ["About you", "Daily goal", "First words", "First quiz"];
  return (
    <div className="space-y-5">
      <div>
        <p className="mb-2 text-sm text-muted" aria-live="polite">
          Step {step + 1} of {steps.length}: {steps[step]}
        </p>
        <ProgressBar value={step + 1} max={steps.length} label="Onboarding progress" />
      </div>

      {step === 0 ? (
        <Card className="space-y-5">
          <div>
            <h1 className="text-2xl font-bold">Welcome to VocabQuest 👋</h1>
            <p className="mt-1 text-muted">Collect the words you meet, and we&apos;ll turn them into quick quizzes that help you remember – and use – them.</p>
          </div>
          <Field label="What should we call you? (optional)" htmlFor="ob-name">
            <Input id="ob-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="given-name" />
          </Field>
          <fieldset>
            <legend className="mb-2 font-medium">What are you learning words for?</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {PURPOSES.map((p) => (
                <label key={p.value} className={`flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border p-3 has-[:focus-visible]:outline has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${purpose === p.value ? "border-primary bg-primary-soft" : "border-border"}`}>
                  <input type="radio" name="purpose" className="sr-only" checked={purpose === p.value} onChange={() => setPurpose(p.value)} />
                  <span>
                    <span className="block font-semibold">{p.label}</span>
                    <span className="text-sm text-muted">{p.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Button size="lg" onClick={() => setStep(1)}>Continue</Button>
        </Card>
      ) : null}

      {step === 1 ? (
        <Card className="space-y-5">
          <h1 className="text-2xl font-bold">Set a small daily goal</h1>
          <p className="text-muted">Little and often works best. You can change this any time.</p>
          <Segmented
            name="goal-type"
            legend="Measure my goal in"
            value={goalType}
            onChange={(v) => {
              setGoalType(v);
              setGoalValue(v === "minutes" ? 10 : 20);
            }}
            options={[
              { value: "minutes", label: "Minutes" },
              { value: "questions", label: "Questions" },
            ]}
          />
          <Segmented
            name="goal-value"
            legend={goalType === "minutes" ? "Minutes a day" : "Questions a day"}
            value={String(goalValue)}
            onChange={(v) => setGoalValue(Number(v))}
            options={(goalType === "minutes" ? [5, 10, 15, 20] : [10, 20, 30, 50]).map((n) => ({ value: String(n), label: String(n) }))}
          />
          <p className="text-sm text-muted">
            Your days run on <strong>{timezone}</strong> time (detected from this device).
          </p>
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(0)}>Back</Button>
            <Button
              size="lg"
              loading={pending}
              onClick={() => run(() => saveGoal({ displayName: name, purpose, goalType, goalValue, timezone }), { onOk: () => setStep(2) })}
            >
              Continue
            </Button>
          </div>
        </Card>
      ) : null}

      {step === 2 ? (
        <div className="space-y-4">
          <Card>
            <h1 className="text-2xl font-bold">Add your first words</h1>
            <p className="mt-1 text-muted">
              Add at least 3 words you&apos;ve recently met. {aiConfigured ? "We'll prepare meanings, examples and synonyms for each one." : "Add your own meaning for each word – AI profiles aren't configured on this server yet."}
            </p>
          </Card>
          <AddWords
            lists={[{ id: listId, name: "My words" }]}
            defaultListId={listId}
            method="onboarding"
            compact
            onAdded={(ids) => setWordIds((cur) => [...cur, ...ids])}
          />
          {wordIds.length ? (
            <Card>
              <EnrichmentProgress wordIds={wordIds} onDone={onEnriched} compact />
            </Card>
          ) : null}
          <Card>
            <h2 className="font-semibold">No words handy?</h2>
            <p className="mb-3 text-sm text-muted">Start with a sample pack. It&apos;s yours to edit or delete later.</p>
            <StarterPackButtons
              packs={[...packs].sort((a, b) => Number(b.purposes.includes(purpose)) - Number(a.purposes.includes(purpose)))}
              onboarding
              onAdded={() => {
                setPackAdded(true);
                setReadyCount((c) => Math.max(c, 3));
              }}
            />
          </Card>
          {readyCount < 3 && wordIds.length > 0 ? (
            <Alert>
              {readyCount} of 3 words ready. {aiConfigured ? "Keep adding, or wait a moment while profiles finish." : "Add your own meanings so words can be practised, or add a sample pack."}
            </Alert>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button variant="ghost" onClick={() => setStep(1)}>Back</Button>
            <Button size="lg" disabled={readyCount < 3 && !packAdded} onClick={() => setStep(3)}>
              Continue
            </Button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <Card className="space-y-4 text-center">
          <div className="text-5xl" aria-hidden="true">🚀</div>
          <h1 className="text-2xl font-bold">Ready for your first quiz?</h1>
          <p className="text-muted">Five quick questions on your words. No timer, no pressure.</p>
          <div className="flex flex-wrap justify-center gap-2">
            <Button size="lg" loading={pending} onClick={startFirstQuiz}>Start my first quiz</Button>
            <Button
              variant="ghost"
              disabled={pending}
              onClick={() => run(() => finishOnboarding({ remindersEnabled: false }), { onOk: () => router.push("/home") })}
            >
              Skip for now
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
