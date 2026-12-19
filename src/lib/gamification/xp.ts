import type { Grade } from "@/lib/practice/types";

/** XP rules (section 8). Values come from scoring_config so they can be tuned. */
export interface XpConfig {
  correct: number;
  close: number;
  after_cap: number;
  full_xp_answers_per_word_per_day: number;
  speed_bonus_max: number;
  perfect_quiz: number;
  perfect_quiz_min_questions: number;
  daily_goal: number;
  daily_challenge: number;
  review_cleared: number;
  battle_victory: number;
  battle_victories_rewarded_per_day: number;
  level_size: number;
}

export const DEFAULT_XP: XpConfig = {
  correct: 10,
  close: 5,
  after_cap: 2,
  full_xp_answers_per_word_per_day: 2,
  speed_bonus_max: 5,
  perfect_quiz: 30,
  perfect_quiz_min_questions: 10,
  daily_goal: 20,
  daily_challenge: 25,
  review_cleared: 15,
  battle_victory: 30,
  battle_victories_rewarded_per_day: 5,
  level_size: 500,
};

export interface AnswerXpInput {
  grade: Grade;
  /** Correct/close answers already rewarded with full XP for this word today. */
  fullRewardsToday: number;
  timed: boolean;
  /** Fraction of the time limit remaining (0..1) – timed sessions only. */
  remainingFraction: number;
}

export interface AnswerXp {
  base: number;
  speed: number;
  total: number;
  capped: boolean;
}

export function answerXp(input: AnswerXpInput, cfg: XpConfig = DEFAULT_XP): AnswerXp {
  if (input.grade === "wrong") return { base: 0, speed: 0, total: 0, capped: false };
  const capped = input.fullRewardsToday >= cfg.full_xp_answers_per_word_per_day;
  const base = capped ? cfg.after_cap : input.grade === "close" ? cfg.close : cfg.correct;
  // Speed bonus only in timed sessions and battles, correct answers only.
  const speed =
    input.timed && input.grade === "correct"
      ? Math.round(cfg.speed_bonus_max * Math.min(1, Math.max(0, input.remainingFraction)))
      : 0;
  return { base, speed, total: base + speed, capped };
}

/** Battle points – the same rules for the user and the AI opponent. */
export function battlePoints(correct: boolean, remainingFraction: number, cfg: XpConfig = DEFAULT_XP): number {
  if (!correct) return 0;
  return cfg.correct + Math.round(cfg.speed_bonus_max * Math.min(1, Math.max(0, remainingFraction)));
}

export interface PerfectQuizInput {
  mode: string;
  questionCount: number;
  correctCount: number;
  answeredCount: number;
  /** A perfect bonus was already paid for an identical question set in the last 24 h. */
  sameSetRewardedRecently: boolean;
}

export function perfectQuizEligible(i: PerfectQuizInput, cfg: XpConfig = DEFAULT_XP): boolean {
  return (
    i.mode === "normal" &&
    i.questionCount >= cfg.perfect_quiz_min_questions &&
    i.answeredCount === i.questionCount &&
    i.correctCount === i.questionCount &&
    !i.sameSetRewardedRecently
  );
}

export function levelFor(totalXp: number, cfg: XpConfig = DEFAULT_XP): { level: number; intoLevel: number; toNext: number; progress: number } {
  const size = Math.max(1, cfg.level_size);
  const level = Math.floor(totalXp / size) + 1;
  const intoLevel = totalXp % size;
  return { level, intoLevel, toNext: size - intoLevel, progress: intoLevel / size };
}
