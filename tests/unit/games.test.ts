import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { buildQuestion } from "@/lib/practice/generator";
import { validateQuestion } from "@/lib/practice/validator";
import { BOMB_TYPES } from "@/lib/practice/types";
import { DEFAULT_GAMES } from "@/lib/games/config";
import { bombDifficulty, bombSeconds, buildBombQuestions } from "@/lib/games/bomb";
import { bombInstruction } from "@/lib/games/instructions";
import { comboMultiplier, dropPhase, planWave, waveTiming, type RainWord } from "@/lib/games/rain";
import { samplePool, word } from "./fixtures";

const opts = (seed = 1, difficulty: "easy" | "medium" | "hard" = "easy") => ({ difficulty, allowedTypes: BOMB_TYPES, ttsLanguages: [], rng: mulberry32(seed) });

describe("odd one out", () => {
  const clear = word("clear", "Easy to understand.", { synonyms: ["lucid", "plain", "explicit"], antonyms: ["obscure"] });

  it("groups the word with two synonyms and makes its antonym the odd one", () => {
    const q = buildQuestion("odd_one_out", clear, clear.senses[0], samplePool(), opts())!;
    expect(q.options).toHaveLength(4);
    expect(q.options.map((o) => o.text)).toContain("clear");
    expect(q.answer).toMatchObject({ kind: "option", display: "obscure" });
    expect(q.options.find((o) => o.id === (q.answer as { optionId: string }).optionId)!.text).toBe("obscure");
    expect(q.explanation).toMatch(/all mean: Easy to understand\..*“obscure” means the opposite/);
    expect(validateQuestion(q, { target: clear, sense: clear.senses[0], sessionWords: [clear] }).ok).toBe(true);
  });

  it("needs two usable synonyms and a confident antonym", () => {
    const fewSynonyms = word("vague", "Not clearly expressed.", { synonyms: ["unclear"], antonyms: ["precise"] });
    const noAntonym = word("lucid", "Expressed clearly.", { synonyms: ["clear", "plain"] });
    const unsure = word("murky", "Dark and dirty.", { synonyms: ["muddy", "cloudy"], antonyms: ["clear"], confidence: 0.5 });
    for (const w of [fewSynonyms, noAntonym]) expect(buildQuestion("odd_one_out", w, w.senses[0], samplePool(), opts())).toBeNull();
    expect(buildBombQuestions([unsure], samplePool(), { ...opts(), allowedTypes: ["odd_one_out"] }, 1)).toEqual([]);
  });
});

describe("Defuse the Bomb", () => {
  it("shortens the fuse each level, with more time for players who asked for it", () => {
    const cfg = DEFAULT_GAMES.bomb;
    expect([1, 2, 3, 6, 7, 20].map((l) => bombSeconds(cfg, l, "normal"))).toEqual([20, 18, 16, 10, 8, 8]);
    expect(bombSeconds(cfg, 1, "extended")).toBe(30);
    expect(bombSeconds(cfg, 1, "off")).toBe(40);
    expect([1, 2, 3, 5, 6].map(bombDifficulty)).toEqual(["easy", "easy", "medium", "medium", "hard"]);
  });

  it("fills a level by cycling words, never the same word twice in a row, varying types", () => {
    const pool = samplePool();
    const words = pool.slice(0, 4);
    const qs = buildBombQuestions(words, pool, opts(7), 10);
    expect(qs).toHaveLength(10);
    for (const q of qs) {
      expect(BOMB_TYPES).toContain(q.type);
      expect(q.options.length).toBeGreaterThanOrEqual(3);
      expect(q.options.length).toBeLessThanOrEqual(4);
    }
    for (let i = 1; i < qs.length; i++) expect(qs[i].wordId).not.toBe(qs[i - 1].wordId);
    const byWord = new Map<string, string[]>();
    for (const q of qs) byWord.set(q.wordId!, [...(byWord.get(q.wordId!) ?? []), q.type]);
    for (const types of byWord.values()) expect(new Set(types).size).toBe(types.length);
    // Only a word's first bomb counts as its first exposure (reviews are scheduled once).
    const seen = new Set<string>();
    for (const q of qs) {
      expect(q.isFirstExposure).toBe(!seen.has(q.wordId!));
      seen.add(q.wordId!);
    }
  });

  it("stops when the words run out of question types", () => {
    const onlyMeaning = [word("alpha", "First letter."), word("beta", "Second letter."), word("gamma", "Third letter.")];
    const qs = buildBombQuestions(onlyMeaning, samplePool(), opts(), 10);
    expect(qs.length).toBe(3);
    expect(qs.every((q) => q.type === "reverse_mcq")).toBe(true);
  });

  it("words each instruction the way the wires need", () => {
    expect(bombInstruction({ type: "antonym_mcq", prompt: { instruction: "", word: "clear", definition: "easy to understand" } })).toEqual({
      label: "Cut the antonym of",
      subject: "“clear: easy to understand”",
    });
    expect(bombInstruction({ type: "synonym_mcq", prompt: { instruction: "", word: "vivid" } }).subject).toBe("“vivid”");
    expect(bombInstruction({ type: "reverse_mcq", prompt: { instruction: "", definition: "full of light" } })).toEqual({ label: "Cut the word that means", subject: "“full of light”" });
    expect(bombInstruction({ type: "odd_one_out", prompt: { instruction: "" } }).label).toBe("Cut the odd one out");
  });
});

