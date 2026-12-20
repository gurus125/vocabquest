import { afterAll, beforeAll, describe, expect, it } from "vitest";
import OpenAI from "openai";
import { createTestUser, dbAvailable, deleteTestUser, service, type TestUser } from "./helpers";

const available = await dbAvailable();

/**
 * The OpenAI provider through the real enrichment pipeline: words are added,
 * sent to a locally answered Responses API, validated, stored and costed.
 */
describe.skipIf(!available)("word profiles from OpenAI", async () => {
  const { OpenAIProvider } = await import("@/lib/ai/openai");
  const { MockProvider } = await import("@/lib/ai/mock");
  const { __setAiProviderForTests } = await import("@/lib/ai/provider");
  const { enrichWords } = await import("@/server/enrichment");
  const { insertWords, getOrCreateDefaultList } = await import("@/server/vocabulary");
  const db = service();
  let user: TestUser;
  const requests: Record<string, unknown>[] = [];

  // Answers like the Responses API, with profiles for the words it was sent.
  const fetch = async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { input: string };
    requests.push(body);
    const words = body.input
      .split("\n")
      .filter((l) => l.startsWith("{"))
      .map((l) => JSON.parse(l) as { input_index: number; word: string; language: string; context_sentence: string | null })
      .map((w) => ({ index: w.input_index, word: w.word, language: w.language, context: w.context_sentence }));
    const { raw } = await new MockProvider().enrichBatch(words, null);
    const reply = {
      id: "resp_db",
      object: "response",
      created_at: 0,
      model: "gpt-6-luna",
      status: "completed",
      incomplete_details: null,
      output: [{ id: "msg_db", type: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(raw), annotations: [] }] }],
      usage: { input_tokens: 1300, output_tokens: 260, total_tokens: 1560 },
    };
    return new Response(JSON.stringify(reply), { status: 200, headers: { "content-type": "application/json" } });
  };

  beforeAll(async () => {
    user = await createTestUser("openai");
    __setAiProviderForTests(new OpenAIProvider(new OpenAI({ apiKey: "test-key", fetch, maxRetries: 0 })));
  });
  afterAll(async () => {
    __setAiProviderForTests(undefined);
    await deleteTestUser(user);
  });

  it("turns added words into quiz-ready profiles and records the cost", async () => {
    const listId = await getOrCreateDefaultList(user.id);
    const added = await insertWords(user.id, listId, [{ text: "meticulous" }, { text: "resilient", context: "She stayed resilient after the setback." }], { method: "quick" });
    expect(added.addedIds).toHaveLength(2);

    const summary = await enrichWords(user.id, added.addedIds, { skipCache: true });
    expect(summary).toMatchObject({ ready: 2, failed: 0 });
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({ model: "gpt-6-luna", store: false, reasoning: { effort: "none" } });

    const { data: words } = await db.from("words").select("text, enrichment_status, ai_model").in("id", added.addedIds).order("text");
    expect(words).toEqual([
      { text: "meticulous", enrichment_status: "ready", ai_model: "gpt-6-luna" },
      { text: "resilient", enrichment_status: "ready", ai_model: "gpt-6-luna" },
    ]);
    const { count: senses } = await db.from("word_senses").select("id", { count: "exact", head: true }).in("word_id", added.addedIds);
    expect(senses).toBeGreaterThanOrEqual(2);

    const { data: usage } = await db.from("ai_usage").select("model, purpose, input_tokens, output_tokens, cost_usd, words, ok").eq("model", "gpt-6-luna").order("created_at", { ascending: false }).limit(1).single();
    // $0.10 per 1M input + $0.50 per 1M output tokens.
    expect(usage).toMatchObject({ model: "gpt-6-luna", purpose: "enrich", input_tokens: 1300, output_tokens: 260, words: 2, ok: true });
    expect(Number(usage!.cost_usd)).toBeCloseTo((1300 * 0.1 + 260 * 0.5) / 1_000_000, 9);
  });
});
