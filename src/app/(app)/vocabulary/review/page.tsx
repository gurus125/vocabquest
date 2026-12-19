import type { Metadata } from "next";
import { requireProfile } from "@/lib/auth";
import { needsReviewWords } from "@/server/vocab-queries";
import { PageHeader } from "@/components/ui/card";
import { NeedsReview } from "@/components/vocab/needs-review";
import { aiStatus } from "@/lib/ai/provider";

export const metadata: Metadata = { title: "Check words" };

export default async function ReviewWordsPage() {
  const { user } = await requireProfile();
  const items = await needsReviewWords(user.id);
  return (
    <>
      <PageHeader title="Check words" description="A few words need a human eye – possible misspellings, unclear meanings, or words we couldn't prepare." />
      <NeedsReview items={items} aiConfigured={aiStatus().configured} />
    </>
  );
}
