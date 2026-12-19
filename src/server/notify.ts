import "server-only";
import * as webpush from "web-push";
import { adminClient } from "@/lib/supabase/admin";
import { emailConfigured, env, pushConfigured, serverEnv } from "@/lib/env";
import { addDays, effectiveTimezone, inQuietHours, localDate, localTime, weekStart } from "@/lib/time/local-date";
import { track } from "@/lib/analytics";
import { reportError } from "@/lib/errors";
import { weeklyReport, tuneFsrsForUser, type WeeklyReportPayload } from "@/server/stats";

let vapidReady = false;
function ensureVapid() {
  if (vapidReady) return true;
  if (!pushConfigured()) return false;
  webpush.setVapidDetails(serverEnv.vapidSubject, env.vapidPublicKey, serverEnv.vapidPrivateKey);
  vapidReady = true;
  return true;
}

export async function sendPush(ownerId: string, payload: { title: string; body: string; url?: string; tag?: string }) {
  if (!ensureVapid()) return { sent: 0, configured: false };
  const db = adminClient();
  const { data: subs } = await db.from("push_subscriptions").select("*").eq("owner_id", ownerId);
  let sent = 0;
  for (const s of subs ?? []) {
    try {
      await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, JSON.stringify(payload), { TTL: 3600 });
      sent++;
    } catch (err) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from("push_subscriptions").delete().eq("id", s.id);
      else await reportError(err, { area: "push" });
    }
  }
  return { sent, configured: true };
}

export async function sendEmail(to: string, subject: string, html: string, text: string) {
  if (!emailConfigured()) return { sent: false, configured: false };
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${serverEnv.resendKey}`, "content-type": "application/json" },
    body: JSON.stringify({ from: serverEnv.emailFrom, to: [to], subject, html, text }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`Email failed: ${res.status} ${await res.text().catch(() => "")}`);
  return { sent: true, configured: true };
}

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function weeklyEmail(r: WeeklyReportPayload) {
  const acc = r.accuracy === null ? "–" : `${Math.round(r.accuracy * 100)}%`;
  const lines = [
    `Week of ${r.weekStart}`,
    `Minutes practised: ${r.minutes}`,
    `Questions answered: ${r.questions} (accuracy ${acc})`,
    `Active days: ${r.activeDays}/7 · Current streak: ${r.streak}`,
    `New words learned: ${r.newWordsLearned} · Words added: ${r.wordsAdded}`,
    `Mastered words: ${r.masteredTotal}`,
    `XP earned: ${r.xp}`,
    r.weakWords.length ? `Words to revisit: ${r.weakWords.join(", ")}` : "",
  ].filter(Boolean);
  const url = `${env.siteUrl}/progress`;
  const html = `<div style="font-family:system-ui,sans-serif;max-width:520px;margin:auto;color:#1f2430">
<h1 style="font-size:20px">Your VocabQuest week</h1>
<ul style="line-height:1.7;padding-left:18px">${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ul>
<p><a href="${url}" style="background:#4f46e5;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">See your progress</a></p>
<p style="color:#6b7280;font-size:12px">You get this because weekly emails are on. Turn them off in Settings → Notifications.</p></div>`;
  return { subject: `Your week: ${r.questions} questions, ${r.xp} XP`, html, text: `${lines.join("\n")}\n\n${url}` };
}

/**
 * Hourly job: reminders (at most one per day, outside quiet hours, only if
 * the goal isn't met yet), Monday weekly reports and FSRS tuning.
 */
export async function runDailyJobs(now = new Date()) {
  const db = adminClient();
  const stats = { reminders: 0, reports: 0, emails: 0, tuned: 0, errors: 0 };
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data: profiles } = await db
      .from("profiles")
      .select("id, timezone, pending_timezone, pending_timezone_from, reminders_enabled, reminder_time, quiet_hours_start, quiet_hours_end, last_reminder_date, weekly_email, daily_goal_type, daily_goal_value, onboarding_done")
      .eq("onboarding_done", true)
      .range(from, from + pageSize - 1);
    if (!profiles?.length) break;
    for (const p of profiles) {
      try {
        const tz = effectiveTimezone(p, now).timezone;
        const today = localDate(now, tz);
        const hm = localTime(now, tz);

        if (p.reminders_enabled && p.last_reminder_date !== today) {
          const [rh, rm] = p.reminder_time.split(":").map(Number);
          const due = hm.hour * 60 + hm.minute >= rh * 60 + rm;
          if (due && !inQuietHours(hm, p.quiet_hours_start, p.quiet_hours_end)) {
            const { data: day } = await db.from("daily_activity").select("goal_met").eq("owner_id", p.id).eq("local_date", today).maybeSingle();
            if (!day?.goal_met) {
              const { count } = await db
                .from("word_progress")
                .select("word_id", { count: "exact", head: true })
                .eq("owner_id", p.id)
                .gt("reps", 0)
                .lte("due_at", now.toISOString());
              const body = count ? `${count} word${count === 1 ? "" : "s"} ready to review. A few minutes keeps your streak going.` : "A quick quiz keeps your streak going.";
              const r = await sendPush(p.id, { title: "Time for a quick practice", body, url: "/practice", tag: "daily-reminder" });
              await db.from("profiles").update({ last_reminder_date: today }).eq("id", p.id);
              if (r.sent) {
                stats.reminders++;
                await track(p.id, "notification_sent", { kind: "daily_reminder" });
              }
            }
          }
        }

        // Weekly report for last week, generated on the user's Monday.
        if (weekStart(today) === today) {
          const lastWeek = addDays(today, -7);
          const { data: existing } = await db.from("weekly_reports").select("owner_id").eq("owner_id", p.id).eq("week_start", lastWeek).maybeSingle();
          if (!existing) {
            const report = await weeklyReport({ id: p.id, timezone: tz }, lastWeek);
            await db.from("weekly_reports").insert({ owner_id: p.id, week_start: lastWeek, payload: report as never });
            stats.reports++;
            if (report.questions > 0) {
              const r = await tuneFsrsForUser(p.id);
              if (r.updated) stats.tuned++;
            }
            if (p.weekly_email && emailConfigured() && report.questions > 0) {
              const { data: u } = await db.auth.admin.getUserById(p.id);
              const email = u.user?.email;
              if (email) {
                const m = weeklyEmail(report);
                await sendEmail(email, m.subject, m.html, m.text);
                await db.from("weekly_reports").update({ emailed_at: new Date().toISOString() }).eq("owner_id", p.id).eq("week_start", lastWeek);
                stats.emails++;
              }
            }
          }
        }
      } catch (err) {
        stats.errors++;
        await reportError(err, { job: "daily", owner: p.id });
      }
    }
    if (profiles.length < pageSize) break;
  }
  // Housekeeping.
  await db.from("quiz_sessions").update({ status: "abandoned" }).eq("status", "active").lt("expires_at", now.toISOString());
  await db.from("rate_limits").delete().lt("window_start", new Date(now.getTime() - 2 * 86_400_000).toISOString());
  await db.rpc("requeue_stale_enrichment_jobs");
  return stats;
}
