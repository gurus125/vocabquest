import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { cleanText, normalizeKey } from "@/lib/text/normalize";
import { UserError } from "@/lib/errors";
import { getStarterPack } from "@/lib/starter-packs";
import { localDate } from "@/lib/time/local-date";
import { track } from "@/lib/analytics";

export interface NewWordInput {
  text: string;
  meaning?: string | null;
  context?: string | null;
  source?: string | null;
  notes?: string | null;
  tags?: string[];
  language?: string;
}

export type DuplicateResolution = "skip" | "add" | "move";

export interface DuplicateInfo {
  normalized: string;
  text: string;
  wordId: string;
  listId: string;
  listName: string;
}

export async function assertListOwner(ownerId: string, listId: string) {
  const { data } = await adminClient().from("vocabulary_lists").select("id, name").eq("id", listId).eq("owner_id", ownerId).maybeSingle();
  if (!data) throw new UserError("That collection was not found.");
  return data;
}

/** Words that already exist in the user's *other* collections. */
export async function findCrossCollectionDuplicates(ownerId: string, listId: string, normalized: string[]): Promise<DuplicateInfo[]> {
  if (normalized.length === 0) return [];
  const out: DuplicateInfo[] = [];
  for (let i = 0; i < normalized.length; i += 200) {
    const chunk = normalized.slice(i, i + 200);
    const { data } = await adminClient()
      .from("words")
      .select("id, text, normalized_text, list_id, vocabulary_lists(name)")
      .eq("owner_id", ownerId)
      .neq("list_id", listId)
      .in("normalized_text", chunk);
    for (const d of data ?? []) {
      const list = Array.isArray(d.vocabulary_lists) ? d.vocabulary_lists[0] : d.vocabulary_lists;
      out.push({ normalized: d.normalized_text, text: d.text, wordId: d.id, listId: d.list_id, listName: list?.name ?? "another collection" });
    }
  }
  return out;
}

export interface AddWordsResult {
  addedIds: string[];
  alreadyInCollection: number;
  skippedDuplicates: number;
  moved: number;
}

/**
 * Insert words into a collection. Duplicates within the collection are merged
 * silently; duplicates in other collections follow `resolution`.
 */
export async function insertWords(
  ownerId: string,
  listId: string,
  words: NewWordInput[],
  opts: { resolution?: DuplicateResolution; method: string; isSample?: boolean } = { method: "quick" },
): Promise<AddWordsResult> {
  await assertListOwner(ownerId, listId);
  const db = adminClient();
  const result: AddWordsResult = { addedIds: [], alreadyInCollection: 0, skippedDuplicates: 0, moved: 0 };

  const prepared = new Map<string, NewWordInput & { normalized: string }>();
  for (const w of words) {
    const text = cleanText(w.text);
    if (!text) continue;
    const normalized = normalizeKey(text, w.language ?? "en");
    if (!prepared.has(normalized)) prepared.set(normalized, { ...w, text, normalized });
  }
  if (prepared.size === 0) throw new UserError("Add at least one word.");

  // Already in this collection -> merge silently.
  const keys = [...prepared.keys()];
  const existingHere = new Set<string>();
  for (let i = 0; i < keys.length; i += 200) {
    const { data } = await db.from("words").select("normalized_text").eq("owner_id", ownerId).eq("list_id", listId).in("normalized_text", keys.slice(i, i + 200));
    for (const d of data ?? []) existingHere.add(d.normalized_text);
  }
  for (const k of existingHere) {
    prepared.delete(k);
    result.alreadyInCollection++;
  }

  const resolution = opts.resolution ?? "skip";
  const dups = await findCrossCollectionDuplicates(ownerId, listId, [...prepared.keys()]);
  if (dups.length) {
    if (resolution === "skip") {
      for (const d of dups) if (prepared.delete(d.normalized)) result.skippedDuplicates++;
    } else if (resolution === "move") {
      const ids = [...new Set(dups.map((d) => d.wordId))];
      const { error } = await db.from("words").update({ list_id: listId }).in("id", ids).eq("owner_id", ownerId);
      if (error) throw error;
      for (const d of dups) prepared.delete(d.normalized);
      result.moved = ids.length;
    }
  }

  const rows = [...prepared.values()].map((w) => ({
    owner_id: ownerId,
    list_id: listId,
    text: w.text.slice(0, 100),
    normalized_text: w.normalized,
    language: w.language ?? "en",
    context_sentence: w.context ? cleanText(w.context).slice(0, 1000) : null,
    source: w.source ? cleanText(w.source).slice(0, 200) : null,
    user_meaning: w.meaning ? cleanText(w.meaning).slice(0, 1000) : null,
    user_notes: w.notes ? w.notes.slice(0, 2000) : null,
    tags: (w.tags ?? []).slice(0, 10),
    is_sample: !!opts.isSample,
    enrichment_status: "queued" as const,
  }));
  for (let i = 0; i < rows.length; i += 500) {
    const { data, error } = await db.from("words").insert(rows.slice(i, i + 500)).select("id");
    if (error) throw error;
    result.addedIds.push(...(data ?? []).map((d) => d.id));
  }

  const { data: profile } = await db.from("profiles").select("timezone").eq("id", ownerId).single();
  const today = localDate(new Date(), profile?.timezone ?? "UTC");
  if (result.addedIds.length) {
    await db.rpc("bump_daily_counter", { p_owner: ownerId, p_local_date: today, p_field: "words_added", p_by: result.addedIds.length });
    await track(ownerId, "words_added", {
      count: result.addedIds.length,
      method: opts.method,
      has_context: words.some((w) => !!w.context),
    });
  }
  return result;
}

