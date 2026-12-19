"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

const DISMISS_KEY = "vq-install-dismissed";

/** "Install the app" card, shown only where the browser supports installing. */
export function InstallPrompt() {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);
  const [ios, setIos] = useState(false);

  useEffect(() => {
    if (localStorage.getItem(DISMISS_KEY) || window.matchMedia("(display-mode: standalone)").matches) return;
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setEvt(e as BeforeInstallPromptEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    const ua = navigator.userAgent;
    const isIos = /iPhone|iPad|iPod/.test(ua) && !("standalone" in navigator && (navigator as { standalone?: boolean }).standalone);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reading a browser-only value once on mount
    if (isIos) setIos(true);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  if (!evt && !ios) return null;
  const dismiss = () => {
    localStorage.setItem(DISMISS_KEY, "1");
    setEvt(null);
    setIos(false);
  };
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
      <div>
        <p className="font-semibold">Install VocabQuest</p>
        <p className="text-sm text-muted">
          {evt ? "Open it from your home screen and practise offline." : "Tap Share, then “Add to Home Screen” to install and get reminders."}
        </p>
      </div>
      <div className="flex gap-2">
        {evt ? (
          <Button
            size="sm"
            onClick={async () => {
              await evt.prompt();
              await evt.userChoice;
              setEvt(null);
            }}
          >
            Install
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={dismiss}>
          Not now
        </Button>
      </div>
    </div>
  );
}
