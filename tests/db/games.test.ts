import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createTestUser, dbAvailable, deleteTestUser, service, type TestUser } from "./helpers";
import type { AnswerKey, SubmittedAnswer } from "@/lib/practice/types";

const available = await dbAvailable();

/**
 * Games on the database: bombs are real server-graded questions with
 * shields and a game over the server enforces; Word Rain taps are matched
 * by the server's clock against answer keys the browser never sees.
 */
describe.skipIf(!available)("games", async () => {
  const practice = await import("@/server/practice");
  const games = await import("@/server/games");
  const { addStarterPack } = await import("@/server/vocabulary");
  const { BOMB_TYPES } = await import("@/lib/practice/types");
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
  const right = (k: AnswerKey): SubmittedAnswer => (k.kind === "option" ? { kind: "option", optionId: k.optionId } : { kind: "typed", text: "x" });
  const wrong = (k: AnswerKey): SubmittedAnswer => ({ kind: "option", optionId: k.kind === "option" && k.optionId === "o1" ? "o2" : "o1" });

  beforeAll(async () => {
    user = await createTestUser("games", { new_words_per_day: 100 });
    await addStarterPack(user.id, "gre-core");
  });
  afterAll(async () => {
    await deleteTestUser(user);
  });

  describe("Defuse the Bomb", () => {
    it("builds a level of word-option bombs and locks later levels", async () => {
      const p = await profile();
      await expect(games.startBomb(p, { level: 2 })).rejects.toThrow(/Clear level 1 first/);
      const { sessionId } = await games.startBomb(p, { level: 1 });
      const { data: session } = await db.from("quiz_sessions").select("mode, game, timed, seconds_per_question, question_count, game_state").eq("id", sessionId).single();
      expect(session).toMatchObject({ mode: "game", game: "bomb", timed: true, seconds_per_question: 20, game_state: { level: 1, shields: 2 } });
      expect(session!.question_count).toBeGreaterThanOrEqual(5);
      const { data: qs } = await db.from("quiz_questions").select("type, options, served_at").eq("session_id", sessionId);
      for (const q of qs!) {
        expect(BOMB_TYPES).toContain(q.type);
        expect((q.options as unknown[]).length).toBeGreaterThanOrEqual(3);
        expect((q.options as unknown[]).length).toBeLessThanOrEqual(4);
        expect(q.served_at).toBeNull();
      }
    });

    it("refuses answers to bombs the server hasn't served", async () => {
      const p = await profile();
      const { sessionId } = await games.startBomb(p, { level: 1 });
      const { data: q } = await db.from("quiz_questions").select("id").eq("session_id", sessionId).order("position").limit(1).single();
      const k = await keyFor(q!.id);
      await expect(practice.submitAnswer(p, { sessionId, questionId: q!.id, answer: right(k), idempotencyKey: `bomb-unserved-${q!.id}` })).rejects.toThrow(/isn't ready/);
    });

    it("clears a level, awards the bonus once and unlocks the next level", async () => {
      const p = await profile();
      const { sessionId } = await games.startBomb(p, { level: 1 });
      for (;;) {
        const next = await practice.nextQuestion(user.id, sessionId);
        expect(next.session.game).toMatchObject({ kind: "bomb", shieldsLeft: 2, exploded: false });
        if (!next.question) break;
        const k = await keyFor(next.question.id);
        const r = await practice.submitAnswer(p, { sessionId, questionId: next.question.id, answer: right(k), idempotencyKey: `bomb-ok-${next.question.id}` });
        expect(r.result.isCorrect).toBe(true);
        expect(r.result.reaskAdded).toBe(false);
      }
      const outcome = await games.finishBomb(p, sessionId);
      expect(outcome.game).toMatchObject({ kind: "bomb", level: 1, cleared: true, exploded: false, mistakes: 0 });
      expect(outcome.awards).toContainEqual({ reason: "bomb_level", reference_id: sessionId, amount: 20 });
      await games.finishBomb(p, sessionId);
      const { data: xp } = await db.from("xp_transactions").select("amount").eq("owner_id", user.id).eq("reason", "bomb_level").eq("reference_id", sessionId);
      expect(xp).toEqual([{ amount: 20 }]);
      expect((await games.bombProgress(p)).unlockedLevel).toBe(2);
    });

    it("goes off after more mistakes than shields, and serves nothing more", async () => {
      const p = await profile();
      const { sessionId } = await games.startBomb(p, { level: 1 });
      const { data: before } = await db.from("quiz_sessions").select("question_count").eq("id", sessionId).single();
      for (let i = 0; i < 3; i++) {
        const next = await practice.nextQuestion(user.id, sessionId);
        const k = await keyFor(next.question!.id);
        await practice.submitAnswer(p, { sessionId, questionId: next.question!.id, answer: wrong(k), idempotencyKey: `bomb-bad-${next.question!.id}` });
      }
      const after = await practice.nextQuestion(user.id, sessionId);
      expect(after.question).toBeNull();
      expect(after.session.game).toMatchObject({ mistakes: 3, shieldsLeft: 0, exploded: true });
      const { data: same } = await db.from("quiz_sessions").select("question_count").eq("id", sessionId).single();
      expect(same!.question_count).toBe(before!.question_count); // no re-asks in games
      const outcome = await games.finishBomb(p, sessionId);
      expect(outcome.game).toMatchObject({ cleared: false, exploded: true });
      expect(outcome.awards.find((a) => a.reason === "bomb_level")).toBeUndefined();
    });
  });

  describe("Word Rain", () => {
    async function drops(sessionId: string, wave: number) {
      const { data } = await db.from("quiz_questions").select("id, prompt, served_at").eq("session_id", sessionId).order("position");
      return (data ?? []).filter((d) => (d.prompt as { wave: number }).wave === wave);
    }
    async function makeFalling(id: string, msAgo = 1000) {
      await db.from("quiz_questions").update({ served_at: new Date(Date.now() - msAgo).toISOString() }).eq("id", id);
    }
    async function buttonFor(id: string) {
      const k = await keyFor(id);
      return k.kind === "option" ? k.optionId : "";
    }
    const tap = (sessionId: string, buttonId: string) => ({ sessionId, buttonId, tapId: games.tapKey(sessionId, crypto.randomUUID()) });

    it("schedules a first wave with word buttons but no answers", async () => {
      const { sessionId } = await games.startRain(await profile());
      const s = await games.rainState(await profile(), sessionId);
      expect(s).toMatchObject({ status: "playing", wave: 1, wavesTotal: 8, floor: 3, score: 0 });
      expect(s.buttons).toHaveLength(4);
      expect(s.drops).toHaveLength(6);
      expect(s.drops.every((d) => d.state === "pending" && d.spawnAt > s.serverNow && d.definition)).toBe(true);
      expect(JSON.stringify(s)).not.toMatch(/optionId|correct/i);
    });

    it("rejects early taps, locks after a wrong tap, scores hits once, and breaks combos", async () => {
      const p = await profile();
      const { sessionId } = await games.startRain(p);
      const first = (await drops(sessionId, 1))[0];
      const early = await games.rainTap(p, tap(sessionId, await buttonFor(first.id)));
      expect(early.outcome).toBe("wrong"); // nothing is falling yet
      expect((await games.rainTap(p, tap(sessionId, await buttonFor(first.id)))).outcome).toBe("locked");

      await new Promise((r) => setTimeout(r, 700));
      await makeFalling(first.id);
      const t = tap(sessionId, await buttonFor(first.id));
      const hit = await games.rainTap(p, t);
      expect(hit).toMatchObject({ outcome: "hit", dropId: first.id, points: 10 });
      expect(hit.state.combo).toBe(1);
      const again = await games.rainTap(p, t);
      expect(again).toMatchObject({ outcome: "hit", dropId: first.id });
      expect(again.state.score).toBe(10);

      const second = (await drops(sessionId, 1))[1];
      await makeFalling(second.id);
      const correct = await buttonFor(second.id);
      const miss = await games.rainTap(p, tap(sessionId, correct === "b1" ? "b2" : "b1"));
      expect(miss.outcome).toBe("wrong");
      expect(miss.state.combo).toBe(0);
    });

    it("counts landed drops as misses by server time and ends when the floor breaks", async () => {
      const p = await profile();
      const { sessionId } = await games.startRain(p);
      for (const d of await drops(sessionId, 1)) await makeFalling(d.id, 60_000);
      const s = await games.rainState(p, sessionId);
      expect(s).toMatchObject({ status: "over", result: "floor_broken", floor: 0, misses: 6, hits: 0 });
      const outcome = await games.finishRain(p, sessionId);
      expect(outcome.game).toMatchObject({ kind: "rain", result: "floor_broken", hits: 0, misses: 6 });
      expect(outcome.awards).toEqual([]);
    });

    it("starts a faster wave after one is cleared, with combo multipliers and capped XP", async () => {
      const p = await profile();
      const reviews = async () => (await db.from("review_logs").select("id", { count: "exact", head: true }).eq("owner_id", user.id)).count;
      const reviewsBefore = await reviews();
      const { sessionId } = await games.startRain(p);
      const wave1 = await drops(sessionId, 1);
      let last;
      for (const d of wave1) {
        await makeFalling(d.id);
        last = await games.rainTap(p, tap(sessionId, await buttonFor(d.id)));
        expect(last.outcome).toBe("hit");
      }
      // combo 1..6 => x1, x1, x2, x2, x2, x3
      expect(last!.state.score).toBe(110);
      expect(last!.state.wave).toBe(2);
      const wave2 = await drops(sessionId, 2);
      expect(wave2.length).toBe(6);
      expect((wave2[0].prompt as { fallMs: number }).fallMs).toBeLessThan((wave1[0].prompt as { fallMs: number }).fallMs);

      const outcome = await games.finishRain(p, sessionId);
      expect(outcome.game).toMatchObject({ kind: "rain", result: "quit", hits: 6, score: 110, maxCombo: 6 });
      expect(outcome.awards).toEqual([{ reason: "game_rain", reference_id: sessionId, amount: 6 }]);
      // Taps are a game, not reviews: schedules are untouched.
      expect(await reviews()).toBe(reviewsBefore);
    });
  });

  it("keeps quiz questions (which name the answer word) away from browsers", async () => {
    const { data, error } = await user.client.from("quiz_questions").select("id, word_id").limit(1);
    expect(error?.code === "42501" || (data ?? []).length === 0).toBe(true);
  });
});
