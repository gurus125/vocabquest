import { describe, expect, it } from "vitest";
import { default_w, forgetting_curve } from "ts-fsrs";
import { isDue, isNew, isWeak, selectWords, statusCounts, type Candidate } from "@/lib/srs/selection";
import { EMPTY_PROGRESS, type ProgressRow } from "@/lib/srs/scheduler";
import { MIN_PAIRS_PER_RATING, pretrainInitialStability, type FirstReviewPair } from "@/lib/srs/pretrain";
import { scrubContextFromPayload, type LexiconPayload } from "@/lib/ai/schema";
import { mulberry32 } from "@/lib/random";

const NOW = new Date("2026-12-19T12:00:00Z");
const MIX = { due: 0.6, weak: 0.25, new: 0.15 };

function progress(p: Partial<ProgressRow>): ProgressRow {
  return { ...EMPTY_PROGRESS, ...p };
}
function cand(id: string, p: Partial<ProgressRow> | null, extra: Partial<Candidate> = {}): Candidate {
  return { id, createdAt: `2026-12-01T00:00:${id.padStart(2, "0").slice(-2)}Z`, favourite: false, statusOverride: null, progress: p ? progress(p) : null, ...extra };
}
const dueWord = (id: string, daysOverdue = 1) =>
  cand(id, { reps: 2, attempts: 2, correct: 2, accuracy: 1, recent_results: [true, true], state: 2, stability: 3, due_at: new Date(NOW.getTime() - daysOverdue * 86_400_000).toISOString(), last_review_at: new Date(NOW.getTime() - 5 * 86_400_000).toISOString() });
const weakWord = (id: string) =>
  cand(id, { reps: 3, attempts: 5, correct: 2, accuracy: 0.4, lapses: 2, recent_results: [false, true, false, false, true], state: 2, stability: 2, due_at: new Date(NOW.getTime() + 3 * 86_400_000).toISOString() });
const futureWord = (id: string) =>
  cand(id, { reps: 3, attempts: 3, correct: 3, accuracy: 1, recent_results: [true, true, true], state: 2, stability: 20, due_at: new Date(NOW.getTime() + 9 * 86_400_000).toISOString() });

describe("word categories (Phase 5: weak-word detection)", () => {
  it("classifies due, new and weak words from real answer history", () => {
    expect(isDue(dueWord("a"), NOW)).toBe(true);
    expect(isDue(futureWord("b"), NOW)).toBe(false);
    expect(isNew(cand("c", null))).toBe(true);
    expect(isWeak(weakWord("d"))).toBe(true);
    expect(isWeak(futureWord("e"))).toBe(false);
    // One wrong answer is not enough evidence.
    expect(isWeak(cand("f", { attempts: 1, accuracy: 0, recent_results: [false] }))).toBe(false);
    // Recent slump on an otherwise accurate word.
    expect(isWeak(cand("g", { attempts: 20, accuracy: 0.8, recent_results: [true, false, false, false, true] }))).toBe(true);
  });

  it("counts statuses including a mastered override", () => {
    const counts = statusCounts([cand("a", null), cand("b", null, { statusOverride: "mastered" }), futureWord("c")]);
    expect(counts.new).toBe(1);
    expect(counts.mastered).toBe(1);
    expect(counts.new + counts.learning + counts.review + counts.mastered).toBe(3);
  });
});

