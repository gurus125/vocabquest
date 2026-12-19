import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { emailConfigured, env } from "@/lib/env";
import { Card, CardTitle, PageHeader } from "@/components/ui/card";
import { buttonClass } from "@/components/ui/button";
import { SettingsForm } from "@/components/settings/settings-form";
import { PushControls } from "@/components/settings/push-controls";
import { DeleteAccount } from "@/components/settings/delete-account";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { user, profile } = await requireProfile();
  return (
    <div className="space-y-5">
      <PageHeader title="Settings" description={`Signed in as ${user.email ?? "you"}.`} />
      <SettingsForm
        initial={{
          displayName: profile.display_name,
          purpose: profile.purpose as never,
          goalType: profile.daily_goal_type as "minutes" | "questions",
          goalValue: profile.daily_goal_value,
          newWordsPerDay: profile.new_words_per_day,
          nativeLanguage: profile.native_language,
          timerSetting: profile.timer_setting as "normal" | "extended" | "off",
          theme: profile.theme as "light" | "dark" | "system",
          remindersEnabled: profile.reminders_enabled,
          reminderTime: profile.reminder_time,
          quietStart: profile.quiet_hours_start,
          quietEnd: profile.quiet_hours_end,
          weeklyEmail: profile.weekly_email,
          timezone: profile.pending_timezone ?? profile.timezone,
        }}
        pendingTimezone={profile.pending_timezone && profile.pending_timezone_from ? { tz: profile.pending_timezone, from: profile.pending_timezone_from } : null}
        emailAvailable={emailConfigured()}
      />
      <Card className="space-y-3">
        <CardTitle>Notifications on this device</CardTitle>
        <PushControls vapidKey={env.vapidPublicKey} />
      </Card>
      <Card className="space-y-3">
        <CardTitle>Your data</CardTitle>
        <p className="text-sm text-muted">Download everything you&apos;ve added, including meanings you edited and your learning progress.</p>
        <div className="flex flex-wrap gap-2">
          <a className={buttonClass("secondary", "sm")} href="/api/export?format=csv" download>
            Export words (CSV)
          </a>
          <a className={buttonClass("secondary", "sm")} href="/api/export?format=json" download>
            Export everything (JSON)
          </a>
        </div>
        <p className="text-sm">
          <Link href="/privacy" className="text-primary underline-offset-4 hover:underline">How we use your data</Link>
        </p>
      </Card>
      <Card className="space-y-3 border-danger/40">
        <CardTitle>Delete account</CardTitle>
        <DeleteAccount />
      </Card>
    </div>
  );
}
