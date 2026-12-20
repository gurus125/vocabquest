import "server-only";
import { adminClient } from "@/lib/supabase/admin";
import { getAiProvider, aiStatus, AiError, type AiProvider, type AiUsage } from "@/lib/ai/provider";
import { PROMPT_VERSION, type EnrichInputWord } from "@/lib/ai/prompts";
import {
  BatchSchema,
  checkEntry,
  fromLexiconPayload,
  statusForEntry,
  toLexiconPayload,
  scrubContextFromPayload,
  type EnrichmentEntry,
  type LexiconPayload,
} from "@/lib/ai/schema";
import { costUsd } from "@/lib/ai/cost";
import { getConfig } from "@/lib/config";
import { track } from "@/lib/analytics";
import { reportError } from "@/lib/errors";
import { localDate } from "@/lib/time/local-date";

/**
 * Asynchronous enrichment pipeline (sections 5.2, 13.3).
 *
 * queued -> processing -> ready | needs_review | failed
 *
 * 1. Shared lexicon cache lookup (word, language, prompt version). Hits cost
 *    nothing; a cheap sense-pick call runs only when a context sentence was
 *    given and the cached entry has several senses.
 * 2. Misses go to the AI in batches of up to 20 words.
 * 3. Every entry is schema-validated and checked; failures are retried once
 *    as single-word calls, then marked failed or needs_review.
 * 4. Words stay usable from the user's own meaning whatever happens.
 */

type WordRow = {
  id: string;
  owner_id: string;
  text: string;
  normalized_text: string;
  language: string;
  context_sentence: string | null;
  enrichment_status: string;
  enrichment_attempts: number;
};

export const NOTE_AI_NOT_CONFIGURED = "ai_not_configured";
export const NOTE_QUOTA = "quota_reached";

// In-process global concurrency cap for provider calls.
let inFlight = 0;
const waiters: (() => void)[] = [];
async function withSlot<T>(max: number, fn: () => Promise<T>): Promise<T> {
  while (inFlight >= max) await new Promise<void>((r) => waiters.push(r));
  inFlight++;
  try {
    return await fn();
  } finally {
    inFlight--;
    waiters.shift()?.();
  }
}

async function recordUsage(usage: AiUsage, purpose: string, words: number, cacheHits: number, ok: boolean, error?: string) {
  const cost = costUsd(usage.model, usage.inputTokens, usage.outputTokens);
  await adminClient().from("ai_usage").insert({
    model: usage.model,
    purpose,
    input_tokens: usage.inputTokens,
    output_tokens: usage.outputTokens,
    cost_usd: cost,
    words,
    cache_hits: cacheHits,
    latency_ms: usage.latencyMs,
    ok,
    error: error ?? null,
  });
  await checkBudget();
}

let lastBudgetAlert = 0;
async function checkBudget() {
  const cfg = await getConfig();
  const today = new Date().toISOString().slice(0, 10);
  const { data } = await adminClient().from("ai_usage").select("cost_usd").eq("day", today);
  const spend = (data ?? []).reduce((s, r) => s + Number(r.cost_usd), 0);
  if (spend > cfg.quotas.daily_ai_budget_usd && Date.now() - lastBudgetAlert > 3_600_000) {
    lastBudgetAlert = Date.now();
    await reportError(new Error(`AI spend today $${spend.toFixed(2)} exceeds budget $${cfg.quotas.daily_ai_budget_usd}`), { kind: "budget_alert" });
    await track(null, "budget_alert", { spend, budget: cfg.quotas.daily_ai_budget_usd });
  }
}

async function userDay(ownerId: string): Promise<{ today: string; nativeLanguage: string | null }> {
  const { data } = await adminClient().from("profiles").select("timezone, native_language").eq("id", ownerId).single();
  return { today: localDate(new Date(), data?.timezone ?? "UTC"), nativeLanguage: data?.native_language ?? null };
}

