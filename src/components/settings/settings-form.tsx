"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { Checkbox, Field, Input, Segmented, Select } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { useToast } from "@/components/toast";
import { useActionRunner } from "@/lib/client/use-action";
import { saveSettings } from "@/app/actions/profile";

export interface SettingsValues {
  displayName: string;
  purpose: "exam" | "reading" | "language" | "work" | "other" | null;
  goalType: "minutes" | "questions";
  goalValue: number;
  newWordsPerDay: number;
  nativeLanguage: string | null;
  timerSetting: "normal" | "extended" | "off";
  theme: "light" | "dark" | "system";
  remindersEnabled: boolean;
  reminderTime: string;
  quietStart: string;
  quietEnd: string;
  weeklyEmail: boolean;
  timezone: string;
}

const hhmm = (t: string) => t.slice(0, 5);

export function SettingsForm({ initial, pendingTimezone, emailAvailable }: { initial: SettingsValues; pendingTimezone: { tz: string; from: string } | null; emailAvailable: boolean }) {
  const [v, setV] = useState<SettingsValues>({ ...initial, reminderTime: hhmm(initial.reminderTime), quietStart: hhmm(initial.quietStart), quietEnd: hhmm(initial.quietEnd) });
  const [tzNote, setTzNote] = useState<string | null>(pendingTimezone ? `Your timezone changes to ${pendingTimezone.tz} on ${pendingTimezone.from}.` : null);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useActionRunner();
  const toast = useToast();
  const set = <K extends keyof SettingsValues>(k: K, val: SettingsValues[K]) => setV((cur) => ({ ...cur, [k]: val }));
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [v.timezone];
  if (!zones.includes(v.timezone)) zones.unshift(v.timezone);

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        run(() => saveSettings(v), {
          onOk: (r) => {
            toast("Settings saved", "success");
            setTzNote(r.timezoneFrom ? `Your timezone changes to ${v.timezone} on ${r.timezoneFrom}, so today's streak isn't affected.` : null);
            document.documentElement.dataset.theme = v.theme;
          },
          onError: setError,
        });
      }}
    >
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Card className="space-y-4">
        <CardTitle>Profile</CardTitle>
        <Field label="Display name" htmlFor="s-name">
          <Input id="s-name" value={v.displayName} maxLength={60} onChange={(e) => set("displayName", e.target.value)} />
        </Field>
        <Field label="What are you learning for?" htmlFor="s-purpose">
          <Select id="s-purpose" value={v.purpose ?? ""} onChange={(e) => set("purpose", (e.target.value || null) as SettingsValues["purpose"])}>
            <option value="">Prefer not to say</option>
            <option value="exam">An exam</option>
            <option value="reading">Reading and writing</option>
            <option value="language">Learning English</option>
            <option value="work">Work</option>
            <option value="other">Something else</option>
          </Select>
        </Field>
        <Field label="Native language (optional)" htmlFor="s-lang" hint="A language code like hi, es or fr. Used only to tailor explanations.">
          <Input id="s-lang" value={v.nativeLanguage ?? ""} maxLength={12} onChange={(e) => set("nativeLanguage", e.target.value || null)} />
        </Field>
      </Card>

      <Card className="space-y-4">
        <CardTitle>Daily goal and study</CardTitle>
        <Segmented
          name="goalType"
          legend="Goal type"
          value={v.goalType}
          onChange={(x) => set("goalType", x)}
          options={[
            { value: "minutes", label: "Minutes" },
            { value: "questions", label: "Questions" },
          ]}
        />
        <Field label={v.goalType === "minutes" ? "Minutes per day" : "Questions per day"} htmlFor="s-goal">
          <Input id="s-goal" type="number" inputMode="numeric" min={1} max={500} value={v.goalValue} onChange={(e) => set("goalValue", Number(e.target.value))} />
        </Field>
        <Field label="New words per day" htmlFor="s-new" hint="How many unseen words can be introduced each day. Reviews are never limited.">
          <Input id="s-new" type="number" inputMode="numeric" min={1} max={100} value={v.newWordsPerDay} onChange={(e) => set("newWordsPerDay", Number(e.target.value))} />
        </Field>
        <Segmented
          name="timer"
          legend="Question timer"
          value={v.timerSetting}
          onChange={(x) => set("timerSetting", x)}
          options={[
            { value: "normal", label: "Normal (20s)" },
            { value: "extended", label: "Extended (30s)" },
            { value: "off", label: "Off" },
          ]}
        />
        <p className="-mt-2 text-xs text-muted">Arena battles always use a timer. Turning it off removes speed bonuses elsewhere.</p>
      </Card>

      <Card className="space-y-4">
        <CardTitle>Appearance and time</CardTitle>
        <Segmented
          name="theme"
          legend="Theme"
          value={v.theme}
          onChange={(x) => set("theme", x)}
          options={[
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
            { value: "system", label: "System" },
          ]}
        />
        <Field label="Timezone" htmlFor="s-tz" hint="Your day (streaks, goals) follows this timezone. Changes apply from tomorrow.">
          <Select id="s-tz" value={v.timezone} onChange={(e) => set("timezone", e.target.value)}>
            {zones.map((z) => (
              <option key={z} value={z}>{z}</option>
            ))}
          </Select>
        </Field>
        {tzNote ? <Alert tone="info">{tzNote}</Alert> : null}
      </Card>

      <Card className="space-y-4">
        <CardTitle>Reminders</CardTitle>
        <Checkbox label="Send me a daily reminder if I haven't practised" checked={v.remindersEnabled} onChange={(e) => set("remindersEnabled", e.target.checked)} />
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Reminder time" htmlFor="s-rt">
            <Input id="s-rt" type="time" value={v.reminderTime} onChange={(e) => set("reminderTime", e.target.value)} />
          </Field>
          <Field label="Quiet hours from" htmlFor="s-qs">
            <Input id="s-qs" type="time" value={v.quietStart} onChange={(e) => set("quietStart", e.target.value)} />
          </Field>
          <Field label="Quiet hours until" htmlFor="s-qe">
            <Input id="s-qe" type="time" value={v.quietEnd} onChange={(e) => set("quietEnd", e.target.value)} />
          </Field>
        </div>
        <Checkbox
          label={emailAvailable ? "Email me a weekly progress report" : "Email me a weekly progress report (email isn't set up on this server yet)"}
          checked={v.weeklyEmail}
          onChange={(e) => set("weeklyEmail", e.target.checked)}
        />
      </Card>

      <div className="sticky bottom-20 z-10 md:bottom-4">
        <Button type="submit" size="lg" loading={pending} className="w-full sm:w-auto">
          Save settings
        </Button>
      </div>
    </form>
  );
}
