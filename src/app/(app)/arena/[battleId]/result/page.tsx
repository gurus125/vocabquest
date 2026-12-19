import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { getBattleState } from "@/server/battles";
import { getSessionReview, type SessionOutcome } from "@/server/practice";
import { UserError } from "@/lib/errors";
import { Card, CardTitle, Stat } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Badge } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Battle result" };

const LEVEL = { beginner: "Beginner", intermediate: "Intermediate", expert: "Expert", rival: "Rival" } as const;

export default async function BattleResultPage({ params }: { params: Promise<{ battleId: string }> }) {
  const { profile } = await requireProfile();
  const { battleId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(battleId)) notFound();
  const state = await getBattleState(profile.id, battleId).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  if (state.status === "active") redirect(`/arena/${battleId}`);
  const db = adminClient();
  const [{ data: battle }, { data: session }, review] = await Promise.all([
    db.from("ai_battles").select("rating_before, rating_after, outcome, duration_ms").eq("id", battleId).eq("owner_id", profile.id).single(),
    db.from("quiz_sessions").select("outcome").eq("id", state.sessionId).eq("owner_id", profile.id).single(),
    getSessionReview(profile.id, state.sessionId),
  ]);
  const outcome = session?.outcome as unknown as SessionOutcome | null;
  const name = LEVEL[state.level];
  const result = battle?.outcome ?? state.outcome;
  const delta = battle?.rating_after != null && battle.rating_before != null ? battle.rating_after - battle.rating_before : null;
  const aiByIndex = new Map(state.ai.events.map((e) => [e.index, e]));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Card className="text-center">
        <p className="text-5xl" aria-hidden>{result === "win" ? "🏆" : result === "draw" ? "🤝" : "💪"}</p>
        <h1 className="mt-2 text-3xl font-bold">{result === "win" ? "You won!" : result === "draw" ? "It's a draw" : `${name} won this time`}</h1>
        <p className="mt-1 text-4xl font-bold tabular-nums">
          {state.user.score} <span className="text-muted">–</span> {state.ai.score}
        </p>
        <p className="text-muted">
          You got {state.user.correct} of {state.questionCount} right · {name} got {state.ai.correct}
        </p>
      </Card>
      {state.status === "abandoned" ? <Alert tone="info">This battle was abandoned, so it didn&apos;t count.</Alert> : null}

      <div className="grid grid-cols-3 gap-3">
        <Card><Stat label="XP earned" value={`+${outcome?.totalXp ?? 0}`} /></Card>
        <Card><Stat label="Rating" value={battle?.rating_after ?? profile.rival_rating} hint={delta !== null ? `${delta >= 0 ? "+" : ""}${delta}` : undefined} /></Card>
        <Card><Stat label="Streak" value={outcome?.streak.current ?? "–"} hint={outcome?.streak.extended ? "Extended today" : undefined} /></Card>
      </div>
      {outcome?.awards.some((a) => a.reason === "battle_victory") === false && result === "win" ? (
        <p className="text-center text-sm text-muted">You&apos;ve reached today&apos;s limit for victory bonuses – answer XP still counts.</p>
      ) : null}
      {outcome?.achievements.length ? outcome.achievements.map((a) => <Alert key={a.id} tone="info" title={`Achievement unlocked: ${a.name}`} />) : null}

      <Card>
        <CardTitle>Question by question</CardTitle>
        <ol className="mt-3 divide-y divide-border">
          {review.items.map((item, i) => {
            const ai = aiByIndex.get(i);
            return (
              <li key={item.id} className="flex items-start justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">{item.words.join(", ") || `Question ${i + 1}`}</p>
                  {!item.result?.isCorrect && item.result?.correctAnswer ? <p className="text-sm text-muted">Answer: {String(item.result.correctAnswer)}</p> : null}
                </div>
                <div className="flex shrink-0 gap-2 text-sm">
                  <Badge tone={item.result?.isCorrect ? "success" : "danger"}>You {item.result?.isCorrect ? `+${item.result.points ?? 0}` : "✗"}</Badge>
                  <Badge tone={ai?.correct ? "warning" : "neutral"}>{name} {ai ? (ai.correct ? `+${ai.points}` : "✗") : "–"}</Badge>
                </div>
              </li>
            );
          })}
        </ol>
      </Card>

      <div className="flex flex-wrap justify-center gap-2">
        <ButtonLink href="/arena" size="lg">Play again</ButtonLink>
        <ButtonLink href="/practice" size="lg" variant="secondary">Practise these words</ButtonLink>
      </div>
    </div>
  );
}
