"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useActionRunner } from "@/lib/client/use-action";
import { addStarterPackAction } from "@/app/actions/vocabulary";

export interface PackSummary {
  key: string;
  name: string;
  description: string;
  count: number;
  purposes: string[];
}

export function StarterPackButtons({ packs, onboarding, onAdded }: { packs: PackSummary[]; onboarding?: boolean; onAdded?: (listId: string) => void }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [busy, setBusy] = useState<string | null>(null);
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {packs.map((p) => (
        <li key={p.key} className="flex flex-col rounded-xl border border-border bg-surface p-4">
          <h4 className="font-semibold">{p.name}</h4>
          <p className="mt-1 flex-1 text-sm text-muted">{p.description}</p>
          <p className="mt-2 text-xs text-muted">{p.count} words · sample content</p>
          <Button
            className="mt-3"
            variant="secondary"
            size="sm"
            loading={pending && busy === p.key}
            disabled={pending}
            onClick={() => {
              setBusy(p.key);
              run(() => addStarterPackAction({ key: p.key }), {
                success: `${p.name} added.`,
                onOk: (r) => {
                  if (onAdded) onAdded(r.listId);
                  else if (!onboarding) router.push(`/vocabulary/${r.listId}`);
                },
              });
            }}
          >
            Add pack
          </Button>
        </li>
      ))}
    </ul>
  );
}
