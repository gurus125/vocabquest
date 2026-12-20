import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { Alert } from "@/components/ui/feedback";
import { BombGame } from "@/components/games/bomb-game";

export const metadata: Metadata = { title: "Defuse the Bomb" };

export default async function BombPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const { profile } = await requireProfile();
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const { data: session } = await adminClient()
    .from("quiz_sessions")
    .select("id, status, question_count, game_state")
    .eq("id", sessionId)
    .eq("owner_id", profile.id)
    .eq("game", "bomb")
    .maybeSingle();
  if (!session) notFound();
  if (session.status === "completed") redirect(`/games/${sessionId}/result`);
  if (session.status === "abandoned") {
    return (
      <Alert tone="warning" title="This game has ended">
        It expired or a newer game replaced it. <Link href="/games" className="underline">Start a new one</Link>.
      </Alert>
    );
  }
  const state = session.game_state as { level?: number; shields?: number };
  return <BombGame sessionId={sessionId} level={state.level ?? 1} totalBombs={session.question_count} shields={state.shields ?? 2} />;
}
