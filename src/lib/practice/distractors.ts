import { answerKey, editDistance } from "@/lib/text/normalize";
import { sharesStem } from "@/lib/text/inflection";
import { COMMON_WORDS } from "./common-words";
import type { Difficulty, EngineSense, EngineWord } from "./types";
import { shuffle, type Rng } from "@/lib/random";

/**
 * Distractor selection (section 6.5).
 * Fallback order: (1) same collection + same part of speech, (2) the user's
 * other collections, (3) common words at a similar level. Distractors are never
 * synonyms of the answer in that sense and never share its stem. On Hard we
 * prefer candidates that are close (same level, similar spelling) but wrong.
 */
export interface DistractorCandidate {
  text: string;
  definition: string;
  pos: string;
  level: Difficulty | null;
  source: "collection" | "other" | "common";
  wordId: string | null;
}

export interface DistractorRequest {
  target: EngineWord;
  sense: EngineSense;
  /** "word": distractors are words; "definition": distractors are definitions. */
  kind: "word" | "definition";
  pool: EngineWord[];
  difficulty: Difficulty;
  count: number;
  rng: Rng;
  /** Extra normalised strings that must not appear (e.g. the correct option). */
  exclude?: string[];
}

const normPos = (p: string) => p.toLowerCase().replace(/[^a-z]/g, "").replace(/^adj$/, "adjective").replace(/^adv$/, "adverb");

export function candidatesFor(target: EngineWord, pool: EngineWord[]): DistractorCandidate[] {
  const out: DistractorCandidate[] = [];
  for (const w of pool) {
    if (w.id === target.id || !w.ready) continue;
    for (const s of w.senses) {
      out.push({
        text: w.text,
        definition: s.definition,
        pos: normPos(s.partOfSpeech),
        level: w.difficulty,
        source: w.listId === target.listId ? "collection" : "other",
        wordId: w.id,
      });
    }
  }
  for (const c of COMMON_WORDS) {
    out.push({ text: c.text, definition: c.definition, pos: c.pos, level: c.level, source: "common", wordId: null });
  }
  return out;
}

export function isForbiddenDistractor(c: DistractorCandidate, target: EngineWord, sense: EngineSense, poolById: Map<string, EngineWord>): boolean {
  const t = answerKey(target.text, target.language);
  const ct = answerKey(c.text, target.language);
  if (ct === t) return true;
  if (sharesStem(c.text, target.text)) return true;
  const syns = sense.synonyms.map((s) => answerKey(s, target.language));
  if (syns.includes(ct)) return true;
  // The candidate lists the target as its own synonym => also a defensible answer.
  if (c.wordId) {
    const w = poolById.get(c.wordId);
    if (w && w.senses.some((s) => s.synonyms.some((x) => answerKey(x, target.language) === t))) return true;
  }
  // Other senses of the same word must never be used as wrong definitions.
  if (target.senses.some((s) => answerKey(s.definition) === answerKey(c.definition))) return true;
  if (target.wordFamily.some((f) => answerKey(f) === ct)) return true;
  return false;
}

function closeness(c: DistractorCandidate, target: EngineWord): number {
  let score = 0;
  if (c.level && target.difficulty && c.level === target.difficulty) score += 2;
  const d = editDistance(c.text.toLowerCase(), target.text.toLowerCase());
  score += Math.max(0, 3 - d / 3);
  if (c.text[0]?.toLowerCase() === target.text[0]?.toLowerCase()) score += 1;
  return score;
}

export function pickDistractors(req: DistractorRequest): DistractorCandidate[] {
  const { target, sense, kind, pool, difficulty, count, rng } = req;
  const poolById = new Map(pool.map((w) => [w.id, w]));
  const pos = normPos(sense.partOfSpeech);
  const all = candidatesFor(target, pool).filter((c) => !isForbiddenDistractor(c, target, sense, poolById));

  const levelOk = (c: DistractorCandidate) =>
    !target.difficulty || !c.level || c.level === target.difficulty || difficulty !== "easy";

  const tiers: DistractorCandidate[][] = [
    all.filter((c) => c.source === "collection" && (!pos || c.pos === pos)),
    all.filter((c) => c.source === "other" && (!pos || c.pos === pos)),
    all.filter((c) => c.source === "common" && (!pos || c.pos === pos) && levelOk(c)),
    all.filter((c) => c.source !== "common" && pos && c.pos !== pos),
    all.filter((c) => c.source === "common" && (!pos || c.pos === pos)),
  ];

  const used = new Set<string>((req.exclude ?? []).map((e) => answerKey(e)));
  used.add(answerKey(kind === "word" ? target.text : sense.definition));
  const usedWords = new Set<string>([answerKey(target.text)]);
  const chosen: DistractorCandidate[] = [];

  for (const tier of tiers) {
    let ordered = shuffle(tier, rng);
    if (difficulty === "hard") ordered = ordered.sort((a, b) => closeness(b, target) - closeness(a, target));
    for (const c of ordered) {
      if (chosen.length >= count) break;
      const key = answerKey(kind === "word" ? c.text : c.definition);
      const wk = answerKey(c.text);
      if (used.has(key) || usedWords.has(wk)) continue;
      used.add(key);
      usedWords.add(wk);
      chosen.push(c);
    }
    if (chosen.length >= count) break;
  }
  return chosen;
}
