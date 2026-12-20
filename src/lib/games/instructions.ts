import type { PublicQuestion } from "@/lib/practice/session-types";

/** The instruction card for each bomb, from the question type and prompt. */
export function bombInstruction(q: Pick<PublicQuestion, "type" | "prompt">): { label: string; subject: string | null } {
  const p = q.prompt;
  const withMeaning = (word?: string) => (word ? (p.definition ? `“${word}: ${p.definition}”` : `“${word}”`) : null);
  switch (q.type) {
    case "synonym_mcq":
      return { label: "Cut the synonym of", subject: withMeaning(p.word) };
    case "antonym_mcq":
      return { label: "Cut the antonym of", subject: withMeaning(p.word) };
    case "reverse_mcq":
      return { label: "Cut the word that means", subject: p.definition ? `“${p.definition}”` : null };
    case "odd_one_out":
      return { label: "Cut the odd one out", subject: p.definition ? `Three of these mean “${p.definition}”` : "Three wires belong together" };
    default:
      return { label: p.instruction, subject: p.word ?? p.definition ?? null };
  }
}
