import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getConfig } from "@/lib/config";
import { userClock } from "@/lib/auth";
import { UserError } from "@/lib/errors";
import { track } from "@/lib/analytics";
import { mulberry32, randomSeed, shuffle } from "@/lib/random";
import { bombDifficulty, bombSeconds, buildBombQuestions } from "@/lib/games/bomb";
import { comboMultiplier, dropPhase, planWave, waveTiming, type RainWord } from "@/lib/games/rain";
import type { RainConfig } from "@/lib/games/config";
import { BOMB_TYPES, TEMPLATE_VERSION, type AnswerKey, type BuiltQuestion, type QuestionPrompt } from "@/lib/practice/types";
import type { AnswerResult, SessionOutcome } from "@/lib/practice/session-types";
import { selectWords } from "@/lib/srs/selection";
import { loadEngineWords } from "@/server/words";
import { bombInfo, completeSession, createSession, insertQuestions, loadCandidates } from "@/server/practice";
import type { Profile } from "@/lib/db-types";

/**
 * Games on the server-authoritative quiz engine.
 *
 * Defuse the Bomb: each bomb is a timed quiz question (graded, timed, XP and
 * reviews as usual) in a session with shields; a mistake with no shields
 * left sets the bomb off and the server serves nothing more.
 *
 * Word Rain: the server schedules waves of falling meanings (quiz questions
 * whose served_at is the moment they start to fall). A tap names a word
 * button; the server matches it against drops still falling by its own
 * clock, using answer keys the browser never sees. Drops that land are
 * recorded as misses by server time. XP comes at the end, capped per game;
 * taps don't change review schedules.
 */

type GameKind = "bomb" | "rain";

async function abandonActiveGames(ownerId: string, game: GameKind) {
  await adminClient().from("quiz_sessions").update({ status: "abandoned" }).eq("owner_id", ownerId).eq("game", game).eq("status", "active");
}

async function loadGameSession(ownerId: string, sessionId: string, game: GameKind) {
  const { data } = await adminClient().from("quiz_sessions").select("*").eq("id", sessionId).eq("owner_id", ownerId).eq("game", game).maybeSingle();
  if (!data) throw new UserError("That game was not found.", "not_found");
  return data;
}

// ---------------------------------------------------------------------------
// Defuse the Bomb
// ---------------------------------------------------------------------------

export interface BombProgress {
  bestLevel: number;
  unlockedLevel: number;
  maxLevel: number;
  secondsPerBomb: number;
}

/** Levels unlock one at a time: clear a level to open the next. */
export async function bombProgress(profile: Profile): Promise<BombProgress> {
  const cfg = (await getConfig()).games.bomb;
  const { data } = await adminClient()
    .from("quiz_sessions")
    .select("outcome")
    .eq("owner_id", profile.id)
    .eq("game", "bomb")
    .eq("status", "completed")
    .order("started_at", { ascending: false })
    .limit(500);
  let best = 0;
  for (const s of data ?? []) {
    const g = (s.outcome as { game?: { cleared?: boolean; level?: number } } | null)?.game;
    if (g?.cleared) best = Math.max(best, g.level ?? 0);
  }
  const unlocked = Math.min(cfg.max_level, best + 1);
  return { bestLevel: best, unlockedLevel: unlocked, maxLevel: cfg.max_level, secondsPerBomb: bombSeconds(cfg, unlocked, profile.timer_setting) };
}

