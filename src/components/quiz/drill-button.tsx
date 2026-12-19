"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { useActionRunner } from "@/lib/client/use-action";
import { startSession } from "@/app/actions/practice";

export function DrillButton({ sessionId, count }: { sessionId: string; count: number }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  return (
    <Button loading={pending} onClick={() => run(() => startSession({ mode: "drill", parentSessionId: sessionId, difficulty: "easy" }), { onOk: (r) => router.push(`/practice/${r.sessionId}`) })}>
      Practise {count} missed word{count === 1 ? "" : "s"}
    </Button>
  );
}
