import { answerKey, findWholeWord } from "@/lib/text/normalize";
import { sharesStem } from "@/lib/text/inflection";
import { shuffle, type Rng } from "@/lib/random";
import { COLLOCATE_POOLS } from "./common-words";
import { pickDistractors } from "./distractors";
import { BLANK, validateQuestion } from "./validator";
import {
  TEMPLATE_VERSION,
  type BuiltQuestion,
  type Difficulty,
  type EngineSense,
  type EngineWord,
  type Option,
  type QuestionType,
} from "./types";

/**
 * Template question engine (section 6.2). Questions are built from stored
 * sense data – no AI call – and every question runs through the validator.
 */
export interface GenerateOptions {
  difficulty: Difficulty;
  allowedTypes: QuestionType[];
  /** Languages the client can speak with a device voice (listen_spell). */
  ttsLanguages: string[];
  rng: Rng;
}

const TYPE_WEIGHTS: Record<Difficulty, Partial<Record<QuestionType, number>>> = {
  easy: { meaning_mcq: 5, reverse_mcq: 4, synonym_mcq: 3, fill_blank: 3, antonym_mcq: 1.5, type_word: 1, which_sense: 1, collocation: 1, odd_one_out: 2 },
  medium: { fill_blank: 4, reverse_mcq: 3, meaning_mcq: 3, synonym_mcq: 3, type_word: 2.5, antonym_mcq: 2, which_sense: 2, collocation: 2, listen_spell: 1, odd_one_out: 2 },
  hard: { type_word: 4, fill_blank: 4, synonym_mcq: 2.5, antonym_mcq: 2.5, which_sense: 2, collocation: 2, reverse_mcq: 1.5, meaning_mcq: 1, listen_spell: 2, odd_one_out: 2 },
};

/** Groups of partners that are often interchangeable – never offered against each other. */
const COLLOCATE_GROUPS: string[][] = [
  ["make", "take", "do", "have", "give", "get"],
  ["big", "large", "great", "high"],
  ["strong", "heavy"],
  ["deeply", "highly", "strongly", "greatly", "fully"],
  ["in", "on", "at"],
];
const DETERMINERS = new Set(["a", "an", "the", "one's", "someone's", "something", "someone", "sth", "sb", "your", "my", "his", "her", "their", "our"]);

export function chooseSense(word: EngineWord, rng: Rng): EngineSense | null {
  if (word.senses.length === 0) return null;
  const ctx = word.senses.find((s) => s.isContextSense);
  if (ctx) return ctx;
  const confident = word.senses.filter((s) => s.confidence >= 0.6);
  const list = confident.length ? confident : word.senses;
  // Prefer the first (most common) sense but sometimes practise others.
  return rng() < 0.7 ? list[0] : list[Math.floor(rng() * list.length)];
}

function exampleWithTarget(sense: EngineSense, word: EngineWord): { text: string; target: string } | null {
  for (const ex of sense.examples) {
    const found = findWholeWord(ex.text, ex.targetForm) ?? findWholeWord(ex.text, word.text);
    if (found) return { text: ex.text, target: found.match };
  }
  return null;
}

/** Synonyms usable as answer options: not the word itself or a form of it. */
function cleanSynonyms(sense: EngineSense, word: EngineWord): string[] {
  const seen = new Set<string>([answerKey(word.text)]);
  const out: string[] = [];
  for (const s of sense.synonyms) {
    const k = answerKey(s);
    if (seen.has(k) || sharesStem(s, word.text) || /\s/.test(s.trim())) continue;
    seen.add(k);
    out.push(s);
  }
  return out;
}

