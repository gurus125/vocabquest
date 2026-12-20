"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireProfile } from "@/lib/auth";
import { runAction, type ActionResult } from "@/lib/errors";
import { rateLimit } from "@/lib/rate-limit";
import { TtsLanguagesInput } from "@/lib/practice/tts-languages";
import type { SessionOutcome } from "@/lib/practice/session-types";
import { finishBomb, finishRain, rainState, rainTap, startBomb, startRain, tapKey, type RainPublicState, type RainTapOutcome } from "@/server/games";

const sessionId = z.uuid();

export async function startBombAction(input: { level: number; ttsLanguages?: string[] }): Promise<ActionResult<{ sessionId: string }>> {
  return runAction("startBomb", async () => {
    const { profile } = await requireProfile();
    await rateLimit(profile.id, "game");
    const data = z.object({ level: z.number().int().min(1).max(100), ttsLanguages: TtsLanguagesInput }).parse(input);
    return startBomb(profile, data);
  });
}

export async function finishBombAction(input: { sessionId: string }): Promise<ActionResult<SessionOutcome>> {
  return runAction("finishBomb", async () => {
    const { profile } = await requireProfile();
    const outcome = await finishBomb(profile, sessionId.parse(input.sessionId));
    revalidatePath("/home");
    return outcome;
  });
}

export async function startRainAction(): Promise<ActionResult<{ sessionId: string }>> {
  return runAction("startRain", async () => {
    const { profile } = await requireProfile();
    await rateLimit(profile.id, "game");
    return startRain(profile);
  });
}

export async function rainStateAction(input: { sessionId: string }): Promise<ActionResult<RainPublicState>> {
  return runAction("rainState", async () => {
    const { profile } = await requireProfile();
    await rateLimit(profile.id, "gameTap");
    return rainState(profile, sessionId.parse(input.sessionId));
  });
}

export async function rainTapAction(input: {
  sessionId: string;
  buttonId: string;
  tapId: string;
}): Promise<ActionResult<{ outcome: RainTapOutcome; dropId?: string; points?: number; state: RainPublicState }>> {
  return runAction("rainTap", async () => {
    const { profile } = await requireProfile();
    await rateLimit(profile.id, "gameTap");
    const data = z.object({ sessionId, buttonId: z.string().regex(/^b[1-9]$/), tapId: z.uuid() }).parse(input);
    return rainTap(profile, { sessionId: data.sessionId, buttonId: data.buttonId, tapId: tapKey(data.sessionId, data.tapId) });
  });
}

export async function finishRainAction(input: { sessionId: string }): Promise<ActionResult<SessionOutcome>> {
  return runAction("finishRain", async () => {
    const { profile } = await requireProfile();
    const outcome = await finishRain(profile, sessionId.parse(input.sessionId));
    revalidatePath("/home");
    return outcome;
  });
}
