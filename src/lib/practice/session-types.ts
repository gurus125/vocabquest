import type { Grade, Option, QuestionPrompt, QuestionType } from "@/lib/practice/types";

/** Session types shared by server code and client components (no secrets). */
export interface PublicQuestion {
  id: string;
  position: number;
  type: QuestionType;
  prompt: QuestionPrompt;
  options: Option[];
  servedAt: string;
  timeLimitMs: number | null;
  isReask: boolean;
}

export interface SessionProgress {
  answered: number;
  total: number;
  correct: number;
  score: number;
  xp: number;
}

export interface AnswerResult {
  questionId: string;
  recorded: true;
  feedbackHidden: boolean;
  grade?: Grade;
  isCorrect?: boolean;
  note?: string | null;
  correctAnswer?: string | Record<string, string>;
  /** Option questions: which option was right (revealed after answering). */
  correctOptionId?: string;
  explanation?: string;
  example?: string | null;
  perItem?: Record<string, boolean>;
  xp?: number;
  points?: number;
  timedOut?: boolean;
  reaskAdded?: boolean;
}

export interface Award {
  reason: string;
  reference_id: string;
  amount: number;
}

export interface SessionOutcome {
  awards: Award[];
  answerXp: number;
  totalXp: number;
  streak: { current: number; extended: boolean; freezeEarned: boolean };
  goal: { met: boolean; justMet: boolean; progress: number; target: number; type: string };
  achievements: { id: string; name: string; icon: string }[];
  level: { before: number; after: number };
  battle?: Record<string, unknown>;
  /** Games: what happened (bomb level cleared or exploded, rain score and waves). */
  game?: Record<string, unknown>;
}