/** Write an entry into the user's own tables, preserving user edits. */
export async function applyEntryToWord(
  word: WordRow,
  entry: EnrichmentEntry,
  status: "ready" | "needs_review",
  meta: { model: string; lexiconId: string | null; note?: string | null },
) {
  const db = adminClient();
  const ownerId = word.owner_id;

  const { data: existing } = await db.from("word_senses").select("id, sense_key, edited_by_user, is_context_sense").eq("word_id", word.id);
  const kept = (existing ?? []).filter((s) => s.edited_by_user);
  const keptKeys = new Set(kept.map((s) => s.sense_key));
  const userPickedContext = kept.some((s) => s.is_context_sense);
  await db.from("word_senses").delete().eq("word_id", word.id).eq("edited_by_user", false);

  for (const [i, s] of entry.senses.entries()) {
    const key = keptKeys.has(s.sense_id) ? `${s.sense_id}-ai` : s.sense_id;
    const { data: sense, error } = await db
      .from("word_senses")
      .insert({
        word_id: word.id,
        owner_id: ownerId,
        sense_key: key,
        position: kept.length + i,
        part_of_speech: s.part_of_speech.slice(0, 40),
        definition: s.definition.slice(0, 1000),
        register: s.register,
        usage_note: s.usage_note,
        antonym_note: s.antonym_note,
        confidence: s.confidence,
        is_context_sense: !userPickedContext && entry.context_sense_id === s.sense_id,
      })
      .select("id")
      .single();
    if (error || !sense) throw error ?? new Error("sense insert failed");
    if (s.synonyms.length) await db.from("word_synonyms").insert(s.synonyms.map((t) => ({ sense_id: sense.id, owner_id: ownerId, text: t.slice(0, 100) })));
    if (s.antonyms.length) await db.from("word_antonyms").insert(s.antonyms.map((t) => ({ sense_id: sense.id, owner_id: ownerId, text: t.slice(0, 100) })));
    if (s.examples.length) {
      await db.from("word_examples").insert(
        s.examples.map((x) => ({ sense_id: sense.id, owner_id: ownerId, text: x.text.slice(0, 500), target_form: x.target_form.slice(0, 100), source: "ai" as const })),
      );
    }
  }

  const { data: extrasRow } = await db.from("word_extras").select("*").eq("word_id", word.id).maybeSingle();
  const edited = new Set(extrasRow?.edited_fields ?? []);
  const pickField = <K extends keyof NonNullable<typeof extrasRow>>(k: K, v: NonNullable<typeof extrasRow>[K]) =>
    edited.has(k as string) && extrasRow ? extrasRow[k] : v;
  await db.from("word_extras").upsert(
    {
      word_id: word.id,
      owner_id: ownerId,
      ipa: pickField("ipa", entry.ipa),
      collocations: pickField("collocations", [...new Set(entry.senses.flatMap((s) => s.collocations))].slice(0, 10)),
      word_family: pickField("word_family", entry.word_family),
      memory_tip: pickField("memory_tip", entry.memory_tip),
      etymology: pickField("etymology", entry.etymology),
      translation_lang: pickField("translation_lang", entry.translation?.lang ?? null),
      translation: pickField("translation", entry.translation?.text ?? null),
      difficulty: pickField("difficulty", entry.difficulty),
      cefr: pickField("cefr", entry.cefr),
      edited_fields: [...edited],
    },
    { onConflict: "word_id" },
  );

  await db
    .from("words")
    .update({
      enrichment_status: status,
      enrichment_note: meta.note ?? null,
      lexicon_entry_id: meta.lexiconId,
      ai_model: meta.model,
      prompt_version: PROMPT_VERSION,
      suggested_spelling: entry.suggested_spelling,
    })
    .eq("id", word.id)
    .eq("owner_id", ownerId);
}

function noteFor(entry: EnrichmentEntry, warnings: string[]): string | null {
  if (entry.status === "misspelling") return `Possible misspelling${entry.suggested_spelling ? ` – did you mean “${entry.suggested_spelling}”?` : ""}`;
  if (entry.status === "not_a_word") return "We couldn't recognise this word. Check the spelling or add your own meaning.";
  if (entry.status === "uncertain") return "The AI wasn't sure about this word – please check the profile.";
  if (warnings.some((w) => w.includes("context"))) return "Please confirm which meaning you saw.";
  if (warnings.length) return "Some details may need checking.";
  return null;
}

interface EnrichOptions {
  strong?: boolean;
  /** Bypass the lexicon cache (regeneration). */
  skipCache?: boolean;
  /** Called with retryable failures so the caller can schedule a retry. */
  onRetryable?: (wordIds: string[], err: AiError) => Promise<void>;
}

export interface EnrichSummary {
  ready: number;
  needsReview: number;
  failed: number;
  cacheHits: number;
  deferred: number;
  retryable: string[];
}

