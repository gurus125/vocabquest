import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env, serverEnv } from "@/lib/env";
import type { Database } from "./database.types";

let admin: ReturnType<typeof createClient<Database>> | null = null;

/**
 * Service-role client for trusted server code only (grading, XP, battles,
 * enrichment). Bypasses RLS – every query MUST filter by owner_id explicitly.
 */
export function adminClient() {
  if (!serverEnv.serviceRoleKey) throw new Error("SUPABASE_SERVICE_ROLE_KEY is not set.");
  if (!admin) {
    admin = createClient<Database>(env.supabaseUrl, serverEnv.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return admin;
}
