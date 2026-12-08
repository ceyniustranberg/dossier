import { z } from "zod";
import { holderOf, repoFail, requireUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/board";
import { getDb, setLink } from "@/lib/repo";

const Body = z.object({ mode: z.enum(["on", "off", "rotate"]) });

/** The owner turns the view link on, off, or replaces it. The key is shown once, in the response. */
export async function POST(req: Request, ctx: RouteContext<"/api/dossiers/[id]/link">) {
  if (!sameOrigin(req)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const user = await requireUser("mcp");
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "mode must be on, off or rotate." }, { status: 400 });
  const { id } = await ctx.params;
  try {
    const r = await setLink(await getDb(), id, holderOf(user), parsed.data.mode);
    return Response.json({ key: r.key ?? null, rev: r.rev }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    return repoFail(e);
  }
}
