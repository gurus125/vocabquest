import { z } from "zod";
import { getSessionUser, getProfile } from "@/lib/auth";
import { sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { UserError } from "@/lib/errors";
import { syncOfflineAnswers } from "@/server/offline";

export const dynamic = "force-dynamic";

const Answer = z.union([
  z.object({ kind: z.literal("option"), optionId: z.string().max(20).nullable() }),
  z.object({ kind: z.literal("typed"), text: z.string().max(200) }),
  z.object({ kind: z.literal("matching"), pairs: z.record(z.string().max(10), z.string().max(20)) }),
]);

const Body = z.object({
  items: z
    .array(
      z.object({
        sessionId: z.uuid(),
        questionId: z.uuid(),
        answer: Answer.nullable(),
        idempotencyKey: z.string().min(8).max(80),
        clientResponseMs: z.number().min(0).max(600_000),
      }),
    )
    .max(100),
});

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const profile = await getProfile(user.id);
  if (!profile) return Response.json({ error: "unauthorized" }, { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  try {
    await rateLimit(user.id, "submitAnswer");
  } catch (err) {
    if (err instanceof UserError) return Response.json({ error: err.message }, { status: 429 });
    throw err;
  }
  const result = await syncOfflineAnswers(profile, parsed.data.items);
  return Response.json(result);
}
