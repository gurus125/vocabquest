import type { Metadata } from "next";
import { PageHeader } from "@/components/ui/card";
import { OfflineReview } from "@/components/offline/offline-review";

export const metadata: Metadata = { title: "Offline review" };

export default function OfflineReviewPage() {
  return (
    <>
      <PageHeader title="Offline review" description="Keep your streak going without a connection." />
      <OfflineReview />
    </>
  );
}
