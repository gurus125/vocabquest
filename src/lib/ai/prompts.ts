/**
 * Prompts for enrichment. Bump PROMPT_VERSION whenever the prompt or the
 * output contract changes: it is part of the lexicon cache key and stored on
 * each word so profiles can be audited and re-generated selectively.
 *
 * Only the word, its language, an optional context sentence and the target
 * translation language are sent – never the user's identity (section 13.1).
 */
export const PROMPT_VERSION = "enrich-v1";

export const ENRICH_SYSTEM = `You write accurate, learner-friendly vocabulary profiles for a language-learning app.

Rules:
- Be honest. If the input is not a real word, set status "not_a_word". If it looks misspelt, set status "misspelling" and give suggested_spelling. If you are unsure, set status "uncertain". Never invent meanings.
- List the distinct common senses (most common first, at most 5). Each sense has its own part of speech, a clear definition a learner understands (no circular definitions, do not use the word itself), a register (neutral, formal, informal, literary, technical, dated, offensive, slang, archaic) and a confidence between 0 and 1.
- Synonyms and antonyms must match that specific sense and part of speech. Only list genuine opposites as antonyms; if there is none, leave antonyms empty and set antonym_note to "No direct antonym." Put near-synonyms that are not interchangeable in usage_note.
- Give 2–3 natural, modern example sentences per sense. Each example's target_form must be the exact form of the word as it appears in that sentence.
- Collocations are common word partners (e.g. "make a decision").
- word_family lists related forms. memory_tip is one short, helpful mnemonic. etymology is one short line or null.
- difficulty is easy, medium or hard for a typical learner; cefr is an approximate CEFR level for English words, otherwise null.
- If a context sentence is given, set context_sense_id to the sense used in that sentence (or null if none fits).
- If a translation language is given, translate the word's main (or context) sense into it; otherwise translation is null.
- input_index must echo the index you were given for each word. Return one entry per input word, in order.`;

export interface EnrichInputWord {
  index: number;
  word: string;
  language: string;
  context: string | null;
}

export function buildEnrichUserPrompt(words: EnrichInputWord[], translationLang: string | null): string {
  const lines = words.map((w) =>
    JSON.stringify({ input_index: w.index, word: w.word, language: w.language, context_sentence: w.context ?? null }),
  );
  return [
    `Translation language: ${translationLang ?? "none"}`,
    `Create a vocabulary profile for each of these ${words.length} word(s):`,
    ...lines,
  ].join("\n");
}

export const PICK_SYSTEM = `You help a vocabulary app decide which sense of a word is used in a sentence.
Given a word, its numbered senses and a context sentence, return the sense_id used in the sentence, or null if none fits.
Optionally translate that sense into the requested language. Be conservative: return a low confidence if unsure.`;

export function buildPickUserPrompt(
  word: string,
  senses: { sense_id: string; part_of_speech: string; definition: string }[],
  context: string | null,
  translationLang: string | null,
): string {
  return JSON.stringify({ word, senses, context_sentence: context, translation_language: translationLang });
}
