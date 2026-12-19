import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { deriveStatus, type LearningStatus, type ProgressRow } from "@/lib/srs/scheduler";

export interface CollectionSummary {
  id: string;
  name: string;
  description: string;
  isStarterPack: boolean;
  total: number;
  ready: number;
  pending: number;
  needsAttention: number;
  mastered: number;
  createdAt: string;
}

export async function listCollections(ownerId: string): Promise<CollectionSummary[]> {
  const db = adminClient();
  const [{ data: lists }, { data: words }] = await Promise.all([
    db.from("vocabulary_lists").select("*").eq("owner_id", ownerId).order("created_at"),
    db.from("words").select("list_id, enrichment_status, status_override, word_progress(*)").eq("owner_id", ownerId).limit(20000),
  ]);
  const byList = new Map<string, CollectionSummary>();
  for (const l of lists ?? []) {
    byList.set(l.id, {
      id: l.id,
      name: l.name,
      description: l.description,
      isStarterPack: l.is_starter_pack,
      total: 0,
      ready: 0,
      pending: 0,
      needsAttention: 0,
      mastered: 0,
      createdAt: l.created_at,
    });
  }
  for (const w of words ?? []) {
    const s = byList.get(w.list_id);
    if (!s) continue;
    s.total++;
    if (w.enrichment_status === "ready") s.ready++;
    else if (w.enrichment_status === "queued" || w.enrichment_status === "processing") s.pending++;
    else s.needsAttention++;
    const p = Array.isArray(w.word_progress) ? w.word_progress[0] : w.word_progress;
    if (deriveStatus((p as ProgressRow | null) ?? null, (w.status_override as LearningStatus | null) ?? null) === "mastered") s.mastered++;
  }
  return [...byList.values()];
}

export interface WordListItem {
  id: string;
  text: string;
  language: string;
  listId: string;
  listName: string;
  enrichment: string;
  note: string | null;
  favourite: boolean;
  status: LearningStatus;
  definition: string | null;
  dueAt: string | null;
  accuracy: number | null;
  isSample: boolean;
  createdAt: string;
}

export interface WordFilter {
  listId?: string;
  q?: string;
  status?: LearningStatus | "needs_attention" | "pending" | "favourites" | "";
  sort?: "recent" | "alpha" | "due" | "weak";
}

export async function listWords(ownerId: string, f: WordFilter = {}): Promise<WordListItem[]> {
  const db = adminClient();
  let q = db
    .from("words")
    .select("id, text, language, list_id, enrichment_status, enrichment_note, favourite, status_override, user_meaning, is_sample, created_at, vocabulary_lists(name), word_senses(definition, position, is_context_sense), word_progress(*)")
    .eq("owner_id", ownerId);
  if (f.listId) q = q.eq("list_id", f.listId);
  if (f.q) q = q.ilike("text", `%${f.q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  if (f.status === "needs_attention") q = q.in("enrichment_status", ["needs_review", "failed"]);
  if (f.status === "pending") q = q.in("enrichment_status", ["queued", "processing"]);
  if (f.status === "favourites") q = q.eq("favourite", true);
  const { data, error } = await q.order("created_at", { ascending: false }).limit(5000);
  if (error) throw error;
  let items: WordListItem[] = (data ?? []).map((w) => {
    const p = (Array.isArray(w.word_progress) ? w.word_progress[0] : w.word_progress) as ProgressRow | null;
    const list = Array.isArray(w.vocabulary_lists) ? w.vocabulary_lists[0] : w.vocabulary_lists;
    const senses = [...(w.word_senses ?? [])].sort((a, b) => Number(b.is_context_sense) - Number(a.is_context_sense) || a.position - b.position);
    return {
      id: w.id,
      text: w.text,
      language: w.language,
      listId: w.list_id,
      listName: list?.name ?? "",
      enrichment: w.enrichment_status,
      note: w.enrichment_note,
      favourite: w.favourite,
      status: deriveStatus(p ?? null, (w.status_override as LearningStatus | null) ?? null),
      definition: senses[0]?.definition ?? w.user_meaning ?? null,
      dueAt: p && p.reps > 0 ? p.due_at : null,
      accuracy: p && p.attempts > 0 ? p.accuracy : null,
      isSample: w.is_sample,
      createdAt: w.created_at,
    };
  });
  if (f.status && ["new", "learning", "review", "mastered"].includes(f.status)) items = items.filter((i) => i.status === f.status);
  switch (f.sort) {
    case "alpha":
      items.sort((a, b) => a.text.localeCompare(b.text));
      break;
    case "due":
      items.sort((a, b) => (a.dueAt ?? "9999").localeCompare(b.dueAt ?? "9999"));
      break;
    case "weak":
      items.sort((a, b) => (a.accuracy ?? 2) - (b.accuracy ?? 2));
      break;
  }
  return items;
}

export async function needsReviewWords(ownerId: string) {
  const { data } = await adminClient()
    .from("words")
    .select("id, text, enrichment_status, enrichment_note, suggested_spelling, context_sentence, user_meaning, word_senses(id, definition, part_of_speech, confidence, is_context_sense, position)")
    .eq("owner_id", ownerId)
    .in("enrichment_status", ["needs_review", "failed"])
    .order("created_at")
    .limit(200);
  return (data ?? []).map((w) => ({ ...w, word_senses: [...(w.word_senses ?? [])].sort((a, b) => a.position - b.position) }));
}
