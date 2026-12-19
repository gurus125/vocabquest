import { mulberry32, type Rng } from "@/lib/random";
import { battlePoints, DEFAULT_XP, type XpConfig } from "@/lib/gamification/xp";
import type { Difficulty } from "@/lib/practice/types";

/**
 * Seeded, pre-computed AI opponent (section 7.2).
 * The full timeline is computed when the battle starts, before the user
 * answers anything, so the opponent can never react to the user. The same
 * seed + inputs always produce the same timeline.
 */
export type OpponentLevel = "beginner" | "intermediate" | "expert" | "rival";

export interface OpponentConfig {
  beginner: { accuracy: number; min_ms: number; max_ms: number };
  intermediate: { accuracy: number; min_ms: number; max_ms: number };
  expert: { accuracy: number; min_ms: number; max_ms: number };
  rival: { accuracy_spread: number; unlock_after_battles: number; default_accuracy: number; default_median_ms: number };
  adjust: { hard: number; easy: number; typed: number };
  nervousness: { level: OpponentLevel; penalty: number; last_questions: number };
  seconds_per_question: number;
  question_count: number;
  elo_k: number;
}

export const DEFAULT_OPPONENTS: OpponentConfig = {
  beginner: { accuracy: 0.55, min_ms: 7000, max_ms: 12000 },
  intermediate: { accuracy: 0.72, min_ms: 4000, max_ms: 8000 },
  expert: { accuracy: 0.88, min_ms: 2000, max_ms: 5000 },
  rival: { accuracy_spread: 0.05, unlock_after_battles: 3, default_accuracy: 0.7, default_median_ms: 6000 },
  adjust: { hard: -0.1, easy: 0.05, typed: -0.05 },
  nervousness: { level: "expert", penalty: 0.05, last_questions: 2 },
  seconds_per_question: 20,
  question_count: 10,
  elo_k: 32,
};

export interface BattleQuestionInfo {
  difficulty: Difficulty;
  typed: boolean;
}

export interface RivalStats {
  accuracy: number;
  medianMs: number;
}

export interface SimulationInput {
  seed: number;
  level: OpponentLevel;
  questions: BattleQuestionInfo[];
  secondsPerQuestion: number;
  /** Required for the rival level: the user's recent battle stats. */
  rival?: RivalStats | null;
  /**
   * The user's expected accuracy (from history) – used only for the
   * nervousness rule, since the real answers are not known in advance.
   */
  expectedUserAccuracy?: number;
  config?: OpponentConfig;
  xp?: XpConfig;
}

export interface TimelineEvent {
  index: number;
  correct: boolean;
  /** Time spent on this question. */
  ms: number;
  /** Milliseconds from battle start when the answer lands. */
  at: number;
  points: number;
  accuracyUsed: number;
}

export interface ResolvedParams {
  accuracy: number;
  minMs: number;
  maxMs: number;
}

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function resolveParams(level: OpponentLevel, rng: Rng, cfg: OpponentConfig, rival?: RivalStats | null): ResolvedParams {
  if (level === "rival") {
    const r = rival ?? { accuracy: cfg.rival.default_accuracy, medianMs: cfg.rival.default_median_ms };
    const spread = cfg.rival.accuracy_spread;
    const accuracy = clamp(r.accuracy + (rng() * 2 - 1) * spread, 0.2, 0.97);
    return { accuracy, minMs: Math.round(r.medianMs * 0.75), maxMs: Math.round(r.medianMs * 1.25) };
  }
  const p = cfg[level];
  return { accuracy: p.accuracy, minMs: p.min_ms, maxMs: p.max_ms };
}

/** Triangular distribution skewed towards the faster end – feels human. */
export function skewedTime(rng: Rng, min: number, max: number): number {
  const mode = min + (max - min) * 0.35;
  const u = rng();
  const c = (mode - min) / (max - min);
  const x = u < c ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
  return Math.round(x);
}

export function simulateOpponent(input: SimulationInput): { params: ResolvedParams; timeline: TimelineEvent[] } {
  const cfg = input.config ?? DEFAULT_OPPONENTS;
  const xp = input.xp ?? DEFAULT_XP;
  const rng = mulberry32(input.seed);
  const params = resolveParams(input.level, rng, cfg, input.rival);
  const limitMs = input.secondsPerQuestion * 1000;
  const n = input.questions.length;
  const expectedUser = input.expectedUserAccuracy ?? 0.7;

  let at = 0;
  let aiScore = 0;
  let projectedUser = 0;
  const timeline: TimelineEvent[] = [];
  input.questions.forEach((q, index) => {
    let acc = params.accuracy;
    if (q.difficulty === "hard") acc += cfg.adjust.hard;
    if (q.difficulty === "easy") acc += cfg.adjust.easy;
    if (q.typed) acc += cfg.adjust.typed;

    // Nervousness: Expert loses a little accuracy at the very end when the
    // (pre-computed) race is level, keeping endings interesting but fair.
    const nerv = cfg.nervousness;
    if (input.level === nerv.level && index >= n - nerv.last_questions && Math.abs(aiScore - projectedUser) <= xp.correct) {
      acc -= nerv.penalty;
    }
    acc = clamp(acc, 0.05, 0.99);

    const correct = rng() < acc;
    const ms = Math.min(limitMs, skewedTime(rng, Math.min(params.minMs, limitMs), Math.min(params.maxMs, limitMs)));
    const remaining = 1 - ms / limitMs;
    const points = battlePoints(correct, remaining, xp);
    at += ms;
    aiScore += points;
    projectedUser += Math.round(expectedUser * (xp.correct + xp.speed_bonus_max / 2));
    timeline.push({ index, correct, ms, at, points, accuracyUsed: Math.round(acc * 1000) / 1000 });
  });
  return { params, timeline };
}

/** Events the client may see: only those whose time has passed. */
export function revealedEvents(timeline: TimelineEvent[], elapsedMs: number): TimelineEvent[] {
  return timeline.filter((e) => e.at <= elapsedMs);
}

export const OPPONENT_RATINGS: Record<Exclude<OpponentLevel, "rival">, number> = {
  beginner: 800,
  intermediate: 1100,
  expert: 1400,
};

/** Elo-style rival rating update. score: 1 win, 0.5 draw, 0 loss. */
export function updateRating(userRating: number, opponentRating: number, score: 0 | 0.5 | 1, k = 32): number {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - userRating) / 400));
  return Math.round(userRating + k * (score - expected));
}

export function outcomeFor(userScore: number, aiScore: number): "win" | "loss" | "draw" {
  if (userScore > aiScore) return "win";
  if (userScore < aiScore) return "loss";
  return "draw";
}
