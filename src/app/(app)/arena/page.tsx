import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { battleHistory } from "@/server/battles";
import { listCollections } from "@/server/vocab-queries";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { Badge } from "@/components/ui/feedback";
import { OpponentPicker, type OpponentCard } from "@/components/arena/opponent-picker";

export const metadata: Metadata = { title: "Arena" };

const LEVEL_NAME = { beginner: "Beginner", intermediate: "Intermediate", expert: "Expert", rival: "Rival" } as const;
const sec = (ms: number) => Math.round(ms / 1000);

export default async function ArenaPage() {
  const { profile } = await requireProfile();
  const [cfg, history, lists] = await Promise.all([getConfig(), battleHistory(profile.id, 15), listCollections(profile.id)]);
  const o = cfg.opponents;
  const done = history.filter((b) => b.status === "completed");
  const wins = done.filter((b) => b.outcome === "win").length;
  const rivalLeft = Math.max(0, o.rival.unlock_after_battles - profile.battles_completed);
  const opponents: OpponentCard[] = [
    { level: "beginner", name: "Beginner", emoji: "🐣", blurb: "Takes its time and slips up often.", stats: `About ${Math.round(o.beginner.accuracy * 100)}% right · ${sec(o.beginner.min_ms)}–${sec(o.beginner.max_ms)}s per answer`, locked: null },
    { level: "intermediate", name: "Intermediate", emoji: "🦊", blurb: "Solid and steady.", stats: `About ${Math.round(o.intermediate.accuracy * 100)}% right · ${sec(o.intermediate.min_ms)}–${sec(o.intermediate.max_ms)}s per answer`, locked: null },
    { level: "expert", name: "Expert", emoji: "🦉", blurb: "Fast and sharp – but can get nervous at the end.", stats: `About ${Math.round(o.expert.accuracy * 100)}% right · ${sec(o.expert.min_ms)}–${sec(o.expert.max_ms)}s per answer`, locked: null },
    {
      level: "rival",
      name: "Rival",
      emoji: "🪞",
      blurb: "Plays like you do, based on your recent battles.",
      stats: "Matches your own accuracy and speed",
      locked: rivalLeft > 0 ? `Unlocks after ${rivalLeft} more battle${rivalLeft === 1 ? "" : "s"}` : null,
    },
  ];
  const active = history.find((b) => b.status === "active");

  return (
    <div className="space-y-5">
      <PageHeader title="Arena" description={`Race an AI opponent through ${o.question_count} questions on your own words. ${o.seconds_per_question} seconds each; faster correct answers score more.`} />
      {active ? (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-primary/40 bg-primary-soft">
          <p className="font-medium">You have a battle in progress against {LEVEL_NAME[active.level as keyof typeof LEVEL_NAME]}.</p>
          <Link href={`/arena/${active.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">Return to battle</Link>
        </Card>
      ) : null}
      <div className="grid grid-cols-3 gap-3">
        <Card><Stat label="Rating" value={profile.rival_rating} /></Card>
        <Card><Stat label="Battles" value={profile.battles_completed} /></Card>
        <Card><Stat label="Wins" value={wins} hint={done.length ? `of last ${done.length}` : undefined} /></Card>
      </div>
      <Card>
        <OpponentPicker opponents={opponents} lists={lists.map((l) => ({ id: l.id, name: l.name }))} />
      </Card>
      <Card>
        <CardTitle>Fair play</CardTitle>
        <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted">
          <li>Your opponent&apos;s answers are decided before the battle starts – it never reacts to yours.</li>
          <li>It answers the same questions under the same clock, and makes honest mistakes.</li>
          <li>Wins give +{cfg.xp.battle_victory} XP (up to {cfg.xp.battle_victories_rewarded_per_day} a day). Every answer still counts toward your review schedule.</li>
        </ul>
      </Card>
      <Card>
        <CardTitle>Recent battles</CardTitle>
        {history.length ? (
          <ul className="mt-2 divide-y divide-border">
            {history.map((b) => (
              <li key={b.id}>
                <Link href={b.status === "completed" ? `/arena/${b.id}/result` : `/arena/${b.id}`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:underline">
                  <span>
                    {LEVEL_NAME[b.level as keyof typeof LEVEL_NAME]}{" "}
                    <span className="text-sm text-muted">· {new Date(b.started_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</span>
                  </span>
                  <span className="flex items-center gap-2 text-sm">
                    {b.status === "completed" ? (
                      <>
                        <span className="tabular-nums">{b.user_score}–{b.ai_score}</span>
                        <Badge tone={b.outcome === "win" ? "success" : b.outcome === "draw" ? "info" : "neutral"}>{b.outcome === "win" ? "Won" : b.outcome === "draw" ? "Draw" : "Lost"}</Badge>
                      </>
                    ) : (
                      <Badge tone={b.status === "active" ? "info" : "neutral"}>{b.status === "active" ? "In progress" : "Abandoned"}</Badge>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No battles yet. Start with the Beginner – it&apos;s friendly.</p>
        )}
      </Card>
    </div>
  );
}
