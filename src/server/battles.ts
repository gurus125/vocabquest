import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getConfig } from "@/lib/config";
import { userClock } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { track } from "@/lib/analytics";
import { randomSeed } from "@/lib/random";
import {
  OPPONENT_RATINGS,
  outcomeFor,
  revealedEvents,
  simulateOpponent,
  updateRating,
  type OpponentLevel,
  type TimelineEvent,
} from "@/lib/battle/simulator";
import { RECALL_TYPES, type Difficulty, type QuestionType } from "@/lib/practice/types";
import { createSession, completeSession, type Award } from "@/server/practice";
import type { Profile } from "@/lib/db-types";

/**
 * AI battles (section 7). The opponent's full timeline is computed and
 * stored when the battle is created – before the user answers anything – and
 * revealed to the client only as its events become due.
 */

const LEVEL_DIFFICULTY: Record<OpponentLevel, Difficulty> = {
  beginner: "easy",
  intermediate: "medium",
  expert: "hard",
  rival: "medium",
};

export async function rivalUnlocked(profile: Profile) {
  const cfg = await getConfig();
  return profile.battles_completed >= cfg.opponents.rival.unlock_after_battles;
}

/** The user's recent battle stats – used for the Rival opponent. */
async function userBattleStats(ownerId: string): Promise<{ accuracy: number; medianMs: number } | null> {
  const db = adminClient();
  const { data: sessions } = await db
    .from("quiz_sessions")
    .select("id")
    .eq("owner_id", ownerId)
    .eq("mode", "battle")
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(5);
  const ids = (sessions ?? []).map((s) => s.id);
  if (!ids.length) return null;
  const { data: answers } = await db.from("user_answers").select("is_correct, response_ms").in("session_id", ids).eq("owner_id", ownerId);
  const rows = answers ?? [];
  if (rows.length < 5) return null;
  const sorted = rows.map((r) => r.response_ms).sort((a, b) => a - b);
  return { accuracy: rows.filter((r) => r.is_correct).length / rows.length, medianMs: sorted[Math.floor(sorted.length / 2)] };
}

async function expectedAccuracy(ownerId: string): Promise<number> {
  const { data } = await adminClient()
    .from("user_answers")
    .select("is_correct")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: false })
    .limit(100);
  const rows = data ?? [];
  if (rows.length < 10) return 0.7;
  return rows.filter((r) => r.is_correct).length / rows.length;
}

export async function startBattle(profile: Profile, input: { level: OpponentLevel; listIds?: string[]; ttsLanguages?: string[] }) {
  const ownerId = profile.id;
  const cfg = await getConfig();
  if (input.level === "rival" && !(await rivalUnlocked(profile))) {
    throw new UserError(`Rival unlocks after ${cfg.opponents.rival.unlock_after_battles} battles.`, "rival_locked");
  }
  const { sessionId } = await createSession(profile, {
    mode: "battle",
    smartKind: "mixed",
    listIds: input.listIds,
    count: cfg.opponents.question_count,
    difficulty: LEVEL_DIFFICULTY[input.level],
    timed: true,
    feedbackMode: "immediate",
    ttsLanguages: input.ttsLanguages,
  });
  const db = adminClient();
  const { data: questions } = await db.from("quiz_questions").select("id, type, prompt, word_id").eq("session_id", sessionId).order("position");
  const qs = questions ?? [];
  if (qs.length < 5) {
    await db.from("quiz_sessions").update({ status: "abandoned" }).eq("id", sessionId);
    throw new UserError("You need at least 5 practisable words for a battle. Add a few more words first.", "not_enough_words");
  }
  // Question difficulty for the simulator: the word's own rating when known.
  const wordIds = qs.map((q) => q.word_id).filter((x): x is string => !!x);
  const { data: extras } = await db.from("word_extras").select("word_id, difficulty").in("word_id", wordIds);
  const diffBy = new Map((extras ?? []).map((e) => [e.word_id, e.difficulty as Difficulty | null]));

  const seed = randomSeed();
  const rival = input.level === "rival" ? await userBattleStats(ownerId) : null;
  const sim = simulateOpponent({
    seed,
    level: input.level,
    questions: qs.map((q) => ({
      difficulty: (q.word_id && diffBy.get(q.word_id)) || LEVEL_DIFFICULTY[input.level],
      typed: RECALL_TYPES.includes(q.type as QuestionType) || (q.prompt as { mode?: string })?.mode === "typed",
    })),
    secondsPerQuestion: cfg.opponents.seconds_per_question,
    rival,
    expectedUserAccuracy: await expectedAccuracy(ownerId),
    config: cfg.opponents,
    xp: cfg.xp,
  });

  const battleId = crypto.randomUUID();
  const { error } = await db.from("ai_battles").insert({
    id: battleId,
    owner_id: ownerId,
    session_id: sessionId,
    level: input.level,
    seed,
    question_count: qs.length,
    seconds_per_question: cfg.opponents.seconds_per_question,
    rating_before: profile.rival_rating,
  });
  if (error) throw error;
  const { error: terr } = await db
    .from("ai_battle_timelines")
    .insert({ battle_id: battleId, owner_id: ownerId, params: sim.params as never, timeline: sim.timeline as never });
  if (terr) throw terr;
  return { battleId, sessionId };
}

