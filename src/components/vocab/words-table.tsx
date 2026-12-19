"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { clsx } from "clsx";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/form";
import { EmptyState } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { useActionRunner } from "@/lib/client/use-action";
import { deleteWords, moveWords } from "@/app/actions/vocabulary";
import { EnrichmentBadge, LearningBadge } from "./badges";
import type { WordListItem } from "@/server/vocab-queries";
import { textDirection } from "@/lib/text/normalize";

export function WordsTable({ words, lists, showList = true }: { words: WordListItem[]; lists: { id: string; name: string }[]; showList?: boolean }) {
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [target, setTarget] = useState("");
  const { pending, run } = useActionRunner();
  const [limit, setLimit] = useState(100);

  if (words.length === 0) {
    return (
      <EmptyState icon="📭" title="No words here yet">
        Add words one at a time, paste a list, or import a file.
      </EmptyState>
    );
  }
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const allShown = words.slice(0, limit);
  const allSelected = allShown.every((w) => selected.has(w.id));

  return (
    <div>
      {selected.size > 0 ? (
        <div className="sticky top-16 z-20 mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-2 shadow-card" role="region" aria-label="Bulk actions">
          <span className="px-2 text-sm font-semibold">{selected.size} selected</span>
          <label className="sr-only" htmlFor="move-target">Move to collection</label>
          <Select id="move-target" className="w-auto" value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="">Move to…</option>
            {lists.map((l) => (
              <option key={l.id} value={l.id}>{l.name}</option>
            ))}
          </Select>
          <Button
            variant="secondary"
            size="sm"
            disabled={!target || pending}
            onClick={() =>
              run(() => moveWords({ wordIds: [...selected], listId: target }), {
                onOk: () => {
                  setSelected(new Set());
                  router.refresh();
                },
                success: "Words moved.",
              })
            }
          >
            Move
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={pending}
            onClick={() => {
              if (!confirm(`Delete ${selected.size} word(s)? Their progress will be deleted too.`)) return;
              run(() => deleteWords({ wordIds: [...selected] }), {
                success: "Words deleted.",
                onOk: () => {
                  setSelected(new Set());
                  router.refresh();
                },
              });
            }}
          >
            Delete
          </Button>
          <Button variant="ghost" size="sm" onClick={() => setSelected(new Set())}>
            Clear
          </Button>
        </div>
      ) : null}
      <div className="overflow-hidden rounded-2xl border border-border bg-surface">
        <table className="w-full text-left text-sm">
          <caption className="sr-only">Words</caption>
          <thead className="bg-surface-2 text-xs uppercase tracking-wide text-muted">
            <tr>
              <th scope="col" className="w-12 p-3">
                <input
                  type="checkbox"
                  aria-label="Select all shown words"
                  className="size-5 accent-[var(--primary)]"
                  checked={allSelected}
                  onChange={() => setSelected(allSelected ? new Set() : new Set(allShown.map((w) => w.id)))}
                />
              </th>
              <th scope="col" className="p-3">Word</th>
              <th scope="col" className="hidden p-3 md:table-cell">Meaning</th>
              {showList ? <th scope="col" className="hidden p-3 lg:table-cell">Collection</th> : null}
              <th scope="col" className="p-3">Status</th>
            </tr>
          </thead>
          <tbody>
            {allShown.map((w) => (
              <tr key={w.id} className={clsx("border-t border-border", selected.has(w.id) && "bg-primary-soft")}>
                <td className="p-3 align-top">
                  <input type="checkbox" aria-label={`Select ${w.text}`} className="size-5 accent-[var(--primary)]" checked={selected.has(w.id)} onChange={() => toggle(w.id)} />
                </td>
                <td className="p-3 align-top">
                  <Link href={`/vocabulary/word/${w.id}`} className="inline-flex min-h-6 items-center gap-1 font-semibold text-primary hover:underline" lang={w.language} dir={textDirection(w.language)}>
                    {w.text}
                    {w.favourite ? <Icon name="star" className="size-4 text-warning" aria-label="Favourite" /> : null}
                  </Link>
                  <p className="line-clamp-2 text-muted md:hidden">{w.definition ?? ""}</p>
                </td>
                <td className="hidden max-w-md p-3 align-top text-muted md:table-cell">
                  <span className="line-clamp-2">{w.definition ?? (w.enrichment === "ready" ? "" : "Meaning on its way…")}</span>
                </td>
                {showList ? <td className="hidden p-3 align-top text-muted lg:table-cell">{w.listName}</td> : null}
                <td className="p-3 align-top">
                  <div className="flex flex-wrap gap-1">
                    {w.enrichment === "ready" ? <LearningBadge status={w.status} /> : <EnrichmentBadge status={w.enrichment} />}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {words.length > limit ? (
        <div className="mt-3 text-center">
          <Button variant="secondary" onClick={() => setLimit((l) => l + 200)}>
            Show more ({words.length - limit} left)
          </Button>
        </div>
      ) : null}
    </div>
  );
}