/** Enrich the given words for one user. Safe to call repeatedly. */
export async function enrichWords(ownerId: string, wordIds: string[], opts: EnrichOptions = {}): Promise<EnrichSummary> {
  const summary: EnrichSummary = { ready: 0, needsReview: 0, failed: 0, cacheHits: 0, deferred: 0, retryable: [] };
  if (wordIds.length === 0) return summary;
  const db = adminClient();
  const cfg = await getConfig();
  const { today, nativeLanguage } = await userDay(ownerId);

  const { data: words } = await db
    .from("words")
    .select("id, owner_id, text, normalized_text, language, context_sentence, enrichment_status, enrichment_attempts")
    .eq("owner_id", ownerId)
    .in("id", wordIds);
  if (!words?.length) return summary;

  // 1. Lexicon cache lookup.
  const cacheHits = new Map<string, { id: string; payload: LexiconPayload }>();
  if (!opts.skipCache) {
    const keys = [...new Set(words.map((w) => w.normalized_text))];
    const { data: lex } = await db
      .from("lexicon_entries")
      .select("id, normalized_text, language, payload")
      .in("normalized_text", keys)
      .eq("prompt_version", PROMPT_VERSION);
    for (const l of lex ?? []) cacheHits.set(`${l.normalized_text}|${l.language}`, { id: l.id, payload: l.payload as unknown as LexiconPayload });
  }

  const provider = await getAiProvider();
  const misses: WordRow[] = [];
  for (const w of words) {
    const hit = cacheHits.get(`${w.normalized_text}|${w.language}`);
    if (hit) {
      await applyCacheHit(w, hit, provider, nativeLanguage);
      summary.cacheHits++;
      const { data: after } = await db.from("words").select("enrichment_status").eq("id", w.id).single();
      if (after?.enrichment_status === "ready") summary.ready++;
      else summary.needsReview++;
    } else {
      misses.push(w);
    }
  }
  if (summary.cacheHits) {
    await track(ownerId, "enrichment_finished", { status: "cache", cache_hit: true, batch_size: summary.cacheHits, latency_ms: 0 });
  }
  if (misses.length === 0) return summary;

  if (!provider) {
    await db.from("words").update({ enrichment_status: "queued", enrichment_note: NOTE_AI_NOT_CONFIGURED }).in("id", misses.map((w) => w.id)).eq("owner_id", ownerId);
    summary.deferred += misses.length;
    return summary;
  }

  // 2. Daily quota (counts AI-enriched words per local day).
  const { data: act } = await db.from("daily_activity").select("words_enriched").eq("owner_id", ownerId).eq("local_date", today).maybeSingle();
  const remaining = Math.max(0, cfg.quotas.enrich_words_per_day - (act?.words_enriched ?? 0));
  const toEnrich = misses.slice(0, remaining);
  const overQuota = misses.slice(remaining);
  if (overQuota.length) {
    await db.from("words").update({ enrichment_status: "queued", enrichment_note: NOTE_QUOTA }).in("id", overQuota.map((w) => w.id)).eq("owner_id", ownerId);
    summary.deferred += overQuota.length;
  }

  // 3. Batched AI calls.
  for (let i = 0; i < toEnrich.length; i += cfg.quotas.batch_size) {
    const batch = toEnrich.slice(i, i + cfg.quotas.batch_size);
    await db.from("words").update({ enrichment_status: "processing", enrichment_note: null }).in("id", batch.map((w) => w.id)).eq("owner_id", ownerId);
    const result = await enrichBatchWithRetry(batch, provider, nativeLanguage, !!opts.strong, cfg.quotas.global_concurrency);
    for (const r of result.done) {
      if (r.status === "ready") summary.ready++;
      else summary.needsReview++;
    }
    await db.rpc("bump_daily_counter", { p_owner: ownerId, p_local_date: today, p_field: "words_enriched", p_by: result.done.length });
    if (result.failed.length) {
      for (const f of result.failed) {
        await db
          .from("words")
          .update({ enrichment_status: "failed", enrichment_note: f.reason, enrichment_attempts: f.word.enrichment_attempts + 1 })
          .eq("id", f.word.id)
          .eq("owner_id", ownerId);
      }
      summary.failed += result.failed.length;
    }
    if (result.retryable.length) {
      const ids = result.retryable.map((w) => w.id);
      summary.retryable.push(...ids);
      if (opts.onRetryable && result.retryError) {
        await db.from("words").update({ enrichment_status: "queued", enrichment_note: "retrying" }).in("id", ids).eq("owner_id", ownerId);
        await opts.onRetryable(ids, result.retryError);
      } else {
        await db.from("words").update({ enrichment_status: "failed", enrichment_note: result.retryError?.message ?? "AI unavailable" }).in("id", ids).eq("owner_id", ownerId);
        summary.failed += ids.length;
      }
    }
    await track(ownerId, "enrichment_finished", {
      status: result.failed.length || result.retryable.length ? "partial" : "ok",
      cache_hit: false,
      latency_ms: result.latencyMs,
      batch_size: batch.length,
    });
  }
  return summary;
}

