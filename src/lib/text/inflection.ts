/**
 * Lightweight English inflection helpers (section 5.1 "detect probable
 * inflections" and section 6.4 "inflected form when a base form is asked").
 * Rule-based and conservative: it only *suggests* a base form, never forces it.
 */

const VOWELS = "aeiou";

const IRREGULAR: Record<string, string> = {
  went: "go", gone: "go", goes: "go", ran: "run", was: "be", were: "be", been: "be", is: "be", are: "be",
  had: "have", has: "have", did: "do", does: "do", done: "do", made: "make", took: "take", taken: "take",
  saw: "see", seen: "see", gave: "give", given: "give", came: "come", knew: "know", known: "know",
  thought: "think", brought: "bring", bought: "buy", caught: "catch", taught: "teach", found: "find",
  told: "tell", said: "say", left: "leave", felt: "feel", kept: "keep", held: "hold", stood: "stand",
  understood: "understand", wrote: "write", written: "write", spoke: "speak", spoken: "speak",
  chose: "choose", chosen: "choose", began: "begin", begun: "begin", drove: "drive", driven: "drive",
  rose: "rise", risen: "rise", fell: "fall", fallen: "fall", forgot: "forget", forgotten: "forget",
  children: "child", men: "man", women: "woman", mice: "mouse", feet: "foot", teeth: "tooth",
  geese: "goose", people: "person", better: "good", best: "good", worse: "bad", worst: "bad",
};

function isConsonant(ch: string | undefined): boolean {
  return !!ch && /[a-z]/.test(ch) && !VOWELS.includes(ch);
}

/** Possible base forms for an English word form (excluding the word itself). */
export function candidateBaseForms(form: string): string[] {
  const w = form.toLowerCase();
  const out = new Set<string>();
  if (IRREGULAR[w]) out.add(IRREGULAR[w]);
  if (w.length < 4) return [...out];

  if (w.endsWith("ies") && w.length > 4) out.add(w.slice(0, -3) + "y");
  else if (/(ches|shes|sses|xes|zes|oes)$/.test(w)) out.add(w.slice(0, -2));
  else if (w.endsWith("s") && !w.endsWith("ss") && !w.endsWith("us") && !w.endsWith("is")) out.add(w.slice(0, -1));

  if (w.endsWith("ied") && w.length > 4) out.add(w.slice(0, -3) + "y");
  else if (w.endsWith("ed") && w.length > 4) {
    const stem = w.slice(0, -2);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && isConsonant(stem[stem.length - 1]) && !/(ll|ss|ff|zz)$/.test(stem)) {
      out.add(stem.slice(0, -1));
    } else {
      out.add(stem);
      out.add(stem + "e");
    }
  }

  if (w.endsWith("ing") && w.length > 5) {
    const stem = w.slice(0, -3);
    if (stem.length >= 3 && stem[stem.length - 1] === stem[stem.length - 2] && isConsonant(stem[stem.length - 1]) && !/(ll|ss|ff|zz)$/.test(stem)) {
      out.add(stem.slice(0, -1));
    } else {
      out.add(stem);
      out.add(stem + "e");
    }
  }
  out.delete(w);
  return [...out];
}

/** Generate common inflected forms of an English base word. */
export function inflectionsOf(base: string): string[] {
  const b = base.toLowerCase();
  const out = new Set<string>();
  if (!/^[a-z]+$/.test(b) || b.length < 2) return [];
  const last = b[b.length - 1];
  const prev = b[b.length - 2];
  // plural / 3rd person
  if (last === "y" && isConsonant(prev)) out.add(b.slice(0, -1) + "ies");
  else if (/(s|x|z|ch|sh|o)$/.test(b)) out.add(b + "es");
  else out.add(b + "s");
  // past
  if (last === "e") out.add(b + "d");
  else if (last === "y" && isConsonant(prev)) out.add(b.slice(0, -1) + "ied");
  else out.add(b + "ed");
  // gerund
  if (last === "e" && b.length > 2 && !b.endsWith("ee")) out.add(b.slice(0, -1) + "ing");
  else out.add(b + "ing");
  // CVC doubling for short words (run -> running, stop -> stopped)
  if (b.length <= 4 && isConsonant(last) && !"wxy".includes(last) && VOWELS.includes(prev) && isConsonant(b[b.length - 3])) {
    out.add(b + last + "ed");
    out.add(b + last + "ing");
  }
  for (const [form, lemma] of Object.entries(IRREGULAR)) if (lemma === b) out.add(form);
  return [...out];
}

/** True if `form` is plausibly an inflection of `base` (or listed in its word family). */
export function isInflectionOf(form: string, base: string, family: string[] = []): boolean {
  const f = form.toLowerCase();
  const b = base.toLowerCase();
  if (f === b) return false;
  if (family.some((x) => x.toLowerCase() === f)) return true;
  return inflectionsOf(b).includes(f) || candidateBaseForms(f).includes(b);
}

/**
 * Suggest a base form for import (only for English, only when the result looks
 * like a real reduction). Returns null when no suggestion.
 */
export function suggestBaseForm(word: string, language = "en"): string | null {
  if (!language.startsWith("en")) return null;
  if (!/^[A-Za-z]+$/.test(word)) return null;
  const w = word.toLowerCase();
  if (IRREGULAR[w]) return IRREGULAR[w];
  if (/(ing|ed|ies)$/.test(w) && w.length >= 6) {
    const c = candidateBaseForms(w);
    return c[0] ?? null;
  }
  return null;
}

/** Crude stem used to stop distractors/answers sharing a stem with the target. */
export function roughStem(word: string): string {
  let w = word.toLowerCase().replace(/[^\p{L}]/gu, "");
  for (const suf of ["ationally", "ational", "ations", "ation", "ingly", "ness", "ments", "ment", "ities", "ity", "ally", "ings", "ing", "edly", "ied", "ies", "ed", "es", "ly", "er", "est", "al", "s"]) {
    if (w.length - suf.length >= 4 && w.endsWith(suf)) {
      w = w.slice(0, -suf.length);
      break;
    }
  }
  return w.slice(0, Math.max(4, Math.min(w.length, 6)));
}

export function sharesStem(a: string, b: string): boolean {
  const sa = roughStem(a);
  const sb = roughStem(b);
  if (sa.length < 4 || sb.length < 4) return a.toLowerCase() === b.toLowerCase();
  return sa === sb;
}
