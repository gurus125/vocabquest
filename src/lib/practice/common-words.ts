import type { Difficulty } from "./types";

/**
 * Curated common English words used as the last-resort distractor source
 * (section 6.5, fallback step 3: "common words from the shared lexicon at a
 * similar level"). Definitions are short learner-friendly glosses.
 */
export interface CommonWord {
  text: string;
  pos: "noun" | "verb" | "adjective" | "adverb";
  definition: string;
  level: Difficulty;
}

export const COMMON_WORDS: CommonWord[] = [
  // easy nouns
  { text: "journey", pos: "noun", definition: "An act of travelling from one place to another.", level: "easy" },
  { text: "habit", pos: "noun", definition: "Something you do regularly, often without thinking.", level: "easy" },
  { text: "border", pos: "noun", definition: "A line that separates two countries or areas.", level: "easy" },
  { text: "reward", pos: "noun", definition: "Something given in return for good work or behaviour.", level: "easy" },
  { text: "neighbour", pos: "noun", definition: "A person who lives next to or near you.", level: "easy" },
  { text: "message", pos: "noun", definition: "A piece of written or spoken information sent to someone.", level: "easy" },
  { text: "promise", pos: "noun", definition: "A statement that you will certainly do something.", level: "easy" },
  { text: "storm", pos: "noun", definition: "Very bad weather with strong winds and rain.", level: "easy" },
  { text: "village", pos: "noun", definition: "A very small town in the countryside.", level: "easy" },
  { text: "ladder", pos: "noun", definition: "A set of steps used for climbing up and down.", level: "easy" },
  { text: "harvest", pos: "noun", definition: "The time when crops are gathered from the fields.", level: "easy" },
  { text: "shelter", pos: "noun", definition: "A place that gives protection from weather or danger.", level: "easy" },
  // easy verbs
  { text: "borrow", pos: "verb", definition: "To take something from someone and agree to give it back.", level: "easy" },
  { text: "whisper", pos: "verb", definition: "To speak very quietly.", level: "easy" },
  { text: "gather", pos: "verb", definition: "To bring people or things together in one place.", level: "easy" },
  { text: "repair", pos: "verb", definition: "To fix something that is broken or damaged.", level: "easy" },
  { text: "invite", pos: "verb", definition: "To ask someone to come to an event.", level: "easy" },
  { text: "explore", pos: "verb", definition: "To travel around a place to learn about it.", level: "easy" },
  { text: "decorate", pos: "verb", definition: "To make something look more attractive by adding things to it.", level: "easy" },
  { text: "measure", pos: "verb", definition: "To find the size, length or amount of something.", level: "easy" },
  { text: "pretend", pos: "verb", definition: "To behave as if something is true when it is not.", level: "easy" },
  // easy adjectives
  { text: "noisy", pos: "adjective", definition: "Making a lot of loud sound.", level: "easy" },
  { text: "brave", pos: "adjective", definition: "Willing to do things that are dangerous or frightening.", level: "easy" },
  { text: "narrow", pos: "adjective", definition: "Small in width compared with length.", level: "easy" },
  { text: "polite", pos: "adjective", definition: "Behaving in a way that shows respect for others.", level: "easy" },
  { text: "empty", pos: "adjective", definition: "Containing nothing.", level: "easy" },
  { text: "ancient", pos: "adjective", definition: "Very old; from a long time ago.", level: "easy" },
  { text: "gentle", pos: "adjective", definition: "Kind and calm; not rough or violent.", level: "easy" },
  { text: "curious", pos: "adjective", definition: "Wanting to know or learn about something.", level: "easy" },
  { text: "fragile", pos: "adjective", definition: "Easily broken or damaged.", level: "easy" },
  { text: "humble", pos: "adjective", definition: "Not proud; not thinking you are better than others.", level: "easy" },
  // easy adverbs
  { text: "rarely", pos: "adverb", definition: "Not often.", level: "easy" },
  { text: "quietly", pos: "adverb", definition: "Making very little noise.", level: "easy" },
  { text: "suddenly", pos: "adverb", definition: "Quickly and unexpectedly.", level: "easy" },
  { text: "eagerly", pos: "adverb", definition: "In a way that shows strong interest or desire.", level: "easy" },
  // medium nouns
  { text: "dilemma", pos: "noun", definition: "A situation in which a difficult choice has to be made.", level: "medium" },
  { text: "consensus", pos: "noun", definition: "General agreement among a group of people.", level: "medium" },
  { text: "incentive", pos: "noun", definition: "Something that encourages a person to do something.", level: "medium" },
  { text: "hierarchy", pos: "noun", definition: "A system in which people or things are ranked one above another.", level: "medium" },
  { text: "nuance", pos: "noun", definition: "A very small difference in meaning, feeling or colour.", level: "medium" },
  { text: "threshold", pos: "noun", definition: "The level or point at which something starts to happen.", level: "medium" },
  { text: "scrutiny", pos: "noun", definition: "Close and careful examination.", level: "medium" },
  { text: "momentum", pos: "noun", definition: "The force that keeps something moving or developing.", level: "medium" },
  { text: "anecdote", pos: "noun", definition: "A short interesting story about a real event or person.", level: "medium" },
  { text: "drawback", pos: "noun", definition: "A disadvantage or problem.", level: "medium" },
  { text: "framework", pos: "noun", definition: "A basic structure underlying a system or idea.", level: "medium" },
  { text: "setback", pos: "noun", definition: "A problem that delays progress.", level: "medium" },
  // medium verbs
  { text: "mitigate", pos: "verb", definition: "To make something bad less severe or serious.", level: "medium" },
  { text: "endorse", pos: "verb", definition: "To publicly support or approve of something.", level: "medium" },
  { text: "allocate", pos: "verb", definition: "To give a share of something for a particular purpose.", level: "medium" },
  { text: "undermine", pos: "verb", definition: "To gradually weaken something or someone.", level: "medium" },
  { text: "postpone", pos: "verb", definition: "To arrange for something to happen at a later time.", level: "medium" },
  { text: "reconcile", pos: "verb", definition: "To make two ideas or people agree or become friendly again.", level: "medium" },
  { text: "scrutinise", pos: "verb", definition: "To examine something very carefully.", level: "medium" },
  { text: "hinder", pos: "verb", definition: "To make it difficult for something to happen.", level: "medium" },
  { text: "emulate", pos: "verb", definition: "To try to be like someone you admire.", level: "medium" },
  { text: "deduce", pos: "verb", definition: "To reach a conclusion by reasoning from facts.", level: "medium" },
  { text: "relinquish", pos: "verb", definition: "To give up something, such as power or a claim.", level: "medium" },
  { text: "procrastinate", pos: "verb", definition: "To keep delaying something that should be done.", level: "medium" },
  // medium adjectives
  { text: "candid", pos: "adjective", definition: "Honest and direct, even when the truth is uncomfortable.", level: "medium" },
  { text: "tedious", pos: "adjective", definition: "Too long, slow or dull; boring.", level: "medium" },
  { text: "versatile", pos: "adjective", definition: "Able to be used for or adapt to many different things.", level: "medium" },
  { text: "plausible", pos: "adjective", definition: "Seeming reasonable or likely to be true.", level: "medium" },
  { text: "reluctant", pos: "adjective", definition: "Unwilling and hesitant to do something.", level: "medium" },
  { text: "meticulous", pos: "adjective", definition: "Very careful and paying great attention to detail.", level: "medium" },
  { text: "obsolete", pos: "adjective", definition: "No longer used because something newer exists.", level: "medium" },
  { text: "resilient", pos: "adjective", definition: "Able to recover quickly from difficulties.", level: "medium" },
  { text: "ambiguous", pos: "adjective", definition: "Having more than one possible meaning.", level: "medium" },
  { text: "tangible", pos: "adjective", definition: "Real and able to be touched or clearly shown.", level: "medium" },
  { text: "frugal", pos: "adjective", definition: "Careful to spend very little money.", level: "medium" },
  { text: "arbitrary", pos: "adjective", definition: "Based on chance or personal whim rather than reason.", level: "medium" },
  // medium adverbs
  { text: "reluctantly", pos: "adverb", definition: "In an unwilling and hesitant way.", level: "medium" },
  { text: "inadvertently", pos: "adverb", definition: "Without intending to; by accident.", level: "medium" },
  { text: "candidly", pos: "adverb", definition: "In an honest and direct way.", level: "medium" },
  { text: "tentatively", pos: "adverb", definition: "In an uncertain or not yet final way.", level: "medium" },
  // hard nouns
  { text: "sycophant", pos: "noun", definition: "A person who flatters powerful people to gain advantage.", level: "hard" },
  { text: "panacea", pos: "noun", definition: "A solution claimed to solve all problems.", level: "hard" },
  { text: "dichotomy", pos: "noun", definition: "A division into two opposed or entirely different parts.", level: "hard" },
  { text: "acumen", pos: "noun", definition: "The ability to make good judgements and quick decisions.", level: "hard" },
  { text: "hubris", pos: "noun", definition: "Excessive pride or self-confidence.", level: "hard" },
  { text: "malaise", pos: "noun", definition: "A general feeling of discomfort or unease.", level: "hard" },
  { text: "paradigm", pos: "noun", definition: "A typical model or pattern of something.", level: "hard" },
  { text: "zeitgeist", pos: "noun", definition: "The general spirit or mood of a particular period.", level: "hard" },
  { text: "lacuna", pos: "noun", definition: "A gap or missing part, especially in a text or argument.", level: "hard" },
  { text: "probity", pos: "noun", definition: "The quality of having strong moral principles; honesty.", level: "hard" },
  // hard verbs
  { text: "obfuscate", pos: "verb", definition: "To make something deliberately unclear or confusing.", level: "hard" },
  { text: "exacerbate", pos: "verb", definition: "To make a problem or bad situation worse.", level: "hard" },
  { text: "vindicate", pos: "verb", definition: "To show that someone or something was right or blameless.", level: "hard" },
  { text: "proliferate", pos: "verb", definition: "To increase rapidly in number.", level: "hard" },
  { text: "repudiate", pos: "verb", definition: "To refuse to accept or be associated with something.", level: "hard" },
  { text: "obviate", pos: "verb", definition: "To remove a need or difficulty.", level: "hard" },
  { text: "abrogate", pos: "verb", definition: "To formally end or cancel a law or agreement.", level: "hard" },
  { text: "equivocate", pos: "verb", definition: "To use unclear language to avoid committing oneself.", level: "hard" },
  { text: "exculpate", pos: "verb", definition: "To show or declare that someone is not guilty.", level: "hard" },
  { text: "promulgate", pos: "verb", definition: "To make an idea or law widely known.", level: "hard" },
  // hard adjectives
  { text: "perfunctory", pos: "adjective", definition: "Done quickly and without real interest or care.", level: "hard" },
  { text: "obsequious", pos: "adjective", definition: "Too eager to please or obey others.", level: "hard" },
  { text: "recalcitrant", pos: "adjective", definition: "Stubbornly uncooperative with authority.", level: "hard" },
  { text: "insidious", pos: "adjective", definition: "Spreading harmfully in a gradual, hidden way.", level: "hard" },
  { text: "laconic", pos: "adjective", definition: "Using very few words.", level: "hard" },
  { text: "magnanimous", pos: "adjective", definition: "Generous and forgiving, especially towards a rival.", level: "hard" },
  { text: "pernicious", pos: "adjective", definition: "Having a harmful effect, especially gradually.", level: "hard" },
  { text: "quixotic", pos: "adjective", definition: "Idealistic in an unrealistic and impractical way.", level: "hard" },
  { text: "sanguine", pos: "adjective", definition: "Optimistic, especially in a difficult situation.", level: "hard" },
  { text: "trenchant", pos: "adjective", definition: "Vigorous, clear and sharply expressed.", level: "hard" },
  // hard adverbs
  { text: "ostensibly", pos: "adverb", definition: "As appears or is stated, but perhaps not actually.", level: "hard" },
  { text: "inexorably", pos: "adverb", definition: "In a way that cannot be stopped or prevented.", level: "hard" },
  { text: "perfunctorily", pos: "adverb", definition: "Without real interest, effort or care.", level: "hard" },
  { text: "ubiquitously", pos: "adverb", definition: "In a way that seems to be everywhere.", level: "hard" },
];

/** Light verbs / common partners used as collocation distractors. */
export const COLLOCATE_POOLS: Record<string, string[]> = {
  verb: ["make", "do", "take", "have", "give", "get", "keep", "hold", "put", "set", "raise", "draw", "pay", "catch", "run"],
  adjective: ["strong", "heavy", "high", "deep", "great", "big", "large", "bitter", "close", "broad", "sharp", "fast"],
  preposition: ["in", "on", "at", "for", "with", "by", "of", "to", "from", "about"],
  adverb: ["deeply", "highly", "strongly", "fully", "widely", "bitterly", "closely", "utterly"],
};
