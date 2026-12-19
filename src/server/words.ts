import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import type { Difficulty, EngineSense, EngineWord } from "@/lib/practice/types";

export const WORD_PROFILE_SELECT =
  "*, word_senses(*, word_synonyms(*), word_antonyms(*), word_examples(*)), word_extras(*)" as const;

type Loaded = Awaited<ReturnType<typeof fetchWordsRaw>>[number];

async function fetchWordsRaw(ownerId: string, filter: { listIds?: string[]; wordIds?: string[]; limit?: number; excludeIds?: string[] }) {
  let q = adminClient().from("words").select(WORD_PROFILE_SELECT).eq("owner_id", ownerId);
  if (filter.listIds?.length) q = q.in("list_id", filter.listIds);
  if (filter.wordIds?.length) q = q.in("id", filter.wordIds);
  if (filter.excludeIds?.length) q = q.not("id", "in", `(${filter.excludeIds.join(",")})`);
  q = q.order("created_at", { ascending: true }).limit(filter.limit ?? 5000);
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export function toEngineWord(w: Loaded): EngineWord {
  const extras = Array.isArray(w.word_extras) ? w.word_extras[0] : w.word_extras;
  const senses: EngineSense[] = [...(w.word_senses ?? [])]
    .sort((a, b) => a.position - b.position)
    .map((s) => ({
      id: s.id,
      key: s.sense_key,
      partOfSpeech: s.part_of_speech,
      definition: s.definition,
      confidence: s.confidence,
      isContextSense: s.is_context_sense,
      synonyms: (s.word_synonyms ?? []).map((x) => x.text),
      antonyms: (s.word_antonyms ?? []).map((x) => x.text),
      examples: (s.word_examples ?? []).map((x) => ({ text: x.text, targetForm: x.target_form })),
    }));
  // Words stay quizzable from the user's own meaning even without a profile.
  if (senses.length === 0 && w.user_meaning?.trim()) {
    senses.push({
      id: null,
      key: "user",
      partOfSpeech: "",
      definition: w.user_meaning.trim(),
      confidence: 1,
      isContextSense: true,
      synonyms: [],
      antonyms: [],
      examples: [],
    });
  }
  return {
    id: w.id,
    text: w.text,
    language: w.language,
    listId: w.list_id,
    difficulty: (extras?.difficulty as Difficulty | null) ?? null,
    cefr: extras?.cefr ?? null,
    senses,
    collocations: extras?.collocations ?? [],
    wordFamily: extras?.word_family ?? [],
    ready: senses.length > 0 && w.enrichment_status !== "processing",
  };
}

export async function loadEngineWords(ownerId: string, filter: { listIds?: string[]; wordIds?: string[]; limit?: number; excludeIds?: string[] } = {}) {
  const raw = await fetchWordsRaw(ownerId, filter);
  return raw.map(toEngineWord);
}

/** Distractor pool: selected words plus up to `extra` other ready words. */
export async function loadPool(ownerId: string, selected: EngineWord[], extra = 300): Promise<EngineWord[]> {
  const others = await loadEngineWords(ownerId, { excludeIds: selected.map((w) => w.id), limit: extra });
  return [...selected, ...others.filter((w) => w.ready)];
}

export async function getWordProfile(ownerId: string, wordId: string) {
  const { data } = await adminClient()
    .from("words")
    .select(`${WORD_PROFILE_SELECT}, vocabulary_lists(id, name), word_progress(*)`)
    .eq("owner_id", ownerId)
    .eq("id", wordId)
    .maybeSingle();
  return data;
}
