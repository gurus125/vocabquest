import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getConfig } from "@/lib/config";
import { userClock } from "@/lib/auth";
import { addDays, localDate, startOfLocalDay, weekStart } from "@/lib/time/local-date";
import { levelFor } from "@/lib/gamification/xp";
import { deriveStatus, type ProgressRow } from "@/lib/srs/scheduler";
import { isDue, isNew, isWeak, statusCounts, weakness } from "@/lib/srs/selection";
import { pretrainInitialStability, type FirstReviewPair } from "@/lib/srs/pretrain";
import { loadCandidates, newWordsIntroducedToday } from "@/server/practice";
import { reconcileOnOpen } from "@/server/streaks";
import type { Profile } from "@/lib/db-types";

export async function xpSummary(ownerId: string, today: string) {
  const cfg = await getConfig();
  const { data } = await adminClient().rpc("xp_totals", { p_owner: ownerId, p_today: today });
  const total = Number(data?.[0]?.total ?? 0);
  return { total, today: Number(data?.[0]?.today ?? 0), week: Number(data?.[0]?.week ?? 0), ...levelFor(total, cfg.xp) };
}

/** Everything the Home screen needs, in parallel. */
export async function getHomeData(profile: Profile) {
  const ownerId = profile.id;
  const db = adminClient();
  const clock = await userClock(profile);
  const [streak, xp, day, candidates, active, challenge, enrichment, introduced, achievements] = await Promise.all([
    reconcileOnOpen(ownerId, clock.today),
    xpSummary(ownerId, clock.today),
    db.from("daily_activity").select("*").eq("owner_id", ownerId).eq("local_date", clock.today).maybeSingle(),
    loadCandidates(ownerId),
    db
      .from("quiz_sessions")
      .select("id, mode, question_count, started_at, expires_at")
      .eq("owner_id", ownerId)
      .eq("status", "active")
      .neq("mode", "battle")
      .gt("expires_at", clock.now.toISOString())
      .order("started_at", { ascending: false })
      .limit(1),
    db.from("quiz_sessions").select("id, status").eq("owner_id", ownerId).eq("mode", "challenge").eq("local_date", clock.today).maybeSingle(),
    db.from("words").select("enrichment_status").eq("owner_id", ownerId).in("enrichment_status", ["queued", "processing", "needs_review", "failed"]),
    newWordsIntroducedToday(ownerId, clock.today, clock.timezone),
    db.from("user_achievements").select("achievement_id, unlocked_at, achievements(name, icon)").eq("owner_id", ownerId).order("unlocked_at", { ascending: false }).limit(3),
  ]);
  const dueCount = candidates.filter((c) => isDue(c, clock.now)).length;
  const weakCount = candidates.filter((c) => isWeak(c)).length;
  const newAvailable = Math.min(candidates.filter((c) => isNew(c)).length, Math.max(0, profile.new_words_per_day - introduced));
  const enrich = { queued: 0, processing: 0, needs_review: 0, failed: 0 };
  for (const w of enrichment.data ?? []) enrich[w.enrichment_status as keyof typeof enrich]++;
  const goalProgress = profile.daily_goal_type === "minutes" ? (day.data?.minutes ?? 0) : (day.data?.questions ?? 0);
  return {
    clock,
    streak,
    xp,
    goal: {
      type: profile.daily_goal_type,
      target: profile.daily_goal_value,
      progress: Math.round(goalProgress * 10) / 10,
      met: !!day.data?.goal_met,
    },
    totalWords: candidates.length,
    dueCount,
    weakCount,
    newAvailable,
    status: statusCounts(candidates),
    resume: active.data?.[0] ?? null,
    challenge: challenge.data ? challenge.data.status : null,
    enrichment: enrich,
    recentAchievements: achievements.data ?? [],
  };
}

/** Due reviews per local day for the next `days` days (forecast). */
export async function reviewForecast(ownerId: string, timezone: string, today: string, days = 7) {
  const end = startOfLocalDay(addDays(today, days), timezone);
  const { data } = await adminClient()
    .from("word_progress")
    .select("due_at")
    .eq("owner_id", ownerId)
    .gt("reps", 0)
    .lt("due_at", end.toISOString())
    .limit(20000);
  const buckets = new Map<string, number>();
  for (let i = 0; i < days; i++) buckets.set(addDays(today, i), 0);
  for (const r of data ?? []) {
    let d = localDate(new Date(r.due_at), timezone);
    if (d < today) d = today; // overdue counts as today
    if (buckets.has(d)) buckets.set(d, buckets.get(d)! + 1);
  }
  return [...buckets.entries()].map(([date, count]) => ({ date, count }));
}

