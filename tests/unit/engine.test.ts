import { describe, expect, it } from "vitest";
import { mulberry32 } from "@/lib/random";
import { buildQuestion, collocationPartner, generateSession, questionForWord } from "@/lib/practice/generator";
import { validateQuestion, BLANK } from "@/lib/practice/validator";
import { pickDistractors } from "@/lib/practice/distractors";
import { PHASE2_TYPES, PHASE5_TYPES, type BuiltQuestion, type QuestionType } from "@/lib/practice/types";
import { answerKey } from "@/lib/text/normalize";
import { samplePool, word } from "./fixtures";

const ALL_TYPES: QuestionType[] = [...PHASE2_TYPES, ...PHASE5_TYPES];
const opts = (seed = 1, difficulty: "easy" | "medium" | "hard" = "medium") => ({
  difficulty,
  allowedTypes: ALL_TYPES,
  ttsLanguages: ["en"],
  rng: mulberry32(seed),
});

describe("distractors (section 6.5)", () => {
  it("prefers same collection + same part of speech and never uses synonyms or shared stems", () => {
    const pool = samplePool();
    const target = pool[0]; // ephemeral
    const d = pickDistractors({ target, sense: target.senses[0], kind: "word", pool, difficulty: "medium", count: 3, rng: mulberry32(3) });
    expect(d).toHaveLength(3);
    for (const c of d) {
      expect(["fleeting", "transient", "ephemeral"]).not.toContain(c.text);
      expect(c.pos).toBe("adjective");
      expect(c.source).toBe("collection");
    }
  });
  it("falls back to other collections and then common words", () => {
    const target = word("solitary", "Done or existing alone.", { listId: "x" });
    const other = word("jovial", "Cheerful and friendly.", { listId: "y" });
    const d = pickDistractors({ target, sense: target.senses[0], kind: "word", pool: [target, other], difficulty: "medium", count: 3, rng: mulberry32(1) });
    expect(d[0].source).toBe("other");
    expect(d.slice(1).every((x) => x.source === "common")).toBe(true);
  });
  it("never uses another sense of the same word as a wrong definition", () => {
    const pool = samplePool();
    const bank = pool.find((w) => w.text === "bank")!;
    for (let seed = 0; seed < 30; seed++) {
      const d = pickDistractors({ target: bank, sense: bank.senses[0], kind: "definition", pool, difficulty: "medium", count: 3, rng: mulberry32(seed) });
      expect(d.map((x) => x.definition)).not.toContain("The land along the side of a river.");
    }
  });
});

