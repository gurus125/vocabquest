import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isAdminEmail, requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { aiStatus } from "@/lib/ai/provider";
import { getConfig } from "@/lib/config";
import { emailConfigured, pushConfigured } from "@/lib/env";
import { Card, CardTitle, PageHeader, Stat } from "@/components/ui/card";
import { Alert, Badge } from "@/components/ui/feedback";
import { QueueControls, ReportActions } from "@/components/admin/admin-controls";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

/** ISO timestamp `days` ago (per request – this page is always dynamic). */
function daysAgo(days: number) {
  return new Date(Date.now() - days * 86_400_000).toISOString();
}

const usd = (n: number) => `$${n.toFixed(n < 1 ? 4 : 2)}`;

export default async function AdminPage() {
  const { user } = await requireProfile();
  if (!isAdminEmail(user.email)) notFound();
  const db = adminClient();
  const since = daysAgo(14).slice(0, 10);
  const today = daysAgo(0).slice(0, 10);
  const [usage, reports, jobs, deferred, cron, events, cfg] = await Promise.all([
    db.from("ai_usage").select("day, model, purpose, input_tokens, output_tokens, cost_usd, words, cache_hits, ok, latency_ms").gte("day", since).limit(20000),
    db.from("question_reports").select("id, reason, comment, status, created_at, word_id, question_id, words(text)").eq("status", "open").order("created_at", { ascending: false }).limit(50),
    db.from("enrichment_jobs").select("status").limit(20000),
    db.from("words").select("enrichment_note").eq("enrichment_status", "queued").not("enrichment_note", "is", null).limit(20000),
    db.from("cron_runs").select("job, ok, started_at, finished_at, detail").order("started_at", { ascending: false }).limit(10),
    db.from("analytics_events").select("name").gte("created_at", daysAgo(7)).limit(50000),
    getConfig(),
  ]);
  const rows = usage.data ?? [];
  const todayRows = rows.filter((r) => r.day === today);
  const spendToday = todayRows.reduce((s, r) => s + Number(r.cost_usd), 0);
  const byDay = new Map<string, { cost: number; calls: number; words: number; hits: number; errors: number }>();
  for (const r of rows) {
    const e = byDay.get(r.day) ?? { cost: 0, calls: 0, words: 0, hits: 0, errors: 0 };
    e.cost += Number(r.cost_usd);
    e.calls++;
    e.words += r.words;
    e.hits += r.cache_hits;
    if (!r.ok) e.errors++;
    byDay.set(r.day, e);
  }
  const jobCounts = { queued: 0, processing: 0, done: 0, failed: 0 };
  for (const j of jobs.data ?? []) jobCounts[j.status as keyof typeof jobCounts]++;
  const deferredCounts = new Map<string, number>();
  for (const w of deferred.data ?? []) deferredCounts.set(w.enrichment_note ?? "", (deferredCounts.get(w.enrichment_note ?? "") ?? 0) + 1);
  const eventCounts = new Map<string, number>();
  for (const e of events.data ?? []) eventCounts.set(e.name, (eventCounts.get(e.name) ?? 0) + 1);
  const ai = aiStatus();

  return (
    <div className="space-y-5">
      <PageHeader title="Admin" description="Operations overview. Visible only to addresses in ADMIN_EMAILS." />
      <Card className="space-y-2">
        <CardTitle>Integrations</CardTitle>
        <ul className="flex flex-wrap gap-2 text-sm">
          <li><Badge tone={ai.configured ? "success" : "warning"}>AI: {ai.configured ? ai.provider : "not configured"}</Badge></li>
          <li><Badge tone={pushConfigured() ? "success" : "warning"}>Push: {pushConfigured() ? "on" : "no VAPID keys"}</Badge></li>
          <li><Badge tone={emailConfigured() ? "success" : "warning"}>Email: {emailConfigured() ? "on" : "no Resend key"}</Badge></li>
          <li><Badge tone={process.env.CRON_SECRET ? "success" : "warning"}>Cron secret: {process.env.CRON_SECRET ? "set" : "missing"}</Badge></li>
          <li><Badge tone={process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN ? "success" : "neutral"}>Sentry: {process.env.NEXT_PUBLIC_SENTRY_DSN || process.env.SENTRY_DSN ? "on" : "off"}</Badge></li>
        </ul>
        {!ai.configured ? <Alert tone="warning">{ai.reason} New words are kept and queued; they&apos;ll be enriched once a key is added.</Alert> : null}
      </Card>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Card><Stat label="AI spend today" value={usd(spendToday)} hint={`Budget ${usd(cfg.quotas.daily_ai_budget_usd)}`} /></Card>
        <Card><Stat label="AI calls today" value={todayRows.length} hint={`${todayRows.filter((r) => !r.ok).length} errors`} /></Card>
        <Card><Stat label="Jobs queued" value={jobCounts.queued + jobCounts.processing} hint={`${jobCounts.failed} failed`} /></Card>
        <Card><Stat label="Open reports" value={reports.data?.length ?? 0} /></Card>
      </div>
      {spendToday > cfg.quotas.daily_ai_budget_usd ? <Alert tone="danger" title="Daily AI budget exceeded">Spend today is {usd(spendToday)} against a budget of {usd(cfg.quotas.daily_ai_budget_usd)}.</Alert> : null}

      <Card>
        <CardTitle>AI usage – last 14 days</CardTitle>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[480px] text-left text-sm">
            <thead className="text-muted">
              <tr><th className="py-2 font-medium">Day</th><th className="font-medium">Calls</th><th className="font-medium">Words</th><th className="font-medium">Cache hits</th><th className="font-medium">Errors</th><th className="font-medium">Cost</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {[...byDay.entries()].sort((a, b) => b[0].localeCompare(a[0])).map(([day, e]) => (
                <tr key={day}><td className="py-2">{day}</td><td>{e.calls}</td><td>{e.words}</td><td>{e.hits}</td><td>{e.errors}</td><td>{usd(e.cost)}</td></tr>
              ))}
              {byDay.size === 0 ? <tr><td colSpan={6} className="py-3 text-muted">No AI calls recorded yet.</td></tr> : null}
            </tbody>
          </table>
        </div>
      </Card>

      <Card className="space-y-3">
        <CardTitle>Enrichment queue</CardTitle>
        <p className="text-sm text-muted">
          Jobs: {jobCounts.queued} queued · {jobCounts.processing} processing · {jobCounts.done} done · {jobCounts.failed} failed. Deferred words:{" "}
          {deferredCounts.size ? [...deferredCounts.entries()].map(([k, v]) => `${v} ${k.replace(/_/g, " ")}`).join(", ") : "none"}.
        </p>
        <QueueControls />
      </Card>

      <Card>
        <CardTitle>Open problem reports</CardTitle>
        {reports.data?.length ? (
          <ul className="mt-3 divide-y divide-border">
            {reports.data.map((r) => {
              const w = Array.isArray(r.words) ? r.words[0] : r.words;
              return (
                <li key={r.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                  <div>
                    <p className="font-medium">
                      {w?.text ?? "Question"} <Badge tone="warning">{r.reason.replace(/_/g, " ")}</Badge>
                    </p>
                    {r.comment ? <p className="text-sm text-muted">“{r.comment}”</p> : null}
                    <p className="text-xs text-muted">{new Date(r.created_at).toLocaleString("en-GB")}</p>
                  </div>
                  <ReportActions id={r.id} />
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">No open reports.</p>
        )}
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card>
          <CardTitle>Recent cron runs</CardTitle>
          <ul className="mt-2 space-y-1 text-sm">
            {(cron.data ?? []).map((c, i) => (
              <li key={i} className="flex justify-between gap-2">
                <span>{c.job}</span>
                <span className={c.ok ? "text-success" : "text-danger"}>{c.ok ? "ok" : "failed"} · {new Date(c.started_at).toLocaleString("en-GB")}</span>
              </li>
            ))}
            {!cron.data?.length ? <li className="text-muted">No cron runs yet.</li> : null}
          </ul>
        </Card>
        <Card>
          <CardTitle>Product events – 7 days</CardTitle>
          <ul className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            {[...eventCounts.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => (
              <li key={name} className="flex justify-between"><span className="truncate">{name}</span><span className="font-semibold">{n}</span></li>
            ))}
            {eventCounts.size === 0 ? <li className="text-muted">No events yet.</li> : null}
          </ul>
        </Card>
      </div>
    </div>
  );
}
