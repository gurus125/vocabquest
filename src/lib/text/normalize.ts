/**
 * Text normalisation shared by import, dedupe, lexicon cache and grading.
 * Section 5.1: trim, NFC, keep the original spelling the user typed.
 */

/** Trim, collapse internal whitespace and normalise to NFC. Keeps case. */
export function cleanText(input: string): string {
  return input.normalize("NFC").replace(/[\u200B-\u200D\uFEFF]/g, "").replace(/\s+/g, " ").trim();
}

/** Key used for duplicate detection and the shared lexicon cache. */
export function normalizeKey(input: string, language = "en"): string {
  return cleanText(input)
    .toLocaleLowerCase(language || "en")
    .replace(/[’‘`]/g, "'")
    .replace(/[‐‑‒–—]/g, "-");
}

/** Remove diacritics: "café" -> "cafe". */
export function stripAccents(input: string): string {
  return input.normalize("NFD").replace(/\p{Mn}+/gu, "").normalize("NFC");
}

/** Normalisation used for answer comparison (case and surrounding space ignored). */
export function answerKey(input: string, language = "en"): string {
  return normalizeKey(input, language).replace(/^[\s"'.,!?;:()]+|[\s"'.,!?;:()]+$/g, "");
}

/** Damerau–Levenshtein (optimal string alignment) distance. */
export function editDistance(a: string, b: string): number {
  const al = a.length;
  const bl = b.length;
  if (al === 0) return bl;
  if (bl === 0) return al;
  const d: number[][] = Array.from({ length: al + 1 }, () => new Array<number>(bl + 1).fill(0));
  for (let i = 0; i <= al; i++) d[i][0] = i;
  for (let j = 0; j <= bl; j++) d[0][j] = j;
  for (let i = 1; i <= al; i++) {
    for (let j = 1; j <= bl; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[al][bl];
}

/** Escape a string for use inside a RegExp. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Find `needle` in `haystack` as a whole word (Unicode-aware, case-insensitive).
 * Returns the index and the exact matched text, or null.
 */
export function findWholeWord(haystack: string, needle: string): { index: number; match: string } | null {
  if (!needle.trim()) return null;
  const re = new RegExp(`(^|[^\\p{L}\\p{N}'-])(${escapeRegExp(needle)})(?=$|[^\\p{L}\\p{N}'-])`, "iu");
  const m = re.exec(haystack);
  if (!m) return null;
  return { index: m.index + m[1].length, match: m[2] };
}

/** Script direction for a language code (used for `dir` attributes). */
export function textDirection(language: string): "rtl" | "ltr" {
  return /^(ar|he|fa|ur|yi|ps|sd|ug|dv)(-|$)/i.test(language) ? "rtl" : "ltr";
}
