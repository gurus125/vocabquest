import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import type { AnswerResult, SessionOutcome } from "@/lib/practice/session-types";
import type { QuestionPrompt } from "@/lib/practice/types";
import { Card, CardTitle, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/feedback";
import { NamedIcon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";

export const metadata: Metadata = { title: "Game results" };

interface BombOutcome {
  kind: "bomb";
  level: number;
  cleared: boolean;
  exploded: boolean;
  defused: number;
  bombs: number;
  mistakes: number;
  shields: number;
}
interface RainOutcome {
  kind: "rain";
  result: "floor_broken" | "survived" | "quit";
  wave: number;
  wavesTotal: number;
  hits: number;
  misses: number;
  score: number;
  maxCombo: number;
}

export default async function GameResultPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const { profile } = await requireProfile();
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const db = adminClient();
  const { data: session } = await db.from("quiz_sessions").select("id, game, status, outcome").eq("id", sessionId).eq("owner_id", profile.id).not("game", "is", null).maybeSingle();
  if (!session) notFound();
  if (session.status !== "completed" || !session.outcome) redirect(`/games/${session.game}/${sessionId}`);
  const outcome = session.outcome as unknown as SessionOutcome;
  const game = outcome.game as unknown as BombOutcome | RainOutcome;

  const { data: missed } = await db
    .from("user_answers")
    .select("question_id, result, quiz_questions!inner(type, prompt, position)")
    .eq("session_id", sessionId)
    .eq("owner_id", profile.id)
    .eq("is_correct", false)
    .limit(30);
  const review = (missed ?? [])
    .map((m) => {
      const q = Array.isArray(m.quiz_questions) ? m.quiz_questions[0] : m.quiz_questions;
      const r = m.result as unknown as AnswerResult;
      const prompt = (q?.prompt ?? {}) as QuestionPrompt;
      const answer = String(r.correctAnswer ?? "");
      const title =
        q?.type === "synonym_mcq" && prompt.word
          ? `${prompt.word} ≈ ${answer}`
          : q?.type === "antonym_mcq" && prompt.word
            ? `${prompt.word} ↔ ${answer} (opposite)`
            : q?.type === "odd_one_out"
              ? `Odd one out: ${answer}`
              : answer;
      return { id: m.question_id, position: q?.position ?? 0, prompt, answer, title, explanation: r.explanation ?? "" };
    })
    .sort((a, b) => a.position - b.position)
    .filter((x, i, all) => all.findIndex((y) => y.answer === x.answer) === i);

  const headline =
    game.kind === "bomb"
      ? game.cleared
        ? `Level ${game.level} cleared! 🎉`
        : game.exploded
          ? `Boom! The bomb went off 💥`
          : `Level ${game.level} stopped early`
      : game.result === "survived"
        ? "You survived the storm! 🎉"
        : game.result === "floor_broken"
          ? `The floor broke on wave ${game.wave} 💥`
          : `Word Rain stopped on wave ${game.wave}`;

  return (
    <div className="space-y-5">
      <Card className="text-center">
        <p className="text-sm font-semibold text-muted">{game.kind === "bomb" ? "Defuse the Bomb" : "Word Rain"}</p>
        <h1 className="mt-1 text-3xl font-extrabold">{headline}</h1>
        <p className="mt-2 text-lg font-semibold text-primary">+{outcome.totalXp} XP</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          {outcome.streak.extended ? <Badge tone="warning">🔥 {outcome.streak.current}-day streak</Badge> : null}
          {outcome.goal.justMet ? <Badge tone="success">Daily goal met</Badge> : null}
          {outcome.level.after > outcome.level.before ? <Badge tone="info">Level {outcome.level.after}!</Badge> : null}
          {outcome.achievements.map((a) => (
            <Badge key={a.id} tone="ai">
              <NamedIcon name={a.icon} className="mr-1 inline size-4" /> {a.name}
            </Badge>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {game.kind === "bomb" ? (
          <>
            <Card><Stat label="Bombs defused" value={`${game.defused} / ${game.bombs}`} /></Card>
            <Card><Stat label="Mistakes" value={game.mistakes} hint={`${game.shields} shields`} /></Card>
            <Card><Stat label="Level" value={game.level} /></Card>
            <Card><Stat label="Answer XP" value={outcome.answerXp} /></Card>
          </>
        ) : (
          <>
            <Card><Stat label="Score" value={game.score} /></Card>
            <Card><Stat label="Waves" value={`${game.wave} / ${game.wavesTotal}`} /></Card>
            <Card><Stat label="Hits" value={game.hits} hint={`${game.misses} missed`} /></Card>
            <Card><Stat label="Best combo" value={game.maxCombo} /></Card>
          </>
        )}
      </div>

      {review.length ? (
        <Card>
          <CardTitle>Words to look at again</CardTitle>
          <ul className="mt-2 divide-y divide-border">
            {review.map((r) => (
              <li key={r.id} className="py-3">
                <p className="font-semibold">{r.title}</p>
                <p className="text-sm text-muted">{r.explanation || r.prompt.definition}</p>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Link href="/games" className={buttonClass("primary", "lg")}>
          Play again
        </Link>
        <Link href="/practice" className={buttonClass("secondary", "lg")}>
          Practise these words
        </Link>
      </div>
    </div>
  );
}
