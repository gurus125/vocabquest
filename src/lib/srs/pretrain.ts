import { default_w, forgetting_curve, INIT_S_MAX, S_MIN } from "ts-fsrs";

/**
 * Personal FSRS initial-stability pre-training (section 10, Phase 5).
 *
 * The full FSRS optimiser needs a gradient-descent trainer; the most
 * impactful and robust part for small personal datasets is the pre-train
 * step, which fits the four initial stabilities w[0..3] (one per first
 * rating) from how often the *second* review was recalled after t days.
 * Each S is fitted by minimising log loss over a grid, then forced to be
 * monotonic (Again <= Hard <= Good <= Easy). Ratings with too little data
 * keep the default.
 */
export interface FirstReviewPair {
  /** Rating given at the first review (1-4). */
  firstRating: number;
  /** Days between the first and the second review. */
  elapsedDays: number;
  /** Whether the second review was recalled (rating > 1). */
  recalled: boolean;
}

export interface PretrainResult {
  w: number[];
  fitted: Record<number, { stability: number; n: number } | null>;
  logLossBefore: number;
  logLossAfter: number;
  reviewCount: number;
}

export const MIN_PAIRS_PER_RATING = 20;

function logLoss(pairs: FirstReviewPair[], s: number, params: readonly number[]): number {
  let total = 0;
  for (const p of pairs) {
    const r = Math.min(0.9999, Math.max(0.0001, forgetting_curve(params as number[], Math.max(0, p.elapsedDays), s)));
    total += p.recalled ? -Math.log(r) : -Math.log(1 - r);
  }
  return total;
}

function grid(): number[] {
  const out: number[] = [];
  for (let s = Math.max(S_MIN, 0.05); s <= INIT_S_MAX; s *= 1.08) out.push(s);
  return out;
}

export function pretrainInitialStability(pairs: FirstReviewPair[], baseW: readonly number[] = default_w): PretrainResult {
  const w = [...baseW];
  const fitted: PretrainResult["fitted"] = { 1: null, 2: null, 3: null, 4: null };
  const candidates = grid();
  let before = 0;
  let after = 0;
  for (const rating of [1, 2, 3, 4]) {
    const group = pairs.filter((p) => p.firstRating === rating);
    const defaultS = baseW[rating - 1];
    const lossDefault = logLoss(group, defaultS, baseW);
    before += lossDefault;
    if (group.length < MIN_PAIRS_PER_RATING) {
      after += lossDefault;
      continue;
    }
    let bestS = defaultS;
    let best = lossDefault;
    for (const s of candidates) {
      const l = logLoss(group, s, baseW);
      if (l < best) {
        best = l;
        bestS = s;
      }
    }
    // Shrink towards the default for modest datasets (simple Bayesian prior).
    const weight = group.length / (group.length + 50);
    const blended = Math.exp(weight * Math.log(bestS) + (1 - weight) * Math.log(defaultS));
    w[rating - 1] = Math.round(blended * 10000) / 10000;
    fitted[rating] = { stability: w[rating - 1], n: group.length };
    after += logLoss(group, w[rating - 1], baseW);
  }
  // Monotonic: S(Again) <= S(Hard) <= S(Good) <= S(Easy).
  for (let i = 1; i < 4; i++) if (w[i] < w[i - 1]) w[i] = w[i - 1];
  const n = pairs.length || 1;
  return { w, fitted, logLossBefore: before / n, logLossAfter: after / n, reviewCount: pairs.length };
}
