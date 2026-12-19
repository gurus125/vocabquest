import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { cronAuthorized } from "@/lib/http";
import { reportError } from "@/lib/errors";

/** Run a scheduled job behind the CRON_SECRET bearer check and record it in cron_runs. */
export async function runCron(req: Request, job: string, fn: () => Promise<Record<string, unknown>>): Promise<Response> {
  if (!process.env.CRON_SECRET) return Response.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  if (!cronAuthorized(req)) return Response.json({ error: "unauthorized" }, { status: 401 });
  const startedAt = new Date().toISOString();
  try {
    const detail = await fn();
    await adminClient().from("cron_runs").insert({ job, ok: true, detail: detail as never, started_at: startedAt, finished_at: new Date().toISOString() });
    return Response.json({ ok: true, ...detail });
  } catch (err) {
    await reportError(err, { cron: job });
    await adminClient()
      .from("cron_runs")
      .insert({ job, ok: false, detail: { error: err instanceof Error ? err.message : String(err) } as never, started_at: startedAt, finished_at: new Date().toISOString() });
    return Response.json({ ok: false }, { status: 500 });
  }
}
