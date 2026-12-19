/**
 * Local-day helpers (section 9.1). All "day" logic is computed on the server
 * in the user's saved timezone and stored as a plain date string.
 */

export type LocalDate = string; // YYYY-MM-DD

export function isValidTimezone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function localDate(now: Date, timezone: string): LocalDate {
  const tz = isValidTimezone(timezone) ? timezone : "UTC";
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Local wall-clock hour and minute. */
export function localTime(now: Date, timezone: string): { hour: number; minute: number } {
  const tz = isValidTimezone(timezone) ? timezone : "UTC";
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  return {
    hour: Number(parts.find((p) => p.type === "hour")!.value),
    minute: Number(parts.find((p) => p.type === "minute")!.value),
  };
}

export function addDays(date: LocalDate, days: number): LocalDate {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** b - a in whole days. */
export function diffDays(a: LocalDate, b: LocalDate): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}

/** Offset (ms) of a timezone from UTC at a given instant. */
function tzOffsetMs(at: Date, timezone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: timezone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const v = (t: string) => Number(parts.find((p) => p.type === t)!.value);
  const asUtc = Date.UTC(v("year"), v("month") - 1, v("day"), v("hour"), v("minute"), v("second"));
  return asUtc - Math.floor(at.getTime() / 1000) * 1000;
}

/** The UTC instant at which a local date starts in a timezone. */
export function startOfLocalDay(date: LocalDate, timezone: string): Date {
  const tz = isValidTimezone(timezone) ? timezone : "UTC";
  const guess = new Date(`${date}T00:00:00Z`);
  let t = guess.getTime() - tzOffsetMs(guess, tz);
  // Re-evaluate once to handle DST transitions.
  t = guess.getTime() - tzOffsetMs(new Date(t), tz);
  return new Date(t);
}

export function endOfLocalDay(date: LocalDate, timezone: string): Date {
  return new Date(startOfLocalDay(addDays(date, 1), timezone).getTime() - 1);
}

export interface TimezoneProfile {
  timezone: string;
  pending_timezone: string | null;
  pending_timezone_from: string | null;
}

/**
 * A timezone change applies from the next local day, so a streak can never be
 * gained or lost by switching zones (section 9.1).
 */
export function effectiveTimezone(profile: TimezoneProfile, now: Date): { timezone: string; promote: boolean } {
  if (profile.pending_timezone && profile.pending_timezone_from) {
    const today = localDate(now, profile.timezone);
    if (today >= profile.pending_timezone_from) return { timezone: profile.pending_timezone, promote: true };
  }
  return { timezone: profile.timezone, promote: false };
}

/** Monday of the week containing `date`. */
export function weekStart(date: LocalDate): LocalDate {
  const d = new Date(`${date}T00:00:00Z`);
  const day = d.getUTCDay(); // 0 Sun
  const delta = day === 0 ? -6 : 1 - day;
  return addDays(date, delta);
}

export function inQuietHours(hm: { hour: number; minute: number }, start: string, end: string): boolean {
  const toMin = (s: string) => {
    const [h, m] = s.split(":").map(Number);
    return h * 60 + (m || 0);
  };
  const now = hm.hour * 60 + hm.minute;
  const s = toMin(start);
  const e = toMin(end);
  if (s === e) return false;
  return s < e ? now >= s && now < e : now >= s || now < e;
}
