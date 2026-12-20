import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getConfig, type AppConfig } from "@/lib/config";
import { userClock } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { track } from "@/lib/analytics";
import { mulberry32, hashString, randomSeed } from "@/lib/random";
import { startOfLocalDay } from "@/lib/time/local-date";
import { gradeAnswer } from "@/lib/practice/grader";
import { generateSession, questionForWord, type GenerateOptions } from "@/lib/practice/generator";
import { normalizeTtsLanguages } from "@/lib/practice/tts-languages";
import {
  BOMB_TYPES,
  PHASE2_TYPES,
  PHASE5_TYPES,
  RECALL_TYPES,
  type AnswerKey,
  type BuiltQuestion,
  type Difficulty,
  type EngineWord,
  type Grade,
  type Option,
  type QuestionPrompt,
  type QuestionType,
  type SubmittedAnswer,
} from "@/lib/practice/types";
import {
  applyPracticeOnly,
  applyReview,
  percentile,
  ratingFor,
  Rating,
  type LearningStatus,
  type ProgressRow,
  type SchedulerParams,
} from "@/lib/srs/scheduler";
import { selectWords, type Candidate, type SmartKind } from "@/lib/srs/selection";
import { answerXp, levelFor, perfectQuizEligible } from "@/lib/gamification/xp";
import { loadEngineWords, loadPool } from "@/server/words";
import { recordActivity } from "@/server/streaks";
import { evaluateAchievements } from "@/server/achievements";
import type { Profile } from "@/lib/db-types";
import type { AnswerResult, Award, PublicQuestion, SessionOutcome, SessionProgress } from "@/lib/practice/session-types";

export type { AnswerResult, Award, PublicQuestion, SessionOutcome, SessionProgress };

export type SessionMode = "normal" | "review" | "challenge" | "battle" | "drill" | "game";

export interface CreateSessionInput {
  mode: SessionMode;
  smartKind?: SmartKind;
  listIds?: string[];
  wordIds?: string[];
  count?: number;
  difficulty?: Difficulty;
  timed?: boolean;
  secondsPerQuestion?: number;
  feedbackMode?: "immediate" | "end";
  /** Question types the user chose; default all available. */
  types?: QuestionType[];
  /** Device voices available on the client, e.g. ["en", "fr"]. */
  ttsLanguages?: string[];
  parentSessionId?: string;
  /** Games only (server-side callers): which game, its state, and how to build its questions. */
  game?: "bomb";
  gameState?: Record<string, unknown>;
  questionBuilder?: (selected: EngineWord[], pool: EngineWord[], opts: GenerateOptions, count: number) => BuiltQuestion[];
}




type ProgressDbRow = ProgressRow & { word_id: string; owner_id: string; median_response_ms: number | null };

const REASK_MODES: SessionMode[] = ["normal", "review", "drill"];
const MAX_REASKS = 3;
const TIME_GRACE_MS = 2000;
const MAX_RESPONSE_MS = 10 * 60 * 1000;

export function availableTypes(cfg: AppConfig, mode: SessionMode, chosen?: QuestionType[]): QuestionType[] {
  if (mode === "game") {
    const picked = (chosen ?? BOMB_TYPES).filter((t) => BOMB_TYPES.includes(t));
    return picked.length ? picked : BOMB_TYPES;
  }
  let types = [...PHASE2_TYPES, ...PHASE5_TYPES].filter((t) => {
    if (t === "which_sense") return cfg.features.which_sense;
    if (t === "collocation") return cfg.features.collocation;
    if (t === "listen_spell") return cfg.features.listen_and_spell;
    return true;
  });
  if (mode === "battle" || mode === "challenge") types = types.filter((t) => t !== "matching");
  if (chosen?.length) {
    const pickedTypes = types.filter((t) => chosen.includes(t));
    if (pickedTypes.length) types = pickedTypes;
  }
  return types;
}

/** Candidate words (with progress) for selection, optionally filtered by collections. */
export async function loadCandidates(ownerId: string, listIds?: string[], wordIds?: string[]): Promise<Candidate[]> {
  const db = adminClient();
  let q = db.from("words").select("id, created_at, favourite, status_override, word_progress(*)").eq("owner_id", ownerId);
  if (listIds?.length) q = q.in("list_id", listIds);
  if (wordIds?.length) q = q.in("id", wordIds);
  const { data, error } = await q.limit(10000);
  if (error) throw error;
  return (data ?? []).map((w) => {
    const p = Array.isArray(w.word_progress) ? w.word_progress[0] : w.word_progress;
    return {
      id: w.id,
      createdAt: w.created_at,
      favourite: w.favourite,
      statusOverride: (w.status_override as LearningStatus | null) ?? null,
      progress: (p as ProgressRow | null) ?? null,
    };
  });
}

/** New words already introduced today (first-ever reviews). */
export async function newWordsIntroducedToday(ownerId: string, today: string, timezone: string): Promise<number> {
  const { count } = await adminClient()
    .from("review_logs")
    .select("id", { count: "exact", head: true })
    .eq("owner_id", ownerId)
    .eq("state", 0)
    .gte("reviewed_at", startOfLocalDay(today, timezone).toISOString());
  return count ?? 0;
}

