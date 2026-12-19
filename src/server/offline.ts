import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { UserError } from "@/lib/errors";
import { completeSession, createSession, submitAnswer, availableTypes } from "@/server/practice";
import { getConfig } from "@/lib/config";
import type { Profile } from "@/lib/db-types";
import type { Option, QuestionPrompt, QuestionType, SubmittedAnswer } from "@/lib/practice/types";
import type { PublicQuestion } from "@/lib/practice/session-types";

const PACK_DAYS = 7;
const PACK_SIZE = 20;

/**
 * Offline review pack (section 11): a review session whose questions are all
 * served up front. Answer keys stay on the server; answers are graded when
 * they sync, with feedback at the end and no speed bonus.
 */
export async function createOfflinePack(profile: Profile): Promise<{ sessionId: string; questions: PublicQuestion[] }> {
  const cfg = await getConfig();
  const db = adminClient();
  // One open pack at a time: abandon older unsynced packs with no answers.
  const { data: old } = await db.from("quiz_sessions").select("id").eq("owner_id", profile.id).eq("status", "active").eq("mode", "review").eq("feedback_mode", "end");
  for (const s of old ?? []) {
    const { count } = await db.from("user_answers").select("id", { count: "exact", head: true }).eq("session_id", s.id);
    if (!count) await db.from("quiz_sessions").update({ status: "abandoned" }).eq("id", s.id).eq("status", "active");
  }
  const types = availableTypes(cfg, "review").filter((t) => t !== "listen_spell");
  const { sessionId } = await createSession(profile, {
    mode: "review",
    smartKind: "mixed",
    count: PACK_SIZE,
    difficulty: "medium",
    timed: false,
    feedbackMode: "end",
    types,
  });
  const now = new Date();
  await db.from("quiz_sessions").update({ expires_at: new Date(now.getTime() + PACK_DAYS * 86_400_000).toISOString() }).eq("id", sessionId);
  await db.from("quiz_questions").update({ served_at: now.toISOString() }).eq("session_id", sessionId).is("served_at", null);
  const { data: rows } = await db
    .from("quiz_questions")
    .select("id, position, type, prompt, options, served_at, reask_of")
    .eq("session_id", sessionId)
    .eq("owner_id", profile.id)
    .order("position");
  if (!rows?.length) throw new UserError("Couldn't build a review pack. Add a few more words first.");
  return {
    sessionId,
    questions: rows.map((q) => ({
      id: q.id,
      position: q.position,
      type: q.type as QuestionType,
      prompt: q.prompt as unknown as QuestionPrompt,
      options: q.options as unknown as Option[],
      servedAt: q.served_at ?? now.toISOString(),
      timeLimitMs: null,
      isReask: !!q.reask_of,
    })),
  };
}

export interface SyncItem {
  sessionId: string;
  questionId: string;
  answer: SubmittedAnswer | null;
  idempotencyKey: string;
  clientResponseMs: number;
}

/**
 * Apply queued offline answers. Each is idempotent (keyed), so a retry after
 * a lost response is safe. Items the server rejects for good (closed or
 * missing sessions) are acknowledged so the client stops retrying them.
 */
export async function syncOfflineAnswers(profile: Profile, items: SyncItem[]): Promise<{ acknowledged: string[]; sessionsCompleted: string[] }> {
  const acknowledged: string[] = [];
  const touched = new Set<string>();
  for (const item of items) {
    try {
      await submitAnswer(profile, { ...item, offline: true });
      acknowledged.push(item.idempotencyKey);
      touched.add(item.sessionId);
    } catch (err) {
      if (err instanceof UserError) acknowledged.push(item.idempotencyKey);
      else console.error("offline sync item failed", err);
    }
  }
  const sessionsCompleted: string[] = [];
  const db = adminClient();
  for (const sessionId of touched) {
    const { data: s } = await db.from("quiz_sessions").select("status").eq("id", sessionId).eq("owner_id", profile.id).maybeSingle();
    if (s?.status !== "active") continue;
    const [{ count: total }, { count: answered }] = await Promise.all([
      db.from("quiz_questions").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
      db.from("user_answers").select("id", { count: "exact", head: true }).eq("session_id", sessionId),
    ]);
    if (total && answered && answered >= total) {
      try {
        await completeSession(profile, sessionId);
        sessionsCompleted.push(sessionId);
      } catch (err) {
        console.error("offline session completion failed", err);
      }
    }
  }
  return { acknowledged, sessionsCompleted };
}