export async function getProgressData(profile: Profile) {
  const ownerId = profile.id;
  const db = adminClient();
  const clock = await userClock(profile);
  const from = addDays(clock.today, -83);
  const [streak, xp, activity, candidates, forecast, defs, unlocked, words, recentAnswers, report] = await Promise.all([
    reconcileOnOpen(ownerId, clock.today),
    xpSummary(ownerId, clock.today),
    db.from("daily_activity").select("local_date, minutes, questions, active, goal_met").eq("owner_id", ownerId).gte("local_date", from).order("local_date"),
    loadCandidates(ownerId),
    reviewForecast(ownerId, clock.timezone, clock.today),
    db.from("achievements").select("*").order("sort"),
    db.from("user_achievements").select("achievement_id, unlocked_at").eq("owner_id", ownerId),
    db.from("words").select("id, text, list_id").eq("owner_id", ownerId).limit(10000),
    db
      .from("user_answers")
      .select("is_correct, quiz_questions!inner(type)")
      .eq("owner_id", ownerId)
      .gte("created_at", new Date(Date.now() - 30 * 86_400_000).toISOString())
      .limit(5000),
    weeklyReport(profile, weekStart(clock.today)),
  ]);
  const text = new Map((words.data ?? []).map((w) => [w.id, w.text]));
  const mastered = candidates
    .filter((c) => deriveStatus(c.progress, c.statusOverride) === "mastered")
    .map((c) => ({ id: c.id, text: text.get(c.id) ?? "" }))
    .sort((a, b) => a.text.localeCompare(b.text));
  const weak = candidates
    .filter((c) => isWeak(c))
    .sort((a, b) => weakness(b) - weakness(a))
    .slice(0, 10)
    .map((c) => ({ id: c.id, text: text.get(c.id) ?? "", accuracy: c.progress?.accuracy ?? 0, lapses: c.progress?.lapses ?? 0 }));
  const byType = new Map<string, { total: number; correct: number }>();
  for (const a of recentAnswers.data ?? []) {
    const q = Array.isArray(a.quiz_questions) ? a.quiz_questions[0] : a.quiz_questions;
    const t = q?.type ?? "unknown";
    const e = byType.get(t) ?? { total: 0, correct: 0 };
    e.total++;
    if (a.is_correct) e.correct++;
    byType.set(t, e);
  }
  const got = new Map((unlocked.data ?? []).map((u) => [u.achievement_id, u.unlocked_at]));
  return {
    clock,
    streak,
    xp,
    activity: activity.data ?? [],
    calendarFrom: from,
    status: statusCounts(candidates),
    mastered,
    weak,
    forecast,
    accuracyByType: [...byType.entries()].map(([type, v]) => ({ type, ...v, accuracy: v.total ? v.correct / v.total : 0 })),
    achievements: (defs.data ?? []).map((d) => ({ ...d, unlockedAt: got.get(d.id) ?? null })),
    report,
  };
}

export interface WeeklyReportPayload {
  weekStart: string;
  weekEnd: string;
  minutes: number;
  questions: number;
  sessions: number;
  activeDays: number;
  accuracy: number | null;
  wordsAdded: number;
  newWordsLearned: number;
  masteredTotal: number;
  xp: number;
  battles: { played: number; won: number };
  bestDay: { date: string; questions: number } | null;
  weakWords: string[];
  streak: number;
}

