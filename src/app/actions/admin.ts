"use server";

import { z } from "zod";
import { notFound } from "next/navigation";
import { revalidatePath } from "next/cache";
import { isAdminEmail, requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { runAction, type ActionResult } from "@/lib/errors";
import { processEnrichmentJobs, requeueDeferred } from "@/server/enrichment";

async function requireAdmin() {
  const { user } = await requireProfile();
  if (!isAdminEmail(user.email)) notFound();
  return user;
}

export async function setReportStatus(input: { id: string; status: "resolved" | "dismissed" | "open" }): Promise<ActionResult<null>> {
  return runAction("setReportStatus", async () => {
    await requireAdmin();
    const data = z.object({ id: z.uuid(), status: z.enum(["resolved", "dismissed", "open"]) }).parse(input);
    await adminClient().from("question_reports").update({ status: data.status }).eq("id", data.id);
    revalidatePath("/admin");
    return null;
  });
}

export async function retryFailedJobs(): Promise<ActionResult<{ jobs: number; deferred: number }>> {
  return runAction("retryFailedJobs", async () => {
    await requireAdmin();
    const db = adminClient();
    const { data } = await db
      .from("enrichment_jobs")
      .update({ status: "queued", attempts: 0, run_after: new Date().toISOString(), last_error: null })
      .eq("status", "failed")
      .select("id");
    const deferred = await requeueDeferred();
    revalidatePath("/admin");
    return { jobs: data?.length ?? 0, deferred };
  });
}

export async function runQueueNow(): Promise<ActionResult<{ processed: number }>> {
  return runAction("runQueueNow", async () => {
    await requireAdmin();
    let processed = 0;
    for (let i = 0; i < 5; i++) {
      const r = await processEnrichmentJobs(3);
      processed += r.processed;
      if (r.processed === 0) break;
    }
    revalidatePath("/admin");
    return { processed };
  });
}
