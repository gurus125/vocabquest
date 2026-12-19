import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { QuizRunner } from "@/components/quiz/quiz-runner";

export const metadata: Metadata = { title: "Quiz" };

export default async function QuizPage({ params, searchParams }: { params: Promise<{ sessionId: string }>; searchParams: Promise<{ first?: string }> }) {
  const { user } = await requireProfile();
  const { sessionId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(sessionId)) notFound();
  const { data: s } = await adminClient().from("quiz_sessions").select("id, mode, status").eq("id", sessionId).eq("owner_id", user.id).maybeSingle();
  if (!s) notFound();
  if (s.mode === "battle") {
    const { data: b } = await adminClient().from("ai_battles").select("id").eq("session_id", s.id).maybeSingle();
    redirect(b ? `/arena/${b.id}` : "/arena");
  }
  if (s.status === "completed") redirect(`/practice/${s.id}/results`);
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="sr-only">{s.mode === "review" ? "Review" : s.mode === "challenge" ? "Daily challenge" : "Quiz"}</h1>
      <QuizRunner sessionId={s.id} mode={s.mode} first={sp.first === "1"} />
    </div>
  );
}