describe("question generation and validation (sections 6.2, 6.6)", () => {
  it("produces valid questions of every supported type across many seeds", () => {
    const pool = samplePool();
    const seen = new Set<QuestionType>();
    for (let seed = 0; seed < 60; seed++) {
      for (const w of pool) {
        const q = questionForWord(w, pool, pool, opts(seed, (["easy", "medium", "hard"] as const)[seed % 3]));
        expect(q).not.toBeNull();
        const sense = w.senses.find((s) => s.id === q!.senseId) ?? w.senses[0];
        const v = validateQuestion(q!, { target: w, sense, sessionWords: pool });
        expect(v.reasons).toEqual([]);
        seen.add(q!.type);
      }
    }
    for (const t of ["meaning_mcq", "reverse_mcq", "fill_blank", "synonym_mcq", "antonym_mcq", "type_word", "which_sense", "collocation", "listen_spell"] as QuestionType[]) {
      expect(seen.has(t), t).toBe(true);
    }
  });

  it("MCQ options are unique, include exactly one answer and are 3-4 long", () => {
    const pool = samplePool();
    for (let seed = 0; seed < 40; seed++) {
      const w = pool[seed % pool.length];
      const q = buildQuestion("reverse_mcq", w, w.senses[0], pool, opts(seed));
      expect(q).not.toBeNull();
      const keys = q!.options.map((o) => answerKey(o.text));
      expect(new Set(keys).size).toBe(keys.length);
      expect(q!.answer.kind).toBe("option");
      if (q!.answer.kind === "option") {
        const id = q!.answer.optionId;
        expect(q!.options.filter((o) => o.id === id)).toHaveLength(1);
      }
    }
  });

  it("fill-in-the-blank sentences never contain the answer", () => {
    const pool = samplePool();
    for (let seed = 0; seed < 30; seed++) {
      for (const w of pool) {
        const q = buildQuestion("fill_blank", w, w.senses[0], pool, opts(seed, "hard"));
        if (!q) continue;
        expect(q.prompt.sentence).toContain(BLANK);
        expect(q.prompt.sentence!.toLowerCase()).not.toMatch(new RegExp(`\\b${w.text}\\b`));
        expect(q.answer.kind).toBe("typed");
      }
    }
  });

  it("validator rejects antonym questions without a reliable antonym", () => {
    const w = word("solitary", "Done alone.", { antonyms: [] });
    const q = buildQuestion("antonym_mcq", w, w.senses[0], samplePool(), opts());
    expect(q).toBeNull();
    const low = word("odd", "Strange.", { antonyms: ["normal"], confidence: 0.5 });
    const fake: BuiltQuestion = {
      type: "antonym_mcq",
      prompt: { instruction: "x", word: "odd" },
      options: [
        { id: "o1", text: "normal" },
        { id: "o2", text: "blue" },
        { id: "o3", text: "fast" },
      ],
      answer: { kind: "option", optionId: "o1", display: "normal" },
      wordId: low.id,
      senseId: low.senses[0].id,
      wordIds: [low.id],
      explanation: "",
      example: null,
      templateVersion: "t1",
      isFirstExposure: true,
    };
    expect(validateQuestion(fake, { target: low, sense: low.senses[0], sessionWords: [low] }).reasons).toContain("antonym sense has low confidence");
  });

  it("validator rejects duplicate options and two defensible answers", () => {
    const pool = samplePool();
    const w = pool[0];
    const q: BuiltQuestion = {
      type: "reverse_mcq",
      prompt: { instruction: "x", definition: w.senses[0].definition },
      options: [
        { id: "o1", text: "ephemeral" },
        { id: "o2", text: "Fleeting" },
        { id: "o3", text: "candid" },
        { id: "o4", text: "candid " },
      ],
      answer: { kind: "option", optionId: "o1", display: "ephemeral" },
      wordId: w.id,
      senseId: w.senses[0].id,
      wordIds: [w.id],
      explanation: "",
      example: null,
      templateVersion: "t1",
      isFirstExposure: true,
    };
    const v = validateQuestion(q, { target: w, sense: w.senses[0], sessionWords: pool });
    expect(v.reasons).toContain("duplicate options");
    expect(v.reasons).toContain("distractor is a synonym of the answer");
  });

  it("extracts collocation partners", () => {
    expect(collocationPartner("make a decision", "decision")).toBe("make");
    expect(collocationPartner("difficult decision", "decision")).toBe("difficult");
    expect(collocationPartner("a very hard decision", "decision")).toBeNull();
  });

  it("builds a session with matching, no duplicate words, and skips unsupported words", () => {
    const pool = samplePool();
    const extra = [
      word("jovial", "Cheerful and friendly.", { examples: [{ text: "He was in a jovial mood.", targetForm: "jovial" }], synonyms: ["cheerful"] }),
      word("lucid", "Expressed clearly; easy to understand.", { examples: [{ text: "She gave a lucid explanation.", targetForm: "lucid" }], synonyms: ["clear"] }),
      word("tenacious", "Not giving up easily.", { examples: [{ text: "A tenacious player never quits.", targetForm: "tenacious" }], synonyms: ["persistent"] }),
    ];
    const all = [...pool, ...extra];
    const s = generateSession(all, all, 8, { ...opts(7, "easy") });
    expect(s.questions.length).toBe(8);
    const matching = s.questions.filter((q) => q.type === "matching");
    expect(matching).toHaveLength(1);
    const wordIds = s.questions.flatMap((q) => q.wordIds);
    expect(new Set(wordIds).size).toBe(wordIds.length);
  });

  it("does not offer listen-and-spell without a device voice", () => {
    const pool = samplePool();
    for (let seed = 0; seed < 40; seed++) {
      const q = questionForWord(pool[1], pool, pool, { ...opts(seed, "hard"), ttsLanguages: [] });
      expect(q?.type).not.toBe("listen_spell");
    }
  });
});
