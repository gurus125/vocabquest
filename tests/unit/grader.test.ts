import { describe, expect, it } from "vitest";
import { gradeAnswer, gradeTyped } from "@/lib/practice/grader";
import type { AnswerKey } from "@/lib/practice/types";
import { answerKey, editDistance, findWholeWord, normalizeKey, stripAccents } from "@/lib/text/normalize";
import { candidateBaseForms, inflectionsOf, isInflectionOf, sharesStem, suggestBaseForm } from "@/lib/text/inflection";

const typed = (target: string, base = target, baseAsked = true, language = "en"): Extract<AnswerKey, { kind: "typed" }> => ({
  kind: "typed",
  target,
  base,
  baseAsked,
  wordFamily: [],
  language,
  display: target,
});

describe("normalisation", () => {
  it("normalises case, whitespace and unicode", () => {
    expect(normalizeKey("  Cafe\u0301 ")).toBe(normalizeKey("café"));
    expect(answerKey("  Hello!  ")).toBe("hello");
    expect(stripAccents("crème brûlée")).toBe("creme brulee");
  });
  it("computes edit distance with transpositions", () => {
    expect(editDistance("receive", "recieve")).toBe(1);
    expect(editDistance("kitten", "sitting")).toBe(3);
  });
  it("finds whole words only", () => {
    expect(findWholeWord("The bank is closed", "bank")?.match).toBe("bank");
    expect(findWholeWord("The banker is here", "bank")).toBeNull();
    expect(findWholeWord("It's well-known", "well-known")?.match).toBe("well-known");
  });
});

describe("inflection helpers", () => {
  it("detects inflections", () => {
    expect(candidateBaseForms("running")).toContain("run");
    expect(candidateBaseForms("studies")).toContain("study");
    expect(inflectionsOf("run")).toContain("running");
    expect(isInflectionOf("decisions", "decision")).toBe(true);
    expect(isInflectionOf("went", "go")).toBe(true);
    expect(suggestBaseForm("running")).toBe("run");
    expect(suggestBaseForm("bank")).toBeNull();
  });
  it("detects shared stems", () => {
    expect(sharesStem("ephemeral", "ephemerally")).toBe(true);
    expect(sharesStem("bank", "river")).toBe(false);
  });
});

describe("typed answer grading (section 6.4)", () => {
  it("ignores case and surrounding spaces at every difficulty", () => {
    for (const d of ["easy", "medium", "hard"] as const) {
      expect(gradeTyped(typed("Ephemeral"), "  ephemeral ", d, "type_word").grade).toBe("correct");
    }
  });
  it("missing accents: close on easy/medium, wrong with note on hard", () => {
    const k = typed("café", "café", true, "fr");
    expect(gradeTyped(k, "cafe", "easy", "type_word")).toMatchObject({ grade: "close", isCorrect: true });
    expect(gradeTyped(k, "cafe", "medium", "type_word")).toMatchObject({ grade: "close" });
    const hard = gradeTyped(k, "cafe", "hard", "type_word");
    expect(hard.grade).toBe("wrong");
    expect(hard.note).toMatch(/accents/);
  });
  it("one-letter typo on 6+ letter words: close on easy/medium, wrong on hard", () => {
    const k = typed("meticulous");
    expect(gradeTyped(k, "meticulus", "easy", "type_word").grade).toBe("close");
    expect(gradeTyped(k, "metciulous", "medium", "type_word").grade).toBe("close");
    expect(gradeTyped(k, "meticulus", "hard", "type_word").grade).toBe("wrong");
    // short words get no typo tolerance
    expect(gradeTyped(typed("bank"), "bonk", "easy", "type_word").grade).toBe("wrong");
    // two typos is wrong
    expect(gradeTyped(k, "meticlus", "easy", "type_word").grade).toBe("wrong");
  });
  it("inflected form when the base form is asked: accepted on easy/medium, wrong on hard", () => {
    const k = typed("decide");
    expect(gradeTyped(k, "decided", "easy", "type_word").grade).toBe("correct");
    expect(gradeTyped(k, "deciding", "medium", "type_word").grade).toBe("correct");
    expect(gradeTyped(k, "decided", "hard", "type_word").grade).toBe("wrong");
  });
  it("fill-in-the-blank: easy accepts target or base; medium/hard need the target form", () => {
    const k = typed("running", "run", false);
    expect(gradeTyped(k, "running", "easy", "fill_blank").grade).toBe("correct");
    expect(gradeTyped(k, "run", "easy", "fill_blank").grade).toBe("correct");
    expect(gradeTyped(k, "run", "medium", "fill_blank").grade).toBe("wrong");
    expect(gradeTyped(k, "running", "hard", "fill_blank").grade).toBe("correct");
    expect(gradeTyped(k, "runing", "hard", "fill_blank").grade).toBe("wrong");
  });
  it("empty answers are wrong", () => {
    expect(gradeTyped(typed("bank"), "   ", "easy", "type_word").grade).toBe("wrong");
  });
});

describe("option and matching grading", () => {
  it("grades options by id only", () => {
    const k: AnswerKey = { kind: "option", optionId: "o2", display: "x" };
    expect(gradeAnswer(k, { kind: "option", optionId: "o2" }, "easy", "meaning_mcq").isCorrect).toBe(true);
    expect(gradeAnswer(k, { kind: "option", optionId: "o1" }, "easy", "meaning_mcq").isCorrect).toBe(false);
    expect(gradeAnswer(k, { kind: "typed", text: "x" }, "easy", "meaning_mcq").isCorrect).toBe(false);
  });
  it("grades matching per item", () => {
    const k: AnswerKey = { kind: "matching", pairs: { l1: "r2", l2: "r1" }, display: {} };
    const good = gradeAnswer(k, { kind: "matching", pairs: { l1: "r2", l2: "r1" } }, "easy", "matching");
    expect(good.isCorrect).toBe(true);
    const bad = gradeAnswer(k, { kind: "matching", pairs: { l1: "r2", l2: "r2" } }, "easy", "matching");
    expect(bad.isCorrect).toBe(false);
    expect(bad.perItem).toEqual({ l1: true, l2: false });
  });
});