export async function startBomb(profile: Profile, input: { level: number; ttsLanguages?: string[] }): Promise<{ sessionId: string }> {
  const cfg = (await getConfig()).games.bomb;
  const progress = await bombProgress(profile);
  const level = Math.max(1, Math.floor(input.level));
  if (level > progress.unlockedLevel) throw new UserError(`Clear level ${progress.unlockedLevel} first to unlock level ${level}.`, "locked");
  await abandonActiveGames(profile.id, "bomb");
  const s = await createSession(profile, {
    mode: "game",
    game: "bomb",
    gameState: { level, shields: cfg.shields },
    smartKind: "mixed",
    count: cfg.bombs_per_level,
    difficulty: bombDifficulty(level),
    timed: true,
    secondsPerQuestion: bombSeconds(cfg, level, profile.timer_setting),
    feedbackMode: "immediate",
    types: BOMB_TYPES,
    ttsLanguages: input.ttsLanguages,
    questionBuilder: buildBombQuestions,
  });
  const minimum = Math.min(5, cfg.bombs_per_level);
  if (s.questionCount < minimum) {
    await adminClient().from("quiz_sessions").update({ status: "abandoned" }).eq("id", s.sessionId);
    throw new UserError(
      "Defuse the Bomb needs at least 5 bombs, and your words only made " +
        `${s.questionCount}. Add a few more words, or a starter pack, so there are synonyms and opposites to play with.`,
      "not_enough_words",
    );
  }
  await track(profile.id, "game_started", { game: "bomb", level });
  return { sessionId: s.sessionId };
}

export async function finishBomb(profile: Profile, sessionId: string): Promise<SessionOutcome> {
  const session = await loadGameSession(profile.id, sessionId, "bomb");
  if (session.status === "completed" && session.outcome) return session.outcome as unknown as SessionOutcome;
  const cfg = (await getConfig()).games.bomb;
  const { data: answers } = await adminClient().from("user_answers").select("is_correct").eq("session_id", sessionId).eq("owner_id", profile.id);
  const rows = answers ?? [];
  const wrong = rows.filter((a) => !a.is_correct).length;
  const info = bombInfo(session, wrong)!;
  const cleared = !info.exploded && rows.length >= session.question_count;
  const outcome = await completeSession(profile, sessionId, {
    awards: cleared ? [{ reason: "bomb_level", reference_id: sessionId, amount: cfg.level_clear_xp }] : [],
    game: {
      kind: "bomb",
      level: info.level,
      cleared,
      exploded: info.exploded,
      defused: rows.length - wrong,
      bombs: session.question_count,
      mistakes: wrong,
      shields: info.shields,
    },
  });
  await track(profile.id, "game_finished", { game: "bomb", level: info.level, cleared });
  return outcome;
}

// ---------------------------------------------------------------------------
// Word Rain
// ---------------------------------------------------------------------------

interface RainState {
  wave: number;
  waves_total: number;
  word_ids: string[];
  seed: number;
  combo: number;
  max_combo: number;
  wrong_taps: number;
  locked_until: number;
}

export interface RainDrop {
  id: string;
  definition: string;
  spawnAt: number;
  fallMs: number;
  state: "pending" | "hit" | "miss";
}

export interface RainPublicState {
  sessionId: string;
  status: "playing" | "over";
  result: "floor_broken" | "survived" | null;
  wave: number;
  wavesTotal: number;
  floor: number;
  floorMax: number;
  score: number;
  combo: number;
  multiplier: number;
  maxCombo: number;
  hits: number;
  misses: number;
  serverNow: number;
  lockedUntil: number;
  buttons: { id: string; text: string }[];
  drops: RainDrop[];
}

export type RainTapOutcome = "hit" | "wrong" | "locked" | "over";

async function rainWords(ownerId: string, wordIds: string[]): Promise<RainWord[]> {
  const words = await loadEngineWords(ownerId, { wordIds });
  const byId = new Map(words.map((w) => [w.id, w]));
  return wordIds
    .map((id) => byId.get(id))
    .filter((w): w is NonNullable<typeof w> => !!w && w.ready && !/\s/.test(w.text.trim()) && w.text.length <= 24)
    .map((w) => {
      const senses = [...w.senses].sort((a, b) => Number(b.isContextSense) - Number(a.isContextSense) || b.confidence - a.confidence);
      return { id: w.id, text: w.text, definitions: senses.map((s) => s.definition).filter((d) => d && d.length <= 160) };
    })
    .filter((w) => w.definitions.length > 0);
}

