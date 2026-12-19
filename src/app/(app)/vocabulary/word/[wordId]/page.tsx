import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireProfile, userClock } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { getWordProfile } from "@/server/words";
import { aiStatus } from "@/lib/ai/provider";
import { Card, CardTitle, Stat } from "@/components/ui/card";
import { Icon } from "@/components/ui/icons";
import { AiLabel, LearningBadge } from "@/components/vocab/badges";
import { SpeakButton } from "@/components/vocab/speak-button";
import { ReportProblem } from "@/components/vocab/report-problem";
import { AddSenseButton, EnrichmentNotice, ExtrasEditor, SenseCard, WordDetailsEditor, WordToolbar, type SenseView } from "@/components/vocab/word-editors";
import { deriveStatus, type LearningStatus, type ProgressRow } from "@/lib/srs/scheduler";
import { localDate } from "@/lib/time/local-date";
import { textDirection } from "@/lib/text/normalize";

export const metadata: Metadata = { title: "Word" };

const RATING = ["", "Again", "Hard", "Good", "Easy"];

export default async function WordPage({ params }: { params: Promise<{ wordId: string }> }) {
  const { user, profile } = await requireProfile();
  const { wordId } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(wordId)) notFound();
  const word = await getWordProfile(user.id, wordId);
  if (!word) notFound();
  const clock = await userClock(profile);
  const db = adminClient();
  const [{ data: lists }, { data: logs }] = await Promise.all([
    db.from("vocabulary_lists").select("id, name").eq("owner_id", user.id).order("created_at"),
    db.from("review_logs").select("rating, question_type, reviewed_at, response_ms").eq("word_id", word.id).eq("owner_id", user.id).order("reviewed_at", { ascending: false }).limit(8),
  ]);
  const progress = (Array.isArray(word.word_progress) ? word.word_progress[0] : word.word_progress) as ProgressRow | null;
  const extras = Array.isArray(word.word_extras) ? word.word_extras[0] : word.word_extras;
  const list = Array.isArray(word.vocabulary_lists) ? word.vocabulary_lists[0] : word.vocabulary_lists;
  const status = deriveStatus(progress ?? null, (word.status_override as LearningStatus | null) ?? null);
  const senses: SenseView[] = [...(word.word_senses ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      id: s.id,
      definition: s.definition,
      partOfSpeech: s.part_of_speech,
      register: s.register,
      usageNote: s.usage_note,
      antonymNote: s.antonym_note,
      confidence: s.confidence,
      isContextSense: s.is_context_sense,
      editedByUser: s.edited_by_user,
      synonyms: (s.word_synonyms ?? []).map((x) => x.text),
      antonyms: (s.word_antonyms ?? []).map((x) => x.text),
      examples: (s.word_examples ?? []).map((x) => ({ text: x.text, source: x.source })),
    }));
  const aiGenerated = word.ai_model && word.ai_model !== "curated" && senses.some((s) => !s.editedByUser);
  const ai = aiStatus();
  const dir = textDirection(word.language);
  const due = progress && progress.reps > 0 ? localDate(new Date(progress.due_at), clock.timezone) : null;

  return (
    <div className="space-y-5">
      <Link href={list ? `/vocabulary/${list.id}` : "/vocabulary"} className="inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-text">
        <Icon name="arrowLeft" className="size-4" /> {list?.name ?? "Vocabulary"}
      </Link>
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-3xl font-bold tracking-tight" lang={word.language} dir={dir}>
            {word.text}
          </h1>
          <SpeakButton text={word.text} lang={word.language} />
          {extras?.ipa ? <span className="text-muted">/{extras.ipa.replace(/^\/|\/$/g, "")}/</span> : null}
          <LearningBadge status={status} />
          {word.is_sample ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Sample</span> : null}
        </div>
        <WordToolbar
          wordId={word.id}
          favourite={word.favourite}
          status={deriveStatus(progress ?? null)}
          override={word.status_override}
          lists={lists ?? []}
          listId={word.list_id}
          aiConfigured={ai.configured}
        />
      </header>

      <EnrichmentNotice wordId={word.id} status={word.enrichment_status} note={word.enrichment_note} suggestion={word.suggested_spelling} />

      <section aria-labelledby="meanings" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="meanings" className="text-lg font-semibold">Meanings</h2>
          {aiGenerated ? <AiLabel /> : null}
        </div>
        {senses.length === 0 ? (
          <p className="text-muted">
            {word.user_meaning ? `Your meaning: ${word.user_meaning}` : "No meanings yet."}
          </p>
        ) : (
          senses.map((s, i) => <SenseCard key={s.id} wordId={word.id} sense={s} index={i} language={word.language} canPickContext={senses.length > 1} />)
        )}
        <AddSenseButton wordId={word.id} />
      </section>

      {extras && (extras.collocations.length || extras.word_family.length || extras.memory_tip || extras.etymology || extras.translation) ? (
        <Card>
          <CardTitle>More about this word</CardTitle>
          <dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
            {extras.collocations.length ? (
              <div>
                <dt className="font-medium text-muted">Common combinations</dt>
                <dd lang={word.language}>{extras.collocations.join(" · ")}</dd>
              </div>
            ) : null}
            {extras.word_family.length ? (
              <div>
                <dt className="font-medium text-muted">Word family</dt>
                <dd lang={word.language}>{extras.word_family.join(", ")}</dd>
              </div>
            ) : null}
            {extras.memory_tip ? (
              <div>
                <dt className="font-medium text-muted">Memory tip</dt>
                <dd>{extras.memory_tip}</dd>
              </div>
            ) : null}
            {extras.etymology ? (
              <div>
                <dt className="font-medium text-muted">Origin</dt>
                <dd>{extras.etymology}</dd>
              </div>
            ) : null}
            {extras.translation ? (
              <div>
                <dt className="font-medium text-muted">Translation{extras.translation_lang ? ` (${extras.translation_lang})` : ""}</dt>
                <dd lang={extras.translation_lang ?? undefined}>{extras.translation}</dd>
              </div>
            ) : null}
            {extras.difficulty || extras.cefr ? (
              <div>
                <dt className="font-medium text-muted">Level</dt>
                <dd>{[extras.cefr, extras.difficulty].filter(Boolean).join(" · ")}</dd>
              </div>
            ) : null}
          </dl>
          <ExtrasEditor wordId={word.id} memoryTip={extras.memory_tip} collocations={extras.collocations} wordFamily={extras.word_family} />
        </Card>
      ) : null}

      <Card>
        <CardTitle>Your details</CardTitle>
        <div className="mt-3">
          <WordDetailsEditor
            wordId={word.id}
            text={word.text}
            meaning={word.user_meaning}
            context={word.context_sentence}
            source={word.source}
            notes={word.user_notes}
            tags={word.tags}
          />
        </div>
      </Card>

      <Card>
        <CardTitle>Progress</CardTitle>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Stat label="Status" value={<LearningBadge status={status} />} />
          <Stat label="Next review" value={due ? (due <= clock.today ? "Today" : due) : "—"} />
          <Stat label="Accuracy" value={progress && progress.attempts ? `${Math.round(progress.accuracy * 100)}%` : "—"} hint={progress ? `${progress.correct}/${progress.attempts} correct` : undefined} />
          <Stat label="Lapses" value={progress?.lapses ?? 0} />
        </div>
        {logs?.length ? (
          <div className="mt-4">
            <h3 className="mb-2 text-sm font-semibold">Recent reviews</h3>
            <ul className="space-y-1 text-sm">
              {logs.map((l, i) => (
                <li key={i} className="flex justify-between gap-2 border-b border-border py-1.5 last:border-0">
                  <span>{localDate(new Date(l.reviewed_at), clock.timezone)}</span>
                  <span className="text-muted">{l.question_type.replace(/_/g, " ")}</span>
                  <span className={l.rating === 1 ? "text-danger" : "text-success"}>{RATING[l.rating]}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      <ReportProblem wordId={word.id} />
    </div>
  );
}
