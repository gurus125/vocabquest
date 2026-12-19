"use server";

import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { requireProfile, userClock } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { runAction, UserError, type ActionResult } from "@/lib/errors";
import { track } from "@/lib/analytics";
import { addDays, isValidTimezone, localDate } from "@/lib/time/local-date";
import { pushConfigured } from "@/lib/env";
import type { Update } from "@/lib/db-types";
import { sendPush } from "@/server/notify";
import { clearStreakNotice } from "@/server/streaks";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, "Use HH:MM.");

const GoalInput = z.object({
  displayName: z.string().trim().max(60).optional(),
  purpose: z.enum(["exam", "reading", "language", "work", "other"]),
  goalType: z.enum(["minutes", "questions"]),
  goalValue: z.number().int().min(1).max(500),
  timezone: z.string().refine(isValidTimezone, "Unknown timezone."),
  nativeLanguage: z.string().trim().max(12).nullable().optional(),
});

/** Onboarding step: purpose, daily goal and timezone. */
export async function saveGoal(input: z.input<typeof GoalInput>): Promise<ActionResult<null>> {
  return runAction("saveGoal", async () => {
    const { user, profile } = await requireProfile({ allowOnboarding: true });
    const data = GoalInput.parse(input);
    const patch: Update<"profiles"> = {
      purpose: data.purpose,
      daily_goal_type: data.goalType,
      daily_goal_value: data.goalValue,
      updated_at: new Date().toISOString(),
    };
    if (data.displayName !== undefined) patch.display_name = data.displayName;
    if (data.nativeLanguage !== undefined) patch.native_language = data.nativeLanguage || null;
    // Before onboarding finishes nothing depends on the old zone, so set it directly.
    if (!profile.onboarding_done) patch.timezone = data.timezone;
    await adminClient().from("profiles").update(patch).eq("id", user.id);
    return null;
  });
}

const FinishInput = z.object({
  remindersEnabled: z.boolean(),
  reminderTime: time.optional(),
});