export async function startRain(profile: Profile): Promise<{ sessionId: string }> {
  const ownerId = profile.id;
  const cfg = (await getConfig()).games.rain;
  const appCfg = await getConfig();
  const clock = await userClock(profile);
  const candidates = await loadCandidates(ownerId);
  const ids = selectWords(candidates, { kind: "mixed", count: Math.min(candidates.length, 24), now: clock.now, newCap: 1000, mix: appCfg.session.mix, fill: true });
  const seed = randomSeed();
  const words = shuffle(await rainWords(ownerId, ids), mulberry32(seed));
  if (words.length < 4) {
    throw new UserError("Word Rain needs at least 4 words with meanings. Add a few more words, or a starter pack.", "not_enough_words");
  }
  await abandonActiveGames(ownerId, "rain");
  const state: RainState = { wave: 0, waves_total: cfg.waves, word_ids: words.map((w) => w.id), seed, combo: 0, max_combo: 0, wrong_taps: 0, locked_until: 0 };
  const sessionId = crypto.randomUUID();
  const { error } = await adminClient().from("quiz_sessions").insert({
    id: sessionId,
    owner_id: ownerId,
    mode: "game",
    game: "rain",
    smart_kind: "mixed",
    difficulty: "easy",
    timed: false,
    feedback_mode: "immediate",
    question_count: 0,
    local_date: clock.today,
    expires_at: new Date(clock.now.getTime() + 2 * 3600_000).toISOString(),
    game_state: state as never,
  });
  if (error) throw error;
  await addWave(ownerId, sessionId, state, words, cfg, Date.now() + 2500);
  await track(ownerId, "game_started", { game: "rain" });
  return { sessionId };
}

/** Create the next wave once; concurrent callers lose the conditional update and stop. */
async function addWave(ownerId: string, sessionId: string, state: RainState, words: RainWord[], cfg: RainConfig, startAt: number): Promise<boolean> {
  const db = adminClient();
  const wave = state.wave + 1;
  const plan = planWave(words, wave, cfg, mulberry32(state.seed + wave * 7919));
  if (!plan) return false;
  const { data: claimed } = await db
    .from("quiz_sessions")
    .update({ game_state: { ...state, wave } as never })
    .eq("id", sessionId)
    .eq("status", "active")
    .eq("game_state->>wave", String(state.wave))
    .select("id");
  if (!claimed?.length) return false;

  const { fallMs, gapMs } = waveTiming(cfg, wave);
  const buttons = plan.buttons.map((b, i) => ({ id: `b${i + 1}`, text: b.text }));
  const questions: BuiltQuestion[] = plan.drops.map((d) => {
    const prompt: QuestionPrompt = { instruction: "Tap the word for this meaning.", definition: d.definition, wave, fallMs };
    const answer: AnswerKey = { kind: "option", optionId: buttons[d.button].id, display: d.wordText };
    return {
      type: "rain_drop",
      prompt,
      options: buttons,
      wordId: d.wordId,
      senseId: null,
      wordIds: [d.wordId],
      answer,
      explanation: `“${d.wordText}” means: ${d.definition}`,
      example: null,
      templateVersion: TEMPLATE_VERSION,
      isFirstExposure: false,
    };
  });
  const { count } = await db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", sessionId);
  const servedAt = questions.map((_, i) => new Date(startAt + i * gapMs).toISOString());
  await insertQuestions(ownerId, sessionId, questions, count ?? 0, null, servedAt);
  await db.from("quiz_sessions").update({ question_count: (count ?? 0) + questions.length }).eq("id", sessionId);
  return true;
}

type DropRow = { id: string; word_id: string | null; prompt: unknown; options: unknown; served_at: string | null };

async function loadRain(ownerId: string, sessionId: string) {
  const db = adminClient();
  const [session, { data: drops }, { data: answers }] = await Promise.all([
    loadGameSession(ownerId, sessionId, "rain"),
    db.from("quiz_questions").select("id, word_id, prompt, options, served_at").eq("session_id", sessionId).eq("owner_id", ownerId).order("position"),
    db.from("user_answers").select("question_id, is_correct, points").eq("session_id", sessionId).eq("owner_id", ownerId),
  ]);
  return { session, drops: (drops ?? []) as DropRow[], answers: answers ?? [] };
}

