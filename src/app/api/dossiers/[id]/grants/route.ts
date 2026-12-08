import { z } from "zod";
import { holderOf, repoFail, requireUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/board";
import { approve, getDb, revoke } from "@/lib/repo";

const Body = z.object({ op: z.enum(["approve", "revoke"]), grant: z.string().max(40), reason: z.string().max(300).optional() });

export async function POST(req: Request, ctx: RouteContext<"/api/dossiers/[id]/grants">) {
  if (!sameOrigin(req)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const user = await requireUser("mcp");
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Bad request." }, { status: 400 });
  const { id } = await ctx.params;
  const { op, grant, reason } = parsed.data;
  try {
    const db = await getDb();
    if (op === "approve") return Response.json({ rev: await approve(db, id, holderOf(user), grant) });
    return Response.json({ revoked: await revoke(db, id, holderOf(user), grant, reason) });
  } catch (e) {
    return repoFail(e);
  }
}
