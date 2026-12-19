"use client";

import Link from "next/link";
import { useState } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, Segmented, Select, Textarea } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/feedback";
import { useActionRunner } from "@/lib/client/use-action";
import { commitImport, parseUpload, reviewImport, type ImportReview, type ParsedUpload } from "@/app/actions/import";
import { EnrichmentProgress } from "./enrichment-progress";
import type { ColumnKey } from "@/lib/import/parse";

const COLUMN_LABEL: Record<ColumnKey, string> = {
  word: "Word",
  meaning: "Meaning",
  notes: "Notes",
  context: "Context sentence",
  tags: "Tags",
  ignore: "Ignore",
};

type Step = "upload" | "map" | "review" | "done";

export function ImportWizard({ lists, defaultListId }: { lists: { id: string; name: string }[]; defaultListId?: string }) {
  const [step, setStep] = useState<Step>("upload");
  const [source, setSource] = useState<"file" | "paste">("file");
  const [file, setFile] = useState<File | null>(null);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedUpload | null>(null);
  const [mapping, setMapping] = useState<ColumnKey[]>([]);
  const [hasHeader, setHasHeader] = useState(false);
  const [listId, setListId] = useState(defaultListId ?? lists[0]?.id ?? "");
  const [review, setReview] = useState<ImportReview | null>(null);
  const [resolution, setResolution] = useState<"skip" | "add" | "move">("skip");
  const [useBase, setUseBase] = useState<Set<number>>(new Set());
  const [result, setResult] = useState<{ listId: string; added: number; summary: string; wordIds: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { pending, run } = useActionRunner();

  const sourcePayload = () =>
    parsed?.kind === "table" ? { kind: "table" as const, table: parsed.table, mapping, hasHeader } : { kind: "rows" as const, rows: parsed?.kind === "rows" ? parsed.rows : [] };

  const doParse = () => {
    setError(null);
    const fd = new FormData();
    if (source === "file") {
      if (!file) return setError("Choose a file first.");
      fd.set("file", file);
    } else {
      if (!text.trim()) return setError("Paste some words first.");
      fd.set("text", text);
    }
    run(() => parseUpload(fd), {
      onError: setError,
      onOk: (p) => {
        setParsed(p);
        if (p.kind === "table") {
          setMapping(p.mapping);
          setHasHeader(p.hasHeader);
          setStep("map");
        } else {
          doReview(p);
        }
      },
    });
  };

  const doReview = (p: ParsedUpload | null = parsed) => {
    setError(null);
    const src = p?.kind === "table" ? { kind: "table" as const, table: p.table, mapping, hasHeader } : { kind: "rows" as const, rows: p?.kind === "rows" ? p.rows : [] };
    run(() => reviewImport({ listId: listId || null, source: src }), {
      onError: setError,
      onOk: (r) => {
        setReview(r);
        setStep("review");
      },
    });
  };

  const doCommit = () => {
    setError(null);
    run(() => commitImport({ listId: listId || null, source: sourcePayload(), resolution, useBaseFormRows: [...useBase] }), {
      onError: setError,
      onOk: (r) => {
        const parts = [`${r.added} added`];
        if (r.alreadyInCollection) parts.push(`${r.alreadyInCollection} already in the collection`);
        if (r.skippedDuplicates) parts.push(`${r.skippedDuplicates} skipped`);
        if (r.moved) parts.push(`${r.moved} moved`);
        if (r.rejected) parts.push(`${r.rejected} rejected`);
        setResult({ listId: r.listId, added: r.added, summary: parts.join(" · "), wordIds: r.wordIds });
        setStep("done");
      },
    });
  };

  const steps: Step[] = ["upload", "map", "review", "done"];
  return (
    <div className="space-y-4">
      <ol className="flex flex-wrap gap-2 text-sm" aria-label="Import steps">
        {["Upload", "Columns", "Review", "Import"].map((s, i) => (
          <li key={s} aria-current={steps.indexOf(step) === i ? "step" : undefined}>
            <Badge tone={steps.indexOf(step) === i ? "info" : steps.indexOf(step) > i ? "success" : "neutral"}>
              {i + 1}. {s}
            </Badge>
          </li>
        ))}
      </ol>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {step === "upload" ? (
        <Card className="space-y-4">
          <Segmented
            name="import-source"
            legend="Source"
            value={source}
            onChange={setSource}
            options={[
              { value: "file", label: "Upload a file" },
              { value: "paste", label: "Paste text" },
            ]}
          />
          {source === "file" ? (
            <Field label="CSV, Excel (.xlsx) or text file" htmlFor="import-file" hint="Up to 5 MB and 2,000 words. The first column is usually the word; we'll detect headers.">
              <Input id="import-file" type="file" accept=".csv,.xlsx,.txt,text/csv,text/plain,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
            </Field>
          ) : (
            <Field label="Words" htmlFor="import-text" hint="One word per line, or “word – meaning”.">
              <Textarea id="import-text" value={text} onChange={(e) => setText(e.target.value)} className="min-h-48 font-mono text-sm" />
            </Field>
          )}
          <Field label="Import into" htmlFor="import-list">
            <Select id="import-list" value={listId} onChange={(e) => setListId(e.target.value)}>
              {lists.map((l) => (
                <option key={l.id} value={l.id}>{l.name}</option>
              ))}
            </Select>
          </Field>
          <Button onClick={doParse} loading={pending} size="lg">Continue</Button>
        </Card>
      ) : null}

      {step === "map" && parsed?.kind === "table" ? (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Which column is which?</h2>
          <p className="text-sm text-muted">{parsed.fileName} · {parsed.table.length - (hasHeader ? 1 : 0)} rows</p>
          <label className="flex min-h-11 items-center gap-3">
            <input type="checkbox" className="size-5 accent-[var(--primary)]" checked={hasHeader} onChange={(e) => setHasHeader(e.target.checked)} />
            The first row is a header
          </label>
          <div className="overflow-x-auto">
            <table className="w-full min-w-max text-left text-sm">
              <caption className="sr-only">Column mapping preview</caption>
              <thead>
                <tr>
                  {mapping.map((m, i) => (
                    <th key={i} scope="col" className="p-2">
                      <label className="sr-only" htmlFor={`col-${i}`}>Column {i + 1}</label>
                      <Select
                        id={`col-${i}`}
                        value={m}
                        onChange={(e) => {
                          const v = e.target.value as ColumnKey;
                          setMapping((cur) => cur.map((x, j) => (j === i ? v : v !== "ignore" && x === v ? "ignore" : x)));
                        }}
                      >
                        {(Object.keys(COLUMN_LABEL) as ColumnKey[]).map((k) => (
                          <option key={k} value={k}>{COLUMN_LABEL[k]}</option>
                        ))}
                      </Select>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {parsed.table.slice(0, 6).map((row, r) => (
                  <tr key={r} className={r === 0 && hasHeader ? "font-semibold text-muted" : "border-t border-border"}>
                    {mapping.map((_, c) => (
                      <td key={c} className="max-w-56 truncate p-2">{row[c] ?? ""}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!mapping.includes("word") ? <Alert tone="warning">Choose the column that holds the words.</Alert> : null}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep("upload")}>Back</Button>
            <Button onClick={() => doReview()} loading={pending} disabled={!mapping.includes("word")}>Continue</Button>
          </div>
        </Card>
      ) : null}

      {step === "review" && review ? (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Ready to import {review.valid} word{review.valid === 1 ? "" : "s"}</h2>
          {review.sample.length ? (
            <p className="text-sm text-muted">
              e.g. {review.sample.map((s) => s.text).join(", ")}
            </p>
          ) : null}
          {review.duplicatesMerged ? <Alert>{review.duplicatesMerged} duplicate row{review.duplicatesMerged === 1 ? " was" : "s were"} merged.</Alert> : null}
          {review.rejected.length ? (
            <details className="rounded-xl border border-border p-3">
              <summary className="cursor-pointer font-medium">{review.rejected.length} row{review.rejected.length === 1 ? "" : "s"} can&apos;t be imported</summary>
              <ul className="mt-2 space-y-1 text-sm">
                {review.rejected.slice(0, 50).map((r) => (
                  <li key={`${r.row}-${r.value}`}>
                    Row {r.row}: “{r.value || "(blank)"}” – {r.reason}
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
          {review.alreadyElsewhere.length ? (
            <fieldset className="rounded-xl border border-border p-3">
              <legend className="px-1 font-medium">{review.alreadyElsewhere.length} word{review.alreadyElsewhere.length === 1 ? " is" : "s are"} already in another collection</legend>
              {(["skip", "move", "add"] as const).map((r) => (
                <label key={r} className="flex min-h-11 items-center gap-3">
                  <input type="radio" name="resolution" className="size-5 accent-[var(--primary)]" checked={resolution === r} onChange={() => setResolution(r)} />
                  {r === "skip" ? "Skip them" : r === "move" ? "Move them to this collection" : "Add a separate copy"}
                </label>
              ))}
            </fieldset>
          ) : null}
          {review.baseFormSuggestions.length ? (
            <fieldset className="rounded-xl border border-border p-3">
              <legend className="px-1 font-medium">Use the base form?</legend>
              <p className="mb-2 text-sm text-muted">These look like inflected forms. Tick any you&apos;d rather save as the base word.</p>
              <ul className="grid gap-1 sm:grid-cols-2">
                {review.baseFormSuggestions.slice(0, 40).map((s) => (
                  <li key={s.row}>
                    <label className="flex min-h-11 items-center gap-3 text-sm">
                      <input
                        type="checkbox"
                        className="size-5 accent-[var(--primary)]"
                        checked={useBase.has(s.row)}
                        onChange={() =>
                          setUseBase((cur) => {
                            const n = new Set(cur);
                            if (n.has(s.row)) n.delete(s.row);
                            else n.add(s.row);
                            return n;
                          })
                        }
                      />
                      {s.text} → <strong>{s.base}</strong>
                    </label>
                  </li>
                ))}
              </ul>
            </fieldset>
          ) : null}
          <div className="flex gap-2">
            <Button variant="ghost" onClick={() => setStep(parsed?.kind === "table" ? "map" : "upload")}>Back</Button>
            <Button onClick={doCommit} loading={pending} disabled={review.valid === 0} size="lg">
              Import {review.valid} words
            </Button>
          </div>
        </Card>
      ) : null}

      {step === "done" && result ? (
        <Card className="space-y-4">
          <h2 className="text-lg font-semibold">Import complete</h2>
          <p>{result.summary}</p>
          {result.wordIds.length ? <EnrichmentProgress wordIds={result.wordIds} compact={result.wordIds.length > 30} /> : null}
          <p className="text-sm text-muted">Profiles are prepared in the background – you can leave this page.</p>
          <div className="flex flex-wrap gap-2">
            <ButtonLink href={`/vocabulary/${result.listId}`}>View collection</ButtonLink>
            <Button
              variant="secondary"
              onClick={() => {
                setStep("upload");
                setParsed(null);
                setReview(null);
                setResult(null);
                setFile(null);
                setText("");
              }}
            >
              Import more
            </Button>
            <Link href="/practice" className="inline-flex min-h-11 items-center px-2 font-medium text-primary underline">Practise</Link>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
