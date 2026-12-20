import { z } from "zod";

/**
 * Languages the learner's device can speak, used to decide whether
 * listen-and-spell questions are possible. Browsers report one entry per
 * voice, and some (Edge on Windows) have voices for 70+ languages, so the
 * input is generous and is reduced to distinct base codes ("en", "fr").
 */
export function normalizeTtsLanguages(langs: readonly string[] | undefined): string[] {
  const out = new Set<string>();
  for (const lang of langs ?? []) {
    const base = lang.split(/[-_]/)[0]?.trim().toLowerCase() ?? "";
    if (/^[a-z]{2,3}$/.test(base)) out.add(base);
  }
  return [...out].slice(0, 200);
}

export const TtsLanguagesInput = z
  .array(z.string().max(40))
  .max(1000)
  .optional()
  .transform((langs) => normalizeTtsLanguages(langs));
