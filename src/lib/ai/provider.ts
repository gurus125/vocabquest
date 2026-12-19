import "server-only";
import type { EnrichInputWord } from "./prompts";
import type { SensePick } from "./schema";

export interface AiUsage {
  model: string;
  inputTokens: number;
  outputTokens: number;
  latencyMs: number;
}

export class AiError extends Error {
  constructor(
    message: string,
    readonly retryable: boolean,
    readonly code: "rate_limited" | "timeout" | "provider" | "invalid_output" | "refusal" | "not_configured" | "auth",
  ) {
    super(message);
    this.name = "AiError";
  }
}

export interface AiProvider {
  readonly name: string;
  enrichModel: string;
  strongModel: string;
  /** Returns raw entries (unknown) – the caller validates every one. */
  enrichBatch(
    words: EnrichInputWord[],
    translationLang: string | null,
    opts: { strong: boolean },
  ): Promise<{ raw: unknown; usage: AiUsage }>;
  pickSense(
    word: string,
    senses: { sense_id: string; part_of_speech: string; definition: string }[],
    context: string | null,
    translationLang: string | null,
  ): Promise<{ result: SensePick; usage: AiUsage }>;
}

export type AiStatus =
  | { configured: true; provider: string }
  | { configured: false; reason: string };

let cached: AiProvider | null | undefined;

export async function getAiProvider(): Promise<AiProvider | null> {
  if (cached !== undefined) return cached;
  const mode = process.env.AI_PROVIDER;
  if (mode === "mock") {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MOCK_AI !== "1") {
      throw new Error("AI_PROVIDER=mock is a test double and is refused in production.");
    }
    const { MockProvider } = await import("./mock");
    cached = new MockProvider();
    return cached;
  }
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) {
    const { AnthropicProvider } = await import("./anthropic");
    cached = new AnthropicProvider();
    return cached;
  }
  cached = null;
  return null;
}

export function aiStatus(): AiStatus {
  if (process.env.AI_PROVIDER === "mock") return { configured: true, provider: "mock (test double)" };
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN) return { configured: true, provider: "anthropic" };
  return { configured: false, reason: "ANTHROPIC_API_KEY is not set on the server." };
}

/** Reset for tests. */
export function __setAiProviderForTests(p: AiProvider | null | undefined) {
  cached = p;
}