describe("adaptive session mix (Phase 5)", () => {
  const pool = [
    ...Array.from({ length: 10 }, (_, i) => dueWord(`d${i}`, i + 1)),
    ...Array.from({ length: 6 }, (_, i) => weakWord(`w${i}`)),
    ...Array.from({ length: 6 }, (_, i) => cand(`n${i}`, null)),
    ...Array.from({ length: 4 }, (_, i) => futureWord(`f${i}`)),
  ];

  it("uses roughly 60% due, 25% weak and 15% new", () => {
    const ids = selectWords(pool, { kind: "mixed", count: 20, now: NOW, newCap: 10, mix: MIX, fill: true });
    expect(ids).toHaveLength(20);
    expect(new Set(ids).size).toBe(20);
    expect(ids.filter((x) => x.startsWith("d")).length).toBe(10); // 12 wanted, all 10 available
    expect(ids.filter((x) => x.startsWith("w")).length).toBeGreaterThanOrEqual(5);
    expect(ids.filter((x) => x.startsWith("n")).length).toBeGreaterThanOrEqual(3);
  });

  it("puts the most overdue reviews first", () => {
    const ids = selectWords(pool, { kind: "due", count: 3, now: NOW, newCap: 0, mix: MIX, fill: false });
    expect(ids[0]).toBe("d9");
    expect(ids.every((x) => x.startsWith("d"))).toBe(true);
  });

  it("respects the daily new-word cap", () => {
    const ids = selectWords(pool, { kind: "new", count: 10, now: NOW, newCap: 2, mix: MIX, fill: false });
    expect(ids).toEqual(["n0", "n1"]);
  });

  it("review sessions never pad with words that are not due", () => {
    const ids = selectWords(pool, { kind: "due", count: 30, now: NOW, newCap: 10, mix: MIX, fill: false });
    expect(ids).toHaveLength(10);
  });

  it("normal quizzes fill from other words when categories run short", () => {
    const small = [dueWord("d1"), futureWord("f1"), futureWord("f2")];
    const ids = selectWords(small, { kind: "mixed", count: 3, now: NOW, newCap: 0, mix: MIX, fill: true });
    expect(ids.sort()).toEqual(["d1", "f1", "f2"]);
  });

  it("weak practice orders by how weak a word is", () => {
    const a = weakWord("a");
    const b = cand("b", { reps: 3, attempts: 6, correct: 1, accuracy: 0.17, lapses: 4, recent_results: [false, false, false], state: 2, due_at: NOW.toISOString() });
    expect(selectWords([a, b], { kind: "weak", count: 2, now: NOW, newCap: 0, mix: MIX, fill: false })).toEqual(["b", "a"]);
  });
});

describe("FSRS parameter tuning from review logs (Phase 5)", () => {
  /** Simulate first→second review outcomes from known "true" stabilities. */
  function simulate(trueS: Record<number, number>, perRating: number, seed = 7): FirstReviewPair[] {
    const rng = mulberry32(seed);
    const pairs: FirstReviewPair[] = [];
    for (const rating of [1, 2, 3, 4]) {
      for (let i = 0; i < perRating; i++) {
        const elapsedDays = 0.5 + rng() * 10;
        const r = forgetting_curve(default_w as unknown as number[], elapsedDays, trueS[rating]);
        pairs.push({ firstRating: rating, elapsedDays, recalled: rng() < r });
      }
    }
    return pairs;
  }

  it("keeps defaults when there is too little data", () => {
    const res = pretrainInitialStability(simulate({ 1: 1, 2: 2, 3: 4, 4: 10 }, MIN_PAIRS_PER_RATING - 1));
    expect(res.w.slice(0, 4)).toEqual([...default_w].slice(0, 4));
    expect(Object.values(res.fitted).every((f) => f === null)).toBe(true);
  });

  it("moves initial stabilities towards the learner's real memory and lowers log loss", () => {
    const truth = { 1: 0.6, 2: 1.5, 3: 6, 4: 25 };
    const res = pretrainInitialStability(simulate(truth, 400));
    expect(res.logLossAfter).toBeLessThan(res.logLossBefore);
    // Monotonic: Again <= Hard <= Good <= Easy.
    for (let i = 1; i < 4; i++) expect(res.w[i]).toBeGreaterThanOrEqual(res.w[i - 1]);
    // Good-rated words: the fitted stability moves from the default towards 6 days.
    const before = Math.abs(default_w[2] - truth[3]);
    const after = Math.abs(res.w[2] - truth[3]);
    expect(after).toBeLessThan(before);
    // Only w[0..3] change.
    expect(res.w.slice(4)).toEqual([...default_w].slice(4));
  });
});

describe("shared lexicon cache never carries the user's own sentence", () => {
  const payload = {
    lemma: "bank",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "noun",
        definition: "the land beside a river",
        register: "neutral",
        usage_note: null,
        confidence: 0.9,
        synonyms: [],
        antonyms: [],
        antonym_note: null,
        collocations: [],
        examples: [
          { text: "We had a picnic on the river bank near Priya's house.", target_form: "bank" },
          { text: "They walked along the bank.", target_form: "bank" },
        ],
      },
    ],
  } as unknown as LexiconPayload;

  it("drops examples that repeat the context sentence", () => {
    const out = scrubContextFromPayload(payload, "We had a picnic on the river bank near Priya's house!");
    expect(out.senses[0].examples.map((e) => e.text)).toEqual(["They walked along the bank."]);
  });

  it("leaves payloads untouched without a context sentence", () => {
    expect(scrubContextFromPayload(payload, null)).toBe(payload);
  });
});
