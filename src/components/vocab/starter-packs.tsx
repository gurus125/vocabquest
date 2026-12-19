import { STARTER_PACKS } from "@/lib/starter-packs";
import { StarterPackButtons } from "./starter-pack-buttons";

/** Server wrapper: only pack summaries are sent to the client. */
export function StarterPackPicker({ onboarding = false }: { onboarding?: boolean }) {
  const packs = STARTER_PACKS.map((p) => ({ key: p.key, name: p.name, description: p.description, count: p.words.length, purposes: p.purposes }));
  return <StarterPackButtons packs={packs} onboarding={onboarding} />;
}
