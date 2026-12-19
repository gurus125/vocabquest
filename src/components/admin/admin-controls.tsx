"use client";

import { Button } from "@/components/ui/button";
import { useActionRunner } from "@/lib/client/use-action";
import { retryFailedJobs, runQueueNow, setReportStatus } from "@/app/actions/admin";

export function QueueControls() {
  const { pending, run } = useActionRunner();
  return (
    <div className="flex flex-wrap gap-2">
      <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => runQueueNow(), { success: "Queue processed" })}>
        Process queue now
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => retryFailedJobs(), { success: "Failed and deferred words requeued" })}>
        Retry failed / deferred
      </Button>
    </div>
  );
}

export function ReportActions({ id }: { id: string }) {
  const { pending, run } = useActionRunner();
  return (
    <div className="flex gap-1">
      <Button size="sm" variant="success" disabled={pending} onClick={() => run(() => setReportStatus({ id, status: "resolved" }), { success: "Marked resolved" })}>
        Resolve
      </Button>
      <Button size="sm" variant="ghost" disabled={pending} onClick={() => run(() => setReportStatus({ id, status: "dismissed" }), { success: "Dismissed" })}>
        Dismiss
      </Button>
    </div>
  );
}
