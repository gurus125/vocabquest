import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import { AiError, type AiProvider, type AiUsage } from "./provider";
import { buildEnrichUserPrompt, buildPickUserPrompt, ENRICH_SYSTEM, PICK_SYSTEM, type EnrichInputWord } from "./prompts";
import { BatchSchema, SensePickSchema, type SensePick } from "./schema";

/**
 * OpenAI implementation of the enrichment provider (Responses API).
 * Server-side only; the SDK reads OPENAI_API_KEY from the environment.
 *
 * - Enrichment uses OPENAI_MODEL (default gpt-6-luna, the lowest-cost model)
 *   with reasoning turned off. Regeneration uses OPENAI_STRONG_MODEL (default:
 *   the same model) with low reasoning effort.
 * - Strict structured outputs constrain the JSON shape; the caller still
 *   validates every entry with the checks in schema.ts.
 * - Requests are sent with store: false, so OpenAI does not keep the
 *   response for later retrieval.
 */
const SINGLE_TIMEOUT_MS = 15_000;
type Effort = "none" | "low";

export class OpenAIProvider implements AiProvider {
  readonly name = "openai";
  readonly enrichModel = process.env.OPENAI_MODEL || "gpt-6-luna";
  readonly strongModel = process.env.OPENAI_STRONG_MODEL || this.enrichModel;
  private client: OpenAI;

  constructor(client?: OpenAI) {
    this.client = client ?? new OpenAI({ maxRetries: 1, timeout: 90_000 });
  }

  async enrichBatch(words: EnrichInputWord[], translationLang: string | null, opts: { strong: boolean }) {
    const model = opts.strong ? this.strongModel : this.enrichModel;
    const started = Date.now();
    const timeout = Math.min(120_000, SINGLE_TIMEOUT_MS + Math.max(0, words.length - 1) * 4_000);
    try {
      const response = await this.client.responses.parse(
        {
          model,
          instructions: ENRICH_SYSTEM,
          input: buildEnrichUserPrompt(words, translationLang),
          text: { format: zodTextFormat(BatchSchema, "vocabulary_profiles") },
          reasoning: { effort: (opts.strong ? "low" : "none") satisfies Effort },
          max_output_tokens: Math.min(32_000, 2_000 + words.length * 1_200),
          store: false,
        },
        { timeout },
      );
      const usage = this.usage(model, response.usage, started);
      this.checkFinished(response);
      if (!response.output_parsed) throw new AiError("AI returned output that did not match the schema.", true, "invalid_output");
      return { raw: response.output_parsed, usage };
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
      const response = await this.client.responses.parse(
        {
          model,
          instructions: PICK_SYSTEM,
          input: buildPickUserPrompt(word, senses, context, translationLang),
          text: { format: zodTextFormat(SensePickSchema, "sense_pick") },
          reasoning: { effort: "none" satisfies Effort },
          max_output_tokens: 1_000,
          store: false,
        },
        { timeout: SINGLE_TIMEOUT_MS },
      );
      const usage = this.usage(model, response.usage, started);
      this.checkFinished(response);
      if (!response.output_parsed) throw new AiError("AI returned output that did not match the schema.", true, "invalid_output");
      return { result: response.output_parsed, usage };
    } catch (err) {
      throw this.classify(err);
    }
  }

  /** Cut-off, filtered and refused responses never reach the caller as data. */
  private checkFinished(response: {
    status?: string | null;
    incomplete_details?: { reason?: string } | null;
    output?: { type: string; content?: { type: string }[] }[];
  }) {
    const refused = (response.output ?? []).some((item) => item.type === "message" && (item.content ?? []).some((c) => c.type === "refusal"));
    if (refused || response.incomplete_details?.reason === "content_filter") {
      throw new AiError("The AI provider declined this request.", false, "refusal");
    }
    if (response.status === "incomplete") throw new AiError("AI output was cut off.", true, "invalid_output");
    if (response.status && response.status !== "completed") throw new AiError(`AI response ${response.status}.`, true, "provider");
  }

  private usage(model: string, u: { input_tokens: number; output_tokens: number } | null | undefined, started: number): AiUsage {
    // output_tokens includes any reasoning tokens, which are billed as output.
    return { model, inputTokens: u?.input_tokens ?? 0, outputTokens: u?.output_tokens ?? 0, latencyMs: Date.now() - started };
  }

  private classify(err: unknown): AiError {
    if (err instanceof AiError) return err;
    if (err instanceof OpenAI.RateLimitError) return new AiError("AI provider rate limit reached.", true, "rate_limited");
    if (err instanceof OpenAI.AuthenticationError || err instanceof OpenAI.PermissionDeniedError) {
      return new AiError("AI provider rejected the API key.", false, "auth");
    }
    if (err instanceof OpenAI.APIConnectionTimeoutError) return new AiError("AI request timed out.", true, "timeout");
    if (err instanceof OpenAI.APIConnectionError) return new AiError("Could not reach the AI provider.", true, "provider");
    if (err instanceof OpenAI.BadRequestError) return new AiError(`AI request rejected: ${err.message}`, false, "provider");
    if (err instanceof OpenAI.InternalServerError) return new AiError("AI provider error.", true, "provider");
    if (err instanceof OpenAI.APIError) return new AiError(`AI provider error (${err.status}).`, (err.status ?? 500) >= 500, "provider");
    if (err instanceof SyntaxError || (err instanceof Error && err.name === "ZodError")) {
      return new AiError("AI returned output that did not match the schema.", true, "invalid_output");
    }
    return new AiError(err instanceof Error ? err.message : "Unknown AI error", true, "provider");
  }
}