export async function insertQuestions(
  ownerId: string,
  sessionId: string,
  questions: BuiltQuestion[],
  startPosition: number,
  reaskOf: string | null = null,
  /** Word Rain: when each drop starts falling (questions are otherwise served on request). */
  servedAt?: string[],
) {
  const db = adminClient();
  const rows = questions.map((q, i) => ({
    id: crypto.randomUUID(),
    session_id: sessionId,
    owner_id: ownerId,
    position: startPosition + i,
    type: q.type,
    prompt: q.prompt as never,
    options: q.options as never,
    word_id: q.wordId,
    sense_id: q.senseId,
    word_ids: q.wordIds,
    template_version: q.templateVersion,
    is_first_exposure: q.isFirstExposure,
    reask_of: reaskOf,
    served_at: servedAt?.[i] ?? null,
  }));
  const { error } = await db.from("quiz_questions").insert(rows);
  if (error) throw error;
  const keys = rows.map((r, i) => ({
    question_id: r.id,
    owner_id: ownerId,
    answer: questions[i].answer as never,
    explanation: questions[i].explanation,
    example: questions[i].example,
  }));
  const { error: kerr } = await db.from("quiz_answer_keys").insert(keys);
  if (kerr) throw kerr;
  return rows.map((r) => r.id);
}

function questionSetHash(questions: BuiltQuestion[]): string {
  return hashString(questions.map((q) => `${[...q.wordIds].sort().join("+")}:${q.type}`).sort().join("|")).toString(36);
}

/**
 * Create a quiz session: choose words, build and validate questions, store
 * the answer keys server-side. Returns the session id.
 */
export async function createSession(profile: Profile, input: CreateSessionInput): Promise<{ sessionId: string; questionCount: number; resumed?: boolean }> {
  const ownerId = profile.id;
  const cfg = await getConfig();
  const clock = await userClock(profile);
  const db = adminClient();

  const mode = input.mode;
  let kind: SmartKind = input.smartKind ?? (mode === "review" ? "due" : "mixed");
  let difficulty: Difficulty = input.difficulty ?? "easy";
  let count = Math.min(cfg.session.max_questions, Math.max(1, input.count ?? 10));
  let timed = !!input.timed;
  let feedbackMode = input.feedbackMode ?? "immediate";
  let listIds = input.listIds ?? [];
  let wordIds = input.wordIds;

  if (mode === "challenge") {
    const { data: existing } = await db
      .from("quiz_sessions")
      .select("id, status, question_count")
      .eq("owner_id", ownerId)
      .eq("mode", "challenge")
      .eq("local_date", clock.today)
      .maybeSingle();
    if (existing) {
      if (existing.status === "completed") throw new UserError("You've already finished today's challenge. A new one unlocks tomorrow.", "challenge_done");
      if (existing.status === "active") return { sessionId: existing.id, questionCount: existing.question_count, resumed: true };
      throw new UserError("Today's challenge was abandoned. A new one unlocks tomorrow.", "challenge_done");
    }
    kind = "mixed";
    difficulty = "medium";
    count = 10;
    timed = false;
    feedbackMode = "immediate";
    listIds = [];
    wordIds = undefined;
  }

  if (mode === "drill") {
    if (!input.parentSessionId) throw new UserError("Missing session to drill.");
    const { data: parent } = await db.from("quiz_sessions").select("id").eq("id", input.parentSessionId).eq("owner_id", ownerId).maybeSingle();
    if (!parent) throw new UserError("That session was not found.");
    const { data: wrong } = await db
      .from("user_answers")
      .select("word_id, quiz_questions!inner(word_ids)")
      .eq("session_id", parent.id)
      .eq("owner_id", ownerId)
      .eq("is_correct", false);
    const ids = new Set<string>();
    for (const w of wrong ?? []) {
      if (w.word_id) ids.add(w.word_id);
      const qq = Array.isArray(w.quiz_questions) ? w.quiz_questions[0] : w.quiz_questions;
      for (const id of qq?.word_ids ?? []) ids.add(id);
    }
    if (ids.size === 0) throw new UserError("No missed words to practise – nice work!");
    wordIds = [...ids];
    kind = "missed";
    count = Math.min(cfg.session.max_questions, ids.size);
    listIds = [];
  }

  if (kind === "word" && !wordIds?.length) throw new UserError("Choose a word to practise.");

  const candidates = await loadCandidates(ownerId, listIds, kind === "word" || kind === "missed" ? wordIds : undefined);
  if (candidates.length === 0) throw new UserError("Add some words first – you need at least 3 words with meanings to start a quiz.", "no_words");

  const introduced = await newWordsIntroducedToday(ownerId, clock.today, clock.timezone);
  const newCap = Math.max(0, profile.new_words_per_day - introduced);
  const fill = !(mode === "review" || kind === "due" || kind === "weak" || kind === "new" || kind === "favourites");
  const allowMatching = availableTypes(cfg, mode, input.types).includes("matching");
  const want = count + (allowMatching ? 3 : 0);
  const orderedIds = selectWords(candidates, {
    kind,
    count: Math.min(candidates.length, want + 10),
    now: clock.now,
    newCap: kind === "word" || kind === "missed" ? 1000 : newCap,
    mix: cfg.session.mix,
    fill,
  });
  if (orderedIds.length === 0) {
    if (kind === "due" || mode === "review") throw new UserError("Nothing is due for review right now. Try a normal quiz or come back later.", "nothing_due");
    if (kind === "new") throw new UserError("You've reached today's new-word limit, or there are no new words. You can change the limit in Settings.", "no_new");
    if (kind === "weak") throw new UserError("No weak words yet – keep practising and they'll show up here.", "no_weak");
    if (kind === "favourites") throw new UserError("Star some words to practise your favourites.", "no_favourites");
    throw new UserError("No words available for this quiz.", "no_words");
  }

  const loaded = await loadEngineWords(ownerId, { wordIds: orderedIds });
  const byId = new Map(loaded.map((w) => [w.id, w]));
  const selected = orderedIds.map((id) => byId.get(id)).filter((w): w is EngineWord => !!w && w.ready);
  const minReady = kind === "word" ? 1 : kind === "missed" ? 1 : Math.min(cfg.session.min_ready_words, 3);
  if (selected.length < minReady) {
    throw new UserError(
      "You need at least 3 words with meanings to start a quiz. Add more words, or wait for word profiles to finish.",
      "not_enough_ready",
    );
  }
  count = Math.min(count, mode === "review" || !fill ? selected.length : count);

  const pool = await loadPool(ownerId, selected, 300);
  const seed = randomSeed();
  const opts: GenerateOptions = {
    difficulty,
    allowedTypes: availableTypes(cfg, mode, input.types),
    ttsLanguages: normalizeTtsLanguages(input.ttsLanguages),
    rng: mulberry32(seed),
  };
  // A single word (word detail "Practise") gets a few different question types.
  let questions: BuiltQuestion[];
  if (kind === "word" && selected.length === 1) {
    questions = [];
    const counts = new Map<QuestionType, number>();
    const used: QuestionType[] = [];
    for (let i = 0; i < Math.min(count, 4); i++) {
      const q = questionForWord(selected[0], pool, selected, opts, counts, used);
      if (!q) break;
      used.push(q.type);
      questions.push({ ...q, isFirstExposure: i === 0 });
    }
  } else if (input.questionBuilder) {
    questions = input.questionBuilder(selected, pool, opts, count);
  } else {
    questions = generateSession(selected, pool, Math.min(count, selected.length + (allowMatching ? 3 : 0)), opts).questions;
  }
  if (questions.length === 0) throw new UserError("We couldn't build valid questions from these words yet. Try adding meanings or examples.", "no_questions");

  const alwaysTimed = mode === "battle" || mode === "game";
  const secondsPerQuestion =
    mode === "battle"
      ? cfg.opponents.seconds_per_question
      : mode === "game"
        ? Math.min(120, Math.max(5, input.secondsPerQuestion ?? 20))
        : timed
        ? Math.min(120, Math.max(5, input.secondsPerQuestion ?? (profile.timer_setting === "extended" ? 30 : 20)))
        : null;
  const sessionId = crypto.randomUUID();
  const { error } = await db.from("quiz_sessions").insert({
    id: sessionId,
    owner_id: ownerId,
    mode,
    smart_kind: kind,
    list_ids: listIds,
    difficulty,
    timed: alwaysTimed ? true : timed && profile.timer_setting !== "off",
    seconds_per_question: alwaysTimed ? secondsPerQuestion : timed && profile.timer_setting !== "off" ? secondsPerQuestion : null,
    game: mode === "game" ? (input.game ?? null) : null,
    game_state: (input.gameState ?? {}) as never,
    feedback_mode: feedbackMode,
    question_count: questions.length,
    local_date: clock.today,
    question_set_hash: questionSetHash(questions),
    parent_session_id: input.parentSessionId ?? null,
    expires_at: new Date(clock.now.getTime() + cfg.session.resume_hours * 3600_000).toISOString(),
  });
  if (error) {
    if (error.code === "23505" && mode === "challenge") throw new UserError("Today's challenge already exists – open it from Home.", "challenge_done");
    throw error;
  }
  await insertQuestions(ownerId, sessionId, questions, 0);
  await track(ownerId, "session_started", { mode, smart_kind: kind, difficulty, timed, questions: questions.length });
  return { sessionId, questionCount: questions.length };
}

