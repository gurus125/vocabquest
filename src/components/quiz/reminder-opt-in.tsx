"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { useActionRunner } from "@/lib/client/use-action";
import { finishOnboarding, savePushSubscription } from "@/app/actions/profile";

function urlBase64ToUint8Array(base64: string) {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const raw = atob((base64 + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map((c) => c.charCodeAt(0)));
}

/** Ask the browser for permission and store a push subscription. */
export async function subscribeToPush(vapidKey: string): Promise<{ ok: boolean; error?: string; sub?: PushSubscriptionJSON }> {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { ok: false, error: "This browser doesn't support notifications. On iPhone, add VocabQuest to your Home Screen first." };
  }
  const perm = await Notification.requestPermission();
  if (perm !== "granted") return { ok: false, error: "Notifications were not allowed. You can change this in your browser settings." };
  const reg = (await navigator.serviceWorker.getRegistration()) ?? (await navigator.serviceWorker.register("/sw.js"));
  await navigator.serviceWorker.ready;
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(vapidKey) }));
  return { ok: true, sub: sub.toJSON() };
}

export function ReminderOptIn({ vapidKey }: { vapidKey: string }) {
  const [time, setTime] = useState("19:00");
  const [done, setDone] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const { pending, run } = useActionRunner();
  if (done) return <Alert tone="success">{done}</Alert>;
  return (
    <div className="space-y-3 text-left">
      <h2 className="font-semibold">Want a gentle daily reminder?</h2>
      <p className="text-sm text-muted">At most one a day, never during quiet hours, and only if you haven&apos;t practised yet.</p>
      {!vapidKey ? <Alert tone="warning">Push notifications aren&apos;t set up on this server yet, so reminders can&apos;t be delivered. You can turn them on later in Settings.</Alert> : null}
      <Field label="Remind me at" htmlFor="reminder-time">
        <Input id="reminder-time" type="time" value={time} onChange={(e) => setTime(e.target.value)} className="w-40" />
      </Field>
      {err ? <Alert tone="danger">{err}</Alert> : null}
      <div className="flex flex-wrap gap-2">
        <Button
          loading={pending}
          disabled={!vapidKey}
          onClick={() =>
            run(
              async () => {
                const s = await subscribeToPush(vapidKey);
                if (!s.ok || !s.sub?.endpoint || !s.sub.keys) return { ok: false as const, error: s.error ?? "Couldn't turn on notifications." };
                const saved = await savePushSubscription({ endpoint: s.sub.endpoint, keys: { p256dh: s.sub.keys.p256dh, auth: s.sub.keys.auth } });
                if (!saved.ok) return saved;
                return finishOnboarding({ remindersEnabled: true, reminderTime: time });
              },
              { onOk: () => setDone(`Reminders are on for ${time}.`), onError: setErr },
            )
          }
        >
          Turn on reminders
        </Button>
        <Button variant="ghost" onClick={() => setDone("No reminders – you can turn them on in Settings any time.")}>
          Not now
        </Button>
      </div>
    </div>
  );
}
