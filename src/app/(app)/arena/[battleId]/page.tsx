import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { getBattleState } from "@/server/battles";
import { UserError } from "@/lib/errors";
import { BattleArena } from "@/components/arena/battle-arena";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export const metadata: Metadata = { title: "Battle" };

export default async function BattlePage({ params }: { params: Promise<{ battleId: string }> }) {
  const { profile } = await requireProfile();
  const { battleId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(battleId)) notFound();
  const state = await getBattleState(profile.id, battleId).catch((e) => {
    if (e instanceof UserError) notFound();
    throw e;
  });
  if (state.status === "completed") redirect(`/arena/${battleId}/result`);
  if (state.status !== "active") {
    return (
      <EmptyState icon="🏳️" title="This battle has ended" action={<ButtonLink href="/arena">Back to the Arena</ButtonLink>}>
        It was abandoned before it finished.
      </EmptyState>
    );
  }
  return (
    <div className="mx-auto max-w-2xl">
      <h1 className="sr-only">Battle</h1>
      <BattleArena initial={state} />
    </div>
  );
}
