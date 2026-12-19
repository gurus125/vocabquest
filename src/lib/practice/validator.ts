import { answerKey, findWholeWord } from "@/lib/text/normalize";
import { sharesStem } from "@/lib/text/inflection";
import type { BuiltQuestion, EngineSense, EngineWord } from "./types";

/**
 * Question quality validator (section 6.6). A question that fails is dropped
 * and the generator tries another type; if every type fails the word is skipped.
 */
export interface ValidationContext {
  target: EngineWord | null;
  sense: EngineSense | null;
  sessionWords: EngineWord[];
}

export interface ValidationResult {
  ok: boolean;
  reasons: string[];
}

export const BLANK = "____";

export function validateQuestion(q: BuiltQuestion, ctx: ValidationContext): ValidationResult {
  const reasons: string[] = [];
  const lang = ctx.target?.language ?? "en";

  if (!q.templateVersion) reasons.push("missing template version");
  if (q.type !== "matching" && !q.wordId) reasons.push("missing source word");

  // Options must be unique after normalisation.
  if (q.options.length > 0) {
    const keys = q.options.map((o) => answerKey(o.text, lang));
    if (new Set(keys).size !== keys.length) reasons.push("duplicate options");
    if (q.options.some((o) => !o.text.trim())) reasons.push("empty option");
    const ids = q.options.map((o) => o.id);
    if (new Set(ids).size !== ids.length) reasons.push("duplicate option ids");
  }

  if (q.answer.kind === "option") {
    const optionId = q.answer.optionId;
    const matches = q.options.filter((o) => o.id === optionId);
    if (matches.length !== 1) reasons.push("answer must match exactly one option");
    if (q.options.length < (q.type === "which_sense" ? 2 : 3)) reasons.push("too few options");

    // Exactly one defensible answer: no other option may also be right.
    if (ctx.target && ctx.sense) {
      const t = ctx.target;
      const s = ctx.sense;
      const others = q.options.filter((o) => o.id !== optionId);
      const synonymKeys = new Set(s.synonyms.map((x) => answerKey(x, lang)));
      for (const o of others) {
        const k = answerKey(o.text, lang);
        if (["reverse_mcq", "fill_blank", "collocation"].includes(q.type)) {
          if (k === answerKey(t.text, lang)) reasons.push("distractor equals the answer word");
          if (synonymKeys.has(k)) reasons.push("distractor is a synonym of the answer");
          if (sharesStem(o.text, t.text)) reasons.push("distractor shares the answer's stem");
          // Another session word whose sense lists the target as a synonym could also fit.
          const otherWord = ctx.sessionWords.find((w) => answerKey(w.text, lang) === k);
          if (otherWord && otherWord.senses.some((os) => os.synonyms.some((x) => answerKey(x, lang) === answerKey(t.text, lang)))) {
            reasons.push("another session word could also fit");
          }
        }
        if (q.type === "meaning_mcq" || q.type === "which_sense") {
          if (q.type === "meaning_mcq" && t.senses.some((ts) => ts !== s && answerKey(ts.definition) === k)) {
            reasons.push("distractor is another sense of the same word");
          }
        }
        if (q.type === "synonym_mcq" && synonymKeys.has(k)) reasons.push("two synonyms offered");
        if (q.type === "antonym_mcq" && s.antonyms.some((x) => answerKey(x, lang) === k)) reasons.push("two antonyms offered");
      }
    }
  }

  if (q.type === "antonym_mcq") {
    if (!ctx.sense || ctx.sense.antonyms.length === 0) reasons.push("no reliable antonym");
    else if (ctx.sense.confidence < 0.7) reasons.push("antonym sense has low confidence");
  }

  if (q.type === "fill_blank" || q.type === "which_sense") {
    const sentence = q.prompt.sentence ?? "";
    if (!sentence.trim()) reasons.push("missing sentence");
    if (q.type === "fill_blank") {
      const blanks = sentence.split(BLANK).length - 1;
      if (blanks !== 1) reasons.push("sentence must contain exactly one blank");
      const answerText = q.answer.kind === "typed" ? q.answer.target : q.answer.kind === "option" ? q.answer.display : "";
      if (answerText && findWholeWord(sentence, answerText)) reasons.push("sentence still contains the answer");
      if (answerText) {
        for (const token of sentence.split(/[^\p{L}\p{N}'-]+/u)) {
          if (token && token.length >= 4 && sharesStem(token, answerText)) {
            reasons.push("sentence contains a derivative of the answer");
            break;
          }
        }
      }
      if (q.answer.kind === "typed" && ctx.target && ctx.sense) {
        const tKey = answerKey(ctx.target.text, lang);
        const synonymKeys = new Set(ctx.sense.synonyms.map((x) => answerKey(x, lang)));
        for (const w of ctx.sessionWords) {
          if (w.id === ctx.target.id) continue;
          const k = answerKey(w.text, lang);
          if (synonymKeys.has(k) || w.senses.some((ws) => ws.synonyms.some((x) => answerKey(x, lang) === tKey))) {
            reasons.push("another session word could also fit the blank");
            break;
          }
        }
      }
    }
  }

  if (q.answer.kind === "typed" && !q.answer.target.trim()) reasons.push("missing typed answer");

  if (q.type === "matching") {
    if (q.answer.kind !== "matching") reasons.push("matching question needs matching key");
    else {
      const left = q.prompt.left ?? [];
      const pairs = Object.keys(q.answer.pairs).length;
      if (pairs < 4 || pairs > 5) reasons.push("matching needs 4–5 pairs");
      if (left.length !== pairs) reasons.push("left items do not match pairs");
      const rightKeys = q.options.map((o) => answerKey(o.text));
      if (new Set(rightKeys).size !== rightKeys.length) reasons.push("duplicate matching options");
      const leftKeys = left.map((o) => answerKey(o.text));
      if (new Set(leftKeys).size !== leftKeys.length) reasons.push("duplicate matching items");
    }
  }

  return { ok: reasons.length === 0, reasons };
}