function supports(type: QuestionType, word: EngineWord, sense: EngineSense, opts: GenerateOptions): boolean {
  switch (type) {
    case "meaning_mcq":
    case "reverse_mcq":
    case "type_word":
      return !!sense.definition && word.text.length <= 40;
    case "fill_blank":
      return !!exampleWithTarget(sense, word);
    case "synonym_mcq":
      return sense.synonyms.some((s) => !sharesStem(s, word.text) && answerKey(s) !== answerKey(word.text));
    case "antonym_mcq":
      return sense.antonyms.length > 0 && sense.confidence >= 0.7;
    case "which_sense":
      return word.senses.length >= 2 && !!exampleWithTarget(sense, word) && sense.id !== null;
    case "collocation":
      return word.collocations.some((c) => !!collocationPartner(c, word.text));
    case "listen_spell":
      return opts.ttsLanguages.some((l) => l.split("-")[0] === word.language.split("-")[0]) && word.text.length <= 30;
    case "odd_one_out":
      // The word and two synonyms belong together; a confident antonym is the odd one.
      return cleanSynonyms(sense, word).length >= 2 && sense.antonyms.length > 0 && sense.confidence >= 0.7 && !/\s/.test(word.text.trim());
    case "matching":
    case "rain_drop":
      return false; // built at session level
  }
}

function weightedOrder(types: QuestionType[], weights: Partial<Record<QuestionType, number>>, counts: Map<QuestionType, number>, rng: Rng): QuestionType[] {
  const remaining = [...types];
  const out: QuestionType[] = [];
  while (remaining.length) {
    const ws = remaining.map((t) => (weights[t] ?? 0.5) / (1 + (counts.get(t) ?? 0)));
    const total = ws.reduce((a, b) => a + b, 0);
    let r = rng() * total;
    let idx = 0;
    for (; idx < ws.length - 1; idx++) {
      r -= ws[idx];
      if (r <= 0) break;
    }
    out.push(remaining.splice(idx, 1)[0]);
  }
  return out;
}

function makeOptions(correct: string, distractors: string[], rng: Rng, lang?: string): { options: Option[]; correctId: string } {
  const items = shuffle([{ text: correct, correct: true }, ...distractors.map((d) => ({ text: d, correct: false }))], rng);
  const options = items.map((it, i) => ({ id: `o${i + 1}`, text: it.text, ...(lang ? { lang } : {}) }));
  const correctId = options[items.findIndex((it) => it.correct)].id;
  return { options, correctId };
}

function explanationFor(word: EngineWord, sense: EngineSense): string {
  const pos = sense.partOfSpeech ? ` (${sense.partOfSpeech})` : "";
  return `“${word.text}”${pos} means: ${sense.definition}`;
}

function firstExample(sense: EngineSense): string | null {
  return sense.examples[0]?.text ?? null;
}