async function loadBattle(ownerId: string, battleId: string) {
  const { data } = await adminClient().from("ai_battles").select("*").eq("id", battleId).eq("owner_id", ownerId).maybeSingle();
  if (!data) throw new UserError("That battle was not found.", "not_found");
  return data;
}

async function loadTimeline(ownerId: string, battleId: string): Promise<TimelineEvent[]> {
  const { data } = await adminClient().from("ai_battle_timelines").select("timeline").eq("battle_id", battleId).eq("owner_id", ownerId).single();
  return (data?.timeline as unknown as TimelineEvent[]) ?? [];
}

/** The battle clock starts when the first question is served. */
async function battleStart(sessionId: string): Promise<Date | null> {
  const { data } = await adminClient().from("quiz_questions").select("served_at").eq("session_id", sessionId).eq("position", 0).maybeSingle();
  return data?.served_at ? new Date(data.served_at) : null;
}

export interface BattleState {
  battleId: string;
  sessionId: string;
  level: OpponentLevel;
  status: string;
  questionCount: number;
  secondsPerQuestion: number;
  elapsedMs: number;
  user: { answered: number; correct: number; score: number };
  ai: { answered: number; correct: number; score: number; events: { index: number; correct: boolean; points: number }[] };
  /** When the next opponent answer lands (ms from now) – no correctness leaked. */
  nextEventInMs: number | null;
  outcome: string | null;
}

export async function getBattleState(ownerId: string, battleId: string): Promise<BattleState> {
  const db = adminClient();
  const battle = await loadBattle(ownerId, battleId);
  const timeline = await loadTimeline(ownerId, battleId);
  const start = await battleStart(battle.session_id);
  const finished = battle.status !== "active";
  const elapsed = start ? Date.now() - start.getTime() : 0;
  const shown = finished ? timeline : start ? revealedEvents(timeline, elapsed) : [];
  const nextEvent = !finished && start ? timeline.find((e) => e.at > elapsed) : undefined;
  const { data: answers } = await db.from("user_answers").select("is_correct, points").eq("session_id", battle.session_id).eq("owner_id", ownerId);
  const rows = answers ?? [];
  return {
    battleId,
    sessionId: battle.session_id,
    level: battle.level as OpponentLevel,
    status: battle.status,
    questionCount: battle.question_count,
    secondsPerQuestion: battle.seconds_per_question,
    elapsedMs: elapsed,
    user: { answered: rows.length, correct: rows.filter((r) => r.is_correct).length, score: rows.reduce((a, r) => a + r.points, 0) },
    ai: {
      answered: shown.length,
      correct: shown.filter((e) => e.correct).length,
      score: shown.reduce((a, e) => a + e.points, 0),
      events: shown.map((e) => ({ index: e.index, correct: e.correct, points: e.points })),
    },
    nextEventInMs: nextEvent ? Math.max(0, nextEvent.at - elapsed) : null,
    outcome: battle.outcome,
  };
}

/**
 * Finish a battle. Remaining opponent answers are revealed, the winner is
 * decided on total points, victory XP is capped per day, and the rival
 * rating moves Elo-style. Idempotent.
 */
