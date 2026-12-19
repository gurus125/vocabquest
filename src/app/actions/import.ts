"use server";

import { z } from "zod";
import { after } from "next/server";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { runAction, UserError, reportError, type ActionResult } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { getConfig } from "@/lib/config";
import {
  applyMapping,
  detectFileKind,
  guessMapping,
  parseBulkPaste,
  parseCsv,
  parsePlainText,
  parseXlsx,
  validateRows,
  type ColumnKey,
  type ImportRow,
  type RejectedRow,
} from "@/lib/import/parse";
import { assertListOwner, findCrossCollectionDuplicates, getOrCreateDefaultList, insertWords, type DuplicateInfo } from "@/server/vocabulary";
import { startEnrichment } from "@/server/enrichment";

export type ParsedUpload =
  | { kind: "table"; fileName: string; table: string[][]; mapping: ColumnKey[]; hasHeader: boolean }
  | { kind: "rows"; fileName: string; rows: ImportRow[] };

/** Step 1: read an uploaded CSV/XLSX/TXT file or pasted text. */
export async function parseUpload(form: FormData): Promise<ActionResult<ParsedUpload>> {
  return runAction("parseUpload", async () => {
    const { user } = await requireProfile();
    await rateLimit(user.id, "import");
    const cfg = await getConfig();
    const pasted = form.get("text");
    if (typeof pasted === "string" && pasted.trim()) {
      if (pasted.length > cfg.quotas.import_max_bytes) throw new UserError("That's too much text – split it into smaller pastes.");
      return { kind: "rows" as const, fileName: "Pasted text", rows: parseBulkPaste(pasted) };
    }
    const file = form.get("file");
    if (!(file instanceof File) || file.size === 0) throw new UserError("Choose a file to import.");
    if (file.size > cfg.quotas.import_max_bytes) throw new UserError(`Files can be up to ${Math.round(cfg.quotas.import_max_bytes / 1024 / 1024)} MB.`);
    const kind = detectFileKind(file.name);
    if (!kind) throw new UserError("Use a .csv, .xlsx or .txt file.");
    const buf = Buffer.from(await file.arrayBuffer());
    if (kind === "txt") {
      return { kind: "rows" as const, fileName: file.name, rows: parsePlainText(buf.toString("utf8")) };
    }
    let table: string[][];
    try {
      table = kind === "csv" ? parseCsv(buf.toString("utf8")) : await parseXlsx(buf);
    } catch {
      throw new UserError("We couldn't read that file. Check it isn't password-protected or corrupted.");
    }
    table = table.filter((r) => r.some((c) => String(c ?? "").trim())).map((r) => r.map((c) => String(c ?? "")).slice(0, 12));
    if (table.length === 0) throw new UserError("That file is empty.");
    if (table.length > cfg.quotas.import_max_rows + 1) {
      table = table.slice(0, cfg.quotas.import_max_rows + 1);
    }
    const g = guessMapping(table[0]);
    return { kind: "table" as const, fileName: file.name, table, mapping: g.mapping, hasHeader: g.hasHeader };
  });
}

const RowSchema = z.object({
  row: z.number().int(),
  text: z.string().max(5000),
  meaning: z.string().max(5000).optional(),
  notes: z.string().max(5000).optional(),
  context: z.string().max(5000).optional(),
  tags: z.array(z.string().max(60)).max(20).optional(),
});
const MappingSchema = z.array(z.enum(["word", "meaning", "notes", "context", "tags", "ignore"])).max(12);
const SourceSchema = z.union([
  z.object({ kind: z.literal("rows"), rows: z.array(RowSchema).max(5000) }),
  z.object({ kind: z.literal("table"), table: z.array(z.array(z.string().max(5000)).max(12)).max(2001), mapping: MappingSchema, hasHeader: z.boolean() }),
]);

function rowsFrom(source: z.infer<typeof SourceSchema>): ImportRow[] {
  if (source.kind === "rows") return source.rows;
  if (!source.mapping.includes("word")) throw new UserError("Choose which column holds the words.");
  return applyMapping(source.table, source.mapping as ColumnKey[], source.hasHeader);
}

export interface ImportReview {
  valid: number;
  rejected: RejectedRow[];
  duplicatesMerged: number;
  alreadyElsewhere: DuplicateInfo[];
  baseFormSuggestions: { row: number; text: string; base: string }[];
  sample: { text: string; meaning?: string }[];
}

/** Step 2: validate rows and show what will happen before anything is saved. */
export async function reviewImport(input: { listId: string | null; source: unknown }): Promise<ActionResult<ImportReview>> {
  return runAction("reviewImport", async () => {
    const { user } = await requireProfile();
    const cfg = await getConfig();
    const source = SourceSchema.parse(input.source);
    const listId = input.listId ? z.uuid().parse(input.listId) : await getOrCreateDefaultList(user.id);
    await assertListOwner(user.id, listId);
    const v = validateRows(rowsFrom(source), { maxRows: cfg.quotas.import_max_rows });
    const dups = await findCrossCollectionDuplicates(user.id, listId, v.rows.map((r) => r.normalized));
    return {
      valid: v.rows.length,
      rejected: v.rejected.slice(0, 200),
      duplicatesMerged: v.duplicatesMerged,
      alreadyElsewhere: dups.slice(0, 200),
      baseFormSuggestions: v.rows.filter((r) => r.suggestedBase).slice(0, 200).map((r) => ({ row: r.row, text: r.text, base: r.suggestedBase! })),
      sample: v.rows.slice(0, 8).map((r) => ({ text: r.text, meaning: r.meaning })),
    };
  });
}

/** Step 3: save the words and start building their profiles in the background. */
export async function commitImport(input: {
  listId: string | null;
  source: unknown;
  resolution: "skip" | "add" | "move";
  useBaseFormRows: number[];
}): Promise<ActionResult<{ listId: string; added: number; alreadyInCollection: number; skippedDuplicates: number; moved: number; rejected: number; wordIds: string[] }>> {
  return runAction("commitImport", async () => {
    const { user } = await requireProfile();
    await rateLimit(user.id, "import");
    const cfg = await getConfig();
    const source = SourceSchema.parse(input.source);
    const resolution = z.enum(["skip", "add", "move"]).parse(input.resolution);
    const useBase = new Set(z.array(z.number().int()).max(5000).parse(input.useBaseFormRows ?? []));
    const listId = input.listId ? z.uuid().parse(input.listId) : await getOrCreateDefaultList(user.id);
    await assertListOwner(user.id, listId);
    const v = validateRows(rowsFrom(source), { maxRows: cfg.quotas.import_max_rows });
    if (v.rows.length === 0) throw new UserError("There are no valid words to import.");
    const words = v.rows.map((r) => ({
      text: useBase.has(r.row) && r.suggestedBase ? r.suggestedBase : r.text,
      meaning: r.meaning,
      notes: r.notes,
      context: r.context,
      tags: r.tags,
    }));
    const result = await insertWords(user.id, listId, words, { resolution, method: "import" });
    if (result.addedIds.length) {
      after(async () => {
        try {
          await startEnrichment(user.id, result.addedIds);
        } catch (err) {
          await reportError(err, { area: "import_enrichment" });
        }
      });
    }
    revalidatePath("/vocabulary", "layout");
    return {
      listId,
      added: result.addedIds.length,
      alreadyInCollection: result.alreadyInCollection,
      skippedDuplicates: result.skippedDuplicates,
      moved: result.moved,
      rejected: v.rejected.length,
      wordIds: result.addedIds,
    };
  });
}