const promptOf = (d: DropRow) => (d.prompt ?? {}) as QuestionPrompt;

/** Record drops that have landed without a hit (by server time) as misses. Returns how many were new. */
async function settleMisses(profile: Profile, sessionId: string, drops: DropRow[], answered: Set<string>, cfg: RainConfig, now: number): Promise<number> {
  const landed = drops.filter(
    (d) => !answered.has(d.id) && d.served_at && dropPhase(now, Date.parse(d.served_at), promptOf(d).fallMs ?? cfg.first_fall_ms, cfg.grace_ms) === "landed",
  );
  if (!landed.length) return 0;
  const db = adminClient();
  const clock = await userClock(profile);
  const { data: keys } = await db.from("quiz_answer_keys").select("question_id, answer, explanation").in("question_id", landed.map((d) => d.id));
  const keyById = new Map((keys ?? []).map((k) => [k.question_id, k]));
  let added = 0;
  for (const d of landed) {
    const key = keyById.get(d.id);
    const result: AnswerResult = {
      questionId: d.id,
      recorded: true,
      feedbackHidden: false,
      grade: "wrong",
      isCorrect: false,
      note: "Missed: it reached the ground.",
      correctAnswer: (key?.answer as AnswerKey | undefined)?.display,
      explanation: key?.explanation,
      xp: 0,
      points: 0,
    };
    const { error } = await db.from("user_answers").insert({
      question_id: d.id,
      session_id: sessionId,
      owner_id: profile.id,
      word_id: d.word_id,
      submitted: { kind: "option", optionId: null } as never,
      is_correct: false,
      grade: "wrong",
      response_ms: promptOf(d).fallMs ?? cfg.first_fall_ms,
      points: 0,
      idempotency_key: `miss:${d.id}`,
      local_date: clock.today,
      result: result as never,
    });
    if (!error) {
      added++;
      answered.add(d.id);
    } else if (error.code !== "23505") throw error;
  }
  return added;
}

type RainView = Awaited<ReturnType<typeof loadRain>> & { now: number };

/** Load the game, settle landed drops as misses, and start the next wave when one is finished. */
async function rainView(profile: Profile, sessionId: string, cfg: RainConfig): Promise<RainView> {
  for (let attempt = 0; attempt < 3; attempt++) {
    const view = await loadRain(profile.id, sessionId);
    const { session, drops, answers } = view;
    const state = session.game_state as unknown as RainState;
    const now = Date.now();
    const answered = new Set(answers.map((a) => a.question_id));
    if (session.status === "active") {
      const newMisses = await settleMisses(profile, sessionId, drops, answered, cfg, now);
      if (newMisses) {
        await adminClient().from("quiz_sessions").update({ game_state: { ...state, combo: 0 } as never }).eq("id", sessionId);
        continue; // reload with the misses recorded
      }
      const misses = answers.filter((a) => !a.is_correct).length;
      const waveDrops = drops.filter((d) => promptOf(d).wave === state.wave);
      const waveDone = waveDrops.length > 0 && waveDrops.every((d) => answered.has(d.id));
      if (misses < cfg.floor && waveDone && state.wave < state.waves_total) {
        const words = await rainWords(profile.id, state.word_ids);
        await addWave(profile.id, sessionId, state, words, cfg, now + 1800);
        continue;
      }
    }
    return { ...view, now };
  }
  return { ...(await loadRain(profile.id, sessionId)), now: Date.now() };
}

/** Current state, after settling misses and (when a wave is finished) starting the next one. */
export async function rainState(profile: Profile, sessionId: string): Promise<RainPublicState> {
  const cfg = (await getConfig()).games.rain;
  const v = await rainView(profile, sessionId, cfg);
  return publicRainState(v.session, v.drops, v.answers, cfg, v.now);
}

