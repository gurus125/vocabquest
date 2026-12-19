"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { useToast } from "@/components/toast";
import { useActionRunner } from "@/lib/client/use-action";
import { removePushSubscription, savePushSubscription, sendTestPush } from "@/app/actions/profile";
import { subscribeToPush } from "@/components/quiz/reminder-opt-in";

export function PushControls({ vapidKey }: { vapidKey: string }) {
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useActionRunner();
  const toast = useToast();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only value, read once after hydration
      setChecked(true);
      return;
    }
    void navigator.serviceWorker
      .getRegistration()
      .then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setEndpoint(sub?.endpoint ?? null))
      .finally(() => setChecked(true));
  }, []);

  if (!vapidKey) {
    return <Alert tone="warning">Push notifications aren&apos;t set up on this server yet (missing VAPID keys), so reminders can&apos;t be delivered to this device.</Alert>;
  }
  if (!checked) return null;

  return (
    <div className="space-y-3">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <p className="text-sm text-muted">{endpoint ? "This device is set up to receive reminders." : "This device isn't receiving reminders yet."}</p>
      <div className="flex flex-wrap gap-2">
        {endpoint ? (
          <>
            <Button variant="secondary" size="sm" loading={pending} onClick={() => run(() => sendTestPush(), { success: "Test notification sent", onError: setError })}>
              Send a test
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={async () => {
                const reg = await navigator.serviceWorker.getRegistration();
                const sub = await reg?.pushManager.getSubscription();
                await sub?.unsubscribe();
                if (endpoint) await removePushSubscription({ endpoint });
                setEndpoint(null);
                toast("Notifications turned off for this device");
              }}
            >
              Turn off on this device
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
            size="sm"
            loading={pending}
            onClick={async () => {
              setError(null);
              const r = await subscribeToPush(vapidKey);
              if (!r.ok || !r.sub?.endpoint || !r.sub.keys) return setError(r.error ?? "Couldn't subscribe.");
              const sub = { endpoint: r.sub.endpoint, keys: { p256dh: r.sub.keys.p256dh, auth: r.sub.keys.auth } };
              run(() => savePushSubscription(sub), { success: "Notifications on", onOk: () => setEndpoint(sub.endpoint), onError: setError });
            }}
          >
            Allow notifications on this device
          </Button>
        )}
      </div>
    </div>
  );
}