export async function completeBattle(profile: Profile, battleId: string) {
  const ownerId = profile.id;
  const db = adminClient();
  const cfg = await getConfig();
  const battle = await loadBattle(ownerId, battleId);
  if (battle.status === "completed") return getBattleState(ownerId, battleId);
  if (battle.status === "abandoned") throw new UserError("This battle was abandoned.");

  const timeline = await loadTimeline(ownerId, battleId);
  const { data: answers } = await db.from("user_answers").select("is_correct, points, response_ms").eq("session_id", battle.session_id).eq("owner_id", ownerId);
  const rows = answers ?? [];
  const { count: totalQuestions } = await db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", battle.session_id);
  if (rows.length < (totalQuestions ?? battle.question_count)) {
    // Unanswered questions count as wrong (the user left early or timed out).
    const start = await battleStart(battle.session_id);
    const maxMs = (totalQuestions ?? battle.question_count) * battle.seconds_per_question * 1000;
    if (!start || Date.now() - start.getTime() < maxMs) {
      throw new UserError("Finish all questions first.", "battle_in_progress");
    }
  }
  const userScore = rows.reduce((a, r) => a + r.points, 0);
  const aiScore = timeline.reduce((a, e) => a + e.points, 0);
  const outcome = outcomeFor(userScore, aiScore);
  const level = battle.level as OpponentLevel;
  const opponentRating = level === "rival" ? profile.rival_rating : OPPONENT_RATINGS[level];
  const scoreVal = outcome === "win" ? 1 : outcome === "draw" ? 0.5 : 0;
  const ratingAfter = updateRating(profile.rival_rating, opponentRating, scoreVal as 0 | 0.5 | 1, cfg.opponents.elo_k);

  const clock = await userClock(profile);
  const awards: Award[] = [];
  if (outcome === "win") {
    const { count } = await db
      .from("xp_transactions")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .eq("reason", "battle_victory")
      .eq("local_date", clock.today);
    if ((count ?? 0) < cfg.xp.battle_victories_rewarded_per_day) {
      awards.push({ reason: "battle_victory", reference_id: `battle:${battleId}`, amount: cfg.xp.battle_victory });
    }
  }

  // Claim completion first so rating and counters change exactly once.
  const durationMs = Date.now() - new Date(battle.started_at).getTime();
  const { data: claimed } = await db
    .from("ai_battles")
    .update({
      status: "completed",
      user_score: userScore,
      ai_score: aiScore,
      user_correct: rows.filter((r) => r.is_correct).length,
      ai_correct: timeline.filter((e) => e.correct).length,
      outcome,
      rating_after: ratingAfter,
      completed_at: new Date().toISOString(),
      duration_ms: durationMs,
    })
    .eq("id", battleId)
    .eq("status", "active")
    .select("id");
  if (claimed?.length) {
    await db
      .from("profiles")
      .update({ rival_rating: ratingAfter, battles_completed: profile.battles_completed + 1 })
      .eq("id", ownerId);
    await completeSession(profile, battle.session_id, {
      awards,
      battle: { battleId, level, outcome, userScore, aiScore, ratingBefore: profile.rival_rating, ratingAfter },
    });
    await track(ownerId, "battle_completed", { level, outcome, user_score: userScore, ai_score: aiScore, duration_ms: durationMs });
  }
  return getBattleState(ownerId, battleId);
}

export async function abandonBattle(ownerId: string, battleId: string) {
  const db = adminClient();
  const battle = await loadBattle(ownerId, battleId);
  if (battle.status !== "active") return;
  await db.from("ai_battles").update({ status: "abandoned", outcome: "loss", completed_at: new Date().toISOString() }).eq("id", battleId).eq("status", "active");
  await db.from("quiz_sessions").update({ status: "abandoned" }).eq("id", battle.session_id).eq("status", "active");
}

export async function battleHistory(ownerId: string, limit = 20) {
  const { data } = await adminClient()
    .from("ai_battles")
    .select("id, level, status, outcome, user_score, ai_score, rating_before, rating_after, started_at, completed_at")
    .eq("owner_id", ownerId)
    .order("started_at", { ascending: false })
    .limit(limit);
  return data ?? [];
}
