import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { deriveStatus, type ProgressRow } from "@/lib/srs/scheduler";

/** Evaluate achievement criteria (section 9.2) and unlock any newly met ones. */
export async function evaluateAchievements(ownerId: string): Promise<{ id: string; name: string; icon: string }[]> {
  const db = adminClient();
  const [{ data: defs }, { data: unlocked }] = await Promise.all([
    db.from("achievements").select("*").order("sort"),
    db.from("user_achievements").select("achievement_id").eq("owner_id", ownerId),
  ]);
  const have = new Set((unlocked ?? []).map((u) => u.achievement_id));
  const pending = (defs ?? []).filter((d) => !have.has(d.id));
  if (pending.length === 0) return [];

  const needs = new Set(pending.map((d) => (d.criteria as { type: string }).type));
  const stats: Record<string, number> = {};
  if (needs.has("sessions_completed")) {
    const { count } = await db.from("quiz_sessions").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("status", "completed");
    stats.sessions_completed = count ?? 0;
  }
  if (needs.has("words_added")) {
    const { count } = await db.from("words").select("id", { count: "exact", head: true }).eq("owner_id", ownerId);
    stats.words_added = count ?? 0;
  }
  if (needs.has("streak")) {
    const { data } = await db.from("streaks").select("current, longest").eq("owner_id", ownerId).maybeSingle();
    stats.streak = Math.max(data?.current ?? 0, data?.longest ?? 0);
  }
  if (needs.has("correct_answers")) {
    const { count } = await db.from("user_answers").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("is_correct", true);
    stats.correct_answers = count ?? 0;
  }
  if (needs.has("perfect_quiz")) {
    const { count } = await db.from("xp_transactions").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("reason", "perfect_quiz");
    stats.perfect_quiz = count ?? 0;
  }
  if (needs.has("review_cleared")) {
    const { count } = await db.from("xp_transactions").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("reason", "review_cleared");
    stats.review_cleared = count ?? 0;
  }
  if (needs.has("mastered_words")) {
    const { data } = await db.from("word_progress").select("*, words!inner(status_override)").eq("owner_id", ownerId).gte("scheduled_days", 21);
    stats.mastered_words = (data ?? []).filter((r) => {
      const w = Array.isArray(r.words) ? r.words[0] : r.words;
      return deriveStatus(r as unknown as ProgressRow, (w?.status_override as never) ?? null) === "mastered";
    }).length;
  }
  if (needs.has("battles_completed")) {
    const { count } = await db.from("ai_battles").select("id", { count: "exact", head: true }).eq("owner_id", ownerId).eq("status", "completed");
    stats.battles_completed = count ?? 0;
  }
  const winsByLevel: Record<string, number> = {};
  if (needs.has("battle_win")) {
    const { data } = await db.from("ai_battles").select("level").eq("owner_id", ownerId).eq("outcome", "win");
    for (const r of data ?? []) winsByLevel[r.level] = (winsByLevel[r.level] ?? 0) + 1;
  }

  const newly: { id: string; name: string; icon: string }[] = [];
  for (const d of pending) {
    const c = d.criteria as { type: string; value?: number; level?: string };
    const met = c.type === "battle_win" ? (winsByLevel[c.level ?? ""] ?? 0) >= 1 : (stats[c.type] ?? 0) >= (c.value ?? 1);
    if (!met) continue;
    const { error } = await db.from("user_achievements").insert({ owner_id: ownerId, achievement_id: d.id });
    if (!error) newly.push({ id: d.id, name: d.name, icon: d.icon });
  }
  return newly;
}
