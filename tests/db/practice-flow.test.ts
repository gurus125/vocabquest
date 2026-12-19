import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbAvailable, deleteTestUser, service, type TestUser } from "./helpers";
import type { AnswerKey, SubmittedAnswer } from "@/lib/practice/types";

const available = await dbAvailable();

/**
 * End-to-end checks of the server-authoritative engine against a real
 * database: sessions, grading, idempotency, XP ledger, streaks, battles and
 * the revision queue. Uses curated starter-pack words (no AI needed).
 */
describe.skipIf(!available)("practice engine on the database", async () => {
  const practice = await import("@/server/practice");
  const battles = await import("@/server/battles");
  const { addStarterPack } = await import("@/server/vocabulary");
  const { loadCandidates } = await import("@/server/practice");
  const { isDue } = await import("@/lib/srs/selection");
  const db = service();
  let user: TestUser;

  async function profile() {
    const { data } = await db.from("profiles").select("*").eq("id", user.id).single();
    return data!;
  }
  async function keyFor(questionId: string): Promise<AnswerKey> {
    const { data } = await db.from("quiz_answer_keys").select("answer").eq("question_id", questionId).single();
    return data!.answer as unknown as AnswerKey;
  }
  function rightAnswer(key: AnswerKey): SubmittedAnswer {
    if (key.kind === "option") return { kind: "option", optionId: key.optionId };
    if (key.kind === "typed") return { kind: "typed", text: key.target };
    return { kind: "matching", pairs: key.pairs };
  }
  function wrongAnswer(key: AnswerKey): SubmittedAnswer {
    if (key.kind === "option") return { kind: "option", optionId: key.optionId === "zz" ? "yy" : "zz" };
    if (key.kind === "typed") return { kind: "typed", text: "qqqqqq" };
    return { kind: "matching", pairs: {} };
  }
  async function xpRows(reference: string) {
    const { data } = await db.from("xp_transactions").select("amount, reason").eq("owner_id", user.id).eq("reference_id", reference);
    return data ?? [];
  }

  beforeAll(async () => {
    user = await createTestUser("flow", { timezone: "Asia/Kolkata", daily_goal_type: "questions", daily_goal_value: 5, new_words_per_day: 50 });
    const r = await addStarterPack(user.id, "gre-core");
    expect(r.added).toBeGreaterThanOrEqual(10);
  });
  afterAll(async () => {
    await deleteTestUser(user);
  });

  let sessionId: string;

  it("creates a session whose questions reveal no answers", async () => {
    const s = await practice.createSession(await profile(), { mode: "normal", smartKind: "new", count: 6, difficulty: "easy", feedbackMode: "immediate" });
    sessionId = s.sessionId;
    expect(s.questionCount).toBe(6);
    const next = await practice.nextQuestion(user.id, sessionId);
    expect(next.question).not.toBeNull();
    const key = await keyFor(next.question!.id);
    const json = JSON.stringify(next.question);
    // The public payload never includes the key or which option is right.
    expect(json).not.toMatch(/"(correct|isCorrect|answer|key)"/);
    expect(json).not.toContain("optionId");
    if (key.kind === "typed") expect(json).not.toContain(`"${key.target}"`);
    // Only one question is served at a time.
    const { data: served } = await db.from("quiz_questions").select("id").eq("session_id", sessionId).not("served_at", "is", null);
    expect(served).toHaveLength(1);
  });

  it("grades on the server and is idempotent – no double XP", async () => {
    const p = await profile();
    const next = await practice.nextQuestion(user.id, sessionId);
    const q = next.question!;
    const key = await keyFor(q.id);
    const input = { sessionId, questionId: q.id, answer: rightAnswer(key), idempotencyKey: `k-${crypto.randomUUID()}` };
    const first = await practice.submitAnswer(p, input);
    expect(first.result.isCorrect).toBe(true);
    expect(first.result.xp).toBeGreaterThan(0);
    const again = await practice.submitAnswer(p, input);
    expect(again.result).toEqual(first.result);
    // A different key for the same question still can't score twice.
    const third = await practice.submitAnswer(p, { ...input, idempotencyKey: `k-${crypto.randomUUID()}`, answer: wrongAnswer(key) });
    expect(third.result.isCorrect).toBe(true);
    const ledger = await xpRows(q.id);
    expect(ledger).toHaveLength(1);
    expect(ledger[0].amount).toBe(first.result.xp);
    // Concurrent duplicates (double tap) also produce one answer.
    const q2 = (await practice.nextQuestion(user.id, sessionId)).question!;
    const k2 = await keyFor(q2.id);
    const same = { sessionId, questionId: q2.id, answer: rightAnswer(k2), idempotencyKey: `k-${crypto.randomUUID()}` };
    await Promise.all([practice.submitAnswer(p, same), practice.submitAnswer(p, same), practice.submitAnswer(p, same)]);
    const { data: answers } = await db.from("user_answers").select("id").eq("question_id", q2.id);
    expect(answers).toHaveLength(1);
    expect(await xpRows(q2.id)).toHaveLength(1);
  });

  let missedWord: string | null = null;
  it("a wrong first answer re-asks the word later and updates its schedule", async () => {
    const p = await profile();
    // Answer correctly until a single-word question comes up, then miss it.
    let q = (await practice.nextQuestion(user.id, sessionId)).question!;
    while (q.type === "matching") {
      await practice.submitAnswer(p, { sessionId, questionId: q.id, answer: rightAnswer(await keyFor(q.id)), idempotencyKey: `k-${crypto.randomUUID()}` });
      q = (await practice.nextQuestion(user.id, sessionId)).question!;
    }
    const key = await keyFor(q.id);
    const { data: qrow } = await db.from("quiz_questions").select("word_id").eq("id", q.id).single();
    missedWord = qrow!.word_id;
    const r = await practice.submitAnswer(p, { sessionId, questionId: q.id, answer: wrongAnswer(key), idempotencyKey: `k-${crypto.randomUUID()}` });
    expect(r.result.isCorrect).toBe(false);
    expect(r.result.reaskAdded).toBe(true);
    expect(r.progress.total).toBe(7);
    const { data: prog } = await db.from("word_progress").select("attempts, correct, reps, due_at").eq("word_id", missedWord!).single();
    expect(prog!.attempts).toBe(1);
    expect(prog!.correct).toBe(0);
  });

  it("completing twice awards once and updates streak and goal", async () => {
    const p = await profile();
    for (;;) {
      const next = await practice.nextQuestion(user.id, sessionId);
      if (!next.question) break;
      const key = await keyFor(next.question.id);
      await practice.submitAnswer(p, { sessionId, questionId: next.question.id, answer: rightAnswer(key), idempotencyKey: `k-${crypto.randomUUID()}` });
    }
    const outcome = await practice.completeSession(p, sessionId);
    const again = await practice.completeSession(p, sessionId);
    expect(again.totalXp).toBe(outcome.totalXp);
    expect(outcome.streak.current).toBe(1);
    expect(outcome.goal.met).toBe(true);
    const { data: day } = await db.from("daily_activity").select("sessions, questions, goal_met").eq("owner_id", user.id).single();
    expect(day!.sessions).toBe(1);
    expect(day!.questions).toBe(7);
    const goalRows = (await db.from("xp_transactions").select("id").eq("owner_id", user.id).eq("reason", "daily_goal")).data ?? [];
    expect(goalRows).toHaveLength(1);
    const { data: ach } = await db.from("user_achievements").select("achievement_id").eq("owner_id", user.id);
    expect(ach!.map((a) => a.achievement_id)).toContain("first_quiz");
    // The ledger total equals what the results screen reports for answers + awards.
    const { data: totals } = await db.rpc("xp_totals", { p_owner: user.id, p_today: outcome.streak.current ? new Date().toISOString().slice(0, 10) : "2000-01-01" });
    expect(Number(totals![0].total)).toBeGreaterThanOrEqual(outcome.totalXp);
  });

  it("the revision queue reflects the real answer history", async () => {
    const cands = await loadCandidates(user.id);
    const answered = cands.filter((c) => c.progress && c.progress.attempts > 0);
    expect(answered.length).toBeGreaterThanOrEqual(6);
    const missed = cands.find((c) => c.id === missedWord)!;
    const others = answered.filter((c) => c.id !== missedWord);
    // The missed word comes back sooner than any word answered correctly first time.
    for (const o of others) expect(new Date(missed.progress!.due_at).getTime()).toBeLessThanOrEqual(new Date(o.progress!.due_at).getTime());
    // Within a day, the missed word is due again; correct words are not yet due now.
    expect(isDue(missed, new Date(Date.now() + 86_400_000))).toBe(true);
    expect(others.some((o) => isDue(o, new Date()))).toBe(false);
    const { data: logs } = await db.from("review_logs").select("word_id, rating").eq("owner_id", user.id);
    expect(logs!.find((l) => l.word_id === missedWord)?.rating).toBe(1); // Again
  });

  it("battles: the opponent is pre-computed, revealed over time and settled once", async () => {
    const p = await profile();
    const { battleId, sessionId: bSession } = await battles.startBattle(p, { level: "beginner" });
    const { data: tl } = await db.from("ai_battle_timelines").select("timeline").eq("battle_id", battleId).single();
    const timeline = tl!.timeline as unknown as { index: number; at: number; points: number; correct: boolean }[];
    const { count: qCount } = await db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", bSession);
    expect(timeline).toHaveLength(qCount!);

    // Before the first question is served nothing is revealed.
    const before = await battles.getBattleState(user.id, battleId);
    expect(before.ai.events).toEqual([]);
    expect(before.nextEventInMs).toBeNull();

    // Pretend the battle started 9 seconds ago: only events due by then are shown.
    const started = new Date(Date.now() - 9000).toISOString();
    await db.from("quiz_questions").update({ served_at: started }).eq("session_id", bSession).eq("position", 0);
    const mid = await battles.getBattleState(user.id, battleId);
    expect(mid.ai.events.length).toBe(timeline.filter((e) => e.at <= mid.elapsedMs).length);
    expect(mid.ai.events.length).toBeLessThan(timeline.length);
    expect(JSON.stringify(mid)).not.toContain("accuracyUsed");

    // Can't settle early.
    await expect(battles.completeBattle(p, battleId)).rejects.toThrow();

    // Answer everything (all correct) and settle twice.
    for (;;) {
      const next = await practice.nextQuestion(user.id, bSession);
      if (!next.question) break;
      const key = await keyFor(next.question.id);
      const r = await practice.submitAnswer(p, { sessionId: bSession, questionId: next.question.id, answer: rightAnswer(key), idempotencyKey: `k-${crypto.randomUUID()}` });
      // Both sides score with the same rule: 10 + speed bonus for a correct answer.
      if (r.result.isCorrect) expect(r.result.points).toBeGreaterThanOrEqual(10);
    }
    const ratingBefore = p.rival_rating;
    const end1 = await battles.completeBattle(p, battleId);
    const end2 = await battles.completeBattle(await profile(), battleId);
    expect(end2.outcome).toBe(end1.outcome);
    expect(end1.ai.score).toBe(timeline.reduce((a, e) => a + e.points, 0));
    const after = await profile();
    expect(after.battles_completed).toBe(1);
    if (end1.outcome === "win") expect(after.rival_rating).toBeGreaterThan(ratingBefore);
    const victories = (await db.from("xp_transactions").select("id").eq("owner_id", user.id).eq("reason", "battle_victory")).data ?? [];
    expect(victories.length).toBe(end1.outcome === "win" ? 1 : 0);
  });

  it("daily challenge: one per local day", async () => {
    const p = await profile();
    const a = await practice.createSession(p, { mode: "challenge" });
    const b = await practice.createSession(p, { mode: "challenge" });
    expect(b.sessionId).toBe(a.sessionId);
    expect(b.resumed).toBe(true);
  });

  it("offline answers sync idempotently and complete the pack", async () => {
    const { createOfflinePack, syncOfflineAnswers } = await import("@/server/offline");
    const p = await profile();
    const pack = await createOfflinePack(p);
    expect(pack.questions.length).toBeGreaterThan(0);
    expect(JSON.stringify(pack)).not.toContain("optionId");
    const items = [];
    for (const q of pack.questions) {
      const key = await keyFor(q.id);
      items.push({ sessionId: pack.sessionId, questionId: q.id, answer: rightAnswer(key), idempotencyKey: `off-${crypto.randomUUID()}`, clientResponseMs: 4000 });
    }
    const first = await syncOfflineAnswers(p, items);
    expect(first.acknowledged).toHaveLength(items.length);
    expect(first.sessionsCompleted).toEqual([pack.sessionId]);
    // Re-sending the same outbox (lost response) changes nothing.
    const { data: xpBefore } = await db.from("xp_transactions").select("id").eq("owner_id", user.id);
    const second = await syncOfflineAnswers(p, items);
    expect(second.acknowledged).toHaveLength(items.length);
    const { data: xpAfter } = await db.from("xp_transactions").select("id").eq("owner_id", user.id);
    expect(xpAfter!.length).toBe(xpBefore!.length);
    const { data: offline } = await db.from("user_answers").select("offline").eq("session_id", pack.sessionId);
    expect(offline!.every((o) => o.offline)).toBe(true);
  });
});
