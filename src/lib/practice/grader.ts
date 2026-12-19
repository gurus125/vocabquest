import { answerKey, editDistance, stripAccents } from "@/lib/text/normalize";
import { inflectionsOf } from "@/lib/text/inflection";
import type { AnswerKey, Difficulty, GradeResult, QuestionType, SubmittedAnswer } from "./types";

/**
 * Server-side grading. Implements the typed-answer table in section 6.4:
 *
 * | Rule                                  | Easy             | Medium           | Hard                 |
 * | Case and surrounding spaces ignored   | yes              | yes              | yes                  |
 * | Missing accents                       | close + note     | close + note     | wrong + note         |
 * | One-letter typo (6+ letters)          | close            | close            | wrong                |
 * | Inflected form when base is asked     | accepted         | accepted         | wrong                |
 * | Fill-in-the-blank typed               | target or base   | target form      | target, exact        |
 */
export function gradeAnswer(
  key: AnswerKey,
  submitted: SubmittedAnswer,
  difficulty: Difficulty,
  type: QuestionType,
): GradeResult {
  if (key.kind === "option") {
    const ok = submitted.kind === "option" && submitted.optionId === key.optionId;
    return { grade: ok ? "correct" : "wrong", isCorrect: ok, note: null };
  }
  if (key.kind === "matching") {
    const given = submitted.kind === "matching" ? submitted.pairs : {};
    const perItem: Record<string, boolean> = {};
    let all = true;
    for (const [left, right] of Object.entries(key.pairs)) {
      const ok = given[left] === right;
      perItem[left] = ok;
      if (!ok) all = false;
    }
    return { grade: all ? "correct" : "wrong", isCorrect: all, note: null, perItem };
  }
  const text = submitted.kind === "typed" ? submitted.text : "";
  return gradeTyped(key, text, difficulty, type);
}

export function gradeTyped(
  key: Extract<AnswerKey, { kind: "typed" }>,
  rawInput: string,
  difficulty: Difficulty,
  type: QuestionType,
): GradeResult {
  const lang = key.language || "en";
  const input = answerKey(rawInput, lang);
  if (!input) return { grade: "wrong", isCorrect: false, note: null };

  const target = answerKey(key.target, lang);
  const base = answerKey(key.base, lang);

  // Forms accepted as fully correct.
  const accepted = new Set<string>([target]);
  if (type === "fill_blank" && difficulty === "easy") accepted.add(base);
  if (type === "type_word") accepted.add(base);

  if (accepted.has(input)) return { grade: "correct", isCorrect: true, note: null };

  // Inflected form when the base form is asked (type_word only; spelling and
  // fill-in-the-blank need the exact form).
  if (key.baseAsked && type === "type_word" && lang.startsWith("en")) {
    const inflected = inflectionsOf(base).map((f) => answerKey(f, lang));
    if (inflected.includes(input)) {
      if (difficulty === "hard") {
        return { grade: "wrong", isCorrect: false, note: `We asked for the base form "${key.base}".` };
      }
      return { grade: "correct", isCorrect: true, note: `Accepted. The base form is "${key.base}".` };
    }
  }

  // Missing accents.
  const strippedInput = stripAccents(input);
  for (const form of accepted) {
    if (stripAccents(form) === strippedInput && form !== input) {
      if (difficulty === "hard") {
        return { grade: "wrong", isCorrect: false, note: `Check the accents: "${displayFor(form, key)}".` };
      }
      return { grade: "close", isCorrect: true, note: `Almost – mind the accents: "${displayFor(form, key)}".` };
    }
  }

  // One-letter typo on words of 6+ letters.
  if (difficulty !== "hard") {
    for (const form of accepted) {
      if ([...form].length >= 6 && editDistance(stripAccents(form), strippedInput) === 1) {
        return { grade: "close", isCorrect: true, note: `Close – the spelling is "${displayFor(form, key)}".` };
      }
    }
  }

  return { grade: "wrong", isCorrect: false, note: null };
}

function displayFor(form: string, key: Extract<AnswerKey, { kind: "typed" }>): string {
  if (answerKey(key.target, key.language) === form) return key.target;
  if (answerKey(key.base, key.language) === form) return key.base;
  return form;
}
