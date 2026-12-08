import { z } from "zod";
import { holderOf, repoFail, requireUser } from "@/lib/auth";
import { sameOrigin } from "@/lib/board";
import { getDb, pickUp } from "@/lib/repo";

/** A person redeems a pairing code on the website: the grant is theirs, not an agent's. */
export async function POST(req: Request) {
  if (!sameOrigin(req)) return Response.json({ error: "Cross-site request refused." }, { status: 403 });
  const user = await requireUser("token");
  if (user instanceof Response) return user;
  const parsed = z.object({ code: z.string().min(8).max(40) }).safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter a code like DSR-XXXX-XXXX." }, { status: 400 });
  try {
    const p = await pickUp(await getDb(), parsed.data.code, holderOf(user));
    return Response.json({ id: p.dossierId, pending: p.pending });
  } catch (e) {
    return repoFail(e);
  }
}
