import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { env } from "@/lib/env";

/**
 * Product analytics (section 17). Events are always stored in
 * analytics_events (so metrics work without a third party) and forwarded to
 * PostHog when NEXT_PUBLIC_POSTHOG_KEY is set. No email or name is sent.
 */
export type AnalyticsEvent =
  | "signup_completed"
  | "onboarding_completed"
  | "words_added"
  | "enrichment_finished"
  | "word_edited"
  | "word_regenerated"
  | "problem_reported"
  | "session_started"
  | "session_completed"
  | "battle_completed"
  | "daily_goal_met"
  | "streak_extended"
  | "streak_broken"
  | "freeze_used"
  | "notification_sent"
  | "notification_opened"
  | "budget_alert"
  | "app_installed"
  | "game_started"
  | "game_finished";

export async function track(ownerId: string | null, name: AnalyticsEvent, props: Record<string, unknown> = {}) {
  try {
    await adminClient().from("analytics_events").insert({ owner_id: ownerId, name, props: props as never });
    if (env.posthogKey) {
      void fetch(`${env.posthogHost.replace(/\/$/, "")}/capture/`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ api_key: env.posthogKey, event: name, distinct_id: ownerId ?? "anonymous", properties: props }),
      }).catch(() => undefined);
    }
  } catch (err) {
    console.error("analytics failed", err);
  }
}
