import { answerKey } from "@/lib/text/normalize";
import { shuffle, type Rng } from "@/lib/random";
import type { RainConfig } from "./config";

/** How fast wave `wave` (1-based) falls: each wave is quicker, down to a floor. */
export function waveTiming(cfg: RainConfig, wave: number): { fallMs: number; gapMs: number } {
  const n = Math.max(0, wave - 1);
  return {
    fallMs: Math.round(Math.max(cfg.min_fall_ms, cfg.first_fall_ms * cfg.fall_factor ** n)),
    gapMs: Math.round(Math.max(cfg.min_gap_ms, cfg.first_gap_ms * cfg.gap_factor ** n)),
  };
}

/** Combo multiplier: x1 for the first two hits in a row, then +1 every three hits, capped. */
export function comboMultiplier(combo: number, cfg: RainConfig): number {
  return Math.min(cfg.max_combo_multiplier, 1 + Math.floor(Math.max(0, combo) / 3));
}

export interface RainWord {
  id: string;
  text: string;
  /** The word's meanings, most common first. */
  definitions: string[];
}

export interface PlannedDrop {
  wordId: string;
  wordText: string;
  definition: string;
  /** Index into the wave's buttons. */
  button: number;
}

export interface PlannedWave {
  buttons: { wordId: string; text: string }[];
  drops: PlannedDrop[];
}

/**
 * Plan a wave from the session's words: `words_per_wave` buttons, rotating
 * through the list so every word gets airtime, and `drops_per_wave` falling
 * meanings. Every button is the answer at least once, the same word never
 * falls twice in a row, and no two buttons share a meaning (which would make
 * a drop ambiguous). Returns null if the words can't make a fair wave.
 */
export function planWave(words: RainWord[], wave: number, cfg: RainConfig, rng: Rng): PlannedWave | null {
  const usable = words.filter((w) => w.definitions.some((d) => d.trim()));
  const size = Math.min(cfg.words_per_wave, usable.length);
  if (size < 2) return null;

  // Rotate through the list, half a wave at a time, skipping meaning clashes.
  const start = ((wave - 1) * Math.max(1, Math.floor(size / 2))) % usable.length;
  const picked: { word: RainWord; definition: string }[] = [];
  const meanings = new Set<string>();
  const texts = new Set<string>();
  for (let i = 0; i < usable.length && picked.length < size; i++) {
    const word = usable[(start + i) % usable.length];
    const definition = word.definitions.map((d) => d.trim()).find((d) => d && !meanings.has(answerKey(d)));
    if (!definition || texts.has(answerKey(word.text))) continue;
    meanings.add(answerKey(definition));
    texts.add(answerKey(word.text));
    picked.push({ word, definition });
  }
  if (picked.length < 2) return null;

  const order = shuffle(picked, rng);
  const buttons = order.map((p) => ({ wordId: p.word.id, text: p.word.text }));
  const sequence: number[] = shuffle(
    order.map((_, i) => i),
    rng,
  );
  while (sequence.length < cfg.drops_per_wave) {
    const prev = sequence[sequence.length - 1];
    const choices = order.map((_, i) => i).filter((i) => i !== prev);
    sequence.push(choices[Math.floor(rng() * choices.length)]);
  }
  const drops = sequence.slice(0, Math.max(cfg.drops_per_wave, order.length)).map((b) => ({
    wordId: order[b].word.id,
    wordText: order[b].word.text,
    definition: order[b].definition,
    button: b,
  }));
  return { buttons, drops };
}

/** Where a drop is at time `now`: not yet spawned, falling, or landed (with the network grace). */
export function dropPhase(now: number, spawnAt: number, fallMs: number, graceMs: number): "waiting" | "falling" | "landed" {
  if (now < spawnAt - graceMs) return "waiting";
  if (now > spawnAt + fallMs + graceMs) return "landed";
  return "falling";
}
