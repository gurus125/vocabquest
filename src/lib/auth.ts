import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { adminClient } from "@/lib/supabase/admin";
import { setupError } from "@/lib/supabase/setup-error";
import { serverEnv } from "@/lib/env";
import { effectiveTimezone, localDate } from "@/lib/time/local-date";
import type { Profile } from "@/lib/db-types";

export const getSessionUser = cache(async () => {
  const supabase = await createClient();
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) return null;
  return data.user;
});

export async function requireUser() {
  const user = await getSessionUser();
  if (!user) redirect("/login");
  return user;
}

export const getProfile = cache(async (userId: string): Promise<Profile | null> => {
  const { data, error } = await adminClient().from("profiles").select("*").eq("id", userId).maybeSingle();
  if (error) throw setupError("read your profile", error);
  return data;
});

/** Signed-in user with a profile; redirects to onboarding unless allowed. */
export async function requireProfile(opts: { allowOnboarding?: boolean } = {}) {
  const user = await requireUser();
  let profile = await getProfile(user.id);
  if (!profile) {
    // Profile trigger should have created it; recover defensively.
    const db = adminClient();
    const created = await db.from("profiles").upsert({ id: user.id }, { onConflict: "id" });
    if (created.error) throw setupError("create your profile", created.error);
    const streak = await db.from("streaks").upsert({ owner_id: user.id }, { onConflict: "owner_id" });
    if (streak.error) throw setupError("create your streak", streak.error);
    const loaded = await db.from("profiles").select("*").eq("id", user.id).single();
    if (loaded.error || !loaded.data) throw setupError("load your profile", loaded.error);
    profile = loaded.data;
  }
  if (!opts.allowOnboarding && !profile.onboarding_done) redirect("/onboarding");
  return { user, profile };
}

/**
 * The user's clock: effective timezone and local date. Promotes a pending
 * timezone change once its start day has arrived.
 */
export async function userClock(profile: Pick<Profile, "id" | "timezone" | "pending_timezone" | "pending_timezone_from">, now = new Date()) {
  const eff = effectiveTimezone(profile, now);
  if (eff.promote) {
    await adminClient()
      .from("profiles")
      .update({ timezone: eff.timezone, pending_timezone: null, pending_timezone_from: null })
      .eq("id", profile.id);
  }
  return { now, timezone: eff.timezone, today: localDate(now, eff.timezone) };
}

export function isAdminEmail(email: string | null | undefined): boolean {
  return !!email && serverEnv.adminEmails.includes(email.toLowerCase());
}
