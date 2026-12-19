import type { EngineWord } from "@/lib/practice/types";

let n = 0;
export function word(
  text: string,
  definition: string,
  opts: Partial<{
    pos: string;
    synonyms: string[];
    antonyms: string[];
    examples: { text: string; targetForm: string }[];
    listId: string;
    difficulty: "easy" | "medium" | "hard";
    collocations: string[];
    extraSenses: { definition: string; pos?: string; examples?: { text: string; targetForm: string }[] }[];
    confidence: number;
  }> = {},
): EngineWord {
  n++;
  const id = `w${n}-${text}`;
  return {
    id,
    text,
    language: "en",
    listId: opts.listId ?? "list-a",
    difficulty: opts.difficulty ?? "medium",
    cefr: null,
    ready: true,
    collocations: opts.collocations ?? [],
    wordFamily: [],
    senses: [
      {
        id: `${id}-s1`,
        key: "s1",
        partOfSpeech: opts.pos ?? "adjective",
        definition,
        confidence: opts.confidence ?? 0.95,
        isContextSense: false,
        synonyms: opts.synonyms ?? [],
        antonyms: opts.antonyms ?? [],
        examples: opts.examples ?? [{ text: `This is a ${text} example sentence.`, targetForm: text }],
      },
      ...(opts.extraSenses ?? []).map((s, i) => ({
        id: `${id}-s${i + 2}`,
        key: `s${i + 2}`,
        partOfSpeech: s.pos ?? opts.pos ?? "adjective",
        definition: s.definition,
        confidence: 0.9,
        isContextSense: false,
        synonyms: [],
        antonyms: [],
        examples: s.examples ?? [],
      })),
    ],
  };
}

export function samplePool(): EngineWord[] {
  return [
    word("ephemeral", "Lasting for only a very short time.", {
      synonyms: ["fleeting", "transient"],
      antonyms: ["permanent"],
      examples: [{ text: "Fame on social media is often ephemeral.", targetForm: "ephemeral" }],
      difficulty: "hard",
    }),
    word("candid", "Truthful and straightforward.", {
      synonyms: ["frank", "honest"],
      antonyms: ["guarded"],
      examples: [{ text: "Thank you for your candid feedback.", targetForm: "candid" }],
      collocations: ["candid conversation"],
    }),
    word("meticulous", "Very careful and precise.", {
      synonyms: ["careful", "thorough"],
      antonyms: ["careless"],
      examples: [{ text: "She kept meticulous records.", targetForm: "meticulous" }],
    }),
    word("resilient", "Able to recover quickly from difficulty.", {
      synonyms: ["tough", "hardy"],
      antonyms: ["fragile"],
      examples: [{ text: "Children are often resilient after a setback.", targetForm: "resilient" }],
    }),
    word("gregarious", "Enjoying the company of others.", {
      synonyms: ["sociable", "outgoing"],
      antonyms: ["reclusive"],
      examples: [{ text: "Her gregarious personality made her popular.", targetForm: "gregarious" }],
    }),
    word("pragmatic", "Dealing with problems in a practical way.", {
      synonyms: ["practical", "realistic"],
      antonyms: ["idealistic"],
      examples: [{ text: "We need a pragmatic approach.", targetForm: "pragmatic" }],
    }),
    word("decision", "A choice that you make after thinking.", {
      pos: "noun",
      synonyms: ["choice", "resolution"],
      examples: [{ text: "We made a decision to leave early.", targetForm: "decision" }],
      collocations: ["make a decision", "difficult decision"],
    }),
    word("bank", "An organisation that keeps and lends money.", {
      pos: "noun",
      examples: [{ text: "She opened an account at the bank.", targetForm: "bank" }],
      extraSenses: [{ definition: "The land along the side of a river.", examples: [{ text: "We sat on the bank of the river.", targetForm: "bank" }] }],
    }),
  ];
}