async function loadSession(ownerId: string, sessionId: string) {
  const { data } = await adminClient().from("quiz_sessions").select("*").eq("id", sessionId).eq("owner_id", ownerId).maybeSingle();
  if (!data) throw new UserError("That quiz was not found.", "not_found");
  return data;
}

export async function sessionProgress(ownerId: string, sessionId: string, total: number): Promise<SessionProgress> {
  const { data } = await adminClient().from("user_answers").select("is_correct, points, result").eq("session_id", sessionId).eq("owner_id", ownerId);
  const rows = data ?? [];
  return {
    answered: rows.length,
    total,
    correct: rows.filter((r) => r.is_correct).length,
    score: rows.reduce((a, r) => a + r.points, 0),
    xp: rows.reduce((a, r) => a + (((r.result as { xp?: number })?.xp as number) ?? 0), 0),
  };
}

/**
 * Serve the next unanswered question. Only one question is ever revealed at
 * a time, and its serve time is recorded so response time is measured on the
 * server.
 */
/** Defuse the Bomb state, derived from the answers recorded on the server. */
export interface BombInfo {
  kind: "bomb";
  level: number;
  shields: number;
  mistakes: number;
  shieldsLeft: number;
  exploded: boolean;
}

export function bombInfo(session: { game: string | null; game_state: unknown }, wrongAnswers: number): BombInfo | null {
  if (session.game !== "bomb") return null;
  const state = (session.game_state ?? {}) as { level?: number; shields?: number };
  const shields = state.shields ?? 2;
  return {
    kind: "bomb",
    level: state.level ?? 1,
    shields,
    mistakes: wrongAnswers,
    shieldsLeft: Math.max(0, shields - wrongAnswers),
    exploded: wrongAnswers > shields,
  };
}

