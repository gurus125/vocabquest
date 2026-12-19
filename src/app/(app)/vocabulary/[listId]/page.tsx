import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { listCollections, listWords, type WordFilter } from "@/server/vocab-queries";
import { PageHeader, Stat } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { Icon } from "@/components/ui/icons";
import { WordFilters } from "@/components/vocab/word-filters";
import { WordsTable } from "@/components/vocab/words-table";
import { CollectionSettings } from "@/components/vocab/collection-actions";

export const metadata: Metadata = { title: "Collection" };

export default async function CollectionPage({ params, searchParams }: { params: Promise<{ listId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { user } = await requireProfile();
  const { listId } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(listId)) notFound();
  const { data: list } = await adminClient().from("vocabulary_lists").select("*").eq("id", listId).eq("owner_id", user.id).maybeSingle();
  if (!list) notFound();
  const filter: WordFilter = { listId, q: sp.q, status: (sp.status as WordFilter["status"]) ?? "", sort: (sp.sort as WordFilter["sort"]) ?? "recent" };
  const [words, collections] = await Promise.all([listWords(user.id, filter), listCollections(user.id)]);
  const summary = collections.find((c) => c.id === listId);
  return (
    <>
      <Link href="/vocabulary" className="mb-2 inline-flex min-h-11 items-center gap-1 text-sm text-muted hover:text-text">
        <Icon name="arrowLeft" className="size-4" /> All collections
      </Link>
      <PageHeader
        title={list.name}
        description={list.description || undefined}
        actions={
          <>
            <ButtonLink href={`/vocabulary/add?list=${listId}`}><Icon name="plus" /> Add words</ButtonLink>
            <ButtonLink href={`/practice?list=${listId}`} variant="secondary"><Icon name="play" /> Practise</ButtonLink>
          </>
        }
      />
      <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Words" value={summary?.total ?? 0} />
        <Stat label="Ready" value={summary?.ready ?? 0} />
        <Stat label="Preparing" value={summary?.pending ?? 0} />
        <Stat label="Mastered" value={summary?.mastered ?? 0} />
      </div>
      <div className="mb-4">
        <CollectionSettings id={list.id} name={list.name} description={list.description} />
      </div>
      <div className="mb-3">
        <WordFilters />
      </div>
      <WordsTable words={words} lists={collections.filter((c) => c.id !== listId).map((c) => ({ id: c.id, name: c.name }))} showList={false} />
    </>
  );
}