function publicRainState(
  session: { id: string; status: string; game_state: unknown },
  drops: DropRow[],
  answers: { question_id: string; is_correct: boolean; points: number }[],
  cfg: RainConfig,
  now: number,
): RainPublicState {
  const state = session.game_state as RainState;
  const byQuestion = new Map(answers.map((a) => [a.question_id, a]));
  const hits = answers.filter((a) => a.is_correct).length;
  const misses = answers.length - hits;
  const waveDrops = drops.filter((d) => promptOf(d).wave === state.wave);
  const floorBroken = misses >= cfg.floor;
  const survived = !floorBroken && state.wave >= state.waves_total && waveDrops.length > 0 && waveDrops.every((d) => byQuestion.has(d.id));
  return {
    sessionId: session.id,
    status: floorBroken || survived || session.status !== "active" ? "over" : "playing",
    result: floorBroken ? "floor_broken" : survived ? "survived" : null,
    wave: state.wave,
    wavesTotal: state.waves_total,
    floor: Math.max(0, cfg.floor - misses),
    floorMax: cfg.floor,
    score: answers.reduce((a, r) => a + r.points, 0),
    combo: state.combo,
    multiplier: comboMultiplier(state.combo, cfg),
    maxCombo: state.max_combo,
    hits,
    misses,
    serverNow: now,
    lockedUntil: state.locked_until,
    buttons: (waveDrops[0]?.options as { id: string; text: string }[] | undefined) ?? [],
    drops: waveDrops.map((d) => {
      const a = byQuestion.get(d.id);
      return {
        id: d.id,
        definition: promptOf(d).definition ?? "",
        spawnAt: Date.parse(d.served_at!),
        fallMs: promptOf(d).fallMs ?? cfg.first_fall_ms,
        state: a ? (a.is_correct ? "hit" : "miss") : "pending",
      };
    }),
  };
}

/**
 * A tap on a word button. The server finds the lowest drop still falling
 * (by its own clock) whose answer is that button. A wrong tap breaks the
 * combo and locks the buttons briefly, so tapping everything doesn't pay.
 * Round trips: the game (with any retry of the same tap), the falling
 * drops' answer keys, then the answer and the combo written together.
 */
