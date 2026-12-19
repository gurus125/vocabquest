"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, ProgressBar } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { useToast } from "@/components/toast";
import { QuestionView } from "./question-view";
import { Timer } from "./timer";
import { ReportProblem } from "@/components/vocab/report-problem";
import { getNextQuestion, submitAnswerAction, finishSession, abandonSessionAction } from "@/app/actions/practice";
import { newIdempotencyKey } from "@/lib/client/use-action";
import type { AnswerResult, PublicQuestion, SessionProgress } from "@/lib/practice/session-types";
import type { SubmittedAnswer } from "@/lib/practice/types";

interface Props {
  sessionId: string;
  mode: string;
  first?: boolean;
  /** Battle mode: called after every answer and when the run ends. */
  onAnswered?: (r: AnswerResult) => void;
  onFinished?: () => void;
  hideChrome?: boolean;
  /** Battle mode: move on automatically this long after feedback. */
  autoAdvanceMs?: number;
}

/**
 * Runs a quiz one question at a time. Questions come from the server only
 * when they're shown; answers are graded on the server and retried safely
 * with an idempotency key.
 */
export function QuizRunner({ sessionId, mode, first, onAnswered, onFinished, hideChrome, autoAdvanceMs }: Props) {
  const router = useRouter();
  const toast = useToast();
  const [question, setQuestion] = useState<PublicQuestion | null>(null);
  const [progress, setProgress] = useState<SessionProgress | null>(null);
  const [feedbackMode, setFeedbackMode] = useState("immediate");
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const keyRef = useRef<string>("");
  const pendingAnswer = useRef<SubmittedAnswer | null>(null);
  const nextBtn = useRef<HTMLButtonElement>(null);
  const liveRef = useRef<HTMLDivElement>(null);

  const finish = useCallback(async () => {
    if (finishing) return;
    setFinishing(true);
    if (onFinished) {
      onFinished();
      return;
    }
    const r = await finishSession({ sessionId }).catch(() => null);
    if (r && !r.ok) toast(r.error, "danger");
    router.replace(`/practice/${sessionId}/results${first ? "?first=1" : ""}`);
  }, [finishing, onFinished, sessionId, router, toast, first]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const r = await getNextQuestion({ sessionId }).catch(() => null);
    setLoading(false);
    if (!r) {
      setError(navigator.onLine ? "Couldn't load the next question." : "You're offline. Reconnect to continue – your answers so far are saved.");
      return;
    }
    if (!r.ok) {
      setError(r.error);
      return;
    }
    setProgress(r.data.progress);
    setFeedbackMode(r.data.session.feedbackMode);
    if (r.data.session.status === "completed") {
      router.replace(`/practice/${sessionId}/results`);
      return;
    }
    if (r.data.session.status === "abandoned") {
      setError("This quiz expired. Start a new one from Practice.");
      return;
    }
    if (!r.data.question) {
      void finish();
      return;
    }
    keyRef.current = newIdempotencyKey();
    setResult(null);
    setQuestion(r.data.question);
  }, [sessionId, router, finish]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch the first question on mount
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const submit = useCallback(
    async (answer: SubmittedAnswer | null) => {
      if (!question || submitting || result) return;
      setSubmitting(true);
      pendingAnswer.current = answer;
      // Retry transient failures with the same idempotency key.
      let r: Awaited<ReturnType<typeof submitAnswerAction>> | null = null;
      for (let attempt = 0; attempt < 3 && !r; attempt++) {
        r = await submitAnswerAction({ sessionId, questionId: question.id, answer, idempotencyKey: keyRef.current }).catch(() => null);
        if (!r) await new Promise((res) => setTimeout(res, 600 * (attempt + 1)));
      }
      setSubmitting(false);
      if (!r) {
        toast("Couldn't send your answer. Check your connection and try again.", "danger");
        return;
      }
      if (!r.ok) {
        toast(r.error, "danger");
        if (r.code === "session_closed" || r.code === "session_expired") router.replace(`/practice/${sessionId}/results`);
        return;
      }
      setResult(r.data.result);
      setProgress(r.data.progress);
      onAnswered?.(r.data.result);
      if (r.data.result.feedbackHidden) {
        // End-of-quiz feedback: move straight on.
        void load();
      }
    },
    [question, submitting, result, sessionId, toast, router, onAnswered, load],
  );

  useEffect(() => {
    if (result && !result.feedbackHidden) {
      nextBtn.current?.focus();
      if (liveRef.current) liveRef.current.textContent = result.isCorrect ? "Correct." : result.grade === "close" ? "Almost." : "Not quite.";
      if (autoAdvanceMs) {
        const t = setTimeout(() => void load(), autoAdvanceMs);
        return () => clearTimeout(t);
      }
    }
  }, [result, autoAdvanceMs, load]);

  if (error) {
    return (
      <Alert tone="danger" title="Something's not right" action={<Button size="sm" onClick={() => void load()}>Try again</Button>}>
        {error}
      </Alert>
    );
  }
  if (!question || !progress) {
    return (
      <div className="space-y-3" aria-busy="true">
        <div className="skeleton h-3 w-full" />
        <div className="skeleton h-48 w-full" />
        <span className="sr-only">Loading question…</span>
      </div>
    );
  }

  const answeredCount = progress.answered;
  const showFeedback = result && !result.feedbackHidden;
  return (
    <div className="space-y-4">
      {!hideChrome ? (
        <div className="flex items-center gap-3">
          <div className="flex-1">
            <div className="mb-1 flex justify-between text-sm text-muted">
              <span>
                Question {Math.min(answeredCount + (result ? 0 : 1), progress.total)} of {progress.total}
              </span>
              <span className="tabular-nums">{progress.xp} XP</span>
            </div>
            <ProgressBar value={answeredCount} max={progress.total} label="Quiz progress" />
          </div>
          <Button
            variant="ghost"
            size="sm"
            aria-label="Exit quiz"
            onClick={() => {
              const end = confirm("End the quiz now? Answers so far count. Choose Cancel to keep it for later (you can resume within 24 hours).");
              if (end) {
                if (answeredCount > 0) void finish();
                else void abandonSessionAction({ sessionId }).then(() => router.push("/practice"));
              } else {
                router.push("/home");
              }
            }}
          >
            <Icon name="x" />
          </Button>
        </div>
      ) : null}

      <Card className="animate-pop" key={question.id}>
        {question.isReask ? <p className="mb-3 text-sm font-medium text-warning">One more try on a word you missed earlier.</p> : null}
        {question.timeLimitMs && !result ? (
          <div className="mb-3">
            <Timer servedAt={question.servedAt} limitMs={question.timeLimitMs} paused={submitting} onExpire={() => void submit(pendingAnswer.current ?? null)} />
          </div>
        ) : null}
        <QuestionView question={question} disabled={submitting || !!result || loading} result={showFeedback ? result : null} onAnswer={(a) => void submit(a)} />
      </Card>

      <div ref={liveRef} aria-live="assertive" className="sr-only" />
      {showFeedback ? (
        <Card className={clsx("animate-pop border-2", result.isCorrect ? "border-success" : result.grade === "close" ? "border-warning" : "border-danger")}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-2">
              <p className={clsx("text-lg font-bold", result.isCorrect ? "text-success" : result.grade === "close" ? "text-warning" : "text-danger")}>
                {result.timedOut ? "Time's up" : result.isCorrect ? (result.grade === "close" ? "Almost – counted as close" : "Correct!") : result.grade === "close" ? "Almost!" : "Not quite"}
                {result.xp ? <span className="ml-2 text-sm font-semibold text-primary">+{result.xp} XP</span> : null}
              </p>
              {result.note && !result.timedOut ? <p className="text-sm">{result.note}</p> : null}
              {!result.isCorrect && typeof result.correctAnswer === "string" ? (
                <p>
                  Answer: <strong>{result.correctAnswer}</strong>
                </p>
              ) : null}
              {result.explanation ? <p className="whitespace-pre-line text-sm text-muted">{result.explanation}</p> : null}
              {result.example ? <p className="border-l-4 border-primary-soft pl-3 text-sm italic">{result.example}</p> : null}
              {result.reaskAdded ? <p className="text-sm text-muted">We&apos;ll ask about this word again later in this quiz.</p> : null}
            </div>
          </div>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
            <ReportProblem questionId={question.id} compact />
            <Button ref={nextBtn} size="lg" onClick={() => void load()} loading={loading}>
              {answeredCount >= progress.total ? "See results" : "Next"} <Icon name="arrowRight" className="size-4" />
            </Button>
          </div>
        </Card>
      ) : null}
      {feedbackMode === "end" && !showFeedback && mode === "review" ? <p className="text-center text-sm text-muted">Feedback comes at the end of this review.</p> : null}
    </div>
  );
}
