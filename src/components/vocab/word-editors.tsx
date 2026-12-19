"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Alert, Badge } from "@/components/ui/feedback";
import { Icon } from "@/components/ui/icons";
import { useActionRunner } from "@/lib/client/use-action";
import {
  acceptSpelling,
  deleteSense,
  deleteWords,
  markReviewed,
  moveWords,
  regenerateWord,
  resetProgress,
  saveExtras,
  saveSense,
  setContextSense,
  setStatusOverride,
  toggleFavourite,
  updateWord,
} from "@/app/actions/vocabulary";
import { startSession } from "@/app/actions/practice";
import { textDirection } from "@/lib/text/normalize";

const splitList = (s: string) =>
  s
    .split(/[,;\n]/)
    .map((x) => x.trim())
    .filter(Boolean);

export interface SenseView {
  id: string;
  definition: string;
  partOfSpeech: string;
  register: string;
  usageNote: string | null;
  antonymNote: string | null;
  confidence: number;
  isContextSense: boolean;
  editedByUser: boolean;
  synonyms: string[];
  antonyms: string[];
  examples: { text: string; source: string }[];
}

export function SenseCard({ wordId, sense, index, language, canPickContext }: { wordId: string; sense: SenseView; index: number; language: string; canPickContext: boolean }) {
  const [editing, setEditing] = useState(false);
  const router = useRouter();
  const { pending, run } = useActionRunner();
  if (editing) return <SenseForm wordId={wordId} sense={sense} onClose={() => setEditing(false)} />;
  const dir = textDirection(language);
  return (
    <article className="rounded-xl border border-border bg-surface p-4" aria-labelledby={`sense-${sense.id}`}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-muted">{index + 1}.</span>
        {sense.partOfSpeech ? <Badge>{sense.partOfSpeech}</Badge> : null}
        {sense.register && sense.register !== "neutral" ? <Badge tone="info">{sense.register}</Badge> : null}
        {sense.isContextSense ? <Badge tone="success">Meaning you saw</Badge> : null}
        {sense.editedByUser ? <Badge tone="neutral">Edited by you</Badge> : null}
        {sense.confidence < 0.6 ? <Badge tone="warning">Low confidence</Badge> : null}
      </div>
      <p id={`sense-${sense.id}`} className="text-[17px] leading-relaxed">{sense.definition}</p>
      {sense.usageNote ? <p className="mt-1 text-sm text-muted">{sense.usageNote}</p> : null}
      {sense.examples.length ? (
        <ul className="mt-3 space-y-1.5">
          {sense.examples.map((e, i) => (
            <li key={i} className="border-l-4 border-primary-soft pl-3 italic" lang={language} dir={dir}>
              {e.text}
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        {sense.synonyms.length ? (
          <div>
            <dt className="font-medium text-muted">Synonyms</dt>
            <dd lang={language}>{sense.synonyms.join(", ")}</dd>
          </div>
        ) : null}
        <div>
          <dt className="font-medium text-muted">Antonyms</dt>
          <dd lang={language}>{sense.antonyms.length ? sense.antonyms.join(", ") : sense.antonymNote ?? "No direct antonym."}</dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap gap-2">
        {canPickContext && !sense.isContextSense ? (
          <Button size="sm" variant="secondary" loading={pending} onClick={() => run(() => setContextSense({ wordId, senseId: sense.id }), { success: "Saved – quizzes will use this meaning.", onOk: () => router.refresh() })}>
            This is the meaning I saw
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" onClick={() => setEditing(true)}>
          <Icon name="edit" className="size-4" /> Edit
        </Button>
        <Button
          size="sm"
          variant="ghost"
          className="text-danger"
          onClick={() => {
            if (!confirm("Remove this meaning?")) return;
            run(() => deleteSense({ wordId, senseId: sense.id }), { onOk: () => router.refresh() });
          }}
        >
          <Icon name="trash" className="size-4" /> Remove
        </Button>
      </div>
    </article>
  );
}

export function SenseForm({ wordId, sense, onClose }: { wordId: string; sense?: SenseView; onClose: () => void }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [definition, setDefinition] = useState(sense?.definition ?? "");
  const [pos, setPos] = useState(sense?.partOfSpeech ?? "");
  const [syn, setSyn] = useState(sense?.synonyms.join(", ") ?? "");
  const [ant, setAnt] = useState(sense?.antonyms.join(", ") ?? "");
  const [examples, setExamples] = useState(sense?.examples.map((e) => e.text).join("\n") ?? "");
  const key = sense?.id ?? "new";
  return (
    <form
      className="space-y-3 rounded-xl border border-primary bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            saveSense({
              wordId,
              senseId: sense?.id ?? null,
              definition,
              partOfSpeech: pos,
              synonyms: splitList(syn),
              antonyms: splitList(ant),
              examples: examples.split("\n").map((x) => x.trim()).filter(Boolean),
            }),
          {
            success: "Meaning saved. Regenerating will keep your edits.",
            onOk: () => {
              onClose();
              router.refresh();
            },
          },
        );
      }}
    >
      <Field label="Definition" htmlFor={`def-${key}`}>
        <Textarea id={`def-${key}`} value={definition} onChange={(e) => setDefinition(e.target.value)} maxLength={1000} required className="min-h-20" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Part of speech" htmlFor={`pos-${key}`}>
          <Input id={`pos-${key}`} value={pos} onChange={(e) => setPos(e.target.value)} maxLength={40} placeholder="noun, verb…" />
        </Field>
        <Field label="Synonyms" htmlFor={`syn-${key}`} hint="Comma separated">
          <Input id={`syn-${key}`} value={syn} onChange={(e) => setSyn(e.target.value)} />
        </Field>
        <Field label="Antonyms" htmlFor={`ant-${key}`} hint="Comma separated">
          <Input id={`ant-${key}`} value={ant} onChange={(e) => setAnt(e.target.value)} />
        </Field>
      </div>
      <Field label="Example sentences" htmlFor={`ex-${key}`} hint="One per line.">
        <Textarea id={`ex-${key}`} value={examples} onChange={(e) => setExamples(e.target.value)} className="min-h-20" />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>Save meaning</Button>
        <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}

export function AddSenseButton({ wordId }: { wordId: string }) {
  const [open, setOpen] = useState(false);
  if (open) return <SenseForm wordId={wordId} onClose={() => setOpen(false)} />;
  return (
    <Button variant="secondary" onClick={() => setOpen(true)}>
      <Icon name="plus" /> Add a meaning
    </Button>
  );
}

export function WordToolbar({
  wordId,
  favourite,
  status,
  override,
  lists,
  listId,
  aiConfigured,
}: {
  wordId: string;
  favourite: boolean;
  status: string;
  override: string | null;
  lists: { id: string; name: string }[];
  listId: string;
  aiConfigured: boolean;
}) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [fav, setFav] = useState(favourite);
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        variant="primary"
        disabled={pending}
        onClick={() => run(() => startSession({ mode: "normal", smartKind: "word", wordIds: [wordId], count: 4, difficulty: "medium" }), { onOk: (r) => router.push(`/practice/${r.sessionId}`) })}
      >
        <Icon name="play" /> Practise this word
      </Button>
      <Button variant="secondary" aria-pressed={fav} onClick={() => run(() => toggleFavourite({ wordId }), { onOk: (r) => setFav(r.favourite) })}>
        <Icon name="star" className={fav ? "size-5 fill-current text-warning" : "size-5"} /> {fav ? "Favourite" : "Add to favourites"}
      </Button>
      {aiConfigured ? (
        <details className="relative">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl border border-border bg-surface px-4 font-semibold hover:bg-surface-2">
            <Icon name="refresh" /> Regenerate
          </summary>
          <div className="absolute z-20 mt-2 w-72 space-y-2 rounded-xl border border-border bg-surface p-3 shadow-card">
            <p className="text-sm text-muted">Build a fresh profile. Meanings and fields you edited are kept.</p>
            <Button size="sm" className="w-full" loading={pending} onClick={() => run(() => regenerateWord({ wordId }), { success: "Profile regenerated.", onOk: () => router.refresh() })}>
              Regenerate
            </Button>
            <Button size="sm" variant="secondary" className="w-full" disabled={pending} onClick={() => run(() => regenerateWord({ wordId, strong: true }), { success: "Profile regenerated with the stronger model.", onOk: () => router.refresh() })}>
              Use the stronger model
            </Button>
          </div>
        </details>
      ) : null}
      <details className="relative">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-xl px-4 font-semibold hover:bg-surface-2">More…</summary>
        <div className="absolute right-0 z-20 mt-2 w-72 space-y-3 rounded-xl border border-border bg-surface p-3 shadow-card sm:left-0 sm:right-auto">
          <Field label="Learning status" htmlFor="status-override" hint={override ? "Set by you" : `Automatic: ${status}`}>
            <Select
              id="status-override"
              value={override ?? ""}
              onChange={(e) => run(() => setStatusOverride({ wordId, status: (e.target.value || null) as never }), { success: "Status updated.", onOk: () => router.refresh() })}
            >
              <option value="">Automatic</option>
              <option value="new">New</option>
              <option value="learning">Learning</option>
              <option value="review">Review</option>
              <option value="mastered">Mastered</option>
            </Select>
          </Field>
          {lists.length > 1 ? (
            <Field label="Move to collection" htmlFor="move-word">
              <Select id="move-word" value={listId} onChange={(e) => run(() => moveWords({ wordIds: [wordId], listId: e.target.value }), { onOk: (r) => (r.moved ? router.refresh() : alert("That collection already has this word.")) })}>
                {lists.map((l) => (
                  <option key={l.id} value={l.id}>{l.name}</option>
                ))}
              </Select>
            </Field>
          ) : null}
          <Button
            size="sm"
            variant="secondary"
            className="w-full"
            onClick={() => {
              if (confirm("Reset this word's learning progress?")) run(() => resetProgress({ wordId }), { success: "Progress reset.", onOk: () => router.refresh() });
            }}
          >
            Reset progress
          </Button>
          <Button
            size="sm"
            variant="danger"
            className="w-full"
            onClick={() => {
              if (confirm("Delete this word and its progress?")) run(() => deleteWords({ wordIds: [wordId] }), { success: "Word deleted.", onOk: () => router.push(`/vocabulary/${listId}`) });
            }}
          >
            Delete word
          </Button>
        </div>
      </details>
    </div>
  );
}

export function EnrichmentNotice({ wordId, status, note, suggestion }: { wordId: string; status: string; note: string | null; suggestion: string | null }) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  if (status === "ready" && !note) return null;
  if (status === "queued" || status === "processing") {
    const msg =
      note === "ai_not_configured"
        ? "AI isn't configured on this server yet, so this profile will be built later. Add your own meaning to practise it now."
        : note === "quota_reached"
          ? "You've reached today's limit for new profiles – this one will be prepared tomorrow."
          : "We're preparing this word's profile. Refresh in a moment.";
    return <Alert tone={note ? "warning" : "info"}>{msg}</Alert>;
  }
  return (
    <Alert
      tone={status === "failed" ? "danger" : "warning"}
      title={status === "failed" ? "We couldn't prepare this word" : "Please check this word"}
      action={
        <div className="flex flex-wrap gap-2">
          {suggestion ? (
            <Button size="sm" loading={pending} onClick={() => run(() => acceptSpelling({ wordId }), { success: `Changed to “${suggestion}”.`, onOk: () => router.refresh() })}>
              Use “{suggestion}”
            </Button>
          ) : null}
          {status === "needs_review" ? (
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => run(() => markReviewed({ wordId }), { success: "Marked as checked.", onOk: () => router.refresh() })}>
              Looks right
            </Button>
          ) : null}
        </div>
      }
    >
      {note ?? (status === "failed" ? "Try regenerating, or add your own meaning." : null)}
    </Alert>
  );
}

