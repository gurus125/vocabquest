import { z } from "zod";
import { findWholeWord, normalizeKey } from "@/lib/text/normalize";

/**
 * Enrichment output contract (section 13.2). The API-facing schema is kept
 * simple (structured outputs); `checkEntry` applies the stricter rules after
 * parsing. Anything that fails is retried once, then marked failed or
 * needs_review.
 */
export const ExampleSchema = z.object({
  text: z.string(),
  target_form: z.string(),
});

export const SenseSchema = z.object({
  sense_id: z.string(),
  part_of_speech: z.string(),
  definition: z.string(),
  register: z.string(),
  usage_note: z.string().nullable(),
  confidence: z.number(),
  synonyms: z.array(z.string()),
  antonyms: z.array(z.string()),
  antonym_note: z.string().nullable(),
  collocations: z.array(z.string()),
  examples: z.array(ExampleSchema),
});

export const EntrySchema = z.object({
  input_index: z.number().int(),
  word: z.string(),
  language: z.string(),
  status: z.enum(["ok", "uncertain", "not_a_word", "misspelling"]),
  suggested_spelling: z.string().nullable(),
  ipa: z.string().nullable(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  cefr: z.string().nullable(),
  context_sense_id: z.string().nullable(),
  senses: z.array(SenseSchema),
  word_family: z.array(z.string()),
  memory_tip: z.string().nullable(),
  etymology: z.string().nullable(),
  translation: z.object({ lang: z.string(), text: z.string() }).nullable(),
});

export const BatchSchema = z.object({ entries: z.array(EntrySchema) });

export const SensePickSchema = z.object({
  context_sense_id: z.string().nullable(),
  confidence: z.number(),
  translation: z.object({ lang: z.string(), text: z.string() }).nullable(),
});

export type EnrichmentEntry = z.infer<typeof EntrySchema>;
export type EnrichmentSense = z.infer<typeof SenseSchema>;
export type SensePick = z.infer<typeof SensePickSchema>;

/** Canonical cached payload (no user-specific fields). */
export type LexiconPayload = Omit<EnrichmentEntry, "input_index" | "context_sense_id" | "translation"> & {
  translations: Record<string, string>;
};

export interface EntryCheck {
  ok: boolean;
  /** Hard failures: output unusable. */
  errors: string[];
  /** Soft issues: usable but should be reviewed by the user. */
  warnings: string[];
  cleaned: EnrichmentEntry | null;
}

const REGISTERS = new Set(["neutral", "formal", "informal", "literary", "technical", "dated", "offensive", "slang", "archaic"]);

/** Stricter validation and clean-up applied after schema parsing. */
export function checkEntry(entry: EnrichmentEntry, expectedWord: string, language: string): EntryCheck {
  const errors: string[] = [];
  const warnings: string[] = [];
  const e: EnrichmentEntry = structuredClone(entry);

  if (normalizeKey(e.word, language) !== normalizeKey(expectedWord, language) && e.status === "ok") {
    warnings.push("AI returned a different word form");
  }
  if (e.status === "not_a_word" || e.status === "misspelling") {
    warnings.push(e.status === "misspelling" ? "Possible misspelling" : "Not recognised as a word");
    return { ok: true, errors, warnings, cleaned: { ...e, senses: e.senses.slice(0, 6) } };
  }
  if (e.senses.length === 0) errors.push("no senses");
  if (e.senses.length > 8) e.senses = e.senses.slice(0, 8);

  const senseIds = new Set<string>();
  for (const s of e.senses) {
    if (!s.sense_id || senseIds.has(s.sense_id)) errors.push("duplicate or missing sense_id");
    senseIds.add(s.sense_id);
    s.definition = s.definition.trim();
    if (s.definition.length < 3 || s.definition.length > 400) errors.push(`sense ${s.sense_id}: bad definition length`);
    if (!(s.confidence >= 0 && s.confidence <= 1)) errors.push(`sense ${s.sense_id}: confidence out of range`);
    s.confidence = Math.min(1, Math.max(0, s.confidence || 0));
    if (!REGISTERS.has(s.register)) s.register = "neutral";
    const self = normalizeKey(expectedWord, language);
    s.synonyms = [...new Set(s.synonyms.map((x) => x.trim()).filter((x) => x && normalizeKey(x, language) !== self))].slice(0, 8);
    s.antonyms = [...new Set(s.antonyms.map((x) => x.trim()).filter((x) => x && normalizeKey(x, language) !== self))].slice(0, 6);
    if (s.antonyms.length === 0 && !s.antonym_note) s.antonym_note = "No direct antonym.";
    s.collocations = s.collocations.map((x) => x.trim()).filter(Boolean).slice(0, 8);
    // Every example must contain its stored target form (needed for fill-in-the-blank).
    const before = s.examples.length;
    s.examples = s.examples
      .map((x) => ({ text: x.text.trim(), target_form: x.target_form.trim() }))
      .filter((x) => x.text.length >= 8 && x.text.length <= 300 && x.target_form && !!findWholeWord(x.text, x.target_form))
      .slice(0, 3);
    if (s.examples.length < before) warnings.push(`sense ${s.sense_id}: dropped ${before - s.examples.length} invalid example(s)`);
    if (s.examples.length === 0) warnings.push(`sense ${s.sense_id}: no valid examples`);
    if (s.confidence < 0.6) warnings.push(`sense ${s.sense_id}: low confidence`);
  }
  if (e.context_sense_id && !senseIds.has(e.context_sense_id)) {
    warnings.push("context sense id not found");
    e.context_sense_id = null;
  }
  if (e.status === "uncertain") warnings.push("AI is uncertain about this word");
  e.word_family = [...new Set(e.word_family.map((x) => x.trim()).filter(Boolean))].slice(0, 10);

  return { ok: errors.length === 0, errors, warnings, cleaned: errors.length ? null : e };
}

/** Decide ready vs needs_review for a checked entry. */
export function statusForEntry(entry: EnrichmentEntry, warnings: string[], hadContext: boolean): "ready" | "needs_review" {
  if (entry.status !== "ok") return "needs_review";
  if (hadContext && entry.senses.length > 1 && !entry.context_sense_id) return "needs_review";
  if (warnings.some((w) => /low confidence|no valid examples|different word form/.test(w))) return "needs_review";
  return "ready";
}

export function toLexiconPayload(entry: EnrichmentEntry): LexiconPayload {
  const { input_index: _i, context_sense_id: _c, translation, ...rest } = entry;
  void _i;
  void _c;
  return { ...rest, translations: translation ? { [translation.lang]: translation.text } : {} };
}

/**
 * The shared cache must never carry a user's own sentence: drop any example
 * that repeats (or is contained in) the context sentence they supplied.
 */
export function scrubContextFromPayload(payload: LexiconPayload, contextSentence: string | null | undefined): LexiconPayload {
  if (!contextSentence) return payload;
  const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  const ctx = norm(contextSentence);
  if (ctx.length < 8) return payload;
  return {
    ...payload,
    senses: payload.senses.map((s) => ({
      ...s,
      examples: s.examples.filter((e) => {
        const ex = norm(e.text);
        return !(ex.includes(ctx) || ctx.includes(ex));
      }),
    })),
  };
}

export function fromLexiconPayload(payload: LexiconPayload, index: number): EnrichmentEntry {
  const { translations: _t, ...rest } = payload;
  void _t;
  return { ...rest, input_index: index, context_sense_id: null, translation: null };
}
