import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { rainState } from "@/server/games";
import { Alert } from "@/components/ui/feedback";
import { RainGame } from "@/components/games/rain-game";

export const metadata: Metadata = { title: "Word Rain" };

export default async function RainPage({ params }: { params: Promise<{ sessionId: string }> }) {
  const { sessionId } = await params;
  const { profile } = await requireProfile();
  if (!/^[0-9a-f-]{36}$/.test(sessionId)) notFound();
  const { data: session } = await adminClient().from("quiz_sessions").select("id, status").eq("id", sessionId).eq("owner_id", profile.id).eq("game", "rain").maybeSingle();
  if (!session) notFound();
  if (session.status === "completed") redirect(`/games/${sessionId}/result`);
  if (session.status === "abandoned") {
    return (
      <Alert tone="warning" title="This game has ended">
        It expired or a newer game replaced it. <Link href="/games" className="underline">Start a new one</Link>.
      </Alert>
    );
  }
  return <RainGame initial={await rainState(profile, sessionId)} />;
}