export function WordDetailsEditor({
  wordId,
  text,
  meaning,
  context,
  source,
  notes,
  tags,
}: {
  wordId: string;
  text: string;
  meaning: string | null;
  context: string | null;
  source: string | null;
  notes: string | null;
  tags: string[];
}) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ text, meaning: meaning ?? "", context: context ?? "", source: source ?? "", notes: notes ?? "", tags: tags.join(", ") });
  if (!open) {
    return (
      <div className="space-y-2 text-sm">
        <dl className="grid gap-3 sm:grid-cols-2">
          <div>
            <dt className="font-medium text-muted">Your meaning</dt>
            <dd>{meaning || "—"}</dd>
          </div>
          <div>
            <dt className="font-medium text-muted">Source</dt>
            <dd className="break-words">{source || "—"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-medium text-muted">Where you saw it</dt>
            <dd className="italic">{context || "—"}</dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="font-medium text-muted">Notes</dt>
            <dd className="whitespace-pre-wrap">{notes || "—"}</dd>
          </div>
          {tags.length ? (
            <div className="sm:col-span-2">
              <dt className="font-medium text-muted">Tags</dt>
              <dd className="flex flex-wrap gap-1">{tags.map((t) => <Badge key={t}>{t}</Badge>)}</dd>
            </div>
          ) : null}
        </dl>
        <Button size="sm" variant="secondary" onClick={() => setOpen(true)}>
          <Icon name="edit" className="size-4" /> Edit details
        </Button>
      </div>
    );
  }
  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(
          () =>
            updateWord({
              id: wordId,
              text: v.text,
              meaning: v.meaning || null,
              context: v.context || null,
              source: v.source || null,
              notes: v.notes || null,
              tags: splitList(v.tags).slice(0, 10),
            }),
          {
            success: "Saved.",
            onOk: (r) => {
              setOpen(false);
              router.refresh();
              if (r.reenriching) setTimeout(() => router.refresh(), 4000);
            },
          },
        );
      }}
    >
      <Field label="Word" htmlFor="w-text" hint="Changing the spelling rebuilds the profile.">
        <Input id="w-text" value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} maxLength={100} required />
      </Field>
      <Field label="Your meaning" htmlFor="w-meaning">
        <Input id="w-meaning" value={v.meaning} onChange={(e) => setV({ ...v, meaning: e.target.value })} maxLength={1000} />
      </Field>
      <Field label="Where you saw it" htmlFor="w-context" hint="Changing this re-checks which meaning you saw.">
        <Textarea id="w-context" value={v.context} onChange={(e) => setV({ ...v, context: e.target.value })} maxLength={1000} className="min-h-16" />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Source" htmlFor="w-source">
          <Input id="w-source" value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })} maxLength={200} />
        </Field>
        <Field label="Tags" htmlFor="w-tags" hint="Comma separated">
          <Input id="w-tags" value={v.tags} onChange={(e) => setV({ ...v, tags: e.target.value })} />
        </Field>
      </div>
      <Field label="Notes" htmlFor="w-notes">
        <Textarea id="w-notes" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} maxLength={2000} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>Save</Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}

