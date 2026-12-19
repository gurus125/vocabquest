import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { supabaseConfigured } from "@/lib/env";
import { Logo } from "@/components/shell/logo";
import { ButtonLink } from "@/components/ui/button";
import { Alert } from "@/components/ui/feedback";
import { Icon, type IconName } from "@/components/ui/icons";

const FEATURES: { icon: IconName; title: string; body: string }[] = [
  { icon: "plus", title: "Save words in seconds", body: "Type a word, paste a list or import a spreadsheet. Add the sentence you found it in and we pick the right meaning." },
  { icon: "sparkles", title: "Clear, checked word profiles", body: "Meanings, examples, synonyms and opposites – generated once, checked by code, and always editable by you." },
  { icon: "refresh", title: "Review at the right moment", body: "A proven memory model schedules each word just before you'd forget it. Mastered words stop eating your time." },
  { icon: "swords", title: "Friendly AI battles", body: "Race an AI opponent on your own words. Fair rules, honest mistakes, no ads and no pay-to-win." },
];

export default async function Landing({ searchParams }: { searchParams: Promise<{ deleted?: string }> }) {
  const configured = supabaseConfigured();
  if (configured && (await getSessionUser())) redirect("/home");
  const { deleted } = await searchParams;
  return (
    <div className="min-h-dvh">
      <header className="mx-auto flex max-w-5xl items-center justify-between px-4 py-4">
        <Logo />
        <nav aria-label="Account" className="flex gap-2">
          <ButtonLink href="/login" variant="ghost" size="sm">Log in</ButtonLink>
          <ButtonLink href="/signup" size="sm">Sign up free</ButtonLink>
        </nav>
      </header>
      <main id="main" className="mx-auto max-w-5xl px-4 pb-16">
        {deleted ? <Alert tone="success" className="mb-6">Your account and all its data have been deleted.</Alert> : null}
        {!configured ? (
          <Alert tone="warning" className="mb-6" title="Setup needed">
            Supabase isn&apos;t configured on this server, so sign-up is unavailable. See the README for setup.
          </Alert>
        ) : null}
        <section className="py-10 text-center sm:py-16">
          <p className="mb-3 inline-flex rounded-full bg-primary-soft px-3 py-1 text-sm font-medium text-primary">For students, readers and English learners</p>
          <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight sm:text-5xl">Turn the words you collect into words you can use.</h1>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-muted">
            VocabQuest builds quizzes from your own word list, reviews each word right before you&apos;d forget it, and keeps you coming back with streaks and friendly AI battles.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/signup" size="lg">Start learning – it&apos;s free</ButtonLink>
            <ButtonLink href="/login" size="lg" variant="secondary">I have an account</ButtonLink>
          </div>
          <p className="mt-3 text-sm text-muted">Your first quiz takes under three minutes.</p>
        </section>
        <section aria-labelledby="features" className="grid gap-4 sm:grid-cols-2">
          <h2 id="features" className="sr-only">Features</h2>
          {FEATURES.map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-surface p-5">
              <span className="mb-3 grid size-11 place-items-center rounded-xl bg-primary-soft text-primary">
                <Icon name={f.icon} />
              </span>
              <h3 className="font-semibold">{f.title}</h3>
              <p className="mt-1 text-muted">{f.body}</p>
            </div>
          ))}
        </section>
        <section className="mt-12 rounded-2xl bg-surface-2 p-6 text-center">
          <h2 className="text-xl font-semibold">Your words, your data</h2>
          <p className="mx-auto mt-2 max-w-2xl text-muted">
            Only the words and example sentences you add are sent to our AI provider – never your name or email. Export or delete everything at any time.
          </p>
          <Link href="/privacy" className="mt-3 inline-block font-medium text-primary underline-offset-4 hover:underline">Read the privacy notice</Link>
        </section>
      </main>
      <footer className="border-t border-border py-6 text-center text-sm text-muted">
        <Link href="/privacy" className="hover:underline">Privacy</Link> · © {new Date().getFullYear()} VocabQuest
      </footer>
    </div>
  );
}
