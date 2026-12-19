import { supabaseConfigured } from "@/lib/env";
import { aiStatus } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json({ ok: true, supabase: supabaseConfigured(), ai: aiStatus().configured });
}
