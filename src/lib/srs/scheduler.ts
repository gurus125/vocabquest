import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type Grade } from "ts-fsrs";
import { RECALL_TYPES, type Grade as AnswerGrade, type QuestionType } from "@/lib/practice/types";

/**
 * FSRS scheduling (section 10). One card per word; only the first exposure of
 * a word in a session updates its schedule.
 */

export type LearningStatus = "new" | "learning" | "review" | "mastered";

export interface ProgressRow {
  stability: number;
  difficulty: number;
  due_at: string;
  reps: number;
  lapses: number;
  state: number;
  scheduled_days: number;
  learning_steps: number;
  elapsed_days: number;
  last_review_at: string | null;
  attempts: number;
  correct: number;
  successful_reviews: number;
  recent_results: boolean[];
  accuracy: number;
}

export const EMPTY_PROGRESS: ProgressRow = {
  stability: 0,
  difficulty: 0,
  due_at: new Date(0).toISOString(),
  reps: 0,
  lapses: 0,
  state: State.New,
  scheduled_days: 0,
  learning_steps: 0,
  elapsed_days: 0,
  last_review_at: null,
  attempts: 0,
  correct: 0,
  successful_reviews: 0,
  recent_results: [],
  accuracy: 0,
};

export interface RatingInput {
  grade: AnswerGrade;
  questionType: QuestionType;
  responseMs: number;
  /** User's 75th-percentile response time ("slow" threshold). */
  slowMs: number | null;
  /** User's median response time ("fast" threshold for Easy). */
  fastMs: number | null;
  /** True when the answer was typed (recall) rather than chosen. */
  typed: boolean;
}

/**
 * Section 10.1 mapping:
 *   wrong -> Again; correct but slow (top 25% of the user's times) or 'close' -> Hard;
 *   correct recognition -> Good; correct, fast, recall (typed) -> Easy.
 */
export function ratingFor(input: RatingInput): Grade {
  if (input.grade === "wrong") return Rating.Again;
  if (input.grade === "close") return Rating.Hard;
  if (input.slowMs !== null && input.responseMs > input.slowMs) return Rating.Hard;
  const recall = input.typed || RECALL_TYPES.includes(input.questionType);
  if (recall && input.fastMs !== null && input.responseMs <= input.fastMs) return Rating.Easy;
  return Rating.Good;
}

export function percentile(values: number[], p: number): number | null {
  if (values.length < 10) return null;
  const s = [...values].sort((a, b) => a - b);
  const idx = Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1));
  return s[idx];
}

export interface SchedulerParams {
  w?: number[];
  requestRetention?: number;
  enableFuzz?: boolean;
}

export function makeScheduler(params: SchedulerParams = {}) {
  return fsrs(
    generatorParameters({
      request_retention: params.requestRetention ?? 0.9,
      maximum_interval: 365 * 3,
      enable_fuzz: params.enableFuzz ?? true,
      enable_short_term: true,
      ...(params.w ? { w: params.w } : {}),
    }),
  );
}

export function rowToCard(row: ProgressRow | null, now: Date): Card {
  if (!row || row.reps === 0) return createEmptyCard(now);
  return {
    due: new Date(row.due_at),
    stability: row.stability,
    difficulty: row.difficulty,
    elapsed_days: row.elapsed_days,
    scheduled_days: row.scheduled_days,
    learning_steps: row.learning_steps,
    reps: row.reps,
    lapses: row.lapses,
    state: row.state as State,
    last_review: row.last_review_at ? new Date(row.last_review_at) : undefined,
  };
}

export interface ReviewOutcome {
  progress: ProgressRow;
  log: {
    rating: number;
    state: number;
    stability: number;
    difficulty: number;
    elapsed_days: number;
    scheduled_days: number;
  };
}

/** Apply one scheduling review (first exposure in a session). */
export function applyReview(
  row: ProgressRow | null,
  rating: Grade,
  isCorrect: boolean,
  now: Date,
  params: SchedulerParams = {},
): ReviewOutcome {
  const f = makeScheduler(params);
  const card = rowToCard(row, now);
  const elapsedDays = card.last_review ? Math.max(0, (now.getTime() - card.last_review.getTime()) / 86_400_000) : 0;
  const { card: next } = f.next(card, now, rating);
  const prev = row ?? EMPTY_PROGRESS;
  const recent = [...prev.recent_results, isCorrect].slice(-5);
  const attempts = prev.attempts + 1;
  const correct = prev.correct + (isCorrect ? 1 : 0);
  return {
    progress: {
      stability: next.stability,
      difficulty: next.difficulty,
      due_at: next.due.toISOString(),
      reps: next.reps,
      lapses: next.lapses,
      state: next.state,
      scheduled_days: next.scheduled_days,
      learning_steps: next.learning_steps,
      elapsed_days: next.elapsed_days,
      last_review_at: now.toISOString(),
      attempts,
      correct,
      successful_reviews: prev.successful_reviews + (isCorrect ? 1 : 0),
      recent_results: recent,
      accuracy: attempts ? correct / attempts : 0,
    },
    log: {
      rating,
      state: card.state,
      stability: card.stability,
      difficulty: card.difficulty,
      elapsed_days: elapsedDays,
      scheduled_days: next.scheduled_days,
    },
  };
}

/** Practice-only answer (repeat within a session): stats change, schedule does not. */
export function applyPracticeOnly(row: ProgressRow | null, isCorrect: boolean): ProgressRow {
  const prev = row ?? EMPTY_PROGRESS;
  const attempts = prev.attempts + 1;
  const correct = prev.correct + (isCorrect ? 1 : 0);
  return { ...prev, attempts, correct, accuracy: correct / attempts };
}

/** Interval in days between last review and due date. */
export function intervalDays(row: ProgressRow): number {
  if (!row.last_review_at) return 0;
  return (new Date(row.due_at).getTime() - new Date(row.last_review_at).getTime()) / 86_400_000;
}

/**
 * Section 5.6 status rules:
 *   New: never answered. Learning: < 3 successful reviews or interval < 1 day.
 *   Review: interval 1–20 days. Mastered: interval 21+ and >= 4 of last 5 correct.
 */
export function deriveStatus(row: ProgressRow | null, override: LearningStatus | null = null): LearningStatus {
  if (override) return override;
  if (!row || row.attempts === 0) return "new";
  const interval = intervalDays(row);
  if (row.successful_reviews < 3 || interval < 1) return "learning";
  const lastFiveCorrect = row.recent_results.slice(-5).filter(Boolean).length;
  if (interval >= 21 && lastFiveCorrect >= 4) return "mastered";
  if (interval >= 21) return "review";
  return "review";
}

/** Manual 'Mastered' pushes the next review further out without deleting history. */
export function pushOutForMastered(row: ProgressRow | null, now: Date): Pick<ProgressRow, "due_at"> {
  const minDue = now.getTime() + 21 * 86_400_000;
  const current = row ? new Date(row.due_at).getTime() : 0;
  return { due_at: new Date(Math.max(minDue, current)).toISOString() };
}

/** Priority for due reviews: most overdue relative to interval, then lapses, then lowest accuracy. */
export function reviewPriority(row: ProgressRow, now: Date): number {
  const due = new Date(row.due_at).getTime();
  const interval = Math.max(1, intervalDays(row));
  const overdueRatio = (now.getTime() - due) / 86_400_000 / interval;
  return overdueRatio * 1000 + row.lapses * 10 + (1 - row.accuracy);
}

export { Rating, State };
