"use client";

import { useCallback, useTransition } from "react";
import { useToast } from "@/components/toast";
import type { ActionResult } from "@/lib/errors";

/** Run a server action with pending state and toast feedback. */
export function useActionRunner() {
  const toast = useToast();
  const [pending, start] = useTransition();
  const run = useCallback(
    <T,>(fn: () => Promise<ActionResult<T>>, opts: { success?: string; onOk?: (data: T) => void; onError?: (error: string, code?: string) => void } = {}) => {
      start(async () => {
        try {
          const r = await fn();
          if (r.ok) {
            if (opts.success) toast(opts.success, "success");
            opts.onOk?.(r.data);
          } else {
            if (opts.onError) opts.onError(r.error, r.code);
            else toast(r.error, "danger");
          }
        } catch {
          toast(navigator.onLine ? "Something went wrong. Please try again." : "You're offline – try again when you're connected.", "danger");
        }
      });
    },
    [toast],
  );
  return { pending, run };
}

export function newIdempotencyKey() {
  return typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}
