import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { getOrCreateDefaultList } from "@/server/vocabulary";
import { OnboardingWizard } from "@/components/onboarding/wizard";
import { STARTER_PACKS } from "@/lib/starter-packs";
import { aiStatus } from "@/lib/ai/provider";
import { Logo } from "@/components/shell/logo";

export const metadata: Metadata = { title: "Welcome" };

export default async function OnboardingPage() {
  const { user, profile } = await requireProfile({ allowOnboarding: true });
  if (profile.onboarding_done) redirect("/home");
  const listId = await getOrCreateDefaultList(user.id);
  const { count } = await adminClient().from("words").select("id", { count: "exact", head: true }).eq("owner_id", user.id);
  const packs = STARTER_PACKS.map((p) => ({ key: p.key, name: p.name, description: p.description, count: p.words.length, purposes: p.purposes }));
  return (
    <main id="main" className="mx-auto min-h-dvh max-w-2xl px-4 py-8">
      <div className="mb-6">
        <Logo />
      </div>
      <OnboardingWizard
        listId={listId}
        packs={packs}
        aiConfigured={aiStatus().configured}
        existingWords={count ?? 0}
        initial={{ displayName: profile.display_name, purpose: profile.purpose, goalType: profile.daily_goal_type as "minutes" | "questions", goalValue: profile.daily_goal_value }}
      />
    </main>
  );
}
