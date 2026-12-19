import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { PageHeader } from "@/components/ui/card";
import { ImportWizard } from "@/components/vocab/import-wizard";
import { getOrCreateDefaultList } from "@/server/vocabulary";

export const metadata: Metadata = { title: "Import words" };

export default async function ImportPage({ searchParams }: { searchParams: Promise<{ list?: string }> }) {
  const { user } = await requireProfile();
  const sp = await searchParams;
  await getOrCreateDefaultList(user.id);
  const { data: lists } = await adminClient().from("vocabulary_lists").select("id, name").eq("owner_id", user.id).order("created_at");
  return (
    <>
      <PageHeader title="Import words" description="Bring in a list from a spreadsheet, a CSV export or a text file. Nothing is saved until you confirm." />
      <ImportWizard lists={lists ?? []} defaultListId={sp.list} />
    </>
  );
}
