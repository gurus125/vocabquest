"use server";

import { z } from "zod";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { runAction, UserError, type ActionResult } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { track } from "@/lib/analytics";
import { cleanText, normalizeKey } from "@/lib/text/normalize";
import { pushOutForMastered, type ProgressRow } from "@/lib/srs/scheduler";
import {
  addStarterPack,
  assertListOwner,
  findCrossCollectionDuplicates,
  getOrCreateDefaultList,
  insertWords,
  type AddWordsResult,
  type DuplicateInfo,
} from "@/server/vocabulary";
import { claimWordsDeferredForAi, enrichWords, NOTE_AI_NOT_CONFIGURED, startEnrichment } from "@/server/enrichment";
import { reportError } from "@/lib/errors";
import type { Update } from "@/lib/db-types";

const id = z.uuid();
const shortText = (max: number) => z.string().trim().max(max);

function kickEnrichment(ownerId: string, wordIds: string[]) {
  if (!wordIds.length) return;
  after(async () => {
    try {
      await startEnrichment(ownerId, wordIds);
    } catch (err) {
      await reportError(err, { area: "enrichment_after" });
    }
  });
}

// ---------------------------------------------------------------------------
// Collections
// ---------------------------------------------------------------------------

const ListInput = z.object({
  name: z.string().trim().min(1, "Give the collection a name.").max(80),
  description: shortText(500).optional().default(""),
});

export async function createList(input: z.input<typeof ListInput>): Promise<ActionResult<{ id: string }>> {
  return runAction("createList", async () => {
    const { user } = await requireProfile({ allowOnboarding: true });
    const data = ListInput.parse(input);
    const { data: row, error } = await adminClient()
      .from("vocabulary_lists")
      .insert({ owner_id: user.id, name: data.name, description: data.description })
      .select("id")
      .single();
    if (error) throw error;
    revalidatePath("/vocabulary");
    return { id: row.id };
  });
}

export async function updateList(input: { id: string; name: string; description?: string }): Promise<ActionResult<null>> {
  return runAction("updateList", async () => {
    const { user } = await requireProfile();
    const listId = id.parse(input.id);
    const data = ListInput.parse(input);
    await assertListOwner(user.id, listId);
    await adminClient()
      .from("vocabulary_lists")
      .update({ name: data.name, description: data.description, updated_at: new Date().toISOString() })
      .eq("id", listId)
      .eq("owner_id", user.id);
    revalidatePath(`/vocabulary/${listId}`);
    revalidatePath("/vocabulary");
    return null;
  });
}

export async function deleteList(input: { id: string }): Promise<ActionResult<null>> {
  return runAction("deleteList", async () => {
    const { user } = await requireProfile();
    const listId = id.parse(input.id);
    await assertListOwner(user.id, listId);
    await adminClient().from("vocabulary_lists").delete().eq("id", listId).eq("owner_id", user.id);
    revalidatePath("/vocabulary");
    return null;
  });
}

export async function addStarterPackAction(input: { key: string }): Promise<ActionResult<{ listId: string; added: number }>> {
  return runAction("addStarterPack", async () => {
    const { user } = await requireProfile({ allowOnboarding: true });
    const key = z.string().max(40).parse(input.key);
    const r = await addStarterPack(user.id, key);
    revalidatePath("/vocabulary");
    return r;
  });
}

// ---------------------------------------------------------------------------
// Adding words
// ---------------------------------------------------------------------------

