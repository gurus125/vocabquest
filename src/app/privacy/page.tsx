import type { Metadata } from "next";
import Link from "next/link";
import { Logo } from "@/components/shell/logo";
import { aiProviderCompany } from "@/lib/ai/provider";

export const metadata: Metadata = { title: "Privacy notice" };

export default function PrivacyPage() {
  const aiCompany = aiProviderCompany() ?? "Anthropic or OpenAI, depending on how this app is set up";
  return (
    <div className="mx-auto max-w-2xl px-4 py-8">
      <Link href="/" aria-label="VocabQuest home"><Logo /></Link>
      <main id="main" className="mt-8 space-y-5 leading-relaxed [&_h2]:mt-6 [&_h2]:text-lg [&_h2]:font-semibold [&_li]:ml-5 [&_li]:list-disc">
        <h1 className="text-3xl font-bold tracking-tight">Privacy notice</h1>
        <p className="text-muted">Plain-language summary of what VocabQuest stores and why.</p>

        <h2>What we store</h2>
        <ul>
          <li>Your account: email address and a password managed by our authentication provider (Supabase).</li>
          <li>Your profile: display name, goal, timezone, reminder and display settings.</li>
          <li>Your vocabulary: words, collections, context sentences, notes, meanings and anything you edit.</li>
          <li>Your learning: answers, review schedule, XP, streaks, achievements and battle results.</li>
          <li>Product events (for example “quiz completed”) used to improve the app. These contain no names, emails or word text.</li>
        </ul>

        <h2>What we send to the AI provider</h2>
        <p>
          To build word profiles we send the word, its language, and the context sentence you supplied to our AI provider ({aiCompany}). We never send your name, email or account
          identifiers. Word profiles for common words are cached and shared between users so the same word isn&apos;t generated twice; your own edits and notes stay private.
          AI battle opponents are simulated on our server – no AI call is made during a battle.
        </p>

        <h2>Notifications and email</h2>
        <p>Reminders are off until you turn them on. We send at most one reminder a day, never during your quiet hours. Weekly report emails are opt-in.</p>

        <h2>Offline review</h2>
        <p>If you download an offline review pack, those questions are stored in your browser until you sync or log out. Correct answers are never included in the pack.</p>

        <h2>Your controls</h2>
        <ul>
          <li>Export your words and progress as CSV or JSON from Settings.</li>
          <li>Delete your account from Settings. This permanently removes your profile, words, progress and history.</li>
          <li>Edit or delete any word or meaning at any time.</li>
        </ul>

        <h2>Security</h2>
        <p>Every table is protected by row-level security so you can only read your own data. Quiz answers are checked on the server and answer keys are never sent to your browser before you answer.</p>

        <p className="pt-4 text-sm text-muted">
          <Link href="/" className="text-primary underline-offset-4 hover:underline">Back to VocabQuest</Link>
        </p>
      </main>
    </div>
  );
}
