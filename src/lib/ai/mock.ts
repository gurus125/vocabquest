import "server-only";
import { AiError, type AiProvider } from "./provider";
import type { EnrichInputWord } from "./prompts";
import type { EnrichmentEntry, SensePick } from "./schema";
import { MOCK_FIXTURES } from "./mock-fixtures";

/**
 * Test double used ONLY for local end-to-end tests (AI_PROVIDER=mock). It
 * returns recorded fixture responses for a fixed set of words and is refused
 * in production builds. It is never presented to users as real AI output:
 * the settings page labels the provider "mock (test double)".
 */
export class MockProvider implements AiProvider {
  readonly name = "mock";
  readonly enrichModel = "mock";
  readonly strongModel = "mock";

  async enrichBatch(words: EnrichInputWord[], translationLang: string | null) {
    await new Promise((r) => setTimeout(r, 150));
    if (words.some((w) => w.word.toLowerCase() === "zzprovidererror")) {
      throw new AiError("Mock provider error", true, "provider");
    }
    const entries: EnrichmentEntry[] = words.map((w) => {
      const fx = MOCK_FIXTURES[w.word.toLowerCase()];
      if (!fx) {
        return {
          input_index: w.index,
          word: w.word,
          language: w.language,
          status: "not_a_word",
          suggested_spelling: null,
          ipa: null,
          difficulty: "medium",
          cefr: null,
          context_sense_id: null,
          senses: [],
          word_family: [],
          memory_tip: null,
          etymology: null,
          translation: null,
        };
      }
      let contextSense: string | null = null;
      if (w.context && fx.senses.length > 1) {
        const ctx = w.context.toLowerCase();
        contextSense = fx.senses.find((s) => s.examples.some((e) => ctx.includes(e.cue ?? "\u0000")))?.sense_id ?? null;
      }
      return {
        input_index: w.index,
        word: w.word,
        language: w.language,
        status: "ok",
        suggested_spelling: null,
        ipa: fx.ipa,
        difficulty: fx.difficulty,
        cefr: fx.cefr,
        context_sense_id: contextSense,
        senses: fx.senses.map((s) => ({
          sense_id: s.sense_id,
          part_of_speech: s.part_of_speech,
          definition: s.definition,
          register: "neutral",
          usage_note: null,
          confidence: s.confidence ?? 0.95,
          synonyms: s.synonyms,
          antonyms: s.antonyms,
          antonym_note: s.antonyms.length ? null : "No direct antonym.",
          collocations: s.collocations ?? [],
          examples: s.examples.map((e) => ({ text: e.text, target_form: e.target_form })),
        })),
        word_family: fx.word_family,
        memory_tip: fx.memory_tip,
        etymology: null,
        translation: translationLang ? { lang: translationLang, text: `[${translationLang}] ${w.word}` } : null,
      };
    });
    return { raw: { entries }, usage: { model: "mock", inputTokens: 0, outputTokens: 0, latencyMs: 150 } };
  }

  async pickSense(word: string, senses: { sense_id: string }[], context: string | null): Promise<{ result: SensePick; usage: { model: string; inputTokens: number; outputTokens: number; latencyMs: number } }> {
    const fx = MOCK_FIXTURES[word.toLowerCase()];
    let id: string | null = null;
    if (fx && context) {
      const ctx = context.toLowerCase();
      id = fx.senses.find((s) => s.examples.some((e) => ctx.includes(e.cue ?? "\u0000")))?.sense_id ?? null;
    }
    if (id && !senses.some((s) => s.sense_id === id)) id = null;
    return { result: { context_sense_id: id, confidence: id ? 0.9 : 0.2, translation: null }, usage: { model: "mock", inputTokens: 0, outputTokens: 0, latencyMs: 5 } };
  }
}
