"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Select, Textarea } from "@/components/ui/form";
import { useActionRunner } from "@/lib/client/use-action";
import { reportProblem } from "@/app/actions/vocabulary";

const REASONS = [
  ["wrong_answer", "The marked answer is wrong"],
  ["ambiguous", "More than one answer is right"],
  ["bad_definition", "The definition is wrong or unclear"],
  ["bad_example", "The example is wrong or unnatural"],
  ["offensive", "Offensive or inappropriate"],
  ["other", "Something else"],
] as const;

export function ReportProblem({ questionId, wordId, compact = false }: { questionId?: string | null; wordId?: string | null; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<(typeof REASONS)[number][0]>(questionId ? "wrong_answer" : "bad_definition");
  const [comment, setComment] = useState("");
  const [sent, setSent] = useState(false);
  const { pending, run } = useActionRunner();
  if (sent) return <p className="text-sm text-muted" role="status">Thanks – we&apos;ll take a look.</p>;
  if (!open)
    return (
      <button type="button" className="min-h-11 text-sm font-medium text-muted underline hover:text-text" onClick={() => setOpen(true)}>
        Report a problem
      </button>
    );
  const id = questionId ?? wordId ?? "x";
  return (
    <form
      className={compact ? "space-y-2" : "space-y-3 rounded-xl border border-border p-3"}
      onSubmit={(e) => {
        e.preventDefault();
        run(() => reportProblem({ questionId: questionId ?? null, wordId: wordId ?? null, reason, comment }), { onOk: () => setSent(true) });
      }}
    >
      <Field label="What's wrong?" htmlFor={`reason-${id}`}>
        <Select id={`reason-${id}`} value={reason} onChange={(e) => setReason(e.target.value as typeof reason)}>
          {REASONS.map(([v, l]) => (
            <option key={v} value={v}>{l}</option>
          ))}
        </Select>
      </Field>
      <Field label="Details (optional)" htmlFor={`comment-${id}`}>
        <Textarea id={`comment-${id}`} value={comment} onChange={(e) => setComment(e.target.value)} maxLength={1000} className="min-h-16" />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>Send report</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
