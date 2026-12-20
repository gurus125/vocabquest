import { afterEach, describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import { OpenAIProvider } from "@/lib/ai/openai";
import { MockProvider } from "@/lib/ai/mock";
import { AiError, aiProviderCompany, aiStatus, getAiProvider, __setAiProviderForTests } from "@/lib/ai/provider";
import { ENRICH_SYSTEM } from "@/lib/ai/prompts";
import { BatchSchema } from "@/lib/ai/schema";

type Sent = { url: string; body: Record<string, unknown> };
type Reply = { status: number; json: unknown };

/** An OpenAI client whose network calls are answered locally. */
function clientReplying(reply: (body: Record<string, unknown>) => Reply, sent: Sent[]) {
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    sent.push({ url: String(url), body });
    const r = reply(body);
    return new Response(JSON.stringify(r.json), { status: r.status, headers: { "content-type": "application/json" } });
  };
  return new OpenAI({ apiKey: "test-key", fetch, maxRetries: 0 });
}

/** A Responses API reply carrying one output_text item. */
function responseWith(text: string, extra: Record<string, unknown> = {}) {
  return {
    id: "resp_test",
    object: "response",
    created_at: 0,
    model: "gpt-6-luna",
    status: "completed",
    incomplete_details: null,
    output: [{ id: "msg_test", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text, annotations: [] }] }],
    usage: { input_tokens: 1300, output_tokens: 260, total_tokens: 1560, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 0 } },
    ...extra,
  };
}

const WORDS = [
  { index: 0, word: "ephemeral", language: "en", context: null },
  { index: 1, word: "candid", language: "en", context: "She gave a candid answer." },
];

async function profilesJson() {
  const { raw } = await new MockProvider().enrichBatch(WORDS, null);
  return JSON.stringify(raw);
}

describe("OpenAI provider", () => {
  it("sends a strict structured-output request with reasoning off and no storage", async () => {
    const sent: Sent[] = [];
    const text = await profilesJson();
    const provider = new OpenAIProvider(clientReplying(() => ({ status: 200, json: responseWith(text) }), sent));
    const { raw, usage } = await provider.enrichBatch(WORDS, null, { strong: false });

    expect(sent).toHaveLength(1);
    expect(sent[0].url).toMatch(/\/responses$/);
    const body = sent[0].body as {
      model: string;
      store: boolean;
      reasoning: { effort: string };
      instructions: string;
      input: string;
      max_output_tokens: number;
      text: { format: { type: string; name: string; strict: boolean; schema: { additionalProperties: boolean; required: string[] } } };
    };
    expect(body.model).toBe("gpt-6-luna");
    expect(body.store).toBe(false);
    expect(body.reasoning.effort).toBe("none");
    expect(body.instructions).toBe(ENRICH_SYSTEM);
    expect(body.input).toContain("ephemeral");
    expect(body.max_output_tokens).toBe(2_000 + 2 * 1_200);
    expect(body.text.format).toMatchObject({ type: "json_schema", name: "vocabulary_profiles", strict: true });
    expect(body.text.format.schema.additionalProperties).toBe(false);
    expect(body.text.format.schema.required).toEqual(["entries"]);

    expect(BatchSchema.parse(raw).entries.map((e) => e.word)).toEqual(["ephemeral", "candid"]);
    expect(usage).toMatchObject({ model: "gpt-6-luna", inputTokens: 1300, outputTokens: 260 });
  });

  it("uses low reasoning effort for regeneration", async () => {
    const sent: Sent[] = [];
    const text = await profilesJson();
    const provider = new OpenAIProvider(clientReplying(() => ({ status: 200, json: responseWith(text) }), sent));
    await provider.enrichBatch(WORDS, null, { strong: true });
    expect((sent[0].body.reasoning as { effort: string }).effort).toBe("low");
  });

  it("picks a sense with a small structured request", async () => {
    const sent: Sent[] = [];
    const provider = new OpenAIProvider(
      clientReplying(() => ({ status: 200, json: responseWith(JSON.stringify({ context_sense_id: "s2", confidence: 0.9, translation: null })) }), sent),
    );
    const { result } = await provider.pickSense("bank", [{ sense_id: "s1", part_of_speech: "noun", definition: "a money place" }, { sense_id: "s2", part_of_speech: "noun", definition: "a river side" }], "We sat on the bank of the river.", null);
    expect(result.context_sense_id).toBe("s2");
    expect(sent[0].body).toMatchObject({ max_output_tokens: 1_000, store: false, reasoning: { effort: "none" }, text: { format: { name: "sense_pick", strict: true } } });
  });

  const failures: [string, Reply, AiError["code"], boolean][] = [
    ["a cut-off reply", { status: 200, json: responseWith("", { status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }) }, "invalid_output", true],
    ["a filtered reply", { status: 200, json: responseWith("", { status: "incomplete", incomplete_details: { reason: "content_filter" } }) }, "refusal", false],
    [
      "a refusal",
      { status: 200, json: responseWith("", { output: [{ id: "m", type: "message", role: "assistant", status: "completed", content: [{ type: "refusal", refusal: "No." }] }] }) },
      "refusal",
      false,
    ],
    ["JSON that breaks the schema", { status: 200, json: responseWith(JSON.stringify({ entries: [{ word: 1 }] })) }, "invalid_output", true],
    ["a rejected key", { status: 401, json: { error: { message: "Incorrect API key provided", type: "invalid_request_error" } } }, "auth", false],
    ["a rate limit", { status: 429, json: { error: { message: "Rate limit reached", type: "rate_limit_error" } } }, "rate_limited", true],
    ["a server error", { status: 500, json: { error: { message: "Server error", type: "server_error" } } }, "provider", true],
  ];
  for (const [label, reply, code, retryable] of failures) {
    it(`reports ${label} as ${code}`, async () => {
      const provider = new OpenAIProvider(clientReplying(() => reply, []));
      const err = await provider.enrichBatch(WORDS, null, { strong: false }).then(
        () => null,
        (e: unknown) => e,
      );
      expect(err).toBeInstanceOf(AiError);
      expect((err as AiError).code).toBe(code);
      expect((err as AiError).retryable).toBe(retryable);
    });
  }
});

