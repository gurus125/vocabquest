/** Error reporting: console always; Sentry when configured (see instrumentation.ts). */
export async function reportError(err: unknown, tags: Record<string, string> = {}) {
  console.error("[vocabquest]", tags, err);
  if (process.env.SENTRY_DSN || process.env.NEXT_PUBLIC_SENTRY_DSN) {
    try {
      const Sentry = await import("@sentry/nextjs");
      Sentry.captureException(err, { tags });
    } catch {
      // Sentry not installed or failed – console logging above is enough.
    }
  }
}

/** Errors that are safe to show to users verbatim. */
export class UserError extends Error {
  constructor(message: string, readonly code = "user_error") {
    super(message);
    this.name = "UserError";
  }
}

export type ActionResult<T = undefined> = { ok: true; data: T } | { ok: false; error: string; code?: string };

export function ok<T>(data: T): ActionResult<T> {
  return { ok: true, data };
}
export function fail(error: string, code?: string): ActionResult<never> {
  return { ok: false, error, code };
}

/** Wrap an action body: UserErrors become friendly failures, others are reported. */
export async function runAction<T>(name: string, fn: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return ok(await fn());
  } catch (err) {
    if (err instanceof UserError) return fail(err.message, err.code);
    // Let Next.js control-flow errors (redirect / notFound) propagate.
    if (err && typeof err === "object" && "digest" in err && typeof (err as { digest: unknown }).digest === "string") {
      const d = (err as { digest: string }).digest;
      if (d.startsWith("NEXT_REDIRECT") || d.startsWith("NEXT_HTTP_ERROR_FALLBACK") || d === "NEXT_NOT_FOUND") throw err;
    }
    await reportError(err, { action: name });
    return fail("Something went wrong. Please try again.", "internal");
  }
}
