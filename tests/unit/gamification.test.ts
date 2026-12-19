import { describe, expect, it } from "vitest";
import { answerXp, battlePoints, levelFor, perfectQuizEligible } from "@/lib/gamification/xp";
import { EMPTY_STREAK, recordActiveDay, reconcileStreak, displayStreak } from "@/lib/gamification/streaks";
import { addDays, effectiveTimezone, endOfLocalDay, inQuietHours, localDate, startOfLocalDay, weekStart } from "@/lib/time/local-date";

describe("XP rules (section 8)", () => {
  it("awards full XP for the first 2 correct answers per word per day, then +2", () => {
    expect(answerXp({ grade: "correct", fullRewardsToday: 0, timed: false, remainingFraction: 1 }).total).toBe(10);
    expect(answerXp({ grade: "correct", fullRewardsToday: 1, timed: false, remainingFraction: 1 }).total).toBe(10);
    expect(answerXp({ grade: "correct", fullRewardsToday: 2, timed: false, remainingFraction: 1 }).total).toBe(2);
  });
  it("close answers earn half, wrong answers never negative", () => {
    expect(answerXp({ grade: "close", fullRewardsToday: 0, timed: true, remainingFraction: 1 }).total).toBe(5);
    expect(answerXp({ grade: "wrong", fullRewardsToday: 0, timed: true, remainingFraction: 1 }).total).toBe(0);
  });
  it("speed bonus only when timed", () => {
    expect(answerXp({ grade: "correct", fullRewardsToday: 0, timed: false, remainingFraction: 0.9 }).speed).toBe(0);
    expect(answerXp({ grade: "correct", fullRewardsToday: 0, timed: true, remainingFraction: 1 }).speed).toBe(5);
    expect(answerXp({ grade: "correct", fullRewardsToday: 0, timed: true, remainingFraction: 0.5 }).speed).toBe(3);
    expect(battlePoints(true, 0)).toBe(10);
    expect(battlePoints(false, 1)).toBe(0);
  });
  it("perfect quiz needs normal mode, 10+ questions, all correct and no recent identical set", () => {
    const ok = { mode: "normal", questionCount: 10, correctCount: 10, answeredCount: 10, sameSetRewardedRecently: false };
    expect(perfectQuizEligible(ok)).toBe(true);
    expect(perfectQuizEligible({ ...ok, questionCount: 5, correctCount: 5, answeredCount: 5 })).toBe(false);
    expect(perfectQuizEligible({ ...ok, mode: "review" })).toBe(false);
    expect(perfectQuizEligible({ ...ok, sameSetRewardedRecently: true })).toBe(false);
    expect(perfectQuizEligible({ ...ok, correctCount: 9 })).toBe(false);
  });
  it("levels every 500 XP", () => {
    expect(levelFor(0).level).toBe(1);
    expect(levelFor(499).level).toBe(1);
    expect(levelFor(500).level).toBe(2);
    expect(levelFor(750).intoLevel).toBe(250);
  });
});

