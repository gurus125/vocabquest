"use client";

import { useState } from "react";
import { Alert } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { dismissStreakNotice } from "@/app/actions/profile";
import type { StreakNotice as Notice } from "@/lib/gamification/streaks";

export function StreakNotice({ notice }: { notice: Notice }) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  const dismiss = () => {
    setHidden(true);
    void dismissStreakNotice();
  };
  return notice.kind === "freeze_used" ? (
    <Alert
      tone="info"
      title={`A streak freeze saved your ${notice.streak}-day streak`}
      action={<Button size="sm" variant="ghost" onClick={dismiss}>Got it</Button>}
    >
      You missed {notice.days === 1 ? "a day" : `${notice.days} days`}, so {notice.days === 1 ? "a freeze was" : "freezes were"} used automatically. Practise today to keep going.
    </Alert>
  ) : (
    <Alert tone="warning" title="Your streak was reset" action={<Button size="sm" variant="ghost" onClick={dismiss}>OK</Button>}>
      Your {notice.previous}-day streak ended. Every expert started at day one – a short session today starts a new one.
    </Alert>
  );
}
