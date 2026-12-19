import { z } from "zod";
import { getSessionUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/http";
import { track } from "@/lib/analytics";

export const dynamic = "force-dynamic";

/** The few events only the browser can observe. Everything else is tracked on the server. */
const Body = z.object({ name: z.enum(["notification_opened", "app_installed"]), props: z.record(z.string().max(40), z.union([z.string().max(100), z.number(), z.boolean()])).optional() });

export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "forbidden" }, { status: 403 });
  const user = await getSessionUser();
  if (!user) return new Response(null, { status: 204 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "invalid body" }, { status: 400 });
  await track(user.id, parsed.data.name, parsed.data.props ?? {});
  return new Response(null, { status: 204 });
}
