import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { getConfig } from "@/lib/config";
import { adminClient } from "@/lib/supabase/admin";
import { bombSeconds } from "@/lib/games/bomb";
import { bombProgress, recentGames } from "@/server/games";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { buttonClass } from "@/components/ui/button";
import { StartBomb, StartRain } from "@/components/games/game-start";

export const metadata: Metadata = { title: "Games" };

function GameCard({ tag, title, description, rules, tip, children }: { tag: string; title: string; description: string; rules: string[]; tip: string; children: React.ReactNode }) {
  return (
    <Card className="flex flex-col gap-3">
      <div>
        <Badge tone="info">{tag}</Badge>
      </div>
      <h2 className="text-2xl font-extrabold tracking-tight">{title}</h2>
      <p className="text-muted">{description}</p>
      <ul className="list-disc space-y-1 pl-5 text-sm">
        {rules.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <p className="rounded-xl border border-warning/30 bg-warning-soft px-3 py-2 text-sm text-text">👉 {tip}</p>
      <div className="mt-auto pt-1">{children}</div>
    </Card>
  );
}

export default async function GamesPage() {
  const { profile } = await requireProfile();
  const cfg = await getConfig();
  const [bomb, recent, { data: active }] = await Promise.all([
    bombProgress(profile),
    recentGames(profile.id),
    adminClient()
      .from("quiz_sessions")
      .select("id, game")
      .eq("owner_id", profile.id)
      .not("game", "is", null)
      .eq("status", "active")
      .gt("expires_at", new Date().toISOString())
      .order("started_at", { ascending: false })
      .limit(2),
  ]);
  const secondsFor = Object.fromEntries(Array.from({ length: bomb.unlockedLevel }, (_, i) => [i + 1, bombSeconds(cfg.games.bomb, i + 1, profile.timer_setting)]));
  const r = cfg.games.rain;

  return (
    <div className="space-y-5">
      <PageHeader title="Games" description="Quick games on your own words. Every answer is checked on our server, and games count toward your streak and daily goal." />
      {(active ?? []).map((a) => (
        <Card key={a.id} className="flex flex-wrap items-center justify-between gap-3 border-primary/40 bg-primary-soft">
          <p className="font-medium">You have a game of {a.game === "bomb" ? "Defuse the Bomb" : "Word Rain"} in progress.</p>
          <Link href={`/games/${a.game}/${a.id}`} className="font-semibold text-primary underline-offset-4 hover:underline">
            Return to game
          </Link>
        </Card>
      ))}
      <div className="grid gap-4 md:grid-cols-2">
        <GameCard
          tag="Timed · High stakes"
          title="Defuse the Bomb"
          description="Each wire has a word on it. Read the instruction and cut the right wire before the timer runs out."
          rules={[
            "Instructions: synonym, antonym, meaning, “odd one out”",
            `Shields let you survive one mistake each (you have ${cfg.games.bomb.shields})`,
            `${cfg.games.bomb.bombs_per_level} bombs make a level; clear one to unlock the next (+${cfg.games.bomb.level_clear_xp} XP)`,
          ]}
          tip="Cut the antonym of “clear”."
        >
          <StartBomb unlockedLevel={bomb.unlockedLevel} secondsFor={secondsFor} />
          {bomb.bestLevel ? <p className="mt-2 text-sm text-muted">Best: level {bomb.bestLevel} cleared.</p> : null}
        </GameCard>
        <GameCard
          tag="Arcade · Speed"
          title="Word Rain"
          description={`Meanings fall from the sky. Tap the matching word before each one hits the ground. Every miss cracks the floor, and it breaks after ${r.floor} misses.`}
          rules={["Waves get faster", "Combos multiply points; a wrong tap breaks your combo", `Good for a 2-minute session (up to ${r.max_xp} XP a game)`]}
          tip="Tap an answer that matches a falling drop."
        >
          <StartRain />
        </GameCard>
      </div>
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
            <Icon name="swords" />
          </span>
          <div>
            <CardTitle>Arena</CardTitle>
            <p className="text-sm text-muted">Race an AI opponent through 10 questions. Rating {profile.rival_rating}.</p>
          </div>
        </div>
        <Link href="/arena" className={buttonClass("secondary")}>
          Open Arena
        </Link>
      </Card>
      <Card>
        <CardTitle>Recent games</CardTitle>
        {recent.length ? (
          <ul className="mt-2 divide-y divide-border">
            {recent.map((g) => {
              const o = (g.game_outcome ?? {}) as { level?: number; cleared?: boolean; score?: number; result?: string; wave?: number };
              return (
                <li key={g.id}>
                  <Link href={`/games/${g.id}/result`} className="flex min-h-12 items-center justify-between gap-3 py-2 hover:underline">
                    <span>
                      {g.game === "bomb"
                        ? `💣 Level ${o.level ?? 1} – ${o.cleared ? "cleared" : "boom"}`
                        : `🌧️ Word Rain – ${o.score ?? 0} points, wave ${o.wave ?? 1}`}
                    </span>
                    <span className="text-sm text-muted">+{g.xp} XP</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No games yet. Your results will show up here.</p>
        )}
      </Card>
      <p className="text-sm text-muted">
        Word Rain is a fast, visual game. If you use a screen reader, Defuse the Bomb and <Link href="/practice" className="underline">Practice</Link> work better.
      </p>
    </div>
  );
}
