import { describe, expect, it } from "vitest";
import { applyMapping, guessMapping, parseBulkPaste, parseCsv, validateRows } from "@/lib/import/parse";
import { BatchSchema, checkEntry, statusForEntry, toLexiconPayload, fromLexiconPayload, type EnrichmentEntry } from "@/lib/ai/schema";
import goodBatch from "../fixtures/ai/good-batch.json";
import uncertain from "../fixtures/ai/uncertain.json";
import malformed from "../fixtures/ai/malformed.json";

describe("bulk paste and import validation (section 5.1)", () => {
  it("splits on commas, new lines and tabs and detects word – meaning pairs", () => {
    const rows = parseBulkPaste("ephemeral, candid\nbank – a place for money\nresilient: able to recover\n\nlucid");
    expect(rows.map((r) => r.text)).toEqual(["ephemeral", " candid", "bank", "resilient", "lucid"]);
    expect(rows[2].meaning).toBe("a place for money");
    expect(rows[3].meaning).toBe("able to recover");
  });
  it("rejects blanks, merges duplicates and suggests base forms", () => {
    const v = validateRows([
      { row: 1, text: " Running " },
      { row: 2, text: "" },
      { row: 3, text: "running", meaning: "moving fast" },
      { row: 4, text: "!!!" },
      { row: 5, text: "Café" },
    ]);
    expect(v.rows.map((r) => r.text)).toEqual(["Running", "Café"]);
    expect(v.rows[0].meaning).toBe("moving fast");
    expect(v.rows[0].suggestedBase).toBe("run");
    expect(v.duplicatesMerged).toBe(1);
    expect(v.rejected.map((r) => r.reason)).toEqual(["Blank word", "Contains no letters"]);
  });
  it("enforces the row limit with a per-row reason", () => {
    const rows = Array.from({ length: 5 }, (_, i) => ({ row: i + 1, text: `word${i}` }));
    const v = validateRows(rows, { maxRows: 3 });
    expect(v.rows).toHaveLength(3);
    expect(v.rejected).toHaveLength(2);
  });
  it("parses CSV with a header and maps columns", () => {
    const table = parseCsv("Word,Definition,Context,Tags\nbank,place for money,\"At the bank, she paid\",finance;basics\n");
    const { mapping, hasHeader } = guessMapping(table[0]);
    expect(hasHeader).toBe(true);
    expect(mapping).toEqual(["word", "meaning", "context", "tags"]);
    const rows = applyMapping(table, mapping, hasHeader);
    expect(rows[0]).toMatchObject({ text: "bank", meaning: "place for money", context: "At the bank, she paid", tags: ["finance", "basics"] });
  });
  it("treats headerless CSV as word, meaning", () => {
    const { mapping, hasHeader } = guessMapping(["ephemeral", "short-lived"]);
    expect(hasHeader).toBe(false);
    expect(mapping).toEqual(["word", "meaning"]);
  });
});

describe("AI contract (section 13.2) – recorded fixtures, no live calls", () => {
  it("accepts a good batch and keeps it ready", () => {
    const parsed = BatchSchema.parse(goodBatch);
    const e = parsed.entries[0];
    const c = checkEntry(e, "bank", "en");
    expect(c.ok).toBe(true);
    expect(statusForEntry(c.cleaned!, c.warnings, true)).toBe("ready");
    expect(c.cleaned!.context_sense_id).toBe("s2");
  });
  it("marks uncertain / multi-sense-without-context-pick as needs_review", () => {
    const e = BatchSchema.parse(uncertain).entries[0];
    const c = checkEntry(e, e.word, "en");
    expect(c.ok).toBe(true);
    expect(statusForEntry(c.cleaned!, c.warnings, false)).toBe("needs_review");
  });
  it("drops examples that do not contain their target form and adds antonym note", () => {
    const e = structuredClone(BatchSchema.parse(goodBatch).entries[0]) as EnrichmentEntry;
    e.senses[0].examples.push({ text: "This sentence lacks the word entirely.", target_form: "bank" });
    e.senses[0].antonyms = [];
    e.senses[0].antonym_note = null;
    const c = checkEntry(e, "bank", "en");
    expect(c.cleaned!.senses[0].examples.every((x) => x.text.includes("bank"))).toBe(true);
    expect(c.cleaned!.senses[0].antonym_note).toBe("No direct antonym.");
  });
  it("rejects malformed output", () => {
    expect(BatchSchema.safeParse(malformed).success).toBe(false);
  });
  it("rejects entries with no senses", () => {
    const e = { ...BatchSchema.parse(goodBatch).entries[0], senses: [] };
    expect(checkEntry(e, "bank", "en").ok).toBe(false);
  });
  it("round-trips through the shared lexicon payload without user-specific fields", () => {
    const e = BatchSchema.parse(goodBatch).entries[0];
    const p = toLexiconPayload(e);
    expect(p).not.toHaveProperty("context_sense_id");
    expect(p.translations).toEqual({ hi: "बैंक" });
    const back = fromLexiconPayload(p, 3);
    expect(back.input_index).toBe(3);
    expect(back.context_sense_id).toBeNull();
  });
});
