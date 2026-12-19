import { getSessionUser, getProfile } from "@/lib/auth";
import { sameOrigin } from "@/lib/http";
import { rateLimit } from "@/lib/rate-limit";
import { UserError } from "@/lib/errors";
import { createOfflinePack } from "@/server/offline";

export const dynamic = "force-dynamic";

/** Build a review pack to answer offline. POST so it can't be triggered by a link. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const profile = await getProfile(user.id);
  if (!profile?.onboarding_done) return Response.json({ error: "unauthorized" }, { status: 401 });
  try {
    await rateLimit(user.id, "createSession");
    const pack = await createOfflinePack(profile);
    return Response.json({ ...pack, createdAt: new Date().toISOString() }, { headers: { "cache-control": "no-store" } });
  } catch (err) {
    if (err instanceof UserError) return Response.json({ error: err.message }, { status: 400 });
    console.error(err);
    return Response.json({ error: "Couldn't build a review pack." }, { status: 500 });
  }
}