async function applyCacheHit(w: WordRow, hit: { id: string; payload: LexiconPayload }, provider: AiProvider | null, nativeLanguage: string | null) {
  const entry = fromLexiconPayload(hit.payload, 0);
  const translation = nativeLanguage ? hit.payload.translations?.[nativeLanguage] : undefined;
  if (translation && nativeLanguage) entry.translation = { lang: nativeLanguage, text: translation };
  let warnings: string[] = [];
  const needsPick = !!w.context_sentence && entry.senses.length > 1;
  const needsTranslation = !!nativeLanguage && !translation && entry.status === "ok";
  if ((needsPick || needsTranslation) && provider) {
    try {
      const { result, usage } = await provider.pickSense(
        w.text,
        entry.senses.map((s) => ({ sense_id: s.sense_id, part_of_speech: s.part_of_speech, definition: s.definition })),
        w.context_sentence,
        needsTranslation ? nativeLanguage : null,
      );
      await recordUsage(usage, "sense_pick", 1, 1, true);
      if (needsPick && result.context_sense_id && result.confidence >= 0.6 && entry.senses.some((s) => s.sense_id === result.context_sense_id)) {
        entry.context_sense_id = result.context_sense_id;
      }
      if (result.translation) entry.translation = result.translation;
    } catch (err) {
      await reportError(err, { kind: "sense_pick" });
    }
  }
  if (w.context_sentence && entry.senses.length === 1) entry.context_sense_id = entry.senses[0].sense_id;
  if (needsPick && !entry.context_sense_id) warnings = ["context sense not picked"];
  const status = statusForEntry(entry, warnings, !!w.context_sentence);
  await applyEntryToWord(w, entry, status, { model: "lexicon-cache", lexiconId: hit.id, note: noteFor(entry, warnings) });
}

interface BatchResult {
  done: { word: WordRow; status: "ready" | "needs_review" }[];
  failed: { word: WordRow; reason: string }[];
  retryable: WordRow[];
  retryError: AiError | null;
  latencyMs: number;
}

async function callProvider(words: WordRow[], provider: AiProvider, translationLang: string | null, strong: boolean, concurrency: number) {
  const inputs: EnrichInputWord[] = words.map((w, i) => ({ index: i, word: w.text, language: w.language, context: w.context_sentence }));
  return withSlot(concurrency, () => provider.enrichBatch(inputs, translationLang, { strong }));
}

async function enrichBatchWithRetry(
  batch: WordRow[],
  provider: AiProvider,
  translationLang: string | null,
  strong: boolean,
  concurrency: number,
): Promise<BatchResult> {
  const out: BatchResult = { done: [], failed: [], retryable: [], retryError: null, latencyMs: 0 };
  let invalid: WordRow[] = [];
  try {
    const { raw, usage } = await callProvider(batch, provider, translationLang, strong, concurrency);
    out.latencyMs += usage.latencyMs;
    await recordUsage(usage, strong ? "regenerate" : "enrich", batch.length, 0, true);
    invalid = await saveEntries(batch, raw, out, usage.model);
  } catch (err) {
    const e = err instanceof AiError ? err : new AiError(String(err), true, "provider");
    await recordUsage({ model: strong ? provider.strongModel : provider.enrichModel, inputTokens: 0, outputTokens: 0, latencyMs: 0 }, "enrich", batch.length, 0, false, e.message);
    if (e.code === "invalid_output" && batch.length > 1) {
      invalid = batch; // retry each word on its own below
    } else if (e.retryable) {
      out.retryable.push(...batch);
      out.retryError = e;
      return out;
    } else {
      out.failed.push(...batch.map((w) => ({ word: w, reason: friendlyError(e) })));
      return out;
    }
  }

  // Retry invalid entries once, one word per call.
  for (const w of invalid) {
    try {
      const { raw, usage } = await callProvider([w], provider, translationLang, strong, concurrency);
      out.latencyMs += usage.latencyMs;
      await recordUsage(usage, "enrich_retry", 1, 0, true);
      const stillBad = await saveEntries([w], raw, out, usage.model);
      for (const b of stillBad) out.failed.push({ word: b, reason: "The AI response could not be validated." });
    } catch (err) {
      const e = err instanceof AiError ? err : new AiError(String(err), true, "provider");
      if (e.retryable && e.code !== "invalid_output") {
        out.retryable.push(w);
        out.retryError = e;
      } else {
        out.failed.push({ word: w, reason: friendlyError(e) });
      }
    }
  }
  return out;
}

