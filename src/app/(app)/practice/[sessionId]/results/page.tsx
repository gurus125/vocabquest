import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { clsx } from "clsx";
import { requireProfile } from "@/lib/auth";
import { getSessionReview } from "@/server/practice";
import type { SessionOutcome } from "@/lib/practice/session-types";
import { QUESTION_TYPE_LABEL } from "@/lib/practice/types";
import { Card, Stat } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { DrillButton } from "@/components/quiz/drill-button";
import { ReminderOptIn } from "@/components/quiz/reminder-opt-in";
import { env } from "@/lib/env";

export const metadata: Metadata = { title: "Results" };

const AWARD_LABEL: Record<string, string> = {
  perfect_quiz: "Perfect quiz",
  daily_goal: "Daily goal reached",
  daily_challenge: "Daily challenge",
  review_cleared: "Review queue cleared",
  battle_victory: "Battle victory",
};

export default async function ResultsPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ first?: string }> }) {
  const { user } = await requireProfile();
  const { sessionId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const review = await getSessionReview(user.id, sessionId).catch(() => null);
  if (!review) notFound();
  const { session, items } = review;
  if (session.status === "active") redirect(`/practice/${sessionId}`);
  const outcome = session.outcome as unknown as SessionOutcome | null;
  const answered = items.filter((i) => i.answered);
  const correct = answered.filter((i) => i.isCorrect).length;
  const accuracy = answered.length ? Math.round((correct / answered.length) * 100) : 0;
  const missed = answered.filter((i) => !i.isCorrect);
  // A word missed twice (first try and re-ask) is still one word to drill.
  const missedWords = new Set(missed.flatMap((i) => (i.wordIds.length ? i.wordIds : i.wordId ? [i.wordId] : [i.id])));
  const minutes = Math.max(1, Math.round((session.duration_ms ?? 0) / 60000));
  const first = sp.first === "1";

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Card className="text-center">
        <div className="text-5xl" aria-hidden="true">{accuracy === 100 ? "🏆" : accuracy >= 70 ? "🎉" : "💪"}</div>
        <h1 className="mt-2 text-2xl font-bold">
          {first ? "You finished your first quiz!" : session.status === "abandoned" ? "Quiz expired" : accuracy === 100 ? "Perfect!" : accuracy >= 70 ? "Nice work!" : "Good practice!"}
        </h1>
        <p className="mt-1 text-muted">
          {correct} of {answered.length} correct · {minutes} min
        </p>
        <div className="mt-4 grid grid-cols-3 gap-3">
          <Stat label="Accuracy" value={`${accuracy}%`} />
          <Stat label="XP earned" value={`+${outcome?.totalXp ?? session.xp_earned}`} />
          <Stat label="Streak" value={<span className="inline-flex items-center gap-1"><Icon name="flame" className="size-5 text-warning" />{outcome?.streak.current ?? 0}</span>} />
        </div>
        {outcome ? (
          <div className="mt-4 space-y-2 text-left">
            {outcome.awards.map((a) => (
              <p key={a.reason + a.reference_id} className="flex items-center justify-between rounded-lg bg-primary-soft px-3 py-2 text-sm">
                <span>{AWARD_LABEL[a.reason] ?? a.reason}</span>
                <strong className="text-primary">+{a.amount} XP</strong>
              </p>
            ))}
            {outcome.streak.extended ? <Alert tone="success">Streak extended to {outcome.streak.current} day{outcome.streak.current === 1 ? "" : "s"}! 🔥</Alert> : null}
            {outcome.streak.freezeEarned ? <Alert tone="info">You earned a streak freeze – it protects your streak if you miss a day.</Alert> : null}
            {outcome.goal.justMet ? <Alert tone="success">Daily goal reached. See you tomorrow!</Alert> : null}
            {outcome.level.after > outcome.level.before ? <Alert tone="success" title={`Level up! You're now level ${outcome.level.after}.`} /> : null}
            {outcome.achievements.map((a) => (
              <Alert key={a.id} tone="info" title={`Achievement unlocked: ${a.name}`} />
            ))}
          </div>
        ) : null}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          {missed.length && session.mode !== "battle" ? <DrillButton sessionId={sessionId} count={missedWords.size} /> : null}
          <ButtonLink href="/practice" variant={missed.length ? "secondary" : "primary"}>New quiz</ButtonLink>
          <ButtonLink href="/home" variant="ghost">Home</ButtonLink>
        </div>
      </Card>

      {first ? (
        <Card>
          <ReminderOptIn vapidKey={env.vapidPublicKey} />
        </Card>
      ) : null}

      <section aria-labelledby="review-heading">
        <h2 id="review-heading" className="mb-3 text-lg font-semibold">Question review</h2>
        <ol className="space-y-3">
          {items.map((item, i) => {
            const r = item.result;
            const subject = item.words.filter(Boolean).join(", ") || item.prompt.word || "";
            return (
              <li key={item.id}>
                <Card className={clsx("border-l-4", !item.answered ? "border-l-border" : item.isCorrect ? "border-l-success" : item.grade === "close" ? "border-l-warning" : "border-l-danger")}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted">
                      {i + 1}. {QUESTION_TYPE_LABEL[item.type]} {item.isReask ? "· retry" : ""}
                    </p>
                    {!item.answered ? <Badge>Not answered</Badge> : item.isCorrect ? <Badge tone="success">{item.grade === "close" ? "Close" : "Correct"}</Badge> : <Badge tone="danger">Missed</Badge>}
                  </div>
                  <p className="mt-1 font-semibold">{subject}</p>
                  {item.prompt.sentence ? <p className="text-sm italic text-muted">{item.prompt.sentence}</p> : null}
                  {item.prompt.definition && item.type !== "matching" ? <p className="text-sm text-muted">{item.prompt.definition}</p> : null}
                  {item.answered && item.yourAnswer !== null && !item.isCorrect ? <p className="mt-2 text-sm">Your answer: <span className="text-danger">{item.yourAnswer}</span></p> : null}
                  {r && typeof r.correctAnswer === "string" ? <p className="text-sm">Answer: <strong>{r.correctAnswer}</strong></p> : null}
                  {r && typeof r.correctAnswer === "object" && r.correctAnswer ? (
                    <ul className="mt-2 text-sm">
                      {(item.prompt.left ?? []).map((l) => (
                        <li key={l.id}>
                          <span className={r.perItem?.[l.id] ? "text-success" : "text-danger"}>{r.perItem?.[l.id] ? "✓" : "✗"}</span> {l.text}: {(r.correctAnswer as Record<string, string>)[l.id]}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {r?.explanation && item.type !== "matching" ? <p className="mt-1 whitespace-pre-line text-sm text-muted">{r.explanation}</p> : null}
                </Card>
              </li>
            );
          })}
        </ol>
      </section>
    </div>
  );
}
