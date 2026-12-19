import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { getProgressData } from "@/server/stats";
import { adminClient } from "@/lib/supabase/admin";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Badge, EmptyState, ProgressBar } from "@/components/ui/feedback";
import { NamedIcon } from "@/components/ui/icons";
import { QUESTION_TYPE_LABEL, type QuestionType } from "@/lib/practice/types";
import { addDays, diffDays } from "@/lib/time/local-date";
import { displayStreak } from "@/lib/gamification/streaks";

export const metadata: Metadata = { title: "Progress" };

const fmtDay = (d: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat("en-GB", { ...opts, timeZone: "UTC" }).format(new Date(`${d}T00:00:00Z`));
const pct = (n: number) => `${Math.round(n * 100)}%`;

export default async function ProgressPage() {
  const { profile } = await requireProfile();
  const [d, tuned] = await Promise.all([
    getProgressData(profile),
    adminClient().from("fsrs_params").select("review_count, updated_at").eq("owner_id", profile.id).maybeSingle(),
  ]);
  const totalWords = d.status.new + d.status.learning + d.status.review + d.status.mastered;
  if (totalWords === 0) {
    return (
      <>
        <PageHeader title="Progress" />
        <EmptyState icon="📈" title="Nothing to show yet" action={<ButtonLink href="/vocabulary/add">Add words</ButtonLink>}>
          Your streak, accuracy and review forecast appear here once you start practising.
        </EmptyState>
      </>
    );
  }

  // 12-week calendar, columns = weeks starting Monday.
  const byDate = new Map(d.activity.map((a) => [a.local_date, a]));
  const offset = (new Date(`${d.calendarFrom}T00:00:00Z`).getUTCDay() + 6) % 7;
  const start = addDays(d.calendarFrom, -offset);
  const totalDays = diffDays(start, d.clock.today) + 1;
  const weeks = Math.ceil(totalDays / 7);
  const maxForecast = Math.max(1, ...d.forecast.map((f) => f.count));
  const r = d.report;

  return (
    <div className="space-y-5">
      <PageHeader title="Progress" description="How your memory is growing, and what's coming up." />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card><Stat label="Day streak" value={displayStreak(d.streak, d.clock.today)} hint={`Longest ${d.streak.longest}`} /></Card>
        <Card><Stat label="Level" value={d.xp.level} hint={`${d.xp.total.toLocaleString()} XP`} /></Card>
        <Card><Stat label="Mastered" value={d.status.mastered} hint={`of ${totalWords} words`} /></Card>
        <Card><Stat label="This week" value={`${r.xp} XP`} hint={`${r.questions} questions`} /></Card>
      </div>

      <Card>
        <CardTitle>Activity – last 12 weeks</CardTitle>
        <div className="mt-3 overflow-x-auto">
          <div className="inline-grid grid-flow-col grid-rows-7 gap-1" role="img" aria-label={`${d.activity.filter((a) => a.active).length} active days in the last 12 weeks`}>
            {Array.from({ length: weeks * 7 }, (_, i) => {
              const date = addDays(start, i);
              const a = byDate.get(date);
              const future = date > d.clock.today;
              const before = date < d.calendarFrom;
              const cls = future || before
                ? "bg-transparent"
                : a?.goal_met
                  ? "bg-success"
                  : a?.active
                    ? "bg-success/50"
                    : a && a.questions > 0
                      ? "bg-primary/30"
                      : "bg-surface-2";
              return <span key={date} title={future || before ? undefined : `${fmtDay(date, { day: "numeric", month: "short" })}: ${a?.questions ?? 0} questions${a?.goal_met ? " · goal met" : ""}`} className={`size-3.5 rounded-sm ${cls} ${date === d.clock.today ? "ring-2 ring-primary" : ""}`} />;
            })}
          </div>
        </div>
        <p className="mt-2 flex flex-wrap gap-3 text-xs text-muted">
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded-sm bg-surface-2" /> none</span>
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded-sm bg-primary/30" /> practised</span>
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded-sm bg-success/50" /> active day</span>
          <span className="inline-flex items-center gap-1"><span className="size-3 rounded-sm bg-success" /> goal met</span>
        </p>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardTitle>Word status</CardTitle>
          <ul className="mt-3 space-y-3">
            {([
              ["New", d.status.new, "primary"],
              ["Learning", d.status.learning, "warning"],
              ["Reviewing", d.status.review, "primary"],
              ["Mastered", d.status.mastered, "success"],
            ] as const).map(([label, n, tone]) => (
              <li key={label}>
                <div className="mb-1 flex justify-between text-sm"><span>{label}</span><span className="font-semibold">{n}</span></div>
                <ProgressBar value={n} max={totalWords} label={`${label}: ${n} of ${totalWords}`} tone={tone} />
              </li>
            ))}
          </ul>
        </Card>
        <Card>
          <CardTitle>Reviews coming up</CardTitle>
          <div className="mt-3 flex h-36 items-end gap-2" role="list" aria-label="Reviews due over the next 7 days">
            {d.forecast.map((f, i) => (
              <div key={f.date} role="listitem" className="flex flex-1 flex-col items-center gap-1" aria-label={`${i === 0 ? "Today" : fmtDay(f.date, { weekday: "long" })}: ${f.count} reviews`}>
                <span className="text-xs font-semibold">{f.count}</span>
                <span className="w-full rounded-t-md bg-primary" style={{ height: `${Math.max(4, (f.count / maxForecast) * 100)}px` }} />
                <span className="text-xs text-muted">{i === 0 ? "Today" : fmtDay(f.date, { weekday: "short" })}</span>
              </div>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">
            {tuned.data
              ? `Your review schedule is personalised from ${tuned.data.review_count} of your own reviews.`
              : "Schedule uses standard memory settings until you have enough reviews to personalise it."}
          </p>
        </Card>
      </div>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <div className="flex items-center justify-between">
            <CardTitle>Words to strengthen</CardTitle>
            {d.weak.length ? <ButtonLink href="/practice" size="sm" variant="secondary">Practise</ButtonLink> : null}
          </div>
          {d.weak.length ? (
            <ul className="mt-3 divide-y divide-border">
              {d.weak.map((w) => (
                <li key={w.id} className="flex items-center justify-between py-2">
                  <Link href={`/vocabulary/word/${w.id}`} className="font-medium hover:underline">{w.text}</Link>
                  <span className="text-sm text-muted">{pct(w.accuracy)} right{w.lapses ? ` · forgot ${w.lapses}×` : ""}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No weak words right now. Words show up here when they keep tripping you up.</p>
          )}
        </Card>
        <Card>
          <CardTitle>Accuracy by question type (30 days)</CardTitle>
          {d.accuracyByType.length ? (
            <ul className="mt-3 space-y-3">
              {d.accuracyByType
                .sort((a, b) => a.accuracy - b.accuracy)
                .map((t) => (
                  <li key={t.type}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span>{QUESTION_TYPE_LABEL[t.type as QuestionType] ?? t.type}</span>
                      <span className="text-muted">{pct(t.accuracy)} of {t.total}</span>
                    </div>
                    <ProgressBar value={t.accuracy} label={`${QUESTION_TYPE_LABEL[t.type as QuestionType] ?? t.type} accuracy`} tone={t.accuracy >= 0.8 ? "success" : t.accuracy >= 0.6 ? "primary" : "warning"} />
                  </li>
                ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">Answer some questions to see where you&apos;re strongest.</p>
          )}
        </Card>
      </div>

      <Card>
        <CardTitle>Weekly report</CardTitle>
        <p className="text-sm text-muted">
          {fmtDay(r.weekStart, { day: "numeric", month: "short" })} – {fmtDay(r.weekEnd, { day: "numeric", month: "short" })}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ["Minutes", r.minutes],
            ["Active days", `${r.activeDays}/7`],
            ["Accuracy", r.accuracy === null ? "–" : pct(r.accuracy)],
            ["New words learned", r.newWordsLearned],
            ["Words added", r.wordsAdded],
            ["Sessions", r.sessions],
            ["Battles won", `${r.battles.won}/${r.battles.played}`],
            ["Best day", r.bestDay ? `${fmtDay(r.bestDay.date, { weekday: "short" })} · ${r.bestDay.questions}` : "–"],
          ].map(([k, v]) => (
            <div key={k} className="rounded-xl bg-surface-2 p-3">
              <dt className="text-xs text-muted">{k}</dt>
              <dd className="text-lg font-bold">{v}</dd>
            </div>
          ))}
        </dl>
        {r.weakWords.length ? <p className="mt-3 text-sm">Focus next: {r.weakWords.join(", ")}</p> : null}
      </Card>

      <Card>
        <CardTitle>Achievements</CardTitle>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {d.achievements.map((a) => (
            <li key={a.id} className={`flex items-center gap-3 rounded-xl border p-3 ${a.unlockedAt ? "border-border" : "border-dashed border-border bg-surface-2"}`}>
              <span className={`grid size-10 shrink-0 place-items-center rounded-full ${a.unlockedAt ? "bg-warning-soft text-warning" : "bg-surface-2 text-muted"}`}>
                <NamedIcon name={a.icon} />
              </span>
              <span>
                <span className="block font-semibold">
                  {a.name} {a.unlockedAt ? <Badge tone="success">Unlocked</Badge> : <Badge>Locked</Badge>}
                </span>
                <span className="text-sm text-muted">{a.description}</span>
              </span>
            </li>
          ))}
        </ul>
      </Card>

      {d.mastered.length ? (
        <Card>
          <CardTitle>Mastered words ({d.mastered.length})</CardTitle>
          <ul className="mt-3 flex flex-wrap gap-2">
            {d.mastered.map((w) => (
              <li key={w.id}>
                <Link href={`/vocabulary/word/${w.id}`} className="inline-flex min-h-9 items-center rounded-full bg-success-soft px-3 text-sm font-medium text-success hover:underline">
                  {w.text}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
