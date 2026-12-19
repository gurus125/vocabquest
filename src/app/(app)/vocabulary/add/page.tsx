import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui/card";
import { ButtonLink } from "@/components/ui/button";
import { AddWords } from "@/components/vocab/add-words";
import { getOrCreateDefaultList } from "@/server/vocabulary";

export const metadata: Metadata = { title: "Add words" };

/** Also the PWA share target: /vocabulary/add?text=…&title=…&url=… */
export default async function AddWordsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const { user } = await requireProfile();
  const sp = await searchParams;
  await getOrCreateDefaultList(user.id);
  const { data: lists } = await adminClient().from("vocabulary_lists").select("id, name").eq("owner_id", user.id).order("created_at");
  const shared = sp.text?.trim();
  // A shared single word becomes the word; a shared sentence becomes context.
  const sharedIsWord = shared && shared.split(/\s+/).length <= 4 && shared.length <= 60;
  return (
    <>
      <PageHeader
        title="Add words"
        description="Add a word you just met. We'll build its profile – meanings, examples, synonyms – in the background."
        actions={<ButtonLink href="/vocabulary/import" variant="secondary">Import a file</ButtonLink>}
      />
      <AddWords
        lists={lists ?? []}
        defaultListId={sp.list}
        method={shared ? "share" : "quick"}
        prefill={shared ? (sharedIsWord ? { text: shared, source: sp.url ?? sp.title } : { context: shared, source: sp.url ?? sp.title }) : undefined}
      />
    </>
  );
}
