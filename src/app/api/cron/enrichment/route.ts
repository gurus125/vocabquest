import { runCron } from "@/lib/cron";
import { processEnrichmentJobs, requeueDeferred } from "@/server/enrichment";
import { aiStatus } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Every few minutes: work through the enrichment queue (section 7.3). */
export async function GET(req: Request) {
  return runCron(req, "enrichment", async () => {
    // Words deferred for "AI not configured" or "quota" get another chance once AI is available.
    const requeued = aiStatus().configured ? await requeueDeferred() : 0;
    let processed = 0;
    const started = Date.now();
    while (Date.now() - started < 240_000) {
      const r = await processEnrichmentJobs(4);
      processed += r.processed;
      if (r.processed === 0) break;
    }
    return { requeued, processed };
  });
}