export function ExtrasEditor({
  wordId,
  memoryTip,
  collocations,
  wordFamily,
}: {
  wordId: string;
  memoryTip: string | null;
  collocations: string[];
  wordFamily: string[];
}) {
  const router = useRouter();
  const { pending, run } = useActionRunner();
  const [open, setOpen] = useState(false);
  const [tip, setTip] = useState(memoryTip ?? "");
  const [col, setCol] = useState(collocations.join(", "));
  const [fam, setFam] = useState(wordFamily.join(", "));
  if (!open)
    return (
      <Button size="sm" variant="ghost" onClick={() => setOpen(true)}>
        <Icon name="edit" className="size-4" /> Edit extras
      </Button>
    );
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => saveExtras({ wordId, memory_tip: tip || null, collocations: splitList(col).slice(0, 10), word_family: splitList(fam).slice(0, 10) }), {
          success: "Saved.",
          onOk: () => {
            setOpen(false);
            router.refresh();
          },
        });
      }}
    >
      <Field label="Memory tip" htmlFor="x-tip">
        <Textarea id="x-tip" value={tip} onChange={(e) => setTip(e.target.value)} maxLength={500} className="min-h-16" />
      </Field>
      <Field label="Collocations" htmlFor="x-col" hint="Comma separated, e.g. “make a decision”">
        <Input id="x-col" value={col} onChange={(e) => setCol(e.target.value)} />
      </Field>
      <Field label="Word family" htmlFor="x-fam" hint="Comma separated">
        <Input id="x-fam" value={fam} onChange={(e) => setFam(e.target.value)} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" loading={pending}>Save</Button>
        <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
    </form>
  );
}
