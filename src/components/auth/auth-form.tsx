"use client";

import Link from "next/link";
import { useActionState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Alert } from "@/components/ui/feedback";
import { requestPasswordReset, signIn, signUp, updatePassword, type AuthState } from "@/app/actions/auth";

const ACTIONS = { login: signIn, signup: signUp, reset: requestPasswordReset, update: updatePassword };

export function AuthForm({ mode, next }: { mode: keyof typeof ACTIONS; next?: string }) {
  const [state, action, pending] = useActionState<AuthState, FormData>(ACTIONS[mode], undefined);
  const titles = { login: "Welcome back", signup: "Create your account", reset: "Reset your password", update: "Choose a new password" };
  const submit = { login: "Log in", signup: "Create account", reset: "Send reset link", update: "Save password" };
  const errId = state?.error ? "form-error" : undefined;
  return (
    <Card className="p-6">
      <h1 className="mb-5 text-2xl font-bold">{titles[mode]}</h1>
      <form action={action} className="space-y-4" noValidate aria-describedby={errId}>
        {next ? <input type="hidden" name="next" value={next} /> : null}
        {mode !== "update" ? (
          <Field label="Email" htmlFor="email">
            <Input id="email" name="email" type="email" autoComplete="email" required defaultValue={state?.email} aria-invalid={!!state?.error || undefined} />
          </Field>
        ) : null}
        {mode !== "reset" ? (
          <Field label={mode === "update" ? "New password" : "Password"} htmlFor="password" hint={mode !== "login" ? "At least 8 characters." : undefined}>
            <Input id="password" name="password" type="password" autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={8} />
          </Field>
        ) : null}
        {mode === "update" ? (
          <Field label="Confirm password" htmlFor="confirm">
            <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required minLength={8} />
          </Field>
        ) : null}
        {mode === "signup" ? (
          <label className="flex items-start gap-3 text-sm">
            <input type="checkbox" name="terms" className="mt-1 size-5 accent-[var(--primary)]" required />
            <span>
              I agree to the <Link href="/privacy" className="font-medium text-primary underline">privacy notice</Link>. Words I add are sent to an AI provider to build word profiles – never my name or email.
            </span>
          </label>
        ) : null}
        {state?.error ? (
          <Alert tone="danger" className="!block">
            <span id="form-error">{state.error}</span>
          </Alert>
        ) : null}
        {state?.message ? <Alert tone="success">{state.message}</Alert> : null}
        <Button type="submit" className="w-full" size="lg" loading={pending}>
          {submit[mode]}
        </Button>
      </form>
      <div className="mt-5 space-y-2 text-center text-sm text-muted">
        {mode === "login" ? (
          <>
            <p>
              <Link href="/reset-password" className="font-medium text-primary underline">Forgot your password?</Link>
            </p>
            <p>
              New here? <Link href="/signup" className="font-medium text-primary underline">Create an account</Link>
            </p>
          </>
        ) : null}
        {mode === "signup" || mode === "reset" ? (
          <p>
            Already have an account? <Link href="/login" className="font-medium text-primary underline">Log in</Link>
          </p>
        ) : null}
      </div>
    </Card>
  );
}
