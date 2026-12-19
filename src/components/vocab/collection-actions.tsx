"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input, Textarea } from "@/components/ui/form";
import { useActionRunner } from "@/lib/client/use-action";
import { createList, deleteList, updateList } from "@/app/actions/vocabulary";

export function NewCollectionButton() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const router = useRouter();
  const { pending, run } = useActionRunner();
  if (!open)
    return (
      <Button variant="secondary" onClick={() => setOpen(true)}>
        New collection
      </Button>
    );
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => createList({ name }), {
          success: "Collection created.",
          onOk: (r) => {
            setOpen(false);
            setName("");
            router.push(`/vocabulary/${r.id}`);
          },
        });
      }}
    >
      <Field label="Collection name" htmlFor="new-list" className="min-w-56">
        <Input id="new-list" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
      </Field>
      <Button type="submit" loading={pending}>Create</Button>
      <Button type="button" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
    </form>
  );
}

export function CollectionSettings({ id, name, description }: { id: string; name: string; description: string }) {
  const [editing, setEditing] = useState(false);
  const [n, setN] = useState(name);
  const [d, setD] = useState(description);
  const router = useRouter();
  const { pending, run } = useActionRunner();
  if (!editing)
    return (
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" onClick={() => setEditing(true)}>Rename</Button>
        <Button
          variant="ghost"
          size="sm"
          className="text-danger"
          onClick={() => {
            if (!confirm(`Delete “${name}” and all its words? This can't be undone.`)) return;
            run(() => deleteList({ id }), { success: "Collection deleted.", onOk: () => router.push("/vocabulary") });
          }}
        >
          Delete collection
        </Button>
      </div>
    );
  return (
    <form
      className="w-full space-y-3 rounded-xl border border-border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        run(() => updateList({ id, name: n, description: d }), {
          success: "Saved.",
          onOk: () => {
            setEditing(false);
            router.refresh();
          },
        });
      }}
    >
      <Field label="Name" htmlFor="list-name">
        <Input id="list-name" value={n} onChange={(e) => setN(e.target.value)} maxLength={80} required />
      </Field>
      <Field label="Description" htmlFor="list-desc">
        <Textarea id="list-desc" value={d} onChange={(e) => setD(e.target.value)} maxLength={500} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" loading={pending}>Save</Button>
        <Button type="button" variant="ghost" onClick={() => setEditing(false)}>Cancel</Button>
      </div>
    </form>
  );
}
