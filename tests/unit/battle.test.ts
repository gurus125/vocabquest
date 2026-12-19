import { describe, expect, it } from "vitest";
import { DEFAULT_OPPONENTS, outcomeFor, revealedEvents, simulateOpponent, skewedTime, updateRating } from "@/lib/battle/simulator";
import { mulberry32 } from "@/lib/random";

const questions = Array.from({ length: 10 }, () => ({ difficulty: "medium" as const, typed: false }));

describe("AI opponent simulation (section 7.2)", () => {
  it("is deterministic for the same seed", () => {
    const a = simulateOpponent({ seed: 42, level: "expert", questions, secondsPerQuestion: 20 });
    const b = simulateOpponent({ seed: 42, level: "expert", questions, secondsPerQuestion: 20 });
    expect(a).toEqual(b);
    const c = simulateOpponent({ seed: 43, level: "expert", questions, secondsPerQuestion: 20 });
    expect(c.timeline).not.toEqual(a.timeline);
  });

  it("response times stay within the level's range and the time limit", () => {
    for (const level of ["beginner", "intermediate", "expert"] as const) {
      const p = DEFAULT_OPPONENTS[level];
      for (let seed = 0; seed < 50; seed++) {
        const { timeline } = simulateOpponent({ seed, level, questions, secondsPerQuestion: 20 });
        for (const e of timeline) {
          expect(e.ms).toBeGreaterThanOrEqual(p.min_ms);
          expect(e.ms).toBeLessThanOrEqual(p.max_ms);
        }
        // cumulative times
        expect(timeline[9].at).toBe(timeline.reduce((s, e) => s + e.ms, 0));
      }
    }
  });

  it("accuracy approximates configured levels", () => {
    const rate = (level: "beginner" | "intermediate" | "expert") => {
      let correct = 0;
      let total = 0;
      for (let seed = 0; seed < 400; seed++) {
        const { timeline } = simulateOpponent({ seed, level, questions, secondsPerQuestion: 20, expectedUserAccuracy: 0 });
        correct += timeline.filter((e) => e.correct).length;
        total += timeline.length;
      }
      return correct / total;
    };
    expect(rate("beginner")).toBeGreaterThan(0.5);
    expect(rate("beginner")).toBeLessThan(0.6);
    expect(rate("intermediate")).toBeGreaterThan(0.67);
    expect(rate("intermediate")).toBeLessThan(0.77);
    expect(rate("expert")).toBeGreaterThan(0.83);
    expect(rate("expert")).toBeLessThan(0.93);
  });

  it("applies per-question accuracy adjustments", () => {
    const hardTyped = Array.from({ length: 10 }, () => ({ difficulty: "hard" as const, typed: true }));
    const { timeline } = simulateOpponent({ seed: 1, level: "intermediate", questions: hardTyped, secondsPerQuestion: 20 });
    expect(timeline[0].accuracyUsed).toBeCloseTo(0.72 - 0.1 - 0.05, 5);
    const easy = Array.from({ length: 10 }, () => ({ difficulty: "easy" as const, typed: false }));
    expect(simulateOpponent({ seed: 1, level: "beginner", questions: easy, secondsPerQuestion: 20 }).timeline[0].accuracyUsed).toBeCloseTo(0.6, 5);
  });

  it("rival matches the user's stats within ±5%", () => {
    for (let seed = 0; seed < 50; seed++) {
      const { params } = simulateOpponent({ seed, level: "rival", questions, secondsPerQuestion: 20, rival: { accuracy: 0.8, medianMs: 6000 } });
      expect(params.accuracy).toBeGreaterThanOrEqual(0.75);
      expect(params.accuracy).toBeLessThanOrEqual(0.85);
      expect(params.minMs).toBe(4500);
      expect(params.maxMs).toBe(7500);
    }
  });

  it("reveals only events whose time has passed", () => {
    const { timeline } = simulateOpponent({ seed: 9, level: "beginner", questions, secondsPerQuestion: 20 });
    expect(revealedEvents(timeline, 0)).toHaveLength(0);
    expect(revealedEvents(timeline, timeline[2].at)).toHaveLength(3);
    expect(revealedEvents(timeline, Infinity)).toHaveLength(10);
  });

  it("skewed times favour the faster end", () => {
    const rng = mulberry32(5);
    const xs = Array.from({ length: 2000 }, () => skewedTime(rng, 2000, 5000));
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean).toBeLessThan(3500);
  });

  it("Elo rating moves towards the result", () => {
    expect(updateRating(1000, 1000, 1)).toBe(1016);
    expect(updateRating(1000, 1000, 0)).toBe(984);
    expect(updateRating(1000, 1400, 1)).toBeGreaterThan(1025);
    expect(outcomeFor(50, 40)).toBe("win");
    expect(outcomeFor(40, 40)).toBe("draw");
  });
});
