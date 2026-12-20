"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { runAction, type ActionResult } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { PHASE2_TYPES, PHASE5_TYPES } from "@/lib/practice/types";
import { TtsLanguagesInput } from "@/lib/practice/tts-languages";
import {
  abandonSession,
  completeSession,
  createSession,
  nextQuestion,
  submitAnswer,
  type SessionOutcome,
} from "@/server/practice";
import { abandonBattle, completeBattle, getBattleState, startBattle, type BattleState } from "@/server/battles";

const ALL_TYPES = [...PHASE2_TYPES, ...PHASE5_TYPES] as [string, ...string[]];

const StartInput = z.object({
  mode: z.enum(["normal", "review", "challenge", "drill"]),
  smartKind: z.enum(["due", "weak", "new", "favourites", "mixed", "missed", "word"]).optional(),
  listIds: z.array(z.uuid()).max(50).optional(),
  wordIds: z.array(z.uuid()).max(50).optional(),
  count: z.number().int().min(1).max(50).optional(),
  difficulty: z.enum(["easy", "medium", "hard"]).optional(),
  timed: z.boolean().optional(),
  secondsPerQuestion: z.number().int().min(5).max(120).optional(),
  feedbackMode: z.enum(["immediate", "end"]).optional(),
  types: z.array(z.enum(ALL_TYPES)).max(10).optional(),
  ttsLanguages: TtsLanguagesInput,
  parentSessionId: z.uuid().optional(),
});

export async function startSession(input: z.input<typeof StartInput>): Promise<ActionResult<{ sessionId: string; resumed?: boolean }>> {
  return runAction("startSession", async () => {
    const { profile } = await requireProfile({ allowOnboarding: true });
    await rateLimit(profile.id, "createSession");
    const data = StartInput.parse(input);
    const r = await createSession(profile, { ...data, types: data.types as never });
    return { sessionId: r.sessionId, resumed: r.resumed };
  });
}

export async function getNextQuestion(input: { sessionId: string }) {
  return runAction("getNextQuestion", async () => {
    const { profile } = await requireProfile({ allowOnboarding: true });
    return nextQuestion(profile.id, z.uuid().parse(input.sessionId));
  });
}

const AnswerSchema = z
  .discriminatedUnion("kind", [
    z.object({ kind: z.literal("option"), optionId: z.string().max(20).nullable() }),
    z.object({ kind: z.literal("typed"), text: z.string().max(200) }),
    z.object({ kind: z.literal("matching"), pairs: z.record(z.string().max(10), z.string().max(10)) }),
  ])
  .nullable();

const SubmitSchema = z.object({
  sessionId: z.uuid(),
  questionId: z.uuid(),
  answer: AnswerSchema,
  idempotencyKey: z.string().min(8).max(100),
});

export async function submitAnswerAction(input: z.input<typeof SubmitSchema>) {
  return runAction("submitAnswer", async () => {
    const { profile } = await requireProfile({ allowOnboarding: true });
    await rateLimit(profile.id, "submitAnswer");
    const data = SubmitSchema.parse(input);
    return submitAnswer(profile, data);
  });
}

export async function finishSession(input: { sessionId: string }): Promise<ActionResult<SessionOutcome>> {
  return runAction("finishSession", async () => {
    const { profile } = await requireProfile({ allowOnboarding: true });
    const outcome = await completeSession(profile, z.uuid().parse(input.sessionId));
    revalidatePath("/home");
    return outcome;
  });
}

export async function abandonSessionAction(input: { sessionId: string }): Promise<ActionResult<null>> {
  return runAction("abandonSession", async () => {
    const { profile } = await requireProfile();
    await abandonSession(profile.id, z.uuid().parse(input.sessionId));
    revalidatePath("/home");
    return null;
  });
}

// ---------------------------------------------------------------------------
// Battles
// ---------------------------------------------------------------------------

const BattleInput = z.object({
  level: z.enum(["beginner", "intermediate", "expert", "rival"]),
  listIds: z.array(z.uuid()).max(50).optional(),
  ttsLanguages: TtsLanguagesInput,
});

export async function startBattleAction(input: z.input<typeof BattleInput>): Promise<ActionResult<{ battleId: string }>> {
  return runAction("startBattle", async () => {
    const { profile } = await requireProfile();
    await rateLimit(profile.id, "battle");
    const data = BattleInput.parse(input);
    const r = await startBattle(profile, data);
    return { battleId: r.battleId };
  });
}

export async function battleStateAction(input: { battleId: string }): Promise<ActionResult<BattleState>> {
  return runAction("battleState", async () => {
    const { profile } = await requireProfile();
    return getBattleState(profile.id, z.uuid().parse(input.battleId));
  });
}

export async function finishBattle(input: { battleId: string }): Promise<ActionResult<BattleState>> {
  return runAction("finishBattle", async () => {
    const { profile } = await requireProfile();
    const s = await completeBattle(profile, z.uuid().parse(input.battleId));
    revalidatePath("/arena");
    return s;
  });
}

export async function abandonBattleAction(input: { battleId: string }): Promise<ActionResult<null>> {
  return runAction("abandonBattle", async () => {
    const { profile } = await requireProfile();
    await abandonBattle(profile.id, z.uuid().parse(input.battleId));
    revalidatePath("/arena");
    return null;
  });
}
