import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbAvailable, deleteTestUser, service, type TestUser } from "./helpers";

const available = await dbAvailable();

describe.skipIf(!available)("row-level security (section 16)", () => {
  let a: TestUser;
  let b: TestUser;
  let wordId: string;
  let listId: string;

  beforeAll(async () => {
    a = await createTestUser("rls-a");
    b = await createTestUser("rls-b");
    const { data: list, error } = await a.client.from("vocabulary_lists").insert({ owner_id: a.id, name: "Private list" }).select("id").single();
    expect(error).toBeNull();
    listId = list!.id;
    const { data: word, error: wErr } = await a.client
      .from("words")
      .insert({ owner_id: a.id, list_id: listId, text: "secret", normalized_text: "secret", context_sentence: "A private sentence." })
      .select("id")
      .single();
    expect(wErr).toBeNull();
    wordId = word!.id;
  });

  afterAll(async () => {
    await deleteTestUser(a);
    await deleteTestUser(b);
  });

  it("owners can read their own rows", async () => {
    const { data } = await a.client.from("words").select("id, text").eq("id", wordId);
    expect(data).toHaveLength(1);
  });

  it("other users cannot read, change or delete them", async () => {
    const { data: read } = await b.client.from("words").select("id").eq("id", wordId);
    expect(read).toEqual([]);
    const { data: lists } = await b.client.from("vocabulary_lists").select("id").eq("id", listId);
    expect(lists).toEqual([]);
    const { data: updated } = await b.client.from("words").update({ text: "hacked" }).eq("id", wordId).select("id");
    expect(updated ?? []).toEqual([]);
    const { data: deleted } = await b.client.from("words").delete().eq("id", wordId).select("id");
    expect(deleted ?? []).toEqual([]);
    const { data: still } = await service().from("words").select("text").eq("id", wordId).single();
    expect(still?.text).toBe("secret");
  });

  it("users cannot create rows owned by someone else", async () => {
    const { error } = await b.client.from("vocabulary_lists").insert({ owner_id: a.id, name: "Injected" });
    expect(error).not.toBeNull();
    const { error: wErr } = await b.client.from("words").insert({ owner_id: b.id, list_id: listId, text: "x", normalized_text: "x" });
    expect(wErr).not.toBeNull(); // list belongs to A
    const { error: rErr } = await b.client.from("question_reports").insert({ owner_id: b.id, word_id: wordId, reason: "other" });
    expect(rErr).not.toBeNull(); // can't report (or probe) someone else's word
  });

  it("server code cannot link rows across users either", async () => {
    const { error } = await service().from("words").insert({ owner_id: b.id, list_id: listId, text: "y", normalized_text: "y" });
    expect(error?.code).toBe("42501");
  });

  it("server-authoritative tables are closed to the browser", async () => {
    for (const table of ["quiz_answer_keys", "ai_battle_timelines", "ai_usage", "rate_limits", "analytics_events", "cron_runs"] as const) {
      const { data, error } = await a.client.from(table).select("*").limit(1);
      expect(error, `${table} should be denied`).not.toBeNull();
      expect(data).toBeNull();
    }
  });

  it("users cannot write XP, answers, streaks or battles directly", async () => {
    const { error: xp } = await a.client.from("xp_transactions").insert({ owner_id: a.id, amount: 1000, reason: "answer", reference_id: "forged", local_date: "2026-12-19" });
    expect(xp).not.toBeNull();
    const { data: streak } = await a.client.from("streaks").update({ current: 999 }).eq("owner_id", a.id).select("current");
    expect(streak ?? []).toEqual([]);
    const { error: battle } = await a.client.from("ai_battles").insert({ owner_id: a.id, session_id: crypto.randomUUID(), level: "beginner", seed: 1, question_count: 10, seconds_per_question: 20 });
    expect(battle).not.toBeNull();
  });

  it("privileged functions cannot be called by users", async () => {
    const { error } = await a.client.rpc("bump_daily_counter", { p_owner: a.id, p_local_date: "2026-12-19", p_field: "questions", p_by: 100 });
    expect(error).not.toBeNull();
    const { error: xpErr } = await a.client.rpc("xp_totals", { p_owner: b.id, p_today: "2026-12-19" });
    expect(xpErr).not.toBeNull();
  });
});