export async function rainTap(
  profile: Profile,
  input: { sessionId: string; buttonId: string; tapId: string },
): Promise<{ outcome: RainTapOutcome; dropId?: string; points?: number; state: RainPublicState }> {
  const db = adminClient();
  const cfg = (await getConfig()).games.rain;

  const [{ data: prior }, view] = await Promise.all([
    db.from("user_answers").select("question_id, owner_id, session_id, points").eq("idempotency_key", input.tapId).maybeSingle(),
    rainView(profile, input.sessionId, cfg),
  ]);
  const { session, drops, answers } = view;
  const current = publicRainState(session, drops, answers, cfg, view.now);
  if (prior) {
    if (prior.owner_id !== profile.id || prior.session_id !== input.sessionId) throw new UserError("Invalid tap.");
    return { outcome: "hit", dropId: prior.question_id, points: prior.points, state: current };
  }
  if (current.status !== "playing") return { outcome: "over", state: current };

  const now = Date.now();
  const state = session.game_state as unknown as RainState;
  if (now < state.locked_until) return { outcome: "locked", state: current };
  const withState = (next: RainState, extra: typeof answers = []) =>
    publicRainState({ ...session, game_state: next }, drops, [...answers, ...extra], cfg, now);

  const pendingIds = new Set(current.drops.filter((d) => d.state === "pending").map((d) => d.id));
  const falling = drops
    .filter((d) => pendingIds.has(d.id) && d.served_at && dropPhase(now, Date.parse(d.served_at), promptOf(d).fallMs ?? cfg.first_fall_ms, cfg.grace_ms) === "falling")
    .sort((a, b) => Date.parse(a.served_at!) - Date.parse(b.served_at!));
  let match: DropRow | undefined;
  let matchKey: { answer: AnswerKey; explanation: string } | undefined;
  if (falling.length) {
    const { data: keys } = await db.from("quiz_answer_keys").select("question_id, answer, explanation").in("question_id", falling.map((d) => d.id));
    const keyById = new Map((keys ?? []).map((k) => [k.question_id, { answer: k.answer as AnswerKey, explanation: k.explanation }]));
    match = falling.find((d) => {
      const k = keyById.get(d.id)?.answer;
      return k?.kind === "option" && k.optionId === input.buttonId;
    });
    if (match) matchKey = keyById.get(match.id);
  }

  if (!match) {
    const next = { ...state, combo: 0, wrong_taps: state.wrong_taps + 1, locked_until: now + cfg.wrong_tap_lockout_ms };
    await db.from("quiz_sessions").update({ game_state: next as never }).eq("id", session.id);
    return { outcome: "wrong", state: withState(next) };
  }

  const combo = state.combo + 1;
  const points = cfg.hit_points * comboMultiplier(combo, cfg);
  const clock = await userClock(profile);
  const result: AnswerResult = {
    questionId: match.id,
    recorded: true,
    feedbackHidden: false,
    grade: "correct",
    isCorrect: true,
    note: null,
    correctAnswer: matchKey?.answer.display,
    explanation: matchKey?.explanation,
    xp: 0,
    points,
  };
  const next = { ...state, combo, max_combo: Math.max(state.max_combo, combo) };
  const [{ error }] = await Promise.all([
    db.from("user_answers").insert({
      question_id: match.id,
      session_id: session.id,
      owner_id: profile.id,
      word_id: match.word_id,
      submitted: { kind: "option", optionId: input.buttonId } as never,
      is_correct: true,
      grade: "correct",
      response_ms: Math.max(0, now - Date.parse(match.served_at!)),
      points,
      idempotency_key: input.tapId,
      local_date: clock.today,
      result: result as never,
    }),
    db.from("quiz_sessions").update({ game_state: next as never }).eq("id", session.id),
  ]);
  if (error) {
    if (error.code !== "23505") throw error;
    // Another tap claimed this drop a moment earlier: no points, and the combo stays as it was.
    await db.from("quiz_sessions").update({ game_state: state as never }).eq("id", session.id);
    return { outcome: "locked", state: await rainState(profile, input.sessionId) };
  }
  const after = withState(next, [{ question_id: match.id, is_correct: true, points }]);
  // The wave's last drop: load again so the next wave starts right away.
  if (after.drops.every((d) => d.state !== "pending")) return { outcome: "hit", dropId: match.id, points, state: await rainState(profile, input.sessionId) };
  return { outcome: "hit", dropId: match.id, points, state: after };
}

export async function finishRain(profile: Profile, sessionId: string): Promise<SessionOutcome> {
  const session = await loadGameSession(profile.id, sessionId, "rain");
  if (session.status === "completed" && session.outcome) return session.outcome as unknown as SessionOutcome;
  const cfg = (await getConfig()).games.rain;
  const state = await rainState(profile, sessionId);
  const outcome = await completeSession(profile, sessionId, {
    awards: state.hits > 0 ? [{ reason: "game_rain", reference_id: sessionId, amount: Math.min(cfg.max_xp, state.hits) }] : [],
    game: {
      kind: "rain",
      result: state.result ?? "quit",
      wave: state.wave,
      wavesTotal: state.wavesTotal,
      hits: state.hits,
      misses: state.misses,
      score: state.score,
      maxCombo: state.maxCombo,
    },
  });
  await track(profile.id, "game_finished", { game: "rain", result: state.result ?? "quit", score: state.score });
  return outcome;
}

/** Recent games for the Games page. */
export async function recentGames(ownerId: string, limit = 8) {
  const { data } = await adminClient()
    .from("quiz_sessions")
    .select("id, game, outcome, completed_at")
    .eq("owner_id", ownerId)
    .not("game", "is", null)
    .eq("status", "completed")
    .order("completed_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map((s) => ({ id: s.id, game: s.game as GameKind, completedAt: s.completed_at, game_outcome: (s.outcome as unknown as SessionOutcome | null)?.game ?? null, xp: (s.outcome as unknown as SessionOutcome | null)?.totalXp ?? 0 }));
}

/** Idempotency key for a tap, so a retried request isn't counted twice. */
export function tapKey(sessionId: string, clientTapId: string): string {
  return `tap:${sessionId}:${clientTapId}`;
}
