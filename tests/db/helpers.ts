import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";

export const url = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
export const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
export const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";

/** DB tests run only against a local Supabase stack (`npx supabase start`). */
export async function dbAvailable(): Promise<boolean> {
  if (!url || !serviceKey || !/127\.0\.0\.1|localhost/.test(url)) return false;
  try {
    const res = await fetch(`${url}/auth/v1/health`, { headers: { apikey: anonKey }, signal: AbortSignal.timeout(3000) });
    return res.ok;
  } catch {
    return false;
  }
}

export function service() {
  return createClient<Database>(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
}

export interface TestUser {
  id: string;
  email: string;
  password: string;
  client: ReturnType<typeof createClient<Database>>;
}

export async function createTestUser(label: string, profile: Database["public"]["Tables"]["profiles"]["Update"] = {}): Promise<TestUser> {
  const admin = service();
  const email = `vq-test-${label}-${crypto.randomUUID().slice(0, 8)}@example.com`;
  const password = `pw-${crypto.randomUUID()}`;
  const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  await admin.from("profiles").update({ onboarding_done: true, ...profile }).eq("id", data.user.id);
  const client = createClient<Database>(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error: signInErr } = await client.auth.signInWithPassword({ email, password });
  if (signInErr) throw signInErr;
  return { id: data.user.id, email, password, client };
}

export async function deleteTestUser(u: TestUser | undefined) {
  if (u) await service().auth.admin.deleteUser(u.id);
}