export async function getOrCreateDefaultList(ownerId: string, name = "My words") {
  const db = adminClient();
  const { data } = await db.from("vocabulary_lists").select("id").eq("owner_id", ownerId).eq("is_starter_pack", false).order("created_at").limit(1).maybeSingle();
  if (data) return data.id;
  const { data: created, error } = await db.from("vocabulary_lists").insert({ owner_id: ownerId, name }).select("id").single();
  if (error) throw error;
  return created.id;
}

/** Add a curated starter pack as a user-owned collection (no AI needed). */
export async function addStarterPack(ownerId: string, key: string): Promise<{ listId: string; added: number }> {
  const pack = getStarterPack(key);
  if (!pack) throw new UserError("Starter pack not found.");
  const db = adminClient();
  const { data: existing } = await db.from("vocabulary_lists").select("id").eq("owner_id", ownerId).eq("starter_pack_key", key).maybeSingle();
  if (existing) return { listId: existing.id, added: 0 };

  const { data: list, error } = await db
    .from("vocabulary_lists")
    .insert({ owner_id: ownerId, name: pack.name, description: `${pack.description} Sample content – edit or delete freely.`, is_starter_pack: true, starter_pack_key: key })
    .select("id")
    .single();
  if (error) throw error;

  const { data: inserted, error: wErr } = await db
    .from("words")
    .insert(
      pack.words.map((w) => ({
        owner_id: ownerId,
        list_id: list.id,
        text: w.text,
        normalized_text: normalizeKey(w.text),
        language: "en",
        enrichment_status: "ready" as const,
        ai_model: "curated",
        prompt_version: "starter-v1",
        is_sample: true,
        tags: ["sample"],
      })),
    )
    .select("id, text");
  if (wErr) throw wErr;
  const idByText = new Map((inserted ?? []).map((r) => [r.text, r.id]));

  const senseRows = pack.words.map((w) => ({
    word_id: idByText.get(w.text)!,
    owner_id: ownerId,
    sense_key: "s1",
    position: 0,
    part_of_speech: w.pos,
    definition: w.definition,
    register: "neutral",
    confidence: 1,
    antonym_note: w.antonyms.length ? null : "No direct antonym.",
  }));
  const { data: senses, error: sErr } = await db.from("word_senses").insert(senseRows).select("id, word_id");
  if (sErr) throw sErr;
  const senseByWord = new Map((senses ?? []).map((s) => [s.word_id, s.id]));

  const syn: { sense_id: string; owner_id: string; text: string }[] = [];
  const ant: { sense_id: string; owner_id: string; text: string }[] = [];
  const ex: { sense_id: string; owner_id: string; text: string; target_form: string; source: "curated" }[] = [];
  const extras = [];
  for (const w of pack.words) {
    const wordId = idByText.get(w.text)!;
    const senseId = senseByWord.get(wordId)!;
    w.synonyms.forEach((t) => syn.push({ sense_id: senseId, owner_id: ownerId, text: t }));
    w.antonyms.forEach((t) => ant.push({ sense_id: senseId, owner_id: ownerId, text: t }));
    ex.push({ sense_id: senseId, owner_id: ownerId, text: w.example, target_form: w.text, source: "curated" });
    extras.push({ word_id: wordId, owner_id: ownerId, difficulty: w.difficulty, cefr: w.cefr, collocations: w.collocations ?? [] });
  }
  if (syn.length) await db.from("word_synonyms").insert(syn);
  if (ant.length) await db.from("word_antonyms").insert(ant);
  if (ex.length) await db.from("word_examples").insert(ex);
  if (extras.length) await db.from("word_extras").insert(extras);
  await track(ownerId, "words_added", { count: pack.words.length, method: "starter_pack", has_context: false });
  return { listId: list.id, added: pack.words.length };
}
