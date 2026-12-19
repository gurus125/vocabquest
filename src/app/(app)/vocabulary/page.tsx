import type { Metadata } from "next";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { listCollections, listWords, type WordFilter } from "@/server/vocab-queries";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState, ProgressBar } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { WordFilters } from "@/components/vocab/word-filters";
import { WordsTable } from "@/components/vocab/words-table";
import { NewCollectionButton } from "@/components/vocab/collection-actions";
import { StarterPackPicker } from "@/components/vocab/starter-packs";
import { aiStatus } from "@/lib/ai/provider";

export const metadata: Metadata = { title: "Vocabulary" };

export default async function VocabularyPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user } = await requireProfile();
  const sp = await searchParams;
  const filter: WordFilter = { q: sp.q, status: (sp.status as WordFilter["status"]) ?? "", sort: (sp.sort as WordFilter["sort"]) ?? "recent", listId: sp.list };
  const [collections, words] = await Promise.all([listCollections(user.id), listWords(user.id, filter)]);
  const attention = collections.reduce((a, c) => a + c.needsAttention, 0);
  const pending = collections.reduce((a, c) => a + c.pending, 0);
  const ai = aiStatus();
  const total = collections.reduce((a, c) => a + c.total, 0);

  return (
    <>
      <PageHeader
        title="Vocabulary"
        description={`${total} word${total === 1 ? "" : "s"} in ${collections.length} collection${collections.length === 1 ? "" : "s"}`}
        actions={
          <>
            <ButtonLink href="/vocabulary/add"><Icon name="plus" /> Add words</ButtonLink>
            <ButtonLink href="/vocabulary/import" variant="secondary"><Icon name="upload" /> Import</ButtonLink>
          </>
        }
      />
      {!ai.configured && pending > 0 ? (
        <Alert tone="warning" className="mb-4" title="AI word profiles aren't set up yet">
          {pending} word{pending === 1 ? " is" : "s are"} waiting. Words with your own meaning can already be practised. An administrator needs to add an AI API key (see README).
        </Alert>
      ) : null}
      {attention > 0 ? (
        <Alert tone="warning" className="mb-4" title={`${attention} word${attention === 1 ? " needs" : "s need"} a quick check`} action={<ButtonLink href="/vocabulary/review" size="sm" variant="secondary">Review now</ButtonLink>}>
          Possible misspellings, unclear meanings or words we couldn&apos;t prepare.
        </Alert>
      ) : null}

      <section aria-labelledby="collections-heading" className="mb-8">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 id="collections-heading" className="text-lg font-semibold">Collections</h2>
          <NewCollectionButton />
        </div>
        {collections.length === 0 ? (
          <EmptyState icon="📚" title="Start your first collection" action={<ButtonLink href="/vocabulary/add">Add your first words</ButtonLink>}>
            Collections group words by book, course or topic. Add words and we&apos;ll create one for you.
          </EmptyState>
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {collections.map((c) => (
              <li key={c.id}>
                <Link href={`/vocabulary/${c.id}`} className="block h-full rounded-2xl border border-border bg-surface p-4 shadow-card hover:border-primary">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold">{c.name}</h3>
                    {c.isStarterPack ? <span className="rounded-full bg-surface-2 px-2 py-0.5 text-xs text-muted">Sample</span> : null}
                  </div>
                  <p className="mt-1 text-sm text-muted">
                    {c.total} words · {c.mastered} mastered{c.pending ? ` · ${c.pending} preparing` : ""}
                  </p>
                  <ProgressBar className="mt-3" value={c.mastered} max={Math.max(1, c.total)} label={`${c.name}: mastered words`} tone="success" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {total < 20 ? (
          <div className="mt-6">
            <h3 className="mb-2 font-semibold">Starter packs</h3>
            <p className="mb-3 text-sm text-muted">Optional sample collections to try the app – they&apos;re yours to edit or delete.</p>
            <StarterPackPicker />
          </div>
        ) : null}
      </section>

      {total > 0 ? (
        <section aria-labelledby="all-words-heading">
          <h2 id="all-words-heading" className="mb-3 text-lg font-semibold">All words</h2>
          <div className="mb-3">
            <WordFilters lists={collections.map((c) => ({ id: c.id, name: c.name }))} />
          </div>
          <WordsTable words={words} lists={collections.map((c) => ({ id: c.id, name: c.name }))} />
        </section>
      ) : null}
    </>
  );
}
