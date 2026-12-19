/** Bulk paste parsing (pure, safe for the browser). */
export interface ImportRow {
  row: number;
  text: string;
  meaning?: string;
  notes?: string;
  context?: string;
  tags?: string[];
}

const PAIR_SEPARATORS = [/\s+[–—-]\s+/, /\s*\t\s*/, /\s*:\s+/, /\s+=\s+/];

/**
 * Bulk paste: words separated by commas, new lines or tabs; "word – meaning"
 * pairs are detected per line.
 */
export function parseBulkPaste(input: string): ImportRow[] {
  const rows: ImportRow[] = [];
  const lines = input.replace(/\r\n?/g, "\n").split("\n");
  let rowNo = 0;
  for (const rawLine of lines) {
    const line = rawLine.trim();
    rowNo++;
    if (!line) continue;
    let pair: [string, string] | null = null;
    for (const sep of PAIR_SEPARATORS) {
      const m = sep.exec(line);
      if (!m) continue;
      const left = line.slice(0, m.index).trim();
      const right = line.slice(m.index + m[0].length).trim();
      // Only treat as a pair when the left side looks like a word/phrase (<= 4 tokens).
      if (left && right && left.split(/\s+/).length <= 4 && !left.includes(",")) {
        pair = [left, right];
        break;
      }
    }
    if (pair) {
      rows.push({ row: rowNo, text: pair[0], meaning: pair[1] });
      continue;
    }
    for (const part of line.split(/[,;\t]/)) {
      if (part.trim()) rows.push({ row: rowNo, text: part });
    }
  }
  return rows;
}