describe("streaks and freezes (section 9.1)", () => {
  it("extends on consecutive days and is idempotent per day", () => {
    let s = recordActiveDay(EMPTY_STREAK, "2026-03-01").state;
    s = recordActiveDay(s, "2026-03-01").state;
    expect(s.current).toBe(1);
    s = recordActiveDay(s, "2026-03-02").state;
    expect(s.current).toBe(2);
    expect(s.longest).toBe(2);
  });
  it("breaks after a full missed day with no freeze", () => {
    let s = recordActiveDay(EMPTY_STREAK, "2026-03-01").state;
    s = recordActiveDay(s, "2026-03-02").state;
    expect(displayStreak(s, "2026-03-03")).toBe(2); // today not over yet
    expect(displayStreak(s, "2026-03-04")).toBe(0);
    const r = recordActiveDay(s, "2026-03-04");
    expect(r.state.current).toBe(1);
    expect(r.events.broken).toBe(true);
  });
  it("earns one freeze per 7-day milestone (max 2) and uses it automatically", () => {
    let s = EMPTY_STREAK;
    for (let i = 0; i < 7; i++) s = recordActiveDay(s, addDays("2026-03-01", i)).state;
    expect(s.current).toBe(7);
    expect(s.freezesAvailable).toBe(1);
    // miss 2026-03-08, come back 03-09
    const r = recordActiveDay(s, "2026-03-09");
    expect(r.events.freezesUsed).toBe(1);
    expect(r.state.current).toBe(8);
    expect(r.state.freezesAvailable).toBe(0);
    expect(r.state.notice).toEqual({ kind: "freeze_used", days: 1, streak: 7 });
  });
  it("caps freezes at 2", () => {
    let s = EMPTY_STREAK;
    for (let i = 0; i < 28; i++) s = recordActiveDay(s, addDays("2026-03-01", i)).state;
    expect(s.freezesAvailable).toBe(2);
  });
  it("does not partially consume freezes when the gap is too long", () => {
    let s = EMPTY_STREAK;
    for (let i = 0; i < 7; i++) s = recordActiveDay(s, addDays("2026-03-01", i)).state;
    const r = reconcileStreak(s, "2026-03-11");
    expect(r.state.current).toBe(0);
    expect(r.state.freezesAvailable).toBe(1);
  });
  it("ignores activity for an older date (late offline sync)", () => {
    let s = recordActiveDay(EMPTY_STREAK, "2026-03-05").state;
    s = recordActiveDay(s, "2026-03-04").state;
    expect(s.current).toBe(1);
    expect(s.lastActiveDate).toBe("2026-03-05");
  });
});

describe("local days and timezones", () => {
  it("computes local dates around midnight", () => {
    const t = new Date("2026-03-01T23:30:00Z");
    expect(localDate(t, "UTC")).toBe("2026-03-01");
    expect(localDate(t, "Asia/Kolkata")).toBe("2026-03-02");
    expect(localDate(t, "America/Los_Angeles")).toBe("2026-03-01");
    expect(localDate(t, "Not/AZone")).toBe("2026-03-01");
  });
  it("finds local day boundaries including DST days", () => {
    expect(startOfLocalDay("2026-03-02", "Asia/Kolkata").toISOString()).toBe("2026-03-01T18:30:00.000Z");
    // US DST starts 2026-03-08
    expect(startOfLocalDay("2026-03-08", "America/New_York").toISOString()).toBe("2026-03-08T05:00:00.000Z");
    expect(startOfLocalDay("2026-03-09", "America/New_York").toISOString()).toBe("2026-03-09T04:00:00.000Z");
    expect(endOfLocalDay("2026-03-01", "UTC").toISOString()).toBe("2026-03-01T23:59:59.999Z");
  });
  it("applies a timezone change only from the next local day", () => {
    const profile = { timezone: "UTC", pending_timezone: "Asia/Tokyo", pending_timezone_from: "2026-03-02" };
    expect(effectiveTimezone(profile, new Date("2026-03-01T20:00:00Z")).timezone).toBe("UTC");
    expect(effectiveTimezone(profile, new Date("2026-03-02T01:00:00Z"))).toEqual({ timezone: "Asia/Tokyo", promote: true });
  });
  it("streak cannot be gained by switching zones: same local date is idempotent", () => {
    // Active on 03-01 in UTC late evening; switching to Tokyo the same instant would be 03-02.
    let s = recordActiveDay(EMPTY_STREAK, localDate(new Date("2026-03-01T20:00:00Z"), "UTC")).state;
    // The change only applies next day, so the second session the same instant still counts for 03-01.
    const tz = effectiveTimezone({ timezone: "UTC", pending_timezone: "Asia/Tokyo", pending_timezone_from: "2026-03-02" }, new Date("2026-03-01T20:05:00Z"));
    s = recordActiveDay(s, localDate(new Date("2026-03-01T20:05:00Z"), tz.timezone)).state;
    expect(s.current).toBe(1);
  });
  it("week start and quiet hours", () => {
    expect(weekStart("2026-03-04")).toBe("2026-03-02");
    expect(weekStart("2026-03-08")).toBe("2026-03-02");
    expect(inQuietHours({ hour: 23, minute: 0 }, "22:00", "08:00")).toBe(true);
    expect(inQuietHours({ hour: 7, minute: 59 }, "22:00", "08:00")).toBe(true);
    expect(inQuietHours({ hour: 12, minute: 0 }, "22:00", "08:00")).toBe(false);
  });
});
