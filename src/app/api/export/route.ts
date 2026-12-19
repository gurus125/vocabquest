import { getSessionUser, getProfile, userClock } from "@/lib/auth";
import { adminClient } from "@/lib/supabase/admin";
import { deriveStatus, type ProgressRow } from "@/lib/srs/scheduler";
import type { LearningStatus } from "@/lib/srs/scheduler";

export const dynamic = "force-dynamic";

/** Neutralise spreadsheet formulas (CSV injection) and quote every cell. */
function cell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

/** Download the signed-in user's own data (section 16: export). */
export async function GET(req: Request) {
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const profile = await getProfile(user.id);
  if (!profile) return Response.json({ error: "unauthorized" }, { status: 401 });
  const format = new URL(req.url).searchParams.get("format") === "json" ? "json" : "csv";
  const db = adminClient();
  const uid = user.id;
  const [lists, words, senses, synonyms, antonyms, examples, extras, progress] = await Promise.all([
    db.from("vocabulary_lists").select("id, name, description, created_at").eq("owner_id", uid),
    db.from("words").select("id, list_id, text, language, context_sentence, source, user_meaning, user_notes, favourite, tags, status_override, created_at").eq("owner_id", uid).order("created_at").limit(20000),
    db.from("word_senses").select("id, word_id, position, part_of_speech, definition, register, usage_note, is_context_sense, edited_by_user").eq("owner_id", uid).order("position").limit(50000),
    db.from("word_synonyms").select("sense_id, text").eq("owner_id", uid).limit(100000),
    db.from("word_antonyms").select("sense_id, text").eq("owner_id", uid).limit(100000),
    db.from("word_examples").select("sense_id, text, source").eq("owner_id", uid).limit(100000),
    db.from("word_extras").select("word_id, ipa, collocations, word_family, memory_tip, etymology, translation_lang, translation, difficulty, cefr").eq("owner_id", uid).limit(20000),
    db.from("word_progress").select("*").eq("owner_id", uid).limit(20000),
  ]);
  const listName = new Map((lists.data ?? []).map((l) => [l.id, l.name]));
  const sensesByWord = new Map<string, NonNullable<typeof senses.data>>();
  for (const s of senses.data ?? []) sensesByWord.set(s.word_id, [...(sensesByWord.get(s.word_id) ?? []), s]);
  const progressByWord = new Map((progress.data ?? []).map((p) => [p.word_id, p]));
  const date = (await userClock(profile)).today;

  if (format === "csv") {
    const header = ["word", "collection", "part_of_speech", "meaning", "my_meaning", "context_sentence", "notes", "status", "favourite", "accuracy", "next_review", "added"];
    const lines = [header.map(cell).join(",")];
    for (const w of words.data ?? []) {
      const first = sensesByWord.get(w.id)?.[0];
      const p = progressByWord.get(w.id);
      const status: LearningStatus = deriveStatus((p as ProgressRow | undefined) ?? null, w.status_override as LearningStatus | null);
      lines.push(
        [
          w.text,
          listName.get(w.list_id) ?? "",
          first?.part_of_speech ?? "",
          first?.definition ?? "",
          w.user_meaning ?? "",
          w.context_sentence ?? "",
          w.user_notes ?? "",
          status,
          w.favourite ? "yes" : "no",
          p && p.attempts ? Math.round(p.accuracy * 100) + "%" : "",
          p && p.reps > 0 ? p.due_at : "",
          w.created_at,
        ]
          .map(cell)
          .join(","),
      );
    }
    return new Response("\uFEFF" + lines.join("\r\n"), {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="vocabquest-words-${date}.csv"`,
        "cache-control": "no-store",
      },
    });
  }

  const bySense = <T extends { sense_id: string }>(rows: T[] | null) => {
    const m = new Map<string, T[]>();
    for (const r of rows ?? []) m.set(r.sense_id, [...(m.get(r.sense_id) ?? []), r]);
    return m;
  };
  const syn = bySense(synonyms.data);
  const ant = bySense(antonyms.data);
  const ex = bySense(examples.data);
  const extrasByWord = new Map((extras.data ?? []).map((e) => [e.word_id, e]));
  const body = {
    exported_at: new Date().toISOString(),
    profile: {
      display_name: profile.display_name,
      timezone: profile.timezone,
      purpose: profile.purpose,
      daily_goal: { type: profile.daily_goal_type, value: profile.daily_goal_value },
      new_words_per_day: profile.new_words_per_day,
    },
    collections: lists.data ?? [],
    words: (words.data ?? []).map((w) => ({
      ...w,
      collection: listName.get(w.list_id) ?? null,
      senses: (sensesByWord.get(w.id) ?? []).map((s) => ({
        part_of_speech: s.part_of_speech,
        definition: s.definition,
        register: s.register,
        usage_note: s.usage_note,
        is_context_sense: s.is_context_sense,
        edited_by_user: s.edited_by_user,
        synonyms: (syn.get(s.id) ?? []).map((x) => x.text),
        antonyms: (ant.get(s.id) ?? []).map((x) => x.text),
        examples: (ex.get(s.id) ?? []).map((x) => ({ text: x.text, source: x.source })),
      })),
      extras: extrasByWord.get(w.id) ?? null,
      progress: progressByWord.get(w.id) ?? null,
    })),
  };
  return new Response(JSON.stringify(body, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="vocabquest-export-${date}.json"`,
      "cache-control": "no-store",
    },
  });
}
