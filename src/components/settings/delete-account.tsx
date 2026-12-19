"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { deleteAccount } from "@/app/actions/profile";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState(deleteAccount, undefined);
  if (!open) {
    return (
      <Button variant="danger" size="sm" onClick={() => setOpen(true)}>
        Delete my account…
      </Button>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <Alert tone="danger" title="This can't be undone">
        Your account, words, progress, XP, streaks and battle history will be permanently deleted. Download an export first if you want to keep your words.
      </Alert>
      {state?.error ? <Alert tone="danger">{state.error}</Alert> : null}
      <Field label={<>Type <strong>DELETE</strong> to confirm</>} htmlFor="confirm-delete">
        <Input id="confirm-delete" name="confirm" autoComplete="off" required />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" variant="danger" loading={pending}>
          Permanently delete
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
