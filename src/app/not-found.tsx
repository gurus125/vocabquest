import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";

export default function NotFound() {
  return (
    <main id="main" className="mx-auto max-w-lg px-4 py-20">
      <EmptyState icon="🔎" title="Page not found" action={<ButtonLink href="/home">Go home</ButtonLink>}>
        The page you&apos;re looking for doesn&apos;t exist or was removed.
      </EmptyState>
    </main>
  );
}