export function collocationPartner(collocation: string, wordText: string): string | null {
  const tokens = collocation.toLowerCase().split(/\s+/).filter(Boolean);
  const w = wordText.toLowerCase();
  const idx = tokens.findIndex((t) => t === w || sharesStem(t, w));
  if (idx < 0) return null;
  const rest = tokens.filter((t, i) => i !== idx && !DETERMINERS.has(t));
  if (rest.length !== 1) return null;
  if (!/^[a-z'-]+$/.test(rest[0])) return null;
  return rest[0];
}

function collocateDistractors(partner: string, word: EngineWord, pool: EngineWord[], rng: Rng): string[] {
  const group = COLLOCATE_GROUPS.find((g) => g.includes(partner)) ?? [];
  const listed = new Set(
    word.collocations.map((c) => collocationPartner(c, word.text)).filter((x): x is string => !!x),
  );
  const forbidden = (c: string) => c === partner || group.includes(c) || listed.has(c) || sharesStem(c, partner);
  let source: string[] = [];
  for (const pool_ of Object.values(COLLOCATE_POOLS)) if (pool_.includes(partner)) source = pool_;
  if (source.length === 0) {
    source = pool.flatMap((w) => w.collocations.map((c) => collocationPartner(c, w.text)).filter((x): x is string => !!x));
  }
  return shuffle([...new Set(source.filter((c) => !forbidden(c)))], rng).slice(0, 3);
}

/** Build one question of a given type. Returns null if the word cannot support it. */
export function buildQuestion(
  type: QuestionType,
  word: EngineWord,
  sense: EngineSense,
  pool: EngineWord[],
  opts: GenerateOptions,
): BuiltQuestion | null {
  const { difficulty, rng } = opts;
  const base = {
    wordId: word.id,
    senseId: sense.id,
    wordIds: [word.id],
    templateVersion: TEMPLATE_VERSION,
    isFirstExposure: true,
    explanation: explanationFor(word, sense),
    example: firstExample(sense),
  };
  const pos = sense.partOfSpeech || undefined;

  switch (type) {
    case "meaning_mcq": {
      const d = pickDistractors({ target: word, sense, kind: "definition", pool, difficulty, count: 3, rng });
      if (d.length < 2) return null;
      const { options, correctId } = makeOptions(sense.definition, d.map((x) => x.definition), rng);
      return {
        ...base,
        type,
        prompt: { instruction: "What does this word mean?", word: word.text, wordLang: word.language, partOfSpeech: pos, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: sense.definition },
      };
    }
    case "reverse_mcq": {
      const d = pickDistractors({ target: word, sense, kind: "word", pool, difficulty, count: 3, rng });
      if (d.length < 2) return null;
      const { options, correctId } = makeOptions(word.text, d.map((x) => x.text), rng, word.language);
      return {
        ...base,
        type,
        prompt: { instruction: "Which word matches this definition?", definition: sense.definition, partOfSpeech: pos, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: word.text },
      };
    }
    case "fill_blank": {
      const ex = exampleWithTarget(sense, word);
      if (!ex) return null;
      const found = findWholeWord(ex.text, ex.target)!;
      const sentence = ex.text.slice(0, found.index) + BLANK + ex.text.slice(found.index + found.match.length);
      const typed = difficulty === "hard" || (difficulty === "medium" && rng() < 0.5);
      if (typed) {
        return {
          ...base,
          type,
          prompt: { instruction: "Type the missing word.", sentence, partOfSpeech: pos, mode: "typed", difficulty, wordLang: word.language, hint: difficulty === "medium" ? `Starts with “${ex.target[0]}”` : undefined },
          options: [],
          answer: { kind: "typed", target: ex.target, base: word.text, baseAsked: false, wordFamily: word.wordFamily, language: word.language, display: ex.target },
          example: ex.text,
        };
      }
      const d = pickDistractors({ target: word, sense, kind: "word", pool, difficulty, count: 3, rng });
      if (d.length < 2) return null;
      const differentForm = answerKey(ex.target) !== answerKey(word.text);
      const { options, correctId } = makeOptions(word.text, d.map((x) => x.text), rng, word.language);
      return {
        ...base,
        type,
        prompt: {
          instruction: differentForm ? "Choose the word that fits (it may need a different form)." : "Choose the word that completes the sentence.",
          sentence,
          mode: "options",
          difficulty,
          wordLang: word.language,
        },
        options,
        answer: { kind: "option", optionId: correctId, display: ex.target },
        example: ex.text,
      };
    }
    case "synonym_mcq": {
      const candidates = sense.synonyms.filter((s) => !sharesStem(s, word.text) && answerKey(s) !== answerKey(word.text));
      const syn = candidates[Math.floor(rng() * candidates.length)];
      if (!syn) return null;
      const d = pickDistractors({ target: word, sense, kind: "word", pool, difficulty, count: 3, rng, exclude: [syn] })
        .filter((x) => !sharesStem(x.text, syn));
      if (d.length < 2) return null;
      const { options, correctId } = makeOptions(syn, d.map((x) => x.text), rng, word.language);
      return {
        ...base,
        type,
        prompt: { instruction: "Which word is closest in meaning?", word: word.text, wordLang: word.language, definition: difficulty === "easy" ? sense.definition : undefined, partOfSpeech: pos, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: syn },
      };
    }
    case "antonym_mcq": {
      const ant = sense.antonyms[Math.floor(rng() * sense.antonyms.length)];
      if (!ant) return null;
      const d = pickDistractors({ target: word, sense, kind: "word", pool, difficulty, count: 3, rng, exclude: [ant, ...sense.antonyms] })
        .filter((x) => !sharesStem(x.text, ant) && !sense.antonyms.some((a) => answerKey(a) === answerKey(x.text)));
      if (d.length < 2) return null;
      const { options, correctId } = makeOptions(ant, d.map((x) => x.text), rng, word.language);
      return {
        ...base,
        type,
        prompt: { instruction: "Which word means the opposite?", word: word.text, wordLang: word.language, definition: difficulty === "easy" ? sense.definition : undefined, partOfSpeech: pos, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: ant },
      };
    }
    case "type_word": {
      const letters = [...word.text].length;
      const hint =
        difficulty === "easy" ? `${letters} letters, starts with “${word.text[0]}”` : difficulty === "medium" ? `Starts with “${word.text[0]}”` : undefined;
      return {
        ...base,
        type,
        prompt: { instruction: "Type the word that matches this definition.", definition: sense.definition, partOfSpeech: pos, hint, mode: "typed", difficulty, wordLang: word.language },
        options: [],
        answer: { kind: "typed", target: word.text, base: word.text, baseAsked: true, wordFamily: word.wordFamily, language: word.language, display: word.text },
      };
    }
    case "which_sense": {
      const ex = exampleWithTarget(sense, word);
      if (!ex) return null;
      const senses = word.senses.slice(0, 4);
      if (!senses.includes(sense)) senses[senses.length - 1] = sense;
      const items = shuffle(senses, rng);
      const options = items.map((s, i) => ({ id: `o${i + 1}`, text: s.definition }));
      const correctId = options[items.indexOf(sense)].id;
      return {
        ...base,
        type,
        prompt: { instruction: `Which meaning of “${word.text}” is used here?`, word: word.text, wordLang: word.language, sentence: ex.text, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: sense.definition },
        example: ex.text,
      };
    }
    case "collocation": {
      const usable = word.collocations.filter((c) => !!collocationPartner(c, word.text));
      const colloc = usable[Math.floor(rng() * usable.length)];
      if (!colloc) return null;
      const partner = collocationPartner(colloc, word.text)!;
      const d = collocateDistractors(partner, word, pool, rng);
      if (d.length < 2) return null;
      const found = findWholeWord(colloc, partner);
      if (!found) return null;
      const sentence = colloc.slice(0, found.index) + BLANK + colloc.slice(found.index + found.match.length);
      const { options, correctId } = makeOptions(partner, d, rng, word.language);
      return {
        ...base,
        type,
        prompt: { instruction: `Choose the natural word partner for “${word.text}”.`, word: word.text, wordLang: word.language, sentence, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: colloc },
        explanation: `We usually say “${colloc}”.`,
      };
    }
    case "odd_one_out": {
      const syns = shuffle(cleanSynonyms(sense, word), rng).slice(0, 2);
      const odd = sense.antonyms.find((a) => !sharesStem(a, word.text) && !syns.some((s) => sharesStem(a, s)));
      if (syns.length < 2 || !odd) return null;
      const items = shuffle(
        [
          { text: word.text, odd: false },
          ...syns.map((t) => ({ text: t, odd: false })),
          { text: odd, odd: true },
        ],
        rng,
      );
      const options = items.map((it, i) => ({ id: `o${i + 1}`, text: it.text, lang: word.language }));
      const correctId = options[items.findIndex((it) => it.odd)].id;
      const together = [word.text, ...syns].map((t) => `“${t}”`).join(", ").replace(/, ([^,]*)$/, " and $1");
      return {
        ...base,
        type,
        prompt: { instruction: "Which word is the odd one out?", definition: difficulty === "easy" ? sense.definition : undefined, partOfSpeech: pos, difficulty },
        options,
        answer: { kind: "option", optionId: correctId, display: odd },
        explanation: `${together} all mean: ${sense.definition}. “${odd}” means the opposite.`,
      };
    }
    case "listen_spell": {
      return {
        ...base,
        type,
        prompt: { instruction: "Listen, then type the word you hear.", speak: word.text, wordLang: word.language, mode: "typed", difficulty, hint: difficulty === "easy" ? `${[...word.text].length} letters` : undefined },
        options: [],
        answer: { kind: "typed", target: word.text, base: word.text, baseAsked: false, wordFamily: [], language: word.language, display: word.text },
      };
    }
    default:
      return null;
  }
}

/** Build a matching question from 4–5 words. */
export function buildMatching(words: EngineWord[], opts: GenerateOptions): BuiltQuestion | null {
  if (words.length < 4 || words.length > 5) return null;
  const rows = words.map((w) => ({ w, s: chooseSense(w, opts.rng) }));
  if (rows.some((r) => !r.s)) return null;
  const left: Option[] = rows.map((r, i) => ({ id: `l${i + 1}`, text: r.w.text, lang: r.w.language }));
  const rightItems = shuffle(rows.map((r, i) => ({ text: r.s!.definition, leftId: `l${i + 1}` })), opts.rng);
  const options: Option[] = rightItems.map((r, i) => ({ id: `r${i + 1}`, text: r.text }));
  const pairs: Record<string, string> = {};
  const display: Record<string, string> = {};
  rightItems.forEach((r, i) => {
    pairs[r.leftId] = `r${i + 1}`;
    display[r.leftId] = r.text;
  });
  return {
    type: "matching",
    prompt: { instruction: "Match each word to its meaning.", left, difficulty: opts.difficulty },
    options,
    wordId: null,
    senseId: null,
    wordIds: rows.map((r) => r.w.id),
    answer: { kind: "matching", pairs, display },
    explanation: rows.map((r) => `${r.w.text}: ${r.s!.definition}`).join("\n"),
    example: null,
    templateVersion: TEMPLATE_VERSION,
    isFirstExposure: true,
  };
}

/** Try the word's supported types in weighted order until one validates. */
export function questionForWord(
  word: EngineWord,
  pool: EngineWord[],
  sessionWords: EngineWord[],
  opts: GenerateOptions,
  counts: Map<QuestionType, number> = new Map(),
  excludeTypes: QuestionType[] = [],
): BuiltQuestion | null {
  const sense = chooseSense(word, opts.rng);
  if (!sense) return null;
  const types = opts.allowedTypes.filter((t) => t !== "matching" && !excludeTypes.includes(t) && supports(t, word, sense, opts));
  for (const type of weightedOrder(types, TYPE_WEIGHTS[opts.difficulty], counts, opts.rng)) {
    const q = buildQuestion(type, word, sense, pool, opts);
    if (!q) continue;
    const v = validateQuestion(q, { target: word, sense, sessionWords });
    if (v.ok) return q;
  }
  return null;
}

export interface GeneratedSession {
  questions: BuiltQuestion[];
  skippedWordIds: string[];
}

/**
 * Build a session from selected words (already ordered by the scheduler).
 * `count` is the number of questions wanted; a matching question (when
 * allowed) consumes 4 words.
 */
export function generateSession(selected: EngineWord[], pool: EngineWord[], count: number, opts: GenerateOptions): GeneratedSession {
  const questions: BuiltQuestion[] = [];
  const skipped: string[] = [];
  const counts = new Map<QuestionType, number>();
  const ready = selected.filter((w) => w.ready);
  let queue = [...ready];

  const wantMatching =
    opts.allowedTypes.includes("matching") && opts.difficulty !== "hard" && count >= 5 && ready.length >= count + 3;
  let matching: BuiltQuestion | null = null;
  if (wantMatching) {
    const group = queue.slice(count - 1, count + 3);
    matching = buildMatching(group, opts);
    if (matching && validateQuestion(matching, { target: null, sense: null, sessionWords: ready }).ok) {
      const ids = new Set(group.map((w) => w.id));
      queue = queue.filter((w) => !ids.has(w.id));
    } else {
      matching = null;
    }
  }

  const target = matching ? count - 1 : count;
  for (const word of queue) {
    if (questions.length >= target) break;
    const q = questionForWord(word, pool, ready, opts, counts);
    if (!q) {
      skipped.push(word.id);
      continue;
    }
    counts.set(q.type, (counts.get(q.type) ?? 0) + 1);
    questions.push(q);
  }
  if (matching) {
    // Put matching somewhere in the middle for variety.
    const at = Math.min(questions.length, Math.max(1, Math.floor(questions.length / 2)));
    questions.splice(at, 0, matching);
  }
  return { questions, skippedWordIds: skipped };
}
