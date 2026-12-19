import { deriveStatus, reviewPriority, type LearningStatus, type ProgressRow } from "./scheduler";

/**
 * Smart word selection for sessions (sections 6.1, 10.3).
 * Pure: given candidate words with their progress, return word ids in the
 * order they should be asked.
 */
export type SmartKind = "due" | "weak" | "new" | "favourites" | "mixed" | "missed" | "word";

export interface Candidate {
  id: string;
  createdAt: string;
  favourite: boolean;
  statusOverride: LearningStatus | null;
  progress: ProgressRow | null;
}

export interface SelectionInput {
  kind: SmartKind;
  count: number;
  now: Date;
  /** New words that may still be introduced today. */
  newCap: number;
  mix: { due: number; weak: number; new: number };
  /** Fill up with other words when the main categories run short (not for review). */
  fill: boolean;
}

export function isDue(c: Candidate, now: Date): boolean {
  return !!c.progress && c.progress.reps > 0 && new Date(c.progress.due_at).getTime() <= now.getTime();
}

export function isNew(c: Candidate): boolean {
  return !c.progress || c.progress.attempts === 0;
}

/** Weak: answered at least twice with low accuracy or repeated lapses. */
export function isWeak(c: Candidate): boolean {
  const p = c.progress;
  if (!p || p.attempts < 2) return false;
  const recent = p.recent_results.slice(-5);
  const recentAcc = recent.length ? recent.filter(Boolean).length / recent.length : 1;
  return p.accuracy < 0.7 || p.lapses >= 2 || recentAcc < 0.6;
}

export function weakness(c: Candidate): number {
  const p = c.progress!;
  return (1 - p.accuracy) * 10 + p.lapses;
}

export function categorize(cands: Candidate[], now: Date) {
  const due = cands.filter((c) => isDue(c, now)).sort((a, b) => reviewPriority(b.progress!, now) - reviewPriority(a.progress!, now));
  const weak = cands.filter((c) => isWeak(c)).sort((a, b) => weakness(b) - weakness(a));
  const fresh = cands.filter((c) => isNew(c) && c.statusOverride !== "mastered").sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const other = cands
    .filter((c) => !isNew(c) && !isDue(c, now))
    .sort((a, b) => new Date(a.progress!.due_at).getTime() - new Date(b.progress!.due_at).getTime());
  return { due, weak, fresh, other };
}

export function selectWords(cands: Candidate[], input: SelectionInput): string[] {
  const { now, count } = input;
  const { due, weak, fresh, other } = categorize(cands, now);
  const out: string[] = [];
  const seen = new Set<string>();
  const take = (list: Candidate[], n: number) => {
    for (const c of list) {
      if (n <= 0 || out.length >= count) break;
      if (seen.has(c.id)) continue;
      seen.add(c.id);
      out.push(c.id);
      n--;
    }
  };
  const newList = fresh.slice(0, Math.max(0, input.newCap));

  switch (input.kind) {
    case "due":
      take(due, count);
      break;
    case "weak":
      take(weak, count);
      break;
    case "new":
      take(newList, count);
      break;
    case "favourites": {
      const favs = cands.filter((c) => c.favourite);
      const ids = new Set(favs.map((c) => c.id));
      take(due.filter((c) => ids.has(c.id)), count);
      take(weak.filter((c) => ids.has(c.id)), count);
      take(favs, count);
      break;
    }
    case "word":
    case "missed":
      take(cands, count);
      break;
    case "mixed":
    default: {
      const nDue = Math.round(count * input.mix.due);
      const nWeak = Math.round(count * input.mix.weak);
      const nNew = Math.max(0, count - nDue - nWeak);
      take(due, nDue);
      take(weak, nWeak);
      take(newList, nNew);
      // Shortfall: more due, then weak, then new (within the cap).
      take(due, count);
      take(weak, count);
      take(newList, count);
      break;
    }
  }
  if (input.fill && out.length < count) {
    take(other, count);
    // Last resort for normal quizzes: practise known words beyond the new-word cap.
    take(fresh, count);
    take(cands, count);
  }
  return out;
}

export function statusCounts(cands: Candidate[]): Record<LearningStatus, number> {
  const out: Record<LearningStatus, number> = { new: 0, learning: 0, review: 0, mastered: 0 };
  for (const c of cands) out[deriveStatus(c.progress, c.statusOverride)]++;
  return out;
}
