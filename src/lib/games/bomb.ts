import { questionForWord, type GenerateOptions } from "@/lib/practice/generator";
import type { BuiltQuestion, Difficulty, EngineWord, QuestionType } from "@/lib/practice/types";
import type { BombConfig } from "./config";

/** Seconds per bomb: shorter each level, more for players who asked for extra time. */
export function bombSeconds(cfg: BombConfig, level: number, timerSetting: string): number {
  const base = Math.max(cfg.min_seconds, cfg.base_seconds - (Math.max(1, level) - 1) * cfg.seconds_step);
  const factor = timerSetting === "extended" ? 1.5 : timerSetting === "off" ? 2 : 1;
  return Math.round(base * factor);
}

/** Early levels show the meaning with each word; later ones use closer distractors. */
export function bombDifficulty(level: number): Difficulty {
  return level <= 2 ? "easy" : level <= 5 ? "medium" : "hard";
}

/**
 * One bomb per question, cycling through the selected words until the level
 * is full. A word never appears twice in a row, and a repeated word gets a
 * different question type (only its first question counts as first exposure,
 * so reviews are scheduled once).
 */
export function buildBombQuestions(selected: EngineWord[], pool: EngineWord[], opts: GenerateOptions, count: number): BuiltQuestion[] {
  const ready = selected.filter((w) => w.ready);
  const out: BuiltQuestion[] = [];
  if (ready.length === 0) return out;
  const counts = new Map<QuestionType, number>();
  const usedByWord = new Map<string, QuestionType[]>();
  const exhausted = new Set<string>();
  let last: string | null = null;
  for (let i = 0; out.length < count && exhausted.size < ready.length && i < count * 10 + ready.length * 10; i++) {
    const word = ready[i % ready.length];
    if (exhausted.has(word.id) || (word.id === last && ready.length - exhausted.size > 1)) continue;
    const used = usedByWord.get(word.id) ?? [];
    const q = questionForWord(word, pool, ready, opts, counts, used);
    if (!q || q.options.length < 3) {
      exhausted.add(word.id);
      continue;
    }
    out.push({ ...q, isFirstExposure: used.length === 0 });
    usedByWord.set(word.id, [...used, q.type]);
    counts.set(q.type, (counts.get(q.type) ?? 0) + 1);
    last = word.id;
  }
  return out;
}