function friendlyError(e: AiError): string {
  switch (e.code) {
    case "refusal":
      return "The AI declined to describe this word.";
    case "auth":
      return "AI provider credentials were rejected.";
    case "invalid_output":
      return "The AI response could not be validated.";
    default:
      return "Couldn't prepare this word right now.";
  }
}

/** Validate and save entries. Returns words whose entries were invalid/missing. */
async function saveEntries(batch: WordRow[], raw: unknown, out: BatchResult, model: string): Promise<WordRow[]> {
  const parsed = BatchSchema.safeParse(raw);
  if (!parsed.success) return batch;
  const byIndex = new Map(parsed.data.entries.map((e) => [e.input_index, e]));
  const invalid: WordRow[] = [];
  for (const [i, w] of batch.entries()) {
    const entry = byIndex.get(i);
    if (!entry) {
      invalid.push(w);
      continue;
    }
    const check = checkEntry(entry, w.text, w.language);
    if (!check.ok || !check.cleaned) {
      invalid.push(w);
      continue;
    }
    const e = check.cleaned;
    const status = statusForEntry(e, check.warnings, !!w.context_sentence);
    let lexiconId: string | null = null;
    // Only clean, confident output is shared through the cache.
    if (e.status === "ok" && check.warnings.length === 0) {
      const { data: lex } = await adminClient()
        .from("lexicon_entries")
        .upsert(
          { normalized_text: w.normalized_text, language: w.language, prompt_version: PROMPT_VERSION, payload: scrubContextFromPayload(toLexiconPayload(e), w.context_sentence) as never, model },
          { onConflict: "normalized_text,language,prompt_version", ignoreDuplicates: true },
        )
        .select("id")
        .maybeSingle();
      lexiconId = lex?.id ?? null;
      if (!lexiconId) {
        const { data: existing } = await adminClient()
          .from("lexicon_entries")
          .select("id")
          .eq("normalized_text", w.normalized_text)
          .eq("language", w.language)
          .eq("prompt_version", PROMPT_VERSION)
          .maybeSingle();
        lexiconId = existing?.id ?? null;
      }
    }
    await applyEntryToWord(w, e, status, { model, lexiconId, note: noteFor(e, check.warnings) });
    out.done.push({ word: w, status });
  }
  return invalid;
}

// ---------------------------------------------------------------------------
// Job queue
// ---------------------------------------------------------------------------

export async function queueEnrichmentJobs(ownerId: string, wordIds: string[], opts: { strong?: boolean } = {}) {
  const cfg = await getConfig();
  const rows = [];
  for (let i = 0; i < wordIds.length; i += cfg.quotas.batch_size) {
    rows.push({ owner_id: ownerId, word_ids: wordIds.slice(i, i + cfg.quotas.batch_size), use_strong_model: !!opts.strong });
  }
  if (rows.length) await adminClient().from("enrichment_jobs").insert(rows);
}

const BACKOFF_SECONDS = [30, 120, 600];
const MAX_ATTEMPTS = 3;