export async function nextQuestion(ownerId: string, sessionId: string): Promise<{
  session: { id: string; mode: string; status: string; feedbackMode: string; timed: boolean; difficulty: string; game: BombInfo | null };
  question: PublicQuestion | null;
  progress: SessionProgress;
}> {
  const db = adminClient();
  const session = await loadSession(ownerId, sessionId);
  if (session.status === "active" && new Date(session.expires_at) < new Date()) {
    await db.from("quiz_sessions").update({ status: "abandoned" }).eq("id", sessionId).eq("status", "active");
    session.status = "abandoned";
  }
  const [{ data: questions }, { data: answered }] = await Promise.all([
    db.from("quiz_questions").select("id, position, type, prompt, options, served_at, reask_of").eq("session_id", sessionId).eq("owner_id", ownerId).order("position"),
    db.from("user_answers").select("question_id, is_correct").eq("session_id", sessionId).eq("owner_id", ownerId),
  ]);
  const bomb = bombInfo(session, (answered ?? []).filter((a) => !a.is_correct).length);
  const meta = {
    id: session.id,
    mode: session.mode,
    status: session.status,
    feedbackMode: session.feedback_mode,
    timed: session.timed,
    difficulty: session.difficulty,
    game: bomb,
  };
  const total = questions?.length ?? 0;
  const progress = await sessionProgress(ownerId, sessionId, total);
  if (session.status !== "active") return { session: meta, question: null, progress };
  // Once the bomb has gone off, no more bombs are served.
  if (bomb?.exploded) return { session: meta, question: null, progress };
  const done = new Set((answered ?? []).map((a) => a.question_id));
  const next = (questions ?? []).find((q) => !done.has(q.id));
  if (!next) return { session: meta, question: null, progress };

  let servedAt = next.served_at;
  if (!servedAt) {
    const now = new Date().toISOString();
    const { data: upd } = await db.from("quiz_questions").update({ served_at: now }).eq("id", next.id).is("served_at", null).select("served_at");
    servedAt = upd?.[0]?.served_at ?? now;
    if (!upd?.length) {
      const { data: again } = await db.from("quiz_questions").select("served_at").eq("id", next.id).single();
      servedAt = again?.served_at ?? now;
    }
  }
  return {
    session: meta,
    question: {
      id: next.id,
      position: next.position,
      type: next.type as QuestionType,
      prompt: next.prompt as unknown as QuestionPrompt,
      options: next.options as unknown as Option[],
      servedAt: servedAt!,
      timeLimitMs: session.timed && session.seconds_per_question ? session.seconds_per_question * 1000 : null,
      isReask: !!next.reask_of,
    },
    progress,
  };
}

/** The user's response-time thresholds for FSRS ratings (section 10.1). */
async function responseThresholds(ownerId: string): Promise<{ slowMs: number | null; fastMs: number | null }> {
  const { data } = await adminClient()
    .from("user_answers")
    .select("response_ms")
    .eq("owner_id", ownerId)
    .eq("offline", false)
    .order("created_at", { ascending: false })
    .limit(200);
  const values = (data ?? []).map((r) => r.response_ms);
  return { slowMs: percentile(values, 75), fastMs: percentile(values, 50) };
}

export async function schedulerParams(ownerId: string): Promise<SchedulerParams> {
  const { data } = await adminClient().from("fsrs_params").select("w, request_retention").eq("owner_id", ownerId).maybeSingle();
  if (!data) return {};
  return { w: Array.isArray(data.w) ? (data.w as number[]) : undefined, requestRetention: data.request_retention };
}

async function updateWordProgress(
  ownerId: string,
  wordId: string,
  a: { grade: Grade; isCorrect: boolean; type: QuestionType; responseMs: number; typed: boolean; firstExposure: boolean; now: Date },
  thresholds: { slowMs: number | null; fastMs: number | null },
  params: SchedulerParams,
  forcedRating?: number,
) {
  const db = adminClient();
  const { data: row } = await db.from("word_progress").select("*").eq("word_id", wordId).eq("owner_id", ownerId).maybeSingle();
  const prev = (row as ProgressDbRow | null) ?? null;
  if (a.firstExposure) {
    const rating =
      forcedRating ??
      ratingFor({ grade: a.grade, questionType: a.type, responseMs: a.responseMs, slowMs: thresholds.slowMs, fastMs: thresholds.fastMs, typed: a.typed });
    const out = applyReview(prev, rating as never, a.isCorrect, a.now, params);
    const { error } = await db.from("word_progress").upsert({ word_id: wordId, owner_id: ownerId, ...out.progress }, { onConflict: "word_id" });
    if (error) throw error;
    await db.from("review_logs").insert({
      word_id: wordId,
      owner_id: ownerId,
      rating: out.log.rating,
      question_type: a.type,
      response_ms: a.responseMs,
      state: out.log.state,
      stability: out.log.stability,
      difficulty: out.log.difficulty,
      elapsed_days: out.log.elapsed_days,
      scheduled_days: out.log.scheduled_days,
      reviewed_at: a.now.toISOString(),
    });
  } else {
    const next = applyPracticeOnly(prev, a.isCorrect);
    const { error } = await db.from("word_progress").upsert({ word_id: wordId, owner_id: ownerId, ...next }, { onConflict: "word_id" });
    if (error) throw error;
  }
  // A manual "Mastered" mark gives way when the word is missed again.
  if (!a.isCorrect) {
    await db.from("words").update({ status_override: null }).eq("id", wordId).eq("owner_id", ownerId).eq("status_override", "mastered");
  }
}