export async function finishOnboarding(input: z.input<typeof FinishInput>): Promise<ActionResult<null>> {
  return runAction("finishOnboarding", async () => {
    const { user, profile } = await requireProfile({ allowOnboarding: true });
    const data = FinishInput.parse(input);
    await adminClient()
      .from("profiles")
      .update({
        onboarding_done: true,
        reminders_enabled: data.remindersEnabled,
        reminder_time: data.reminderTime ?? profile.reminder_time,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);
    if (!profile.onboarding_done) await track(user.id, "onboarding_completed", { purpose: profile.purpose, goal_type: profile.daily_goal_type });
    return null;
  });
}

const SettingsInput = z.object({
  displayName: z.string().trim().max(60),
  purpose: z.enum(["exam", "reading", "language", "work", "other"]).nullable(),
  goalType: z.enum(["minutes", "questions"]),
  goalValue: z.number().int().min(1).max(500),
  newWordsPerDay: z.number().int().min(1).max(100),
  nativeLanguage: z.string().trim().max(12).nullable(),
  timerSetting: z.enum(["normal", "extended", "off"]),
  theme: z.enum(["light", "dark", "system"]),
  remindersEnabled: z.boolean(),
  reminderTime: time,
  quietStart: time,
  quietEnd: time,
  weeklyEmail: z.boolean(),
  timezone: z.string().refine(isValidTimezone, "Unknown timezone."),
});

export async function saveSettings(input: z.input<typeof SettingsInput>): Promise<ActionResult<{ timezoneFrom: string | null }>> {
  return runAction("saveSettings", async () => {
    const { user, profile } = await requireProfile();
    const data = SettingsInput.parse(input);
    const patch: Update<"profiles"> = {
      display_name: data.displayName,
      purpose: data.purpose,
      daily_goal_type: data.goalType,
      daily_goal_value: data.goalValue,
      new_words_per_day: data.newWordsPerDay,
      native_language: data.nativeLanguage || null,
      timer_setting: data.timerSetting,
      theme: data.theme,
      reminders_enabled: data.remindersEnabled,
      reminder_time: data.reminderTime,
      quiet_hours_start: data.quietStart,
      quiet_hours_end: data.quietEnd,
      weekly_email: data.weeklyEmail,
      updated_at: new Date().toISOString(),
    };
    // A timezone change applies from the next local day so streaks can't be gamed (section 9.1).
    let timezoneFrom: string | null = null;
    const clock = await userClock(profile);
    if (data.timezone !== clock.timezone) {
      timezoneFrom = addDays(localDate(new Date(), clock.timezone), 1);
      patch.pending_timezone = data.timezone;
      patch.pending_timezone_from = timezoneFrom;
    } else {
      patch.pending_timezone = null;
      patch.pending_timezone_from = null;
    }
    await adminClient().from("profiles").update(patch).eq("id", user.id);
    (await cookies()).set("vq-theme", data.theme, { path: "/", sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
    revalidatePath("/", "layout");
    return { timezoneFrom };
  });
}

export async function dismissStreakNotice(): Promise<ActionResult<null>> {
  return runAction("dismissStreakNotice", async () => {
    const { user } = await requireProfile();
    await clearStreakNotice(user.id);
    revalidatePath("/home");
    return null;
  });
}

// ---------------------------------------------------------------------------
// Push notifications
// ---------------------------------------------------------------------------

const SubscriptionInput = z.object({
  endpoint: z.url().max(1000),
  keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
});

export async function savePushSubscription(input: z.input<typeof SubscriptionInput>): Promise<ActionResult<null>> {
  return runAction("savePushSubscription", async () => {
    const { user } = await requireProfile({ allowOnboarding: true });
    if (!pushConfigured()) throw new UserError("Push notifications aren't set up on this server yet.", "push_not_configured");
    const data = SubscriptionInput.parse(input);
    const url = new URL(data.endpoint);
    if (url.protocol !== "https:") throw new UserError("Invalid push endpoint.");
    await adminClient()
      .from("push_subscriptions")
      .upsert({ owner_id: user.id, endpoint: data.endpoint, p256dh: data.keys.p256dh, auth: data.keys.auth }, { onConflict: "endpoint" });
    return null;
  });
}

export async function removePushSubscription(input: { endpoint: string }): Promise<ActionResult<null>> {
  return runAction("removePushSubscription", async () => {
    const { user } = await requireProfile();
    await adminClient().from("push_subscriptions").delete().eq("owner_id", user.id).eq("endpoint", z.string().max(1000).parse(input.endpoint));
    return null;
  });
}

export async function sendTestPush(): Promise<ActionResult<{ sent: number }>> {
  return runAction("sendTestPush", async () => {
    const { user } = await requireProfile();
    const r = await sendPush(user.id, { title: "VocabQuest", body: "Notifications are working 🎉", url: "/home", tag: "test" });
    if (!r.configured) throw new UserError("Push notifications aren't set up on this server yet.", "push_not_configured");
    if (!r.sent) throw new UserError("No device is subscribed yet – allow notifications in your browser first.");
    return { sent: r.sent };
  });
}

// ---------------------------------------------------------------------------
// Account
// ---------------------------------------------------------------------------

/** Permanently delete the account and all data (cascades from auth.users). */
export async function deleteAccount(_prev: { error?: string } | undefined, form: FormData): Promise<{ error?: string } | undefined> {
  const { user } = await requireProfile({ allowOnboarding: true });
  if (String(form.get("confirm") ?? "").trim().toUpperCase() !== "DELETE") return { error: "Type DELETE to confirm." };
  const { error } = await adminClient().auth.admin.deleteUser(user.id);
  if (error) return { error: "We couldn't delete your account. Please try again." };
  // Every user row (words, progress, XP, analytics events…) cascades from auth.users.
  const supabase = await createClient();
  await supabase.auth.signOut().catch(() => undefined);
  redirect("/?deleted=1");
}
