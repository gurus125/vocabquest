/** Recorded enrichment fixtures for the mock provider and AI-contract tests. */
export interface MockFixture {
  ipa: string;
  difficulty: "easy" | "medium" | "hard";
  cefr: string;
  word_family: string[];
  memory_tip: string;
  senses: {
    sense_id: string;
    part_of_speech: string;
    definition: string;
    confidence?: number;
    synonyms: string[];
    antonyms: string[];
    collocations?: string[];
    examples: { text: string; target_form: string; cue?: string }[];
  }[];
}

export const MOCK_FIXTURES: Record<string, MockFixture> = {
  ephemeral: {
    ipa: "/ɪˈfem(ə)rəl/",
    difficulty: "hard",
    cefr: "C1",
    word_family: ["ephemerally", "ephemerality"],
    memory_tip: "Think 'a fever that lasts a day' – it is gone quickly.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Lasting for only a very short time.",
        synonyms: ["fleeting", "transient", "short-lived"],
        antonyms: ["permanent", "lasting"],
        collocations: ["ephemeral beauty", "ephemeral nature"],
        examples: [
          { text: "Fame on social media is often ephemeral.", target_form: "ephemeral" },
          { text: "The ephemeral beauty of the cherry blossom draws huge crowds.", target_form: "ephemeral" },
        ],
      },
    ],
  },
  bank: {
    ipa: "/bæŋk/",
    difficulty: "easy",
    cefr: "A2",
    word_family: ["banker", "banking"],
    memory_tip: "A bank keeps money; a river bank keeps water in.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "noun",
        definition: "An organisation that keeps and lends money.",
        synonyms: ["financial institution"],
        antonyms: [],
        collocations: ["bank account", "bank loan"],
        examples: [
          { text: "She opened an account at the bank last week.", target_form: "bank", cue: "account" },
          { text: "The bank approved their loan quickly.", target_form: "bank", cue: "loan" },
        ],
      },
      {
        sense_id: "s2",
        part_of_speech: "noun",
        definition: "The land along the side of a river.",
        synonyms: ["shore", "riverside"],
        antonyms: [],
        collocations: ["river bank", "steep bank"],
        examples: [
          { text: "We had a picnic on the bank of the river.", target_form: "bank", cue: "river" },
          { text: "Ducks gathered on the muddy bank.", target_form: "bank", cue: "muddy" },
        ],
      },
    ],
  },
  candid: {
    ipa: "/ˈkændɪd/",
    difficulty: "medium",
    cefr: "C1",
    word_family: ["candidly", "candour"],
    memory_tip: "A candid camera shows people as they really are.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Truthful and straightforward, even about uncomfortable things.",
        synonyms: ["frank", "honest", "open"],
        antonyms: ["guarded", "evasive"],
        collocations: ["candid conversation", "candid assessment"],
        examples: [
          { text: "Thank you for your candid feedback on the draft.", target_form: "candid" },
          { text: "He was candid about his mistakes.", target_form: "candid" },
        ],
      },
    ],
  },
  meticulous: {
    ipa: "/məˈtɪkjʊləs/",
    difficulty: "medium",
    cefr: "C1",
    word_family: ["meticulously", "meticulousness"],
    memory_tip: "Meticulous people measure every tiny detail.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Showing great attention to detail; very careful and precise.",
        synonyms: ["careful", "thorough", "precise"],
        antonyms: ["careless", "sloppy"],
        collocations: ["meticulous attention", "meticulous planning"],
        examples: [
          { text: "She kept meticulous records of every experiment.", target_form: "meticulous" },
          { text: "The restoration required meticulous planning.", target_form: "meticulous" },
        ],
      },
    ],
  },
  resilient: {
    ipa: "/rɪˈzɪlɪənt/",
    difficulty: "medium",
    cefr: "B2",
    word_family: ["resilience", "resiliently"],
    memory_tip: "Resilient things re-silently bounce back.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Able to recover quickly from difficult conditions.",
        synonyms: ["tough", "hardy", "adaptable"],
        antonyms: ["fragile", "vulnerable"],
        collocations: ["remarkably resilient", "resilient economy"],
        examples: [
          { text: "Children are often surprisingly resilient after a setback.", target_form: "resilient" },
          { text: "The town's economy proved resilient during the crisis.", target_form: "resilient" },
        ],
      },
    ],
  },
  gregarious: {
    ipa: "/ɡrɪˈɡeərɪəs/",
    difficulty: "hard",
    cefr: "C2",
    word_family: ["gregariously", "gregariousness"],
    memory_tip: "Greg goes to every party – he is gregarious.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Enjoying the company of other people; sociable.",
        synonyms: ["sociable", "outgoing", "convivial"],
        antonyms: ["shy", "reclusive"],
        collocations: ["gregarious nature", "gregarious personality"],
        examples: [
          { text: "Her gregarious personality made her popular at work.", target_form: "gregarious" },
          { text: "Dolphins are gregarious animals that live in groups.", target_form: "gregarious" },
        ],
      },
    ],
  },
  ubiquitous: {
    ipa: "/juːˈbɪkwɪtəs/",
    difficulty: "hard",
    cefr: "C1",
    word_family: ["ubiquity", "ubiquitously"],
    memory_tip: "'U-bi-quit-ous': you can't quit it – it's everywhere.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Present, appearing or found everywhere.",
        synonyms: ["omnipresent", "pervasive", "universal"],
        antonyms: ["rare", "scarce"],
        collocations: ["ubiquitous presence", "become ubiquitous"],
        examples: [
          { text: "Smartphones have become ubiquitous in modern life.", target_form: "ubiquitous" },
          { text: "Coffee shops are ubiquitous in the city centre.", target_form: "ubiquitous" },
        ],
      },
    ],
  },
  pragmatic: {
    ipa: "/præɡˈmætɪk/",
    difficulty: "medium",
    cefr: "C1",
    word_family: ["pragmatism", "pragmatically", "pragmatist"],
    memory_tip: "Pragmatic people focus on what practically works.",
    senses: [
      {
        sense_id: "s1",
        part_of_speech: "adjective",
        definition: "Dealing with problems in a sensible, practical way.",
        synonyms: ["practical", "realistic", "sensible"],
        antonyms: ["idealistic", "impractical"],
        collocations: ["pragmatic approach", "pragmatic solution"],
        examples: [
          { text: "We need a pragmatic approach to this budget problem.", target_form: "pragmatic" },
          { text: "She was pragmatic about what the team could achieve.", target_form: "pragmatic" },
        ],
      },
    ],
  },
};