/** Process queued jobs (cron + after() kicks). Returns number processed. */
export async function processEnrichmentJobs(limit = 5): Promise<{ processed: number; summaries: EnrichSummary[] }> {
  const db = adminClient();
  await db.rpc("requeue_stale_enrichment_jobs");
  const { data: jobs, error } = await db.rpc("claim_enrichment_jobs", { p_limit: limit });
  if (error) throw error;
  const summaries: EnrichSummary[] = [];
  for (const job of jobs ?? []) {
    try {
      let retryErr: AiError | null = null;
      let retryIds: string[] = [];
      const summary = await enrichWords(job.owner_id, job.word_ids, {
        strong: job.use_strong_model,
        onRetryable: async (ids, err) => {
          retryErr = err;
          retryIds = ids;
        },
      });
      summaries.push(summary);
      if (retryIds.length && job.attempts < MAX_ATTEMPTS) {
        const delay = BACKOFF_SECONDS[Math.min(job.attempts - 1, BACKOFF_SECONDS.length - 1)];
        await db
          .from("enrichment_jobs")
          .update({ status: "queued", word_ids: retryIds, run_after: new Date(Date.now() + delay * 1000).toISOString(), last_error: (retryErr as AiError | null)?.message ?? null })
          .eq("id", job.id);
      } else {
        if (retryIds.length) {
          await db.from("words").update({ enrichment_status: "failed", enrichment_note: "Couldn't prepare this word right now." }).in("id", retryIds).eq("owner_id", job.owner_id);
        }
        await db
          .from("enrichment_jobs")
          .update({ status: retryIds.length ? "failed" : "done", finished_at: new Date().toISOString(), last_error: retryIds.length ? "retries exhausted" : null })
          .eq("id", job.id);
      }
    } catch (err) {
      await reportError(err, { kind: "enrichment_job" });
      const failed = job.attempts >= MAX_ATTEMPTS;
      await db
        .from("enrichment_jobs")
        .update({
          status: failed ? "failed" : "queued",
          last_error: err instanceof Error ? err.message : String(err),
          run_after: new Date(Date.now() + BACKOFF_SECONDS[Math.min(job.attempts - 1, 2)] * 1000).toISOString(),
          finished_at: failed ? new Date().toISOString() : null,
        })
        .eq("id", job.id);
      if (failed) {
        await db.from("words").update({ enrichment_status: "failed", enrichment_note: "Couldn't prepare this word right now." }).in("id", job.word_ids).eq("owner_id", job.owner_id);
      }
    }
  }
  return { processed: jobs?.length ?? 0, summaries };
}

/**
 * Entry point after words are added: small adds are enriched immediately,
 * larger imports are queued as batched jobs. Runs after the response is sent.
 */
export async function startEnrichment(ownerId: string, wordIds: string[]) {
  const cfg = await getConfig();
  if (wordIds.length === 0) return;
  if (wordIds.length <= cfg.quotas.inline_max) {
    await enrichWords(ownerId, wordIds, {
      onRetryable: async (ids) => {
        await queueEnrichmentJobs(ownerId, ids);
      },
    });
  } else {
    await queueEnrichmentJobs(ownerId, wordIds);
    // Work through the queue now; cron picks up anything left.
    for (let i = 0; i < 20; i++) {
      const { processed } = await processEnrichmentJobs(3);
      if (processed === 0) break;
    }
  }
}

/**
 * Once AI is configured, claim this user's words that were deferred because
 * it wasn't, so the caller can start their profiles. Without a scheduler
 * (for example when the app runs on a laptop) nothing else would retry them.
 * The conditional update makes each word claimable once, even when requests
 * race.
 */
export async function claimWordsDeferredForAi(ownerId: string, wordIds?: string[]): Promise<string[]> {
  if (!aiStatus().configured) return [];
  let q = adminClient()
    .from("words")
    .update({ enrichment_note: null })
    .eq("owner_id", ownerId)
    .eq("enrichment_status", "queued")
    .eq("enrichment_note", NOTE_AI_NOT_CONFIGURED);
  if (wordIds?.length) q = q.in("id", wordIds);
  const { data, error } = await q.select("id");
  if (error) throw error;
  return (data ?? []).map((w) => w.id);
}

/** Retry words that were deferred because AI was not configured or quota was hit. */
export async function requeueDeferred(ownerId?: string) {
  let q = adminClient().from("words").select("id, owner_id").eq("enrichment_status", "queued").in("enrichment_note", [NOTE_AI_NOT_CONFIGURED, NOTE_QUOTA]).limit(1000);
  if (ownerId) q = q.eq("owner_id", ownerId);
  const { data } = await q;
  const byOwner = new Map<string, string[]>();
  for (const w of data ?? []) byOwner.set(w.owner_id, [...(byOwner.get(w.owner_id) ?? []), w.id]);
  for (const [owner, ids] of byOwner) {
    await adminClient().from("words").update({ enrichment_note: null }).in("id", ids);
    await queueEnrichmentJobs(owner, ids);
  }
  return data?.length ?? 0;
}
