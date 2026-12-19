"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { useActionRunner } from "@/lib/client/use-action";
import { addWords, type AddWordsOutcome } from "@/app/actions/vocabulary";
import { parseBulkPaste } from "@/lib/import/paste";
import { EnrichmentProgress } from "./enrichment-progress";
import type { DuplicateInfo } from "@/server/vocabulary";

type Mode = "single" | "bulk";

export function AddWords({
  lists,
  defaultListId,
  prefill,
  onAdded,
  method = "quick",
  compact = false,
}: {
  lists: { id: string; name: string }[];
  defaultListId?: string;
  prefill?: { text?: string; context?: string; source?: string };
  onAdded?: (ids: string[], listId: string) => void;
  method?: "quick" | "paste" | "share" | "onboarding";
  compact?: boolean;
}) {
  const [mode, setMode] = useState<Mode>(prefill?.text && prefill.text.includes("\n") ? "bulk" : "single");
  const [listId, setListId] = useState(defaultListId ?? lists[0]?.id ?? "");
  const [text, setText] = useState(prefill?.text && !prefill.text.includes("\n") ? prefill.text : "");
  const [meaning, setMeaning] = useState("");
  const [context, setContext] = useState(prefill?.context ?? "");
  const [source, setSource] = useState(prefill?.source ?? "");
  const [bulk, setBulk] = useState(prefill?.text && prefill.text.includes("\n") ? prefill.text : "");
  const [dups, setDups] = useState<DuplicateInfo[] | null>(null);
  const [added, setAdded] = useState<{ ids: string[]; summary: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useActionRunner();

  const parsed = useMemo(() => (mode === "bulk" ? parseBulkPaste(bulk) : []), [bulk, mode]);

  const payload = () =>
    mode === "single"
      ? [{ text, meaning: meaning || null, context: context || null, source: source || null }]
      : parsed.map((r) => ({ text: r.text, meaning: r.meaning ?? null }));

  const submit = (resolution?: "skip" | "add" | "move") => {
    setError(null);
    const words = payload();
    if (!words.length || !words[0].text.trim()) {
      setError(mode === "single" ? "Enter a word or phrase." : "Paste at least one word.");
      return;
    }
    run(() => addWords({ listId: listId || null, words, resolution, method: mode === "bulk" ? "paste" : method }), {
      onError: (e) => setError(e),
      onOk: (r: AddWordsOutcome) => {
        if (r.kind === "needs_resolution") {
          setDups(r.duplicates);
          return;
        }
        setDups(null);
        const parts = [`${r.addedIds.length} word${r.addedIds.length === 1 ? "" : "s"} added`];
        if (r.alreadyInCollection) parts.push(`${r.alreadyInCollection} already in this collection`);
        if (r.skippedDuplicates) parts.push(`${r.skippedDuplicates} skipped (in another collection)`);
        if (r.moved) parts.push(`${r.moved} moved here`);
        setAdded({ ids: r.addedIds, summary: parts.join(" · ") });
        setText("");
        setMeaning("");
        setContext("");
        setBulk("");
        onAdded?.(r.addedIds, r.listId);
      },
    });
  };

  const handleDone = useCallback(() => undefined, []);

  return (
    <div className="space-y-4">
      <Card>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          <Segmented<Mode>
            name="add-mode"
            legend="How do you want to add words?"
            value={mode}
            onChange={setMode}
            options={[
              { value: "single", label: "One word" },
              { value: "bulk", label: "Paste a list" },
            ]}
          />
          {lists.length > 1 ? (
            <Field label="Collection" htmlFor="add-list">
              <Select id="add-list" value={listId} onChange={(e) => setListId(e.target.value)}>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          {mode === "single" ? (
            <>
              <Field label="Word or phrase" htmlFor="add-text">
                <Input id="add-text" value={text} onChange={(e) => setText(e.target.value)} maxLength={100} autoComplete="off" autoCapitalize="none" spellCheck={false} required />
              </Field>
              <Field label="Where did you see it? (optional)" htmlFor="add-context" hint="Paste the sentence – it helps us pick the right meaning.">
                <Textarea id="add-context" value={context} onChange={(e) => setContext(e.target.value)} maxLength={1000} className="min-h-20" />
              </Field>
              {!compact ? (
                <div className="grid gap-4 sm:grid-cols-2">
                  <Field label="Your meaning (optional)" htmlFor="add-meaning" hint="Used for practice right away, even before AI runs.">
                    <Input id="add-meaning" value={meaning} onChange={(e) => setMeaning(e.target.value)} maxLength={1000} />
                  </Field>
                  <Field label="Source (optional)" htmlFor="add-source" hint="Book, article, course…">
                    <Input id="add-source" value={source} onChange={(e) => setSource(e.target.value)} maxLength={200} />
                  </Field>
                </div>
              ) : null}
            </>
          ) : (
            <Field
              label="Words"
              htmlFor="add-bulk"
              hint="Separate words with commas or new lines. Use “word – meaning” on a line to add your own meaning."
            >
              <Textarea id="add-bulk" value={bulk} onChange={(e) => setBulk(e.target.value)} className="min-h-40 font-mono text-sm" />
            </Field>
          )}
          {mode === "bulk" && parsed.length > 0 ? (
            <p className="text-sm text-muted" aria-live="polite">
              {parsed.length} word{parsed.length === 1 ? "" : "s"} detected{parsed.some((p) => p.meaning) ? `, ${parsed.filter((p) => p.meaning).length} with meanings` : ""}.
              {parsed.length > 200 ? " Use Import for more than 200 words." : ""}
            </p>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {dups ? (
            <Alert tone="warning" title="Some words are already in another collection">
              <ul className="my-2 list-inside list-disc">
                {dups.slice(0, 6).map((d) => (
                  <li key={d.wordId}>
                    “{d.text}” is in <strong>{d.listName}</strong>
                  </li>
                ))}
                {dups.length > 6 ? <li>…and {dups.length - 6} more</li> : null}
              </ul>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="secondary" onClick={() => submit("skip")} disabled={pending}>Skip them</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => submit("move")} disabled={pending}>Move them here</Button>
                <Button type="button" size="sm" variant="secondary" onClick={() => submit("add")} disabled={pending}>Add a copy</Button>
              </div>
            </Alert>
          ) : null}
          <Button type="submit" size="lg" loading={pending} className="w-full sm:w-auto">
            {mode === "single" ? "Add word" : `Add ${parsed.length || ""} words`}
          </Button>
        </form>
      </Card>
      {added ? (
        <Card aria-live="polite">
          <p className="mb-3 font-semibold">{added.summary}</p>
          {added.ids.length ? <EnrichmentProgress wordIds={added.ids} onDone={handleDone} compact={compact} /> : null}
          {!compact ? (
            <div className="mt-4 flex flex-wrap gap-2">
              <ButtonLink href="/practice" variant="secondary">Practise now</ButtonLink>
              <Link href={listId ? `/vocabulary/${listId}` : "/vocabulary"} className="inline-flex min-h-11 items-center px-2 font-medium text-primary underline">
                View collection
              </Link>
            </div>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
