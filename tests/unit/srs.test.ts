import { describe, expect, it } from "vitest";
import { applyPracticeOnly, applyReview, deriveStatus, percentile, pushOutForMastered, Rating, ratingFor, reviewPriority, type ProgressRow } from "@/lib/srs/scheduler";

const base = { slowMs: 9000, fastMs: 4000 };

describe("FSRS rating mapping (section 10.1)", () => {
  it("maps wrong to Again", () => {
    expect(ratingFor({ grade: "wrong", questionType: "meaning_mcq", responseMs: 1000, typed: false, ...base })).toBe(Rating.Again);
  });
  it("maps close or slow correct to Hard", () => {
    expect(ratingFor({ grade: "close", questionType: "type_word", responseMs: 1000, typed: true, ...base })).toBe(Rating.Hard);
    expect(ratingFor({ grade: "correct", questionType: "meaning_mcq", responseMs: 12000, typed: false, ...base })).toBe(Rating.Hard);
  });
  it("maps correct recognition to Good", () => {
    expect(ratingFor({ grade: "correct", questionType: "meaning_mcq", responseMs: 2000, typed: false, ...base })).toBe(Rating.Good);
  });
  it("maps fast correct recall to Easy", () => {
    expect(ratingFor({ grade: "correct", questionType: "type_word", responseMs: 2000, typed: true, ...base })).toBe(Rating.Easy);
    expect(ratingFor({ grade: "correct", questionType: "fill_blank", responseMs: 2000, typed: true, ...base })).toBe(Rating.Easy);
    // recall but not fast -> Good
    expect(ratingFor({ grade: "correct", questionType: "type_word", responseMs: 6000, typed: true, ...base })).toBe(Rating.Good);
  });
  it("needs enough history for percentiles", () => {
    expect(percentile([1, 2, 3], 75)).toBeNull();
    expect(percentile([1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 75)).toBe(8);
  });
});

describe("scheduling and statuses (sections 5.6, 10.2)", () => {
  const now = new Date("2026-01-10T10:00:00Z");
  it("new word schedules soon after a wrong answer and later after a right one", () => {
    const wrong = applyReview(null, Rating.Again, false, now, { enableFuzz: false });
    const right = applyReview(null, Rating.Good, true, now, { enableFuzz: false });
    expect(new Date(wrong.progress.due_at).getTime()).toBeLessThan(new Date(right.progress.due_at).getTime());
    expect(new Date(wrong.progress.due_at).getTime() - now.getTime()).toBeLessThan(86_400_000);
    expect(deriveStatus(right.progress)).toBe("learning");
    expect(deriveStatus(null)).toBe("new");
  });

  it("intervals grow with repeated correct answers and reach mastered", () => {
    let row: ProgressRow | null = null;
    let t = now;
    const intervals: number[] = [];
    for (let i = 0; i < 8; i++) {
      const out = applyReview(row, Rating.Good, true, t, { enableFuzz: false });
      row = out.progress;
      intervals.push(out.progress.scheduled_days);
      t = new Date(out.progress.due_at);
    }
    expect(intervals[intervals.length - 1]).toBeGreaterThan(intervals[2]);
    expect(deriveStatus(row)).toBe("mastered");
    expect(row!.recent_results).toHaveLength(5);
  });

  it("override wins and manual mastered pushes the review out", () => {
    const out = applyReview(null, Rating.Good, true, now, { enableFuzz: false });
    expect(deriveStatus(out.progress, "mastered")).toBe("mastered");
    const pushed = pushOutForMastered(out.progress, now);
    expect(new Date(pushed.due_at).getTime()).toBeGreaterThanOrEqual(now.getTime() + 21 * 86_400_000);
  });

  it("practice-only answers do not change the schedule", () => {
    const out = applyReview(null, Rating.Good, true, now, { enableFuzz: false });
    const p = applyPracticeOnly(out.progress, false);
    expect(p.due_at).toBe(out.progress.due_at);
    expect(p.attempts).toBe(2);
  });

  it("prioritises the most overdue reviews", () => {
    const a = applyReview(null, Rating.Good, true, new Date("2026-01-01T00:00:00Z"), { enableFuzz: false }).progress;
    const b = applyReview(null, Rating.Good, true, new Date("2026-01-08T00:00:00Z"), { enableFuzz: false }).progress;
    expect(reviewPriority(a, now)).toBeGreaterThan(reviewPriority(b, now));
  });
});
