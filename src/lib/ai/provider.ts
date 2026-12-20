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

type ProviderChoice = { kind: "mock" } | { kind: "anthropic" } | { kind: "openai" } | { kind: "none"; reason: string };

/**
 * Which provider the environment selects. AI_PROVIDER ("anthropic" or
 * "openai") picks one explicitly; otherwise the provider whose key is set is
 * used, preferring Anthropic when both are.
 */
function chooseProvider(): ProviderChoice {
  const mode = process.env.AI_PROVIDER?.trim().toLowerCase();
  const anthropic = !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);
  const openai = !!process.env.OPENAI_API_KEY;
  if (mode === "mock") return { kind: "mock" };
  if (mode === "anthropic") return anthropic ? { kind: "anthropic" } : { kind: "none", reason: "AI_PROVIDER is anthropic but ANTHROPIC_API_KEY is not set on the server." };
  if (mode === "openai") return openai ? { kind: "openai" } : { kind: "none", reason: "AI_PROVIDER is openai but OPENAI_API_KEY is not set on the server." };
  if (mode) return { kind: "none", reason: `Unknown AI_PROVIDER "${mode}". Use anthropic or openai.` };
  if (anthropic) return { kind: "anthropic" };
  if (openai) return { kind: "openai" };
  return { kind: "none", reason: "No AI key is set on the server (ANTHROPIC_API_KEY or OPENAI_API_KEY)." };
}

export async function getAiProvider(): Promise<AiProvider | null> {
  if (cached !== undefined) return cached;
  const choice = chooseProvider();
  if (choice.kind === "mock") {
    if (process.env.NODE_ENV === "production" && process.env.ALLOW_MOCK_AI !== "1") {
      throw new Error("AI_PROVIDER=mock is a test double and is refused in production.");
    }
    const { MockProvider } = await import("./mock");
    cached = new MockProvider();
  } else if (choice.kind === "anthropic") {
    const { AnthropicProvider } = await import("./anthropic");
    cached = new AnthropicProvider();
  } else if (choice.kind === "openai") {
    const { OpenAIProvider } = await import("./openai");
    cached = new OpenAIProvider();
  } else {
    cached = null;
  }
  return cached;
}

export function aiStatus(): AiStatus {
  const choice = chooseProvider();
  if (choice.kind === "mock") return { configured: true, provider: "mock (test double)" };
  if (choice.kind === "anthropic") return { configured: true, provider: `anthropic (${process.env.AI_ENRICH_MODEL || "claude-haiku-5-5"})` };
  if (choice.kind === "openai") return { configured: true, provider: `openai (${process.env.OPENAI_MODEL || "gpt-6-luna"})` };
  return { configured: false, reason: choice.reason };
}

/** The company that receives words for AI profiles, for the privacy notice. */
export function aiProviderCompany(): "Anthropic" | "OpenAI" | null {
  const kind = chooseProvider().kind;
  return kind === "anthropic" ? "Anthropic" : kind === "openai" ? "OpenAI" : null;
}

/** Reset for tests. */
export function __setAiProviderForTests(p: AiProvider | null | undefined) {
  cached = p;
}
