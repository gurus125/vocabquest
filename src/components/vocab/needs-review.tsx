"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Alert, Badge, EmptyState, ProgressBar } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/form";
import { useActionRunner } from "@/lib/client/use-action";
import { acceptSpelling, deleteWords, markReviewed, regenerateWord, setContextSense, updateWord } from "@/app/actions/vocabulary";

interface Item {
  id: string;
  text: string;
  enrichment_status: string;
  enrichment_note: string | null;
  suggested_spelling: string | null;
  context_sentence: string | null;
  user_meaning: string | null;
  word_senses: { id: string; definition: string; part_of_speech: string; confidence: number; is_context_sense: boolean }[];
}

/** Guided, one-at-a-time review of words that need a human check. */
export function NeedsReview({ items, aiConfigured }: { items: Item[]; aiConfigured: boolean }) {
  const router = useRouter();
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(0);
  const [meaning, setMeaning] = useState("");
  const { pending, run } = useActionRunner();
  const total = items.length;
  const item = items[index];
  if (!item) {
    return (
      <EmptyState icon="✅" title={done ? "All checked – nice work!" : "Nothing to check"} action={<ButtonLink href="/vocabulary">Back to vocabulary</ButtonLink>}>
        Words that need a quick check will appear here.
      </EmptyState>
    );
  }
  const next = () => {
    setDone((d) => d + 1);
    setMeaning("");
    setIndex((i) => i + 1);
    router.refresh();
  };
  return (
    <div className="space-y-4">
      <div>
        <p className="mb-1 text-sm text-muted" aria-live="polite">
          Word {index + 1} of {total}
        </p>
        <ProgressBar value={index} max={total} label="Review progress" />
      </div>
      <Card className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-2xl font-bold">{item.text}</h2>
          <Badge tone={item.enrichment_status === "failed" ? "danger" : "warning"}>{item.enrichment_status === "failed" ? "Couldn't prepare" : "Needs a check"}</Badge>
        </div>
        {item.enrichment_note ? <Alert tone="warning">{item.enrichment_note}</Alert> : null}
        {item.context_sentence ? (
          <p className="border-l-4 border-primary-soft pl-3 italic">“{item.context_sentence}”</p>
        ) : null}
        {item.suggested_spelling ? (
          <div className="flex flex-wrap items-center gap-2">
            <span>Did you mean <strong>{item.suggested_spelling}</strong>?</span>
            <Button size="sm" loading={pending} onClick={() => run(() => acceptSpelling({ wordId: item.id }), { success: "Spelling fixed – rebuilding the profile.", onOk: next })}>
              Yes, use “{item.suggested_spelling}”
            </Button>
          </div>
        ) : null}
        {item.word_senses.length > 0 ? (
          <fieldset>
            <legend className="mb-2 font-medium">{item.word_senses.length > 1 ? "Which meaning did you see?" : "Is this meaning right?"}</legend>
            <ul className="space-y-2">
              {item.word_senses.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    disabled={pending}
                    className="w-full rounded-xl border border-border bg-surface p-3 text-left hover:border-primary"
                    onClick={() =>
                      run(
                        async () => {
                          const a = await setContextSense({ wordId: item.id, senseId: s.id });
                          if (!a.ok) return a;
                          return markReviewed({ wordId: item.id });
                        },
                        { success: "Saved.", onOk: next },
                      )
                    }
                  >
                    {s.part_of_speech ? <span className="mr-2 text-sm text-muted">{s.part_of_speech}</span> : null}
                    {s.definition}
                    {s.confidence < 0.6 ? <Badge tone="warning" className="ml-2">unsure</Badge> : null}
                  </button>
                </li>
              ))}
            </ul>
          </fieldset>
        ) : null}
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(
              async () => {
                const a = await updateWord({ id: item.id, meaning });
                if (!a.ok) return a;
                return markReviewed({ wordId: item.id });
              },
              { success: "Your meaning was saved.", onOk: next },
            );
          }}
        >
          <Field label="Or write the meaning yourself" htmlFor={`m-${item.id}`}>
            <Input id={`m-${item.id}`} value={meaning} onChange={(e) => setMeaning(e.target.value)} maxLength={1000} />
          </Field>
          <Button type="submit" size="sm" variant="secondary" disabled={!meaning.trim() || pending}>Save my meaning</Button>
        </form>
        <div className="flex flex-wrap gap-2 border-t border-border pt-4">
          {aiConfigured ? (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => regenerateWord({ wordId: item.id, strong: true }), { success: "Regenerated.", onOk: () => router.refresh() })}>
              Try again with the stronger model
            </Button>
          ) : null}
          <Button
            size="sm"
            variant="ghost"
            className="text-danger"
            disabled={pending}
            onClick={() => {
              if (confirm(`Delete “${item.text}”?`)) run(() => deleteWords({ wordIds: [item.id] }), { onOk: next });
            }}
          >
            Delete word
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setIndex((i) => i + 1)}>
            Skip for now
          </Button>
          <Link href={`/vocabulary/word/${item.id}`} className="inline-flex min-h-10 items-center px-2 text-sm font-medium text-primary underline">
            Open full profile
          </Link>
        </div>
      </Card>
    </div>
  );
}