/** Weekly report (Phase 5): computed on demand and stored by the weekly cron. */
export async function weeklyReport(profile: Pick<Profile, "id" | "timezone">, start: string): Promise<WeeklyReportPayload> {
  const ownerId = profile.id;
  const db = adminClient();
  const end = addDays(start, 6);
  const tz = profile.timezone;
  const startTs = startOfLocalDay(start, tz).toISOString();
  const endTs = startOfLocalDay(addDays(end, 1), tz).toISOString();
  const [days, answers, xp, firstReviews, battles, streak, candidates, words] = await Promise.all([
    db.from("daily_activity").select("*").eq("owner_id", ownerId).gte("local_date", start).lte("local_date", end),
    db.from("user_answers").select("is_correct").eq("owner_id", ownerId).gte("local_date", start).lte("local_date", end).limit(20000),
    db.from("xp_transactions").select("amount").eq("owner_id", ownerId).gte("local_date", start).lte("local_date", end).limit(20000),
    db.from("review_logs").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("state", 0).gte("reviewed_at", startTs).lt("reviewed_at", endTs),
    db.from("ai_battles").select("outcome").eq("owner_id", ownerId).eq("status", "completed").gte("completed_at", startTs).lt("completed_at", endTs),
    db.from("streaks").select("current").eq("owner_id", ownerId).maybeSingle(),
    loadCandidates(ownerId),
    db.from("words").select("id, text").eq("owner_id", ownerId).limit(10000),
  ]);
  const d = days.data ?? [];
  const a = answers.data ?? [];
  const best = [...d].sort((x, y) => y.questions - x.questions)[0];
  const text = new Map((words.data ?? []).map((w) => [w.id, w.text]));
  return {
    weekStart: start,
    weekEnd: end,
    minutes: Math.round(d.reduce((s, x) => s + x.minutes, 0)),
    questions: d.reduce((s, x) => s + x.questions, 0),
    sessions: d.reduce((s, x) => s + x.sessions, 0),
    activeDays: d.filter((x) => x.active).length,
    accuracy: a.length ? a.filter((x) => x.is_correct).length / a.length : null,
    wordsAdded: d.reduce((s, x) => s + x.words_added, 0),
    newWordsLearned: firstReviews.count ?? 0,
    masteredTotal: candidates.filter((c) => deriveStatus(c.progress, c.statusOverride) === "mastered").length,
    xp: (xp.data ?? []).reduce((s, x) => s + x.amount, 0),
    battles: { played: battles.data?.length ?? 0, won: (battles.data ?? []).filter((b) => b.outcome === "win").length },
    bestDay: best && best.questions > 0 ? { date: best.local_date, questions: best.questions } : null,
    weakWords: candidates
      .filter((c) => isWeak(c))
      .sort((x, y) => weakness(y) - weakness(x))
      .slice(0, 5)
      .map((c) => text.get(c.id) ?? "")
      .filter(Boolean),
    streak: streak.data?.current ?? 0,
  };
}

/** Fit personal initial stabilities once enough first reviews exist (Phase 5). */
export async function tuneFsrsForUser(ownerId: string): Promise<{ updated: boolean; reviewCount: number }> {
  const db = adminClient();
  const { data: logs } = await db
    .from("review_logs")
    .select("word_id, rating, state, reviewed_at")
    .eq("owner_id", ownerId)
    .order("reviewed_at")
    .limit(50000);
  const byWord = new Map<string, { rating: number; state: number; reviewed_at: string }[]>();
  for (const l of logs ?? []) {
    const list = byWord.get(l.word_id) ?? [];
    list.push(l);
    byWord.set(l.word_id, list);
  }
  const pairs: FirstReviewPair[] = [];
  for (const list of byWord.values()) {
    if (list.length < 2 || list[0].state !== 0) continue;
    const days = (new Date(list[1].reviewed_at).getTime() - new Date(list[0].reviewed_at).getTime()) / 86_400_000;
    if (days < 0.5) continue; // same-day steps say little about long-term memory
    pairs.push({ firstRating: list[0].rating, elapsedDays: days, recalled: list[1].rating > 1 });
  }
  if (pairs.length < 40) return { updated: false, reviewCount: pairs.length };
  const res = pretrainInitialStability(pairs);
  if (res.logLossAfter >= res.logLossBefore) return { updated: false, reviewCount: pairs.length };
  await db.from("fsrs_params").upsert(
    {
      owner_id: ownerId,
      w: res.w as never,
      review_count: res.reviewCount,
      log_loss_before: res.logLossBefore,
      log_loss_after: res.logLossAfter,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "owner_id" },
  );
  return { updated: true, reviewCount: pairs.length };
}

export type { ProgressRow };
