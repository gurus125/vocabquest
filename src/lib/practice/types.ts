export type Difficulty = "easy" | "medium" | "hard";

export type QuestionType =
  | "meaning_mcq"
  | "reverse_mcq"
  | "fill_blank"
  | "synonym_mcq"
  | "antonym_mcq"
  | "type_word"
  | "matching"
  | "which_sense"
  | "collocation"
  | "listen_spell"
  | "odd_one_out"
  | "rain_drop";

export const PHASE2_TYPES: QuestionType[] = [
  "meaning_mcq",
  "reverse_mcq",
  "fill_blank",
  "synonym_mcq",
  "antonym_mcq",
  "type_word",
  "matching",
];
export const PHASE5_TYPES: QuestionType[] = ["which_sense", "collocation", "listen_spell"];

/** Defuse the Bomb: every type whose four options are single words (the wires). */
export const BOMB_TYPES: QuestionType[] = ["synonym_mcq", "antonym_mcq", "reverse_mcq", "odd_one_out"];

/** Typed (recall) question types – graded with the typed-answer rules. */
export const RECALL_TYPES: QuestionType[] = ["type_word", "listen_spell"];

export const QUESTION_TYPE_LABEL: Record<QuestionType, string> = {
  meaning_mcq: "Choose the meaning",
  reverse_mcq: "Choose the word",
  fill_blank: "Fill in the blank",
  synonym_mcq: "Find the synonym",
  antonym_mcq: "Find the opposite",
  type_word: "Type the word",
  matching: "Match the pairs",
  which_sense: "Which sense?",
  collocation: "Natural partner",
  listen_spell: "Listen and spell",
  odd_one_out: "Odd one out",
  rain_drop: "Word Rain",
};

export const TEMPLATE_VERSION = "t1";

/** A sense as the question engine sees it (from DB rows or the user's meaning). */
export interface EngineSense {
  id: string | null; // null => synthesised from the user's own meaning
  key: string;
  partOfSpeech: string;
  definition: string;
  confidence: number;
  isContextSense: boolean;
  synonyms: string[];
  antonyms: string[];
  examples: { text: string; targetForm: string }[];
}

export interface EngineWord {
  id: string;
  text: string;
  language: string;
  listId: string;
  difficulty: Difficulty | null;
  cefr: string | null;
  senses: EngineSense[];
  collocations: string[];
  wordFamily: string[];
  /** True when the word has at least one real or user-provided sense. */
  ready: boolean;
}

export interface Option {
  id: string;
  text: string;
  lang?: string;
}

export interface QuestionPrompt {
  /** Main instruction, e.g. "What does this word mean?" */
  instruction: string;
  word?: string;
  wordLang?: string;
  definition?: string;
  partOfSpeech?: string;
  sentence?: string; // with "____" for blanks
  hint?: string;
  /** Text spoken by the device voice for listen_spell. */
  speak?: string;
  /** matching: left-hand items */
  left?: Option[];
  mode?: "options" | "typed";
  difficulty?: Difficulty;
  /** Word Rain drops: which wave, and how long the drop takes to fall. */
  wave?: number;
  fallMs?: number;
}

/** Answer key – stored server-side only, never sent before submission. */
export type AnswerKey =
  | { kind: "option"; optionId: string; display: string }
  | {
      kind: "typed";
      /** The form that must be typed (target form / canonical word). */
      target: string;
      /** Base form (for "base form accepted" rules). */
      base: string;
      /** Whether the base form is what's being asked (type_word) */
      baseAsked: boolean;
      wordFamily: string[];
      language: string;
      display: string;
    }
  | { kind: "matching"; pairs: Record<string, string>; display: Record<string, string> };

export interface BuiltQuestion {
  type: QuestionType;
  prompt: QuestionPrompt;
  options: Option[];
  wordId: string | null;
  senseId: string | null;
  wordIds: string[];
  answer: AnswerKey;
  explanation: string;
  example: string | null;
  templateVersion: string;
  isFirstExposure: boolean;
}

export type Grade = "correct" | "close" | "wrong";

export interface GradeResult {
  grade: Grade;
  isCorrect: boolean;
  note: string | null;
  /** matching only: per-left-item correctness */
  perItem?: Record<string, boolean>;
}

export type SubmittedAnswer =
  | { kind: "option"; optionId: string | null }
  | { kind: "typed"; text: string }
  | { kind: "matching"; pairs: Record<string, string> };
