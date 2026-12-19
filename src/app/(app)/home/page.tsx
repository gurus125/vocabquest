import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { getHomeData } from "@/server/stats";
import { Card, CardTitle, Stat } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, Badge, EmptyState, ProgressBar } from "@/components/ui/feedback";
import { Icon, NamedIcon } from "@/components/ui/icons";
import { StreakNotice } from "@/components/home/streak-notice";
import { InstallPrompt } from "@/components/shell/install-prompt";
import { displayStreak } from "@/lib/gamification/streaks";

export const metadata: Metadata = { title: "Home" };

function greeting(hour: number) {
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default async function HomePage() {
  const { profile } = await requireProfile();
  const d = await getHomeData(profile);
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", hourCycle: "h23", timeZone: d.clock.timezone }).format(d.clock.now));
  const streak = displayStreak(d.streak, d.clock.today);
  const goalUnit = d.goal.type === "minutes" ? "min" : "questions";
  const goalPct = Math.min(1, d.goal.progress / Math.max(1, d.goal.target));

  // One clear next step, in priority order.
  const next = d.resume
    ? { title: "Finish your quiz", body: `You have a ${d.resume.question_count}-question quiz in progress.`, href: `/practice/${d.resume.id}`, cta: "Resume" }
    : d.dueCount > 0
      ? { title: `${d.dueCount} word${d.dueCount === 1 ? "" : "s"} due for review`, body: "Reviewing at the right moment is what makes words stick.", href: "/practice", cta: "Review now" }
      : d.newAvailable > 0
        ? { title: "Learn something new", body: `${d.newAvailable} new word${d.newAvailable === 1 ? "" : "s"} ready to introduce today.`, href: "/practice", cta: "Start learning" }
        : d.challenge !== "completed" && d.totalWords >= 3
          ? { title: "Take the daily challenge", body: "10 mixed questions for bonus XP.", href: "/practice", cta: "Play challenge" }
          : null;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          {greeting(hour)}
          {profile.display_name ? `, ${profile.display_name}` : ""}
        </h1>
        <p className="text-muted">{d.goal.met ? "Daily goal done – nice work." : "A few minutes a day adds up fast."}</p>
      </div>

      {d.streak.notice ? <StreakNotice notice={d.streak.notice} /> : null}

      {d.totalWords === 0 ? (
        <EmptyState
          icon="📚"
          title="Start your word bank"
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <ButtonLink href="/vocabulary/add">Add words</ButtonLink>
              <ButtonLink href="/vocabulary" variant="secondary">Starter packs</ButtonLink>
            </div>
          }
        >
          Add words you meet in books, articles or class. We&apos;ll find meanings and examples, then quiz you at the right time.
        </EmptyState>
      ) : null}

      {next ? (
        <Card className="border-primary/40 bg-primary-soft">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <CardTitle>{next.title}</CardTitle>
              <p className="text-sm text-muted">{next.body}</p>
            </div>
            <ButtonLink href={next.href} size="lg">
              <Icon name="play" /> {next.cta}
            </ButtonLink>
          </div>
        </Card>
      ) : d.totalWords > 0 ? (
        <Alert tone="success" title="You're all caught up">
          Nothing is due right now. Add new words, or try the Arena for some friendly competition.
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <div className="flex items-center gap-3">
            <span className="text-3xl" aria-hidden>🔥</span>
            <Stat label="Day streak" value={streak} hint={d.streak.freezesAvailable ? `${d.streak.freezesAvailable} freeze${d.streak.freezesAvailable === 1 ? "" : "s"} ready` : `Longest: ${d.streak.longest}`} />
          </div>
        </Card>
        <Card>
          <p className="text-sm text-muted">Today&apos;s goal</p>
          <p className="mt-1 text-2xl font-bold">
            {d.goal.progress} <span className="text-base font-medium text-muted">/ {d.goal.target} {goalUnit}</span>
          </p>
          <ProgressBar value={goalPct} label="Daily goal progress" tone={d.goal.met ? "success" : "primary"} className="mt-2" />
        </Card>
        <Card>
          <p className="text-sm text-muted">Level {d.xp.level}</p>
          <p className="mt-1 text-2xl font-bold">
            {d.xp.total.toLocaleString()} <span className="text-base font-medium text-muted">XP</span>
          </p>
          <ProgressBar value={d.xp.progress} label={`Progress to level ${d.xp.level + 1}`} className="mt-2" />
          <p className="mt-1 text-xs text-muted">{d.xp.toNext} XP to level {d.xp.level + 1} · +{d.xp.today} today</p>
        </Card>
      </div>

      {d.totalWords > 0 ? (
        <Card>
          <div className="mb-3 flex items-center justify-between">
            <CardTitle>Your words</CardTitle>
            <Link href="/progress" className="text-sm font-medium text-primary underline-offset-4 hover:underline">See progress</Link>
          </div>
          <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Due now", d.dueCount],
              ["New", d.status.new],
              ["Learning", d.status.learning + d.status.review],
              ["Mastered", d.status.mastered],
            ].map(([label, n]) => (
              <div key={label} className="rounded-xl bg-surface-2 p-3">
                <dt className="text-xs text-muted">{label}</dt>
                <dd className="text-xl font-bold">{n}</dd>
              </div>
            ))}
          </dl>
          {d.weakCount > 0 ? (
            <p className="mt-3 text-sm text-muted">
              <Badge tone="warning">{d.weakCount} weak</Badge> Some words keep slipping – a focused round on the Practice page helps.
            </p>
          ) : null}
        </Card>
      ) : null}

      {d.enrichment.queued + d.enrichment.processing > 0 ? (
        <Alert tone="info" title="Preparing your words">
          {d.enrichment.queued + d.enrichment.processing} word{d.enrichment.queued + d.enrichment.processing === 1 ? " is" : "s are"} still being prepared. They&apos;ll join quizzes once ready.
        </Alert>
      ) : null}
      {d.enrichment.needs_review + d.enrichment.failed > 0 ? (
        <Alert tone="warning" title="Some words need a look" action={<ButtonLink href="/vocabulary/review" size="sm" variant="secondary">Review</ButtonLink>}>
          {d.enrichment.needs_review + d.enrichment.failed} word{d.enrichment.needs_review + d.enrichment.failed === 1 ? "" : "s"} couldn&apos;t be prepared automatically.
        </Alert>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardTitle>Daily challenge</CardTitle>
          <p className="mb-3 text-sm text-muted">
            {d.challenge === "completed" ? "Completed today. A new one unlocks tomorrow." : "10 questions across your words. Bonus XP for finishing."}
          </p>
          {d.challenge !== "completed" ? (
            <ButtonLink href="/practice" variant="secondary" size="sm">
              {d.challenge === "active" ? "Continue" : "Play"}
            </ButtonLink>
          ) : (
            <Badge tone="success">Done ✓</Badge>
          )}
        </Card>
        <Card>
          <CardTitle>Arena</CardTitle>
          <p className="mb-3 text-sm text-muted">Race an AI opponent on your own words. Fair, fast and just for fun.</p>
          <ButtonLink href="/arena" variant="secondary" size="sm">
            Enter the Arena
          </ButtonLink>
        </Card>
      </div>

      <InstallPrompt />

      {d.recentAchievements.length ? (
        <Card>
          <CardTitle>Recent achievements</CardTitle>
          <ul className="mt-2 flex flex-wrap gap-2">
            {d.recentAchievements.map((a) => {
              const def = Array.isArray(a.achievements) ? a.achievements[0] : a.achievements;
              return (
                <li key={a.achievement_id}>
                  <Badge tone="info">
                    <NamedIcon name={def?.icon ?? "star"} className="size-4" /> {def?.name}
                  </Badge>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
