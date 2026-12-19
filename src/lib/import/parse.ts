import Papa from "papaparse";
import { cleanText, normalizeKey } from "@/lib/text/normalize";
import { suggestBaseForm } from "@/lib/text/inflection";
import { parseBulkPaste, type ImportRow } from "./paste";

export { parseBulkPaste };

/**
 * Vocabulary input parsing and validation (section 5.1).
 */
export type { ImportRow };

export interface RejectedRow {
  row: number;
  value: string;
  reason: string;
}

export interface ValidatedImport {
  rows: (ImportRow & { normalized: string; suggestedBase: string | null })[];
  rejected: RejectedRow[];
  duplicatesMerged: number;
}

export const IMPORT_LIMITS = {
  maxBytes: 5 * 1024 * 1024,
  maxRows: 2000,
  maxWordLength: 100,
  maxMeaningLength: 1000,
};

/** Plain text: one word or pair per line. */
export function parsePlainText(input: string): ImportRow[] {
  return parseBulkPaste(input);
}

export function parseCsv(content: string): string[][] {
  const result = Papa.parse<string[]>(content.replace(/^\uFEFF/, ""), { skipEmptyLines: "greedy" });
  return (result.data as string[][]).map((r) => r.map((c) => (c ?? "").toString()));
}

export async function parseXlsx(buffer: Buffer): Promise<string[][]> {
  const { readSheet } = await import("read-excel-file/node");
  const data = await readSheet(buffer);
  return (data as unknown[][]).map((row) => row.map((c) => (c === null || c === undefined ? "" : String(c))));
}

export type ColumnKey = "word" | "meaning" | "notes" | "context" | "tags" | "ignore";

const HEADER_GUESSES: Record<Exclude<ColumnKey, "ignore">, RegExp> = {
  word: /^(word|term|vocab|vocabulary|headword|expression|phrase)s?$/i,
  meaning: /^(meaning|definition|translation|gloss|sense)s?$/i,
  notes: /^(note|notes|comment|comments|memo)$/i,
  context: /^(context|sentence|example|quote|usage)s?$/i,
  tags: /^(tag|tags|label|labels|category|categories)$/i,
};

/** Guess a column mapping from the first row. */
export function guessMapping(firstRow: string[]): { mapping: ColumnKey[]; hasHeader: boolean } {
  const mapping: ColumnKey[] = firstRow.map(() => "ignore");
  let hits = 0;
  firstRow.forEach((cell, i) => {
    for (const [key, re] of Object.entries(HEADER_GUESSES)) {
      if (re.test(cell.trim()) && !mapping.includes(key as ColumnKey)) {
        mapping[i] = key as ColumnKey;
        hits++;
        break;
      }
    }
  });
  if (hits > 0 && mapping.includes("word")) return { mapping, hasHeader: true };
  // No header: first column is the word, second the meaning.
  return {
    mapping: firstRow.map((_, i) => (i === 0 ? "word" : i === 1 ? "meaning" : "ignore")),
    hasHeader: false,
  };
}

export function applyMapping(table: string[][], mapping: ColumnKey[], hasHeader: boolean): ImportRow[] {
  const rows: ImportRow[] = [];
  table.forEach((cells, i) => {
    if (hasHeader && i === 0) return;
    const get = (k: ColumnKey) => {
      const idx = mapping.indexOf(k);
      return idx >= 0 ? (cells[idx] ?? "").trim() : "";
    };
    const tags = get("tags");
    rows.push({
      row: i + 1,
      text: get("word"),
      meaning: get("meaning") || undefined,
      notes: get("notes") || undefined,
      context: get("context") || undefined,
      tags: tags ? tags.split(/[,;|]/).map((t) => cleanText(t)).filter(Boolean).slice(0, 10) : undefined,
    });
  });
  return rows;
}

export function validateRows(rows: ImportRow[], opts: { language?: string; maxRows?: number } = {}): ValidatedImport {
  const language = opts.language ?? "en";
  const maxRows = opts.maxRows ?? IMPORT_LIMITS.maxRows;
  const rejected: RejectedRow[] = [];
  const byKey = new Map<string, ImportRow & { normalized: string; suggestedBase: string | null }>();
  let duplicatesMerged = 0;

  for (const r of rows) {
    const text = cleanText(r.text ?? "");
    if (!text) {
      rejected.push({ row: r.row, value: r.text ?? "", reason: "Blank word" });
      continue;
    }
    if (text.length > IMPORT_LIMITS.maxWordLength) {
      rejected.push({ row: r.row, value: text.slice(0, 40) + "…", reason: `Longer than ${IMPORT_LIMITS.maxWordLength} characters` });
      continue;
    }
    if (!/[\p{L}\p{N}]/u.test(text)) {
      rejected.push({ row: r.row, value: text, reason: "Contains no letters" });
      continue;
    }
    const meaning = r.meaning ? cleanText(r.meaning).slice(0, IMPORT_LIMITS.maxMeaningLength) : undefined;
    const normalized = normalizeKey(text, language);
    const existing = byKey.get(normalized);
    if (existing) {
      duplicatesMerged++;
      existing.meaning = existing.meaning || meaning;
      existing.notes = existing.notes || r.notes;
      existing.context = existing.context || r.context;
      existing.tags = [...new Set([...(existing.tags ?? []), ...(r.tags ?? [])])];
      continue;
    }
    if (byKey.size >= maxRows) {
      rejected.push({ row: r.row, value: text, reason: `Import limit of ${maxRows} words reached` });
      continue;
    }
    byKey.set(normalized, {
      ...r,
      text,
      meaning,
      notes: r.notes ? cleanText(r.notes).slice(0, 2000) : undefined,
      context: r.context ? cleanText(r.context).slice(0, 1000) : undefined,
      normalized,
      suggestedBase: suggestBaseForm(text, language),
    });
  }
  return { rows: [...byKey.values()], rejected, duplicatesMerged };
}

export function detectFileKind(name: string): "csv" | "xlsx" | "txt" | null {
  const n = name.toLowerCase();
  if (n.endsWith(".csv")) return "csv";
  if (n.endsWith(".xlsx")) return "xlsx";
  if (n.endsWith(".txt")) return "txt";
  return null;
}
