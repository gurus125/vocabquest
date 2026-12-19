import type { Metadata } from "next";
import { requireProfile, userClock } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { getConfig } from "@/lib/config";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState } from "@/components/ui/feedback";
import { PracticeSetup } from "@/components/quiz/practice-setup";
import { listCollections } from "@/server/vocab-queries";
import { availableTypes, loadCandidates, newWordsIntroducedToday } from "@/server/practice";
import { isDue, isNew, isWeak } from "@/lib/srs/selection";

export const metadata: Metadata = { title: "Practice" };

export default async function PracticePage({ searchParams }: { searchParams: Promise<{ list?: string }> }) {
  const { user, profile } = await requireProfile();
  const sp = await searchParams;
  const clock = await userClock(profile);
  const db = adminClient();
  const [collections, candidates, introduced, challenge, resume, ready, cfg] = await Promise.all([
    listCollections(user.id),
    loadCandidates(user.id),
    newWordsIntroducedToday(user.id, clock.today, clock.timezone),
    db.from("quiz_sessions").select("status").eq("owner_id", user.id).eq("mode", "challenge").eq("local_date", clock.today).maybeSingle(),
    db.from("quiz_sessions").select("id, mode, question_count").eq("owner_id", user.id).eq("status", "active").neq("mode", "battle").gt("expires_at", clock.now.toISOString()).order("started_at", { ascending: false }).limit(1),
    db.from("words").select("id, user_meaning, word_senses(id)").eq("owner_id", user.id).neq("enrichment_status", "processing").limit(10000),
    getConfig(),
  ]);
  const readyCount = (ready.data ?? []).filter((w) => (w.word_senses?.length ?? 0) > 0 || !!w.user_meaning?.trim()).length;
  if (candidates.length === 0) {
    return (
      <>
        <PageHeader title="Practice" />
        <EmptyState icon="🧠" title="No words to practise yet" action={<ButtonLink href="/vocabulary/add">Add words</ButtonLink>}>
          Add at least 3 words and we&apos;ll build quizzes from them.
        </EmptyState>
      </>
    );
  }
  const active = resume.data?.[0];
  return (
    <>
      <PageHeader title="Practice" description="Short, focused sessions work best. Due reviews first, then new words." />
      {active ? (
        <Alert tone="info" className="mb-5" title="You have a quiz in progress" action={<ButtonLink href={`/practice/${active.id}`} size="sm">Resume</ButtonLink>}>
          Pick up where you left off – unfinished quizzes are kept for 24 hours.
        </Alert>
      ) : null}
      <PracticeSetup
        lists={collections.map((c) => ({ id: c.id, name: c.name, total: c.total }))}
        defaultListId={sp.list}
        counts={{
          due: candidates.filter((c) => isDue(c, clock.now)).length,
          weak: candidates.filter((c) => isWeak(c)).length,
          newAvailable: Math.min(candidates.filter((c) => isNew(c)).length, Math.max(0, profile.new_words_per_day - introduced)),
          favourites: candidates.filter((c) => c.favourite).length,
          ready: readyCount,
        }}
        challenge={challenge.data?.status ?? null}
        timerSetting={profile.timer_setting}
        types={availableTypes(cfg, "normal")}
      />
    </>
  );
}