describe("choosing the AI provider", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    __setAiProviderForTests(undefined);
  });
  function env(vars: { AI_PROVIDER?: string; ANTHROPIC_API_KEY?: string; OPENAI_API_KEY?: string; OPENAI_MODEL?: string }) {
    vi.stubEnv("AI_PROVIDER", vars.AI_PROVIDER ?? "");
    vi.stubEnv("ANTHROPIC_API_KEY", vars.ANTHROPIC_API_KEY ?? "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    vi.stubEnv("OPENAI_API_KEY", vars.OPENAI_API_KEY ?? "");
    vi.stubEnv("OPENAI_MODEL", vars.OPENAI_MODEL ?? "");
    __setAiProviderForTests(undefined);
  }

  it("uses OpenAI when only an OpenAI key is set", async () => {
    env({ OPENAI_API_KEY: "sk-test" });
    expect(aiStatus()).toEqual({ configured: true, provider: "openai (gpt-6-luna)" });
    expect(aiProviderCompany()).toBe("OpenAI");
    const p = await getAiProvider();
    expect(p?.name).toBe("openai");
    expect(p?.enrichModel).toBe("gpt-6-luna");
  });

  it("honours OPENAI_MODEL", async () => {
    env({ OPENAI_API_KEY: "sk-test", OPENAI_MODEL: "gpt-5.6-luna" });
    expect((await getAiProvider())?.enrichModel).toBe("gpt-5.6-luna");
  });

  it("prefers Anthropic when both keys are set, unless AI_PROVIDER says otherwise", async () => {
    env({ OPENAI_API_KEY: "sk-test", ANTHROPIC_API_KEY: "sk-ant-test" });
    expect((await getAiProvider())?.name).toBe("anthropic");
    env({ AI_PROVIDER: "openai", OPENAI_API_KEY: "sk-test", ANTHROPIC_API_KEY: "sk-ant-test" });
    expect((await getAiProvider())?.name).toBe("openai");
  });

  it("explains a missing or unknown configuration", async () => {
    env({ AI_PROVIDER: "openai" });
    expect(aiStatus()).toEqual({ configured: false, reason: "AI_PROVIDER is openai but OPENAI_API_KEY is not set on the server." });
    expect(await getAiProvider()).toBeNull();
    env({ AI_PROVIDER: "gemini", OPENAI_API_KEY: "sk-test" });
    expect(aiStatus().configured).toBe(false);
    env({});
    expect(aiStatus()).toEqual({ configured: false, reason: "No AI key is set on the server (ANTHROPIC_API_KEY or OPENAI_API_KEY)." });
    expect(aiProviderCompany()).toBeNull();
  });
});