export interface SubmitInput {
  sessionId: string;
  questionId: string;
  answer: SubmittedAnswer | null;
  idempotencyKey: string;
  /** Offline answers: client-measured time; no speed bonus. */
  offline?: boolean;
  clientResponseMs?: number;
}

function publicResult(stored: AnswerResult, feedbackHidden: boolean): AnswerResult {
  if (!feedbackHidden) return stored;
  return { questionId: stored.questionId, recorded: true, feedbackHidden: true };
}

/**
 * Grade one answer on the server. Idempotent: resubmitting the same key, or
 * answering an already-answered question, returns the stored result.
 */
export async function submitAnswer(profile: Profile, input: SubmitInput): Promise<{ result: AnswerResult; progress: SessionProgress }> {
  const ownerId = profile.id;
  const db = adminClient();
  const cfg = await getConfig();

  // Response time is measured from when the request arrived.
  const now = new Date();

  // Everything the checks below need, fetched in one round trip.
  const [priorRes, sessionRes, questionRes, existingRes, keyRes] = await Promise.all([
    db.from("user_answers").select("owner_id, result, session_id").eq("idempotency_key", input.idempotencyKey).maybeSingle(),
    db.from("quiz_sessions").select("*").eq("id", input.sessionId).eq("owner_id", ownerId).maybeSingle(),
    db.from("quiz_questions").select("*").eq("id", input.questionId).eq("session_id", input.sessionId).eq("owner_id", ownerId).maybeSingle(),
    db.from("user_answers").select("result").eq("question_id", input.questionId).maybeSingle(),
    db.from("quiz_answer_keys").select("*").eq("question_id", input.questionId).eq("owner_id", ownerId).maybeSingle(),
  ]);
  const prior = priorRes.data;
  if (prior) {
    if (prior.owner_id !== ownerId || prior.session_id !== input.sessionId) throw new UserError("Invalid answer submission.");
    const s = sessionRes.data;
    if (!s) throw new UserError("That quiz was not found.", "not_found");
    return {
      result: publicResult(prior.result as unknown as AnswerResult, s.feedback_mode === "end" && s.status === "active"),
      progress: await sessionProgress(ownerId, input.sessionId, s.question_count),
    };
  }

  const session = sessionRes.data;
  if (!session) throw new UserError("That quiz was not found.", "not_found");
  const question = questionRes.data;
  if (!question) throw new UserError("That question was not found.", "not_found");

  const existing = existingRes.data;
  if (existing) {
    return {
      result: publicResult(existing.result as unknown as AnswerResult, session.feedback_mode === "end" && session.status === "active"),
      progress: await sessionProgress(ownerId, session.id, session.question_count),
    };
  }
  if (session.status !== "active") throw new UserError("This quiz has already finished.", "session_closed");
  if (new Date(session.expires_at) < now && !input.offline) {
    await db.from("quiz_sessions").update({ status: "abandoned" }).eq("id", session.id).eq("status", "active");
    throw new UserError("This quiz expired. Start a new one from Practice.", "session_expired");
  }

  if (session.mode === "game") {
    // Games answer only what the server has served, and nothing after the bomb goes off.
    if (!question.served_at || input.offline) throw new UserError("That bomb isn't ready yet.", "not_served");
    if (session.game === "bomb") {
      const { count: wrong } = await db.from("user_answers").select("id", { count: "exact", head: true }).eq("session_id", session.id).eq("is_correct", false);
      if (bombInfo(session, wrong ?? 0)?.exploded) throw new UserError("This bomb has already gone off.", "game_over");
    }
  }

  const keyRow = keyRes.data;
  if (!keyRow) throw new Error("Answer key missing for question " + question.id);
  const key = keyRow.answer as unknown as AnswerKey;
  const type = question.type as QuestionType;
  const clock = await userClock(profile, now);

  // Response time: server-measured from the serve time; offline uses the client's.
  let responseMs: number;
  if (input.offline || !question.served_at) {
    responseMs = Math.round(Math.min(MAX_RESPONSE_MS, Math.max(0, input.clientResponseMs ?? 15000)));
  } else {
    responseMs = Math.min(MAX_RESPONSE_MS, Math.max(0, now.getTime() - new Date(question.served_at).getTime()));
  }
  const limitMs = session.timed && session.seconds_per_question ? session.seconds_per_question * 1000 : null;
  const timedOut = !input.offline && limitMs !== null && (input.answer === null || responseMs > limitMs + TIME_GRACE_MS);

  const submitted: SubmittedAnswer = input.answer ?? { kind: "option", optionId: null };
  let graded = gradeAnswer(key, submitted, session.difficulty as Difficulty, type);
  if (timedOut) graded = { grade: "wrong", isCorrect: false, note: "Time's up.", perItem: graded.perItem };

  // XP (section 8): per-word daily cap, speed bonus in timed sessions/battles.
  const remainingFraction = limitMs ? Math.max(0, 1 - responseMs / limitMs) : 0;
  // Today's full rewards for this word, and the scheduler's inputs, in one round trip.
  const [rewardsToday, thresholds, params] = await Promise.all([
    question.word_id
      ? db
          .from("xp_transactions")
          .select("id", { count: "exact", head: true })
          .eq("owner_id", ownerId)
          .eq("word_id", question.word_id)
          .eq("local_date", clock.today)
          .eq("reason", "answer")
          .then((r) => r.count ?? 0)
      : Promise.resolve(0),
    responseThresholds(ownerId),
    schedulerParams(ownerId),
  ]);
  const fullRewardsToday = rewardsToday;
  const xp = answerXp(
    { grade: graded.grade, fullRewardsToday, timed: !!limitMs && !input.offline, remainingFraction },
    cfg.xp,
  );
  const points =
    session.mode === "battle"
      ? graded.isCorrect
        ? cfg.xp.correct + Math.round(cfg.xp.speed_bonus_max * remainingFraction)
        : 0
      : xp.total;

  const correctAnswer = key.display;
  const result: AnswerResult = {
    questionId: question.id,
    recorded: true,
    feedbackHidden: false,
    grade: graded.grade,
    isCorrect: graded.isCorrect,
    note: graded.note,
    correctAnswer,
    correctOptionId: key.kind === "option" ? key.optionId : undefined,
    explanation: keyRow.explanation,
    example: keyRow.example,
    perItem: graded.perItem,
    xp: xp.total,
    points,
    timedOut,
    reaskAdded: false,
  };

  // Claim the answer first: the unique question_id / idempotency_key make
  // every side effect below happen exactly once.
  const { error: insErr } = await db.from("user_answers").insert({
    question_id: question.id,
    session_id: session.id,
    owner_id: ownerId,
    word_id: question.word_id,
    submitted: submitted as never,
    is_correct: graded.isCorrect,
    grade: graded.grade,
    response_ms: responseMs,
    points,
    idempotency_key: input.idempotencyKey,
    local_date: clock.today,
    result: result as never,
    offline: !!input.offline,
  });
  if (insErr) {
    if (insErr.code === "23505") {
      const { data: again } = await db.from("user_answers").select("result").eq("question_id", question.id).single();
      return {
        result: publicResult(again!.result as unknown as AnswerResult, session.feedback_mode === "end"),
        progress: await sessionProgress(ownerId, session.id, session.question_count),
      };
    }
    throw insErr;
  }

  // XP ledger (immutable, unique per question) and scheduling are independent: run them together.
  const ledger =
    xp.total > 0
      ? db.from("xp_transactions").insert({
          owner_id: ownerId,
          amount: xp.total,
          reason: xp.capped ? "answer_capped" : "answer",
          reference_id: question.id,
          word_id: question.word_id,
          local_date: clock.today,
        })
      : Promise.resolve(null);

  // Scheduling (section 10): only the first exposure in a session updates FSRS.
  const typed = RECALL_TYPES.includes(type) || (question.prompt as { mode?: string })?.mode === "typed";
  const scheduling: Promise<unknown>[] = [];
  if (type === "matching") {
    const ids = question.word_ids ?? [];
    ids.forEach((wordId, i) => {
      const ok = graded.perItem?.[`l${i + 1}`] ?? false;
      scheduling.push(
        updateWordProgress(
          ownerId,
          wordId,
          { grade: ok ? "correct" : "wrong", isCorrect: ok, type, responseMs: Math.round(responseMs / ids.length), typed: false, firstExposure: question.is_first_exposure, now },
          thresholds,
          params,
          ok ? Rating.Good : Rating.Again,
        ),
      );
    });
  } else if (question.word_id) {
    scheduling.push(
      updateWordProgress(
        ownerId,
        question.word_id,
        { grade: graded.grade, isCorrect: graded.isCorrect, type, responseMs, typed, firstExposure: question.is_first_exposure, now },
        thresholds,
        params,
      ),
    );
  }
  await Promise.all([ledger, ...scheduling]);

  // Re-ask a missed word once, later in the session, with a different type.
  if (!graded.isCorrect && question.word_id && question.is_first_exposure && REASK_MODES.includes(session.mode as SessionMode) && !input.offline) {
    try {
      result.reaskAdded = await addReask(ownerId, session, question.id, question.word_id, type, cfg);
      if (result.reaskAdded) await db.from("user_answers").update({ result: result as never }).eq("question_id", question.id);
    } catch (err) {
      console.error("re-ask failed", err);
    }
  }

  const total = result.reaskAdded ? session.question_count + 1 : session.question_count;
  return {
    result: publicResult(result, session.feedback_mode === "end"),
    progress: await sessionProgress(ownerId, session.id, total),
  };
}

