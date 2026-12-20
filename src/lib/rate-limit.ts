import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { UserError } from "@/lib/errors";

/** Per-user fixed-window rate limits (sections 9.4, 16). */
export const LIMITS = {
  createSession: { window: 60, max: 20 },
  submitAnswer: { window: 60, max: 240 },
  addWords: { window: 60, max: 30 },
  import: { window: 3600, max: 30 },
  regenerate: { window: 3600, max: 30 },
  report: { window: 3600, max: 50 },
  battle: { window: 60, max: 10 },
  game: { window: 60, max: 20 },
  gameTap: { window: 60, max: 600 },
} as const;

export async function rateLimit(ownerId: string, bucket: keyof typeof LIMITS) {
  const { window, max } = LIMITS[bucket];
  const { data, error } = await adminClient().rpc("rate_limit_hit", {
    p_owner: ownerId,
    p_bucket: bucket,
    p_window_seconds: window,
    p_max: max,
  });
  if (error) throw error;
  if (data === false) throw new UserError("You're going a bit fast – please wait a moment and try again.", "rate_limited");
}
