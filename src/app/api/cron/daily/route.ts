import { runCron } from "@/lib/cron";
import { runDailyJobs } from "@/server/notify";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Hourly: reminders in each user's local evening, weekly reports, housekeeping. */
export async function GET(req: Request) {
  return runCron(req, "daily", async () => ({ ...(await runDailyJobs()) }));
}