async function addReask(
  ownerId: string,
  session: { id: string; difficulty: string; question_count: number },
  questionId: string,
  wordId: string,
  type: QuestionType,
  cfg: AppConfig,
): Promise<boolean> {
  const db = adminClient();
  const { count } = await db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", session.id).not("reask_of", "is", null);
  if ((count ?? 0) >= MAX_REASKS) return false;
  const words = await loadEngineWords(ownerId, { wordIds: [wordId] });
  const word = words[0];
  if (!word?.ready) return false;
  const pool = await loadPool(ownerId, [word], 150);
  const opts: GenerateOptions = {
    difficulty: session.difficulty as Difficulty,
    allowedTypes: availableTypes(cfg, "normal").filter((t) => t !== "matching" && t !== "listen_spell"),
    ttsLanguages: [],
    rng: mulberry32(hashString(questionId)),
  };
  const q = questionForWord(word, pool, [word], opts, new Map(), [type]) ?? questionForWord(word, pool, [word], opts);
  if (!q) return false;
  const { data: last } = await db.from("quiz_questions").select("position").eq("session_id", session.id).order("position", { ascending: false }).limit(1).single();
  await insertQuestions(ownerId, session.id, [{ ...q, isFirstExposure: false }], (last?.position ?? 0) + 1, questionId);
  const { count: total } = await db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", session.id);
  await db.from("quiz_sessions").update({ question_count: total ?? session.question_count + 1 }).eq("id", session.id);
  return true;
}