const WordInput = z.object({
  text: z.string().trim().min(1, "Enter a word or phrase.").max(100, "Words can be at most 100 characters."),
  meaning: shortText(1000).optional().nullable(),
  context: shortText(1000).optional().nullable(),
  source: shortText(200).optional().nullable(),
  notes: shortText(2000).optional().nullable(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
  language: z.string().trim().min(2).max(12).optional(),
});

const AddWordsInput = z.object({
  listId: z.uuid().nullable().optional(),
  words: z.array(WordInput).min(1, "Add at least one word.").max(200, "Add up to 200 words at a time – use Import for more."),
  resolution: z.enum(["skip", "add", "move"]).optional(),
  method: z.enum(["quick", "paste", "share", "onboarding"]).default("quick"),
});

export type AddWordsOutcome =
  | { kind: "needs_resolution"; duplicates: DuplicateInfo[]; listId: string }
  | ({ kind: "added"; listId: string } & AddWordsResult);

export async function addWords(input: z.input<typeof AddWordsInput>): Promise<ActionResult<AddWordsOutcome>> {
  return runAction("addWords", async () => {
    const { user } = await requireProfile({ allowOnboarding: true });
    await rateLimit(user.id, "addWords");
    const data = AddWordsInput.parse(input);
    const listId = data.listId ?? (await getOrCreateDefaultList(user.id));
    await assertListOwner(user.id, listId);
    if (!data.resolution) {
      const keys = data.words.map((w) => normalizeKey(cleanText(w.text), w.language ?? "en"));
      const dups = await findCrossCollectionDuplicates(user.id, listId, [...new Set(keys)]);
      if (dups.length) return { kind: "needs_resolution" as const, duplicates: dups, listId };
    }
    const r = await insertWords(user.id, listId, data.words, { resolution: data.resolution ?? "skip", method: data.method });
    kickEnrichment(user.id, r.addedIds);
    revalidatePath("/vocabulary");
    revalidatePath(`/vocabulary/${listId}`);
    return { kind: "added" as const, listId, ...r };
  });
}

/** Statuses for polling the enrichment progress of recently added words. */
export async function getWordStatuses(input: { ids: string[] }): Promise<ActionResult<{ id: string; text: string; status: string; note: string | null }[]>> {
  return runAction("getWordStatuses", async () => {
    const { user } = await requireProfile({ allowOnboarding: true });
    const ids = z.array(z.uuid()).max(500).parse(input.ids);
    if (!ids.length) return [];
    const { data } = await adminClient().from("words").select("id, text, enrichment_status, enrichment_note").eq("owner_id", user.id).in("id", ids);
    const rows = (data ?? []).map((w) => ({ id: w.id, text: w.text, status: w.enrichment_status, note: w.enrichment_note }));
    // Words saved while AI was off start as soon as it's configured.
    if (rows.some((w) => w.status === "queued" && w.note === NOTE_AI_NOT_CONFIGURED)) {
      const claimed = new Set(await claimWordsDeferredForAi(user.id, ids));
      if (claimed.size) {
        kickEnrichment(user.id, [...claimed]);
        for (const w of rows) if (claimed.has(w.id)) w.note = null;
      }
    }
    return rows;
  });
}

// ---------------------------------------------------------------------------
// Editing words
// ---------------------------------------------------------------------------

async function ownedWord(ownerId: string, wordId: string) {
  const { data } = await adminClient().from("words").select("*").eq("id", wordId).eq("owner_id", ownerId).maybeSingle();
  if (!data) throw new UserError("That word was not found.", "not_found");
  return data;
}

const UpdateWordInput = z.object({
  id: z.uuid(),
  text: z.string().trim().min(1).max(100).optional(),
  meaning: shortText(1000).nullable().optional(),
  context: shortText(1000).nullable().optional(),
  source: shortText(200).nullable().optional(),
  notes: shortText(2000).nullable().optional(),
  tags: z.array(z.string().trim().min(1).max(30)).max(10).optional(),
});

export async function updateWord(input: z.input<typeof UpdateWordInput>): Promise<ActionResult<{ reenriching: boolean }>> {
  return runAction("updateWord", async () => {
    const { user } = await requireProfile();
    const data = UpdateWordInput.parse(input);
    const word = await ownedWord(user.id, data.id);
    const patch: Update<"words"> = { updated_at: new Date().toISOString() };
    let reenrich = false;
    if (data.text !== undefined && cleanText(data.text) !== word.text) {
      const normalized = normalizeKey(cleanText(data.text), word.language);
      const { data: clash } = await adminClient().from("words").select("id").eq("owner_id", user.id).eq("list_id", word.list_id).eq("normalized_text", normalized).neq("id", word.id).maybeSingle();
      if (clash) throw new UserError("That word is already in this collection.");
      patch.text = cleanText(data.text);
      patch.normalized_text = normalized;
      patch.enrichment_status = "queued";
      patch.enrichment_note = null;
      patch.suggested_spelling = null;
      reenrich = true;
    }
    if (data.meaning !== undefined) patch.user_meaning = data.meaning || null;
    if (data.context !== undefined) {
      patch.context_sentence = data.context || null;
      if ((data.context || null) !== word.context_sentence) reenrich = true;
    }
    if (data.source !== undefined) patch.source = data.source || null;
    if (data.notes !== undefined) patch.user_notes = data.notes || null;
    if (data.tags !== undefined) patch.tags = data.tags;
    if (reenrich) patch.enrichment_status = "queued";
    await adminClient().from("words").update(patch).eq("id", word.id).eq("owner_id", user.id);
    await track(user.id, "word_edited", { fields: Object.keys(patch).filter((k) => k !== "updated_at") });
    if (reenrich) kickEnrichment(user.id, [word.id]);
    revalidatePath(`/vocabulary/word/${word.id}`);
    return { reenriching: reenrich };
  });
}

const SenseInput = z.object({
  wordId: z.uuid(),
  senseId: z.uuid().nullable(),
  definition: z.string().trim().min(1, "Write a definition.").max(1000),
  partOfSpeech: shortText(40).default(""),
  synonyms: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  antonyms: z.array(z.string().trim().min(1).max(100)).max(12).default([]),
  examples: z.array(z.string().trim().min(1).max(500)).max(6).default([]),
  isContextSense: z.boolean().optional(),
});

/** Create or edit a sense. Edited senses are never overwritten by regeneration. */
export async function saveSense(input: z.input<typeof SenseInput>): Promise<ActionResult<{ senseId: string }>> {
  return runAction("saveSense", async () => {
    const { user } = await requireProfile();
    const data = SenseInput.parse(input);
    const word = await ownedWord(user.id, data.wordId);
    const db = adminClient();
    let senseId = data.senseId;
    if (senseId) {
      const { data: s } = await db.from("word_senses").select("id").eq("id", senseId).eq("word_id", word.id).eq("owner_id", user.id).maybeSingle();
      if (!s) throw new UserError("That meaning was not found.");
      await db
        .from("word_senses")
        .update({ definition: data.definition, part_of_speech: data.partOfSpeech, edited_by_user: true, confidence: 1 })
        .eq("id", senseId);
      await Promise.all([
        db.from("word_synonyms").delete().eq("sense_id", senseId),
        db.from("word_antonyms").delete().eq("sense_id", senseId),
        db.from("word_examples").delete().eq("sense_id", senseId),
      ]);
    } else {
      const { count } = await db.from("word_senses").select("id", { count: "exact", head: true }).eq("word_id", word.id);
      const { data: created, error } = await db
        .from("word_senses")
        .insert({
          word_id: word.id,
          owner_id: user.id,
          sense_key: `u${Date.now().toString(36)}`,
          position: count ?? 0,
          definition: data.definition,
          part_of_speech: data.partOfSpeech,
          edited_by_user: true,
          confidence: 1,
        })
        .select("id")
        .single();
      if (error) throw error;
      senseId = created.id;
    }
    if (data.synonyms.length) await db.from("word_synonyms").insert(data.synonyms.map((t) => ({ sense_id: senseId!, owner_id: user.id, text: t })));
    if (data.antonyms.length) await db.from("word_antonyms").insert(data.antonyms.map((t) => ({ sense_id: senseId!, owner_id: user.id, text: t })));
    if (data.examples.length) {
      await db.from("word_examples").insert(
        data.examples.map((t) => ({ sense_id: senseId!, owner_id: user.id, text: t, target_form: guessTargetForm(t, word.text), source: "user" as const })),
      );
    }
    if (data.isContextSense) await setContextSenseInternal(user.id, word.id, senseId!);
    if (word.enrichment_status !== "ready") {
      await db.from("words").update({ enrichment_status: "ready", enrichment_note: null }).eq("id", word.id);
    }
    await track(user.id, "word_edited", { fields: ["sense"] });
    revalidatePath(`/vocabulary/word/${word.id}`);
    return { senseId: senseId! };
  });
}

function guessTargetForm(sentence: string, word: string): string {
  const lower = sentence.toLowerCase();
  const base = word.toLowerCase();
  const tokens = lower.match(/[\p{L}\p{M}'’-]+/gu) ?? [];
  return tokens.find((t) => t === base) ?? tokens.find((t) => t.startsWith(base.slice(0, Math.max(3, base.length - 2)))) ?? word;
}

async function setContextSenseInternal(ownerId: string, wordId: string, senseId: string) {
  const db = adminClient();
  await db.from("word_senses").update({ is_context_sense: false }).eq("word_id", wordId).eq("owner_id", ownerId);
  await db.from("word_senses").update({ is_context_sense: true }).eq("id", senseId).eq("word_id", wordId).eq("owner_id", ownerId);
}

/** "This is the meaning I saw" – also used by the needs-review flow. */
export async function setContextSense(input: { wordId: string; senseId: string }): Promise<ActionResult<null>> {
  return runAction("setContextSense", async () => {
    const { user } = await requireProfile();
    const wordId = id.parse(input.wordId);
    const senseId = id.parse(input.senseId);
    await ownedWord(user.id, wordId);
    await setContextSenseInternal(user.id, wordId, senseId);
    await adminClient().from("word_senses").update({ edited_by_user: true }).eq("id", senseId).eq("owner_id", user.id);
    revalidatePath(`/vocabulary/word/${wordId}`);
    return null;
  });
}

export async function deleteSense(input: { wordId: string; senseId: string }): Promise<ActionResult<null>> {
  return runAction("deleteSense", async () => {
    const { user } = await requireProfile();
    const wordId = id.parse(input.wordId);
    await ownedWord(user.id, wordId);
    await adminClient().from("word_senses").delete().eq("id", id.parse(input.senseId)).eq("word_id", wordId).eq("owner_id", user.id);
    revalidatePath(`/vocabulary/word/${wordId}`);
    return null;
  });
}

const ExtrasInput = z.object({
  wordId: z.uuid(),
  memory_tip: shortText(500).nullable().optional(),
  collocations: z.array(z.string().trim().min(1).max(80)).max(10).optional(),
  word_family: z.array(z.string().trim().min(1).max(60)).max(10).optional(),
  ipa: shortText(80).nullable().optional(),
  translation: shortText(200).nullable().optional(),
});

export async function saveExtras(input: z.input<typeof ExtrasInput>): Promise<ActionResult<null>> {
  return runAction("saveExtras", async () => {
    const { user } = await requireProfile();
    const data = ExtrasInput.parse(input);
    await ownedWord(user.id, data.wordId);
    const db = adminClient();
    const { data: existing } = await db.from("word_extras").select("edited_fields").eq("word_id", data.wordId).maybeSingle();
    const edited = new Set(existing?.edited_fields ?? []);
    const patch: Record<string, unknown> = {};
    for (const k of ["memory_tip", "collocations", "word_family", "ipa", "translation"] as const) {
      if (data[k] !== undefined) {
        patch[k] = data[k] === "" ? null : data[k];
        edited.add(k);
      }
    }
    await db.from("word_extras").upsert({ word_id: data.wordId, owner_id: user.id, ...patch, edited_fields: [...edited] }, { onConflict: "word_id" });
    await track(user.id, "word_edited", { fields: Object.keys(patch) });
    revalidatePath(`/vocabulary/word/${data.wordId}`);
    return null;
  });
}

export async function regenerateWord(input: { wordId: string; strong?: boolean }): Promise<ActionResult<{ status: string }>> {
  return runAction("regenerateWord", async () => {
    const { user } = await requireProfile();
    await rateLimit(user.id, "regenerate");
    const word = await ownedWord(user.id, id.parse(input.wordId));
    await adminClient().from("words").update({ enrichment_status: "queued", enrichment_note: null }).eq("id", word.id);
    await track(user.id, "word_regenerated", { strong: !!input.strong });
    const summary = await enrichWords(user.id, [word.id], { skipCache: true, strong: !!input.strong });
    const { data } = await adminClient().from("words").select("enrichment_status").eq("id", word.id).single();
    revalidatePath(`/vocabulary/word/${word.id}`);
    return { status: data?.enrichment_status ?? (summary.ready ? "ready" : "queued") };
  });
}

/** Accept "Did you mean …?" for a possible misspelling. */
export async function acceptSpelling(input: { wordId: string }): Promise<ActionResult<null>> {
  return runAction("acceptSpelling", async () => {
    const { user } = await requireProfile();
    const word = await ownedWord(user.id, id.parse(input.wordId));
    if (!word.suggested_spelling) throw new UserError("There's no suggested spelling for this word.");
    const res = await updateWord({ id: word.id, text: word.suggested_spelling });
    if (!res.ok) throw new UserError(res.error);
    return null;
  });
}

/** Mark a needs-review word as checked. */
export async function markReviewed(input: { wordId: string }): Promise<ActionResult<null>> {
  return runAction("markReviewed", async () => {
    const { user } = await requireProfile();
    const word = await ownedWord(user.id, id.parse(input.wordId));
    const { count } = await adminClient().from("word_senses").select("id", { count: "exact", head: true }).eq("word_id", word.id);
    if (!count && !word.user_meaning) throw new UserError("Add a meaning first so this word can be practised.");
    await adminClient().from("words").update({ enrichment_status: "ready", enrichment_note: null }).eq("id", word.id);
    revalidatePath("/vocabulary/review");
    return null;
  });
}

export async function toggleFavourite(input: { wordId: string }): Promise<ActionResult<{ favourite: boolean }>> {
  return runAction("toggleFavourite", async () => {
    const { user } = await requireProfile();
    const word = await ownedWord(user.id, id.parse(input.wordId));
    await adminClient().from("words").update({ favourite: !word.favourite }).eq("id", word.id);
    revalidatePath(`/vocabulary/word/${word.id}`);
    return { favourite: !word.favourite };
  });
}

export async function setStatusOverride(input: { wordId: string; status: "new" | "learning" | "review" | "mastered" | null }): Promise<ActionResult<null>> {
  return runAction("setStatusOverride", async () => {
    const { user } = await requireProfile();
    const word = await ownedWord(user.id, id.parse(input.wordId));
    const status = z.enum(["new", "learning", "review", "mastered"]).nullable().parse(input.status);
    const db = adminClient();
    await db.from("words").update({ status_override: status }).eq("id", word.id);
    if (status === "mastered") {
      const { data: p } = await db.from("word_progress").select("*").eq("word_id", word.id).maybeSingle();
      if (p) await db.from("word_progress").update(pushOutForMastered(p as unknown as ProgressRow, new Date())).eq("word_id", word.id);
    }
    revalidatePath(`/vocabulary/word/${word.id}`);
    return null;
  });
}

export async function resetProgress(input: { wordId: string }): Promise<ActionResult<null>> {
  return runAction("resetProgress", async () => {
    const { user } = await requireProfile();
    const word = await ownedWord(user.id, id.parse(input.wordId));
    await adminClient().from("word_progress").delete().eq("word_id", word.id).eq("owner_id", user.id);
    await adminClient().from("words").update({ status_override: null }).eq("id", word.id);
    revalidatePath(`/vocabulary/word/${word.id}`);
    return null;
  });
}

export async function moveWords(input: { wordIds: string[]; listId: string }): Promise<ActionResult<{ moved: number; skipped: number }>> {
  return runAction("moveWords", async () => {
    const { user } = await requireProfile();
    const ids = z.array(z.uuid()).min(1).max(500).parse(input.wordIds);
    const listId = id.parse(input.listId);
    await assertListOwner(user.id, listId);
    const db = adminClient();
    const { data: words } = await db.from("words").select("id, normalized_text").eq("owner_id", user.id).in("id", ids);
    const { data: there } = await db.from("words").select("normalized_text").eq("owner_id", user.id).eq("list_id", listId);
    const clash = new Set((there ?? []).map((w) => w.normalized_text));
    const movable = (words ?? []).filter((w) => !clash.has(w.normalized_text)).map((w) => w.id);
    if (movable.length) await db.from("words").update({ list_id: listId }).in("id", movable).eq("owner_id", user.id);
    revalidatePath("/vocabulary", "layout");
    return { moved: movable.length, skipped: (words?.length ?? 0) - movable.length };
  });
}

export async function deleteWords(input: { wordIds: string[] }): Promise<ActionResult<{ deleted: number }>> {
  return runAction("deleteWords", async () => {
    const { user } = await requireProfile();
    const ids = z.array(z.uuid()).min(1).max(500).parse(input.wordIds);
    const { data } = await adminClient().from("words").delete().in("id", ids).eq("owner_id", user.id).select("id");
    revalidatePath("/vocabulary", "layout");
    return { deleted: data?.length ?? 0 };
  });
}

const ReportInput = z.object({
  questionId: z.uuid().nullable().optional(),
  wordId: z.uuid().nullable().optional(),
  reason: z.enum(["wrong_answer", "ambiguous", "bad_definition", "bad_example", "offensive", "other"]),
  comment: shortText(1000).optional(),
});

/** "Report a problem" on a question or word profile (section 6.3). */
export async function reportProblem(input: z.input<typeof ReportInput>): Promise<ActionResult<null>> {
  return runAction("reportProblem", async () => {
    const { user } = await requireProfile();
    await rateLimit(user.id, "report");
    const data = ReportInput.parse(input);
    if (!data.questionId && !data.wordId) throw new UserError("Nothing to report.");
    const db = adminClient();
    if (data.questionId) {
      const { data: q } = await db.from("quiz_questions").select("id").eq("id", data.questionId).eq("owner_id", user.id).maybeSingle();
      if (!q) throw new UserError("That question was not found.");
    }
    if (data.wordId) await ownedWord(user.id, data.wordId);
    const { error } = await db.from("question_reports").insert({
      owner_id: user.id,
      question_id: data.questionId ?? null,
      word_id: data.wordId ?? null,
      reason: data.reason,
      comment: data.comment || null,
    });
    if (error) throw error;
    await track(user.id, "problem_reported", { reason: data.reason, target: data.questionId ? "question" : "word" });
    return null;
  });
}
