import { Badge } from "@/components/ui/feedback";
import type { LearningStatus } from "@/lib/srs/scheduler";

const LEARNING: Record<LearningStatus, { label: string; tone: "neutral" | "info" | "warning" | "success" }> = {
  new: { label: "New", tone: "neutral" },
  learning: { label: "Learning", tone: "warning" },
  review: { label: "Review", tone: "info" },
  mastered: { label: "Mastered", tone: "success" },
};

export function LearningBadge({ status }: { status: LearningStatus }) {
  const s = LEARNING[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function EnrichmentBadge({ status }: { status: string }) {
  switch (status) {
    case "queued":
      return <Badge tone="neutral">Waiting</Badge>;
    case "processing":
      return <Badge tone="info">Preparing…</Badge>;
    case "needs_review":
      return <Badge tone="warning">Check this</Badge>;
    case "failed":
      return <Badge tone="danger">Couldn&apos;t prepare</Badge>;
    default:
      return null;
  }
}

export function AiLabel() {
  return (
    <Badge tone="ai" className="font-medium">
      AI-generated · may contain mistakes
    </Badge>
  );
}