/**
 * Finish a session: one transaction marks it complete, writes session XP
 * awards and daily activity (finalize_session). Then daily goal, review
 * cleared, streak and achievements. Idempotent.
 */
export async function completeSession(
  profile: Profile,
  sessionId: string,
  extra: { awards?: Award[]; battle?: Record<string, unknown>; game?: Record<string, unknown> } = {},
): Promise<SessionOutcome> {
  const ownerId = profile.id;
  const db = adminClient();
  const cfg = await getConfig();
  const session = await loadSession(ownerId, sessionId);
  if (session.status === "completed" && session.outcome) return session.outcome as unknown as SessionOutcome;
  if (session.status === "abandoned") throw new UserError("This quiz expired and can't be finished.", "session_expired");

  const clock = await userClock(profile);
  const { data: answers } = await db.from("user_answers").select("is_correct, points, response_ms, result").eq("session_id", sessionId).eq("owner_id", ownerId);
  const rows = answers ?? [];
  const answered = rows.length;
  const correct = rows.filter((r) => r.is_correct).length;
  const score = rows.reduce((a, r) => a + r.points, 0);
  const answerXpTotal = rows.reduce((a, r) => a + ((r.result as { xp?: number })?.xp ?? 0), 0);
  const limit = session.seconds_per_question ? session.seconds_per_question * 1000 : 120_000;
  const activeMs = rows.reduce((a, r) => a + Math.min(r.response_ms, limit + TIME_GRACE_MS), 0);
  const minutes = Math.round((activeMs / 60000) * 100) / 100;
  const accuracy = answered ? correct / answered : 0;

  const awards: Award[] = [...(extra.awards ?? [])];
  // Perfect quiz: normal mode, 10+ questions, all correct; not twice for the same set in 24h.
  let sameSetRecently = false;
  if (session.question_set_hash) {
    const { data: recent } = await db
      .from("xp_transactions")
      .select("reference_id")
      .eq("owner_id", ownerId)
      .eq("reason", "perfect_quiz")
      .gte("created_at", new Date(Date.now() - 86_400_000).toISOString());
    const ids = (recent ?? []).map((r) => r.reference_id).filter((id) => id !== sessionId);
    if (ids.length) {
      const { data: same } = await db.from("quiz_sessions").select("id").in("id", ids).eq("question_set_hash", session.question_set_hash).limit(1);
      sameSetRecently = !!same?.length;
    }
  }
  const firstExposureCount = await countFirstExposure(sessionId);
  if (
    perfectQuizEligible(
      { mode: session.mode, questionCount: session.question_count, correctCount: correct, answeredCount: answered, sameSetRewardedRecently: sameSetRecently },
      cfg.xp,
    ) &&
    firstExposureCount >= cfg.xp.perfect_quiz_min_questions
  ) {
    awards.push({ reason: "perfect_quiz", reference_id: sessionId, amount: cfg.xp.perfect_quiz });
  }
  if (session.mode === "challenge" && answered >= session.question_count) {
    awards.push({ reason: "daily_challenge", reference_id: `challenge:${session.local_date}`, amount: cfg.xp.daily_challenge });
  }

  const countsAsActive = answered >= cfg.streaks.min_questions_for_active_day;
  const durationMs = Math.max(0, Date.now() - new Date(session.started_at).getTime());
  const { data: finalized, error } = await db.rpc("finalize_session", {
    p_session: sessionId,
    p_owner: ownerId,
    p_local_date: clock.today,
    p_minutes: minutes,
    p_questions: answered,
    p_correct: correct,
    p_score: score,
    p_accuracy: accuracy,
    p_duration_ms: durationMs,
    p_counts_as_active: countsAsActive,
    p_awards: awards as never,
  });
  if (error) throw error;
  if (!finalized) {
    // Another request finished it first.
    for (let i = 0; i < 10; i++) {
      const s = await loadSession(ownerId, sessionId);
      if (s.outcome) return s.outcome as unknown as SessionOutcome;
      await new Promise((r) => setTimeout(r, 300));
    }
    throw new UserError("This quiz is already being finished – refresh in a moment.");
  }

  // Daily goal (minutes or questions).
  const { data: day } = await db.from("daily_activity").select("*").eq("owner_id", ownerId).eq("local_date", clock.today).single();
  const goalTarget = profile.daily_goal_value;
  const goalProgress = profile.daily_goal_type === "minutes" ? (day?.minutes ?? 0) : (day?.questions ?? 0);
  let justMet = false;
  if (day && !day.goal_met && goalProgress >= goalTarget) {
    const { data: upd } = await db
      .from("daily_activity")
      .update({ goal_met: true })
      .eq("owner_id", ownerId)
      .eq("local_date", clock.today)
      .eq("goal_met", false)
      .select("owner_id");
    if (upd?.length) {
      justMet = true;
      await awardXp(ownerId, clock.today, { reason: "daily_goal", reference_id: `goal:${clock.today}`, amount: cfg.xp.daily_goal });
      awards.push({ reason: "daily_goal", reference_id: `goal:${clock.today}`, amount: cfg.xp.daily_goal });
      await track(ownerId, "daily_goal_met", { goal_type: profile.daily_goal_type, goal_value: goalTarget });
    }
  }

  // Review queue cleared today.
  if (answered > 0) {
    const { count: dueNow } = await db
      .from("word_progress")
      .select("word_id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gt("reps", 0)
      .lte("due_at", new Date().toISOString());
    const { count: reviewedToday } = await db
      .from("review_logs")
      .select("id", { count: "exact", head: true })
      .eq("owner_id", ownerId)
      .gte("state", 2)
      .gte("reviewed_at", startOfLocalDay(clock.today, clock.timezone).toISOString());
    if ((dueNow ?? 0) === 0 && (reviewedToday ?? 0) > 0) {
      const inserted = await awardXp(ownerId, clock.today, { reason: "review_cleared", reference_id: `review:${clock.today}`, amount: cfg.xp.review_cleared });
      if (inserted) awards.push({ reason: "review_cleared", reference_id: `review:${clock.today}`, amount: cfg.xp.review_cleared });
    }
  }

  // Streak.
  let streak = { current: 0, extended: false, freezeEarned: false };
  if (countsAsActive) {
    const r = await recordActivity(ownerId, clock.today);
    streak = { current: r.state.current, extended: r.events.extended, freezeEarned: r.events.freezeEarned };
  } else {
    const { data: s } = await db.from("streaks").select("current").eq("owner_id", ownerId).maybeSingle();
    streak.current = s?.current ?? 0;
  }

  const achievements = await evaluateAchievements(ownerId);
  const { data: totals } = await db.rpc("xp_totals", { p_owner: ownerId, p_today: clock.today });
  const totalNow = Number(totals?.[0]?.total ?? 0);
  const sessionAwards = awards.reduce((a, x) => a + x.amount, 0);
  const outcome: SessionOutcome = {
    awards,
    answerXp: answerXpTotal,
    totalXp: answerXpTotal + sessionAwards,
    streak,
    goal: { met: !!day?.goal_met || justMet, justMet, progress: goalProgress, target: goalTarget, type: profile.daily_goal_type },
    achievements,
    level: { before: levelFor(Math.max(0, totalNow - answerXpTotal - sessionAwards), cfg.xp).level, after: levelFor(totalNow, cfg.xp).level },
    battle: extra.battle,
    game: extra.game,
  };
  await db.from("quiz_sessions").update({ outcome: outcome as never, xp_earned: outcome.totalXp }).eq("id", sessionId);
  await track(ownerId, "session_completed", {
    mode: session.mode,
    questions: session.question_count,
    answered,
    accuracy: Math.round(accuracy * 100) / 100,
    xp: outcome.totalXp,
  });
  return outcome;
}

async function countFirstExposure(sessionId: string): Promise<number> {
  const { count } = await adminClient().from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", sessionId).eq("is_first_exposure", true);
  return count ?? 0;
}

/** Insert one XP ledger entry; returns false if it already existed. */
export async function awardXp(ownerId: string, localDate: string, a: Award, wordId: string | null = null): Promise<boolean> {
  const { error } = await adminClient()
    .from("xp_transactions")
    .insert({ owner_id: ownerId, amount: a.amount, reason: a.reason, reference_id: a.reference_id, word_id: wordId, local_date: localDate });
  if (error) {
    if (error.code === "23505") return false;
    throw error;
  }
  return true;
}

export async function abandonSession(ownerId: string, sessionId: string) {
  await adminClient().from("quiz_sessions").update({ status: "abandoned" }).eq("id", sessionId).eq("owner_id", ownerId).eq("status", "active");
}

/** Everything the results page shows. Answer keys are revealed only for answered questions. */
export async function getSessionReview(ownerId: string, sessionId: string) {
  const db = adminClient();
  const session = await loadSession(ownerId, sessionId);
  const [{ data: questions }, { data: answers }] = await Promise.all([
    db.from("quiz_questions").select("id, position, type, prompt, options, word_id, word_ids, is_first_exposure, reask_of").eq("session_id", sessionId).eq("owner_id", ownerId).order("position"),
    db.from("user_answers").select("question_id, submitted, is_correct, grade, response_ms, points, result").eq("session_id", sessionId).eq("owner_id", ownerId),
  ]);
  const byQ = new Map((answers ?? []).map((a) => [a.question_id, a]));
  const wordIds = [...new Set((questions ?? []).flatMap((q) => q.word_ids ?? []))];
  const { data: words } = wordIds.length
    ? await db.from("words").select("id, text").in("id", wordIds).eq("owner_id", ownerId)
    : { data: [] as { id: string; text: string }[] };
  const wordText = new Map((words ?? []).map((w) => [w.id, w.text]));
  const items = (questions ?? []).map((q) => {
    const a = byQ.get(q.id);
    const result = (a?.result as unknown as AnswerResult | undefined) ?? null;
    const options = q.options as unknown as Option[];
    const submitted = a?.submitted as unknown as SubmittedAnswer | undefined;
    let yourAnswer: string | null = null;
    if (submitted?.kind === "option") yourAnswer = options.find((o) => o.id === submitted.optionId)?.text ?? (submitted.optionId ? null : "No answer");
    else if (submitted?.kind === "typed") yourAnswer = submitted.text || "No answer";
    else if (submitted?.kind === "matching") yourAnswer = null;
    return {
      id: q.id,
      position: q.position,
      type: q.type as QuestionType,
      prompt: q.prompt as unknown as QuestionPrompt,
      options,
      wordId: q.word_id,
      wordIds: q.word_ids ?? [],
      words: (q.word_ids ?? []).map((id) => wordText.get(id) ?? ""),
      isReask: !!q.reask_of,
      answered: !!a,
      isCorrect: a?.is_correct ?? false,
      grade: (a?.grade as Grade | undefined) ?? null,
      responseMs: a?.response_ms ?? null,
      yourAnswer,
      result: a ? result : null,
    };
  });
  return { session, items };
}
