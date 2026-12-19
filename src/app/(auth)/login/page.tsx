import type { Metadata } from "next";
import { AuthForm } from "@/components/auth/auth-form";
import { Alert } from "@/components/ui/feedback";
import { supabaseConfigured } from "@/lib/env";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  return (
    <>
      {!supabaseConfigured() ? <Alert tone="warning" className="mb-4" title="Setup required">Supabase environment variables are missing. See the README.</Alert> : null}
      {sp.error ? <Alert tone="danger" className="mb-4">That link is invalid or has expired. Please try again.</Alert> : null}
      <AuthForm mode="login" next={sp.next} />
    </>
  );
}
