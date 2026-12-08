import { z } from "zod";
import { FLAG_KINDS } from "@/core/language";
import { holderOf, repoFail, requireUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/board";
import { getDb, perform } from "@/lib/repo";

/** The acts a person can perform from the board. Adding items and handing off go through an agent or the panels. */
const Body = z.object({
  act: z.enum(["confirm", "challenge", "ask", "flag", "pin", "unpin", "claim", "release", "complete", "block", "close"]),
  target: z.string().max(24).optional(),
  reason: z.string().max(1000).optional(),
  kind: z.enum(FLAG_KINDS).optional(),
  outcome: z.string().max(200).optional(),
  /** For `ask`: the question, filed as a new item about the target. */
  question: z.string().max(1000).optional(),
});

export async function POST(req: Request, ctx: RouteContext<"/api/dossiers/[id]/act">) {
  if (!sameOrigin(req)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const user = await requireUser("mcp");
  if (user instanceof Response) return user;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "That is not an act the board can send." }, { status: 400 });
  const { id } = await ctx.params;
  const b = parsed.data;
  try {
    // A person's word is their evidence: confirming from the board records it as a note.
    const evidence = b.act === "confirm" ? [{ kind: "note" as const, value: b.reason || "checked by hand on the board" }] : undefined;
    // A question's title holds 200 characters; a longer one keeps its full text as the body.
    const q = b.question?.trim();
    const reason = q && q.length > 200 ? q : b.reason;
    const payload = { ...(b.kind ? { kind: b.kind } : {}), ...(b.outcome ? { outcome: b.outcome } : {}), ...(q ? { question: q.length > 200 ? `${q.slice(0, 199)}…` : q } : {}) };
    const r = await perform(await getDb(), id, holderOf(user), { act: b.act, target: b.target, reason, evidence, payload });
    return Response.json({ rev: r.rev });
  } catch (e) {
    return repoFail(e);
  }
}
