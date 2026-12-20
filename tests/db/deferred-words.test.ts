import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createTestUser, dbAvailable, deleteTestUser, service, type TestUser } from "./helpers";

const available = await dbAvailable();

/**
 * Words saved while AI was off wait with a note. Once AI is configured they
 * must be picked up without a scheduler (a laptop has no cron), exactly once.
 */
describe.skipIf(!available)("words saved before AI was configured", async () => {
  const { MockProvider } = await import("@/lib/ai/mock");
  const { __setAiProviderForTests } = await import("@/lib/ai/provider");
  const { enrichWords, claimWordsDeferredForAi, startEnrichment, NOTE_AI_NOT_CONFIGURED } = await import("@/server/enrichment");
  const { insertWords, getOrCreateDefaultList } = await import("@/server/vocabulary");
  const db = service();
  let user: TestUser;

  function aiOff() {
    vi.stubEnv("AI_PROVIDER", "");
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "");
    vi.stubEnv("OPENAI_API_KEY", "");
    __setAiProviderForTests(undefined);
  }
  function aiOn() {
    vi.stubEnv("AI_PROVIDER", "mock");
    __setAiProviderForTests(new MockProvider());
  }
  async function word(id: string) {
    const { data } = await db.from("words").select("enrichment_status, enrichment_note").eq("id", id).single();
    return data;
  }
  async function saveWhileAiOff(text: string) {
    aiOff();
    const listId = await getOrCreateDefaultList(user.id);
    const { addedIds } = await insertWords(user.id, listId, [{ text }], { method: "quick" });
    // Skip the shared lexicon cache: another test may already have profiled this word.
    await enrichWords(user.id, addedIds, { skipCache: true });
    return addedIds[0];
  }

  beforeAll(async () => {
    user = await createTestUser("deferred");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    __setAiProviderForTests(undefined);
  });
  afterAll(async () => {
    await deleteTestUser(user);
  });

  it("waits while AI is off and is not claimed until AI is configured", async () => {
    const id = await saveWhileAiOff("gregarious");
    expect(await word(id)).toEqual({ enrichment_status: "queued", enrichment_note: NOTE_AI_NOT_CONFIGURED });
    expect(await claimWordsDeferredForAi(user.id)).toEqual([]);
    expect(await word(id)).toEqual({ enrichment_status: "queued", enrichment_note: NOTE_AI_NOT_CONFIGURED });

    aiOn();
    expect(await claimWordsDeferredForAi(user.id)).toEqual([id]);
    expect(await claimWordsDeferredForAi(user.id)).toEqual([]);
    await startEnrichment(user.id, [id]);
    expect((await word(id))?.enrichment_status).toBe("ready");
  });

  it("is claimed by only one of two simultaneous requests", async () => {
    const id = await saveWhileAiOff("ubiquitous");
    aiOn();
    const [a, b] = await Promise.all([claimWordsDeferredForAi(user.id, [id]), claimWordsDeferredForAi(user.id, [id])]);
    expect([...a, ...b]).toEqual([id]);
  });
});
