import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { AiError, type AiProvider, type AiUsage } from "./provider";
import { buildEnrichUserPrompt, buildPickUserPrompt, ENRICH_SYSTEM, PICK_SYSTEM, type EnrichInputWord } from "./prompts";
import { BatchSchema, SensePickSchema, type SensePick } from "./schema";

/**
 * Claude implementation of the enrichment provider. Server-side only; the
 * API key is read from the environment by the SDK.
 *
 * - Enrichment uses the low-cost model (AI_ENRICH_MODEL) at low effort.
 * - Regeneration / needs_review cases use AI_STRONG_MODEL; for that model we
 *   opt into server-side refusal fallbacks.
 * - Structured outputs constrain the JSON shape; the caller still validates
 *   every entry with Zod and the stricter checks in schema.ts.
 */
const SINGLE_TIMEOUT_MS = 15_000;

export class AnthropicProvider implements AiProvider {
  readonly name = "anthropic";
  readonly enrichModel = process.env.AI_ENRICH_MODEL || "claude-haiku-5-5";
  readonly strongModel = process.env.AI_STRONG_MODEL || "claude-opus-5-5";
  private client = new Anthropic({ maxRetries: 1, timeout: 90_000 });

  private fallbackParams(model: string) {
    // Server-side refusal fallback is supported for the Opus/Sonnet/Fable
    // tiers, not Haiku.
    if (/^claude-(opus-5|sonnet-5-5|fable-5)/.test(model)) {
      return { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const };
    }
    return {};
  }

  async enrichBatch(words: EnrichInputWord[], translationLang: string | null, opts: { strong: boolean }) {
    const model = opts.strong ? this.strongModel : this.enrichModel;
    const started = Date.now();
    const timeout = Math.min(120_000, SINGLE_TIMEOUT_MS + Math.max(0, words.length - 1) * 4_000);
    try {
      const response = await this.client.beta.messages.parse(
        {
          model,
          max_tokens: Math.min(32_000, 2_000 + words.length * 1_200),
          system: ENRICH_SYSTEM,
          messages: [{ role: "user", content: buildEnrichUserPrompt(words, translationLang) }],
          output_config: { format: betaZodOutputFormat(BatchSchema), effort: opts.strong ? "medium" : "low" },
          ...this.fallbackParams(model),
        },
        { timeout },
      );
      const usage = this.usage(model, response.usage, started);
      if (response.stop_reason === "refusal") {
        throw new AiError("The AI provider declined this request.", false, "refusal");
      }
      if (response.stop_reason === "max_tokens") {
        throw new AiError("AI output was cut off.", true, "invalid_output");
      }
      if (!response.parsed_output) throw new AiError("AI returned output that did not match the schema.", true, "invalid_output");
      return { raw: response.parsed_output, usage };
    } catch (err) {
      throw this.classify(err);
    }
  }

  async pickSense(
    word: string,
    senses: { sense_id: string; part_of_speech: string; definition: string }[],
    context: string | null,
    translationLang: string | null,
  ): Promise<{ result: SensePick; usage: AiUsage }> {
    const model = this.enrichModel;
    const started = Date.now();
    try {
      const response = await this.client.beta.messages.parse(
        {
          model,
          max_tokens: 1_000,
          system: PICK_SYSTEM,
          messages: [{ role: "user", content: buildPickUserPrompt(word, senses, context, translationLang) }],
          output_config: { format: betaZodOutputFormat(SensePickSchema), effort: "low" },
        },
        { timeout: SINGLE_TIMEOUT_MS },
      );
      const usage = this.usage(model, response.usage, started);
      if (response.stop_reason === "refusal") throw new AiError("The AI provider declined this request.", false, "refusal");
      if (!response.parsed_output) throw new AiError("AI returned output that did not match the schema.", true, "invalid_output");
      return { result: response.parsed_output, usage };
    } catch (err) {
      throw this.classify(err);
    }
  }

  private usage(model: string, u: { input_tokens: number; output_tokens: number } | null | undefined, started: number): AiUsage {
    return { model, inputTokens: u?.input_tokens ?? 0, outputTokens: u?.output_tokens ?? 0, latencyMs: Date.now() - started };
  }

  private classify(err: unknown): AiError {
    if (err instanceof AiError) return err;
    if (err instanceof Anthropic.RateLimitError) return new AiError("AI provider rate limit reached.", true, "rate_limited");
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
      return new AiError("AI provider rejected the API key.", false, "auth");
    }
    if (err instanceof Anthropic.APIConnectionTimeoutError) return new AiError("AI request timed out.", true, "timeout");
    if (err instanceof Anthropic.APIConnectionError) return new AiError("Could not reach the AI provider.", true, "provider");
    if (err instanceof Anthropic.BadRequestError) return new AiError(`AI request rejected: ${err.message}`, false, "provider");
    if (err instanceof Anthropic.InternalServerError) return new AiError("AI provider error.", true, "provider");
    if (err instanceof Anthropic.APIError) return new AiError(`AI provider error (${err.status}).`, (err.status ?? 500) >= 500, "provider");
    if (err instanceof SyntaxError) return new AiError("AI returned malformed JSON.", true, "invalid_output");
    return new AiError(err instanceof Error ? err.message : "Unknown AI error", true, "provider");
  }
}
