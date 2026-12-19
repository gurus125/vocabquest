"use client";

import { useEffect } from "react";
import { Button, ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <EmptyState
      icon="⚠️"
      title="Something went wrong"
      action={
        <>
          <Button onClick={() => reset()}>Try again</Button>
          <ButtonLink href="/home" variant="secondary">Go home</ButtonLink>
        </>
      }
    >
      We couldn&apos;t load this page. Your progress is safe. {error.digest ? <span className="block text-xs">Reference: {error.digest}</span> : null}
    </EmptyState>
  );
}
