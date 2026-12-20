import { supabaseConfigured, serverEnv } from "@/lib/env";
import { aiStatus } from "@/lib/ai/provider";
import { adminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/**
 * Health check. `database` proves the server's own key works (a wrong
 * SUPABASE_SERVICE_ROLE_KEY otherwise only shows up as failing pages);
 * it says what is wrong, never what the key is.
 */
export async function GET() {
  const supabase = supabaseConfigured();
  let dbMs: number | null = null;
  let database: "ok" | "key_missing" | "key_rejected" | "tables_missing" | "unreachable" | "error" = "ok";
  if (!supabase) database = "unreachable";
  else if (!serverEnv.serviceRoleKey) database = "key_missing";
  else {
    try {
      const started = performance.now();
      const { error } = await adminClient().from("scoring_config").select("key").limit(1);
      dbMs = Math.round(performance.now() - started);
      if (error) {
        const text = `${error.code ?? ""} ${error.message ?? ""}`;
        database = /invalid api key|PGRST30[0-3]|JWT|no suitable key/i.test(text)
          ? "key_rejected"
          : /PGRST205|42P01|schema cache|does not exist/i.test(text)
            ? "tables_missing"
            : /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(text)
              ? "unreachable"
              : "error";
      }
    } catch {
      database = "unreachable";
    }
  }
  const ok = supabase && database === "ok";
  return Response.json(
    { ok, supabase, database, ai: aiStatus().configured },
    { status: ok ? 200 : 503, headers: dbMs === null ? {} : { "Server-Timing": `db;dur=${dbMs}` } },
  );
}