describe("Word Rain", () => {
  const cfg = DEFAULT_GAMES.rain;
  const words: RainWord[] = [
    { id: "a", text: "frugal", definitions: ["Careful with money."] },
    { id: "b", text: "candid", definitions: ["Truthful and straightforward; frank."] },
    { id: "c", text: "lethargic", definitions: ["Sluggish and lacking energy."] },
    { id: "d", text: "verbose", definitions: ["Using more words than needed."] },
    { id: "e", text: "terse", definitions: ["Using few words."] },
    { id: "f", text: "thrifty", definitions: ["Careful with money."] },
  ];

  it("falls faster each wave, down to a floor", () => {
    const t = [1, 2, 3, 8, 30].map((w) => waveTiming(cfg, w));
    expect(t[0]).toEqual({ fallMs: 9000, gapMs: 2200 });
    for (let i = 1; i < t.length; i++) expect(t[i].fallMs).toBeLessThanOrEqual(t[i - 1].fallMs);
    expect(t[4]).toEqual({ fallMs: cfg.min_fall_ms, gapMs: cfg.min_gap_ms });
  });

  it("multiplies points for combos, capped", () => {
    expect([0, 1, 2, 3, 5, 6, 9, 50].map((c) => comboMultiplier(c, cfg))).toEqual([1, 1, 1, 2, 2, 3, 4, 4]);
  });

  it("plans fair waves: every button answered, no repeats in a row, no shared meanings", () => {
    for (let wave = 1; wave <= 8; wave++) {
      const plan = planWave(words, wave, cfg, mulberry32(wave))!;
      expect(plan.buttons).toHaveLength(4);
      expect(plan.drops).toHaveLength(cfg.drops_per_wave);
      expect(new Set(plan.drops.map((d) => d.button)).size).toBe(4);
      for (let i = 1; i < plan.drops.length; i++) expect(plan.drops[i].button).not.toBe(plan.drops[i - 1].button);
      const onButtons = new Set(plan.buttons.map((b) => b.wordId));
      expect(onButtons.has("a") && onButtons.has("f")).toBe(false); // both mean "Careful with money."
      for (const d of plan.drops) expect(plan.buttons[d.button].wordId).toBe(d.wordId);
    }
    expect(planWave(words, 1, cfg, mulberry32(3))).toEqual(planWave(words, 1, cfg, mulberry32(3)));
    expect(planWave(words.slice(0, 1), 1, cfg, mulberry32(1))).toBeNull();
  });

  it("judges drops by time with a network allowance", () => {
    expect(dropPhase(700, 1000, 5000, 200)).toBe("waiting");
    expect(dropPhase(799, 1000, 5000, 200)).toBe("waiting");
    expect(dropPhase(800, 1000, 5000, 200)).toBe("falling"); // 200 ms early still counts
    expect(dropPhase(6200, 1000, 5000, 200)).toBe("falling");
    expect(dropPhase(6201, 1000, 5000, 200)).toBe("landed");
  });
});
