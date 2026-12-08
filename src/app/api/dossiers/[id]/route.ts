import type { NextRequest } from "next/server";
import { repoFail } from "@/lib/auth";
import { boardFor, openForWeb, revFor } from "@/lib/board";

const NO_STORE = { "Cache-Control": "no-store" };
const GONE = () => Response.json({ error: "No dossier here that you can read." }, { status: 404, headers: NO_STORE });

/**
 * The board's data, for the signed-in person or the view link in `?k=`. Boards poll with `?rev=`
 * and get a bodiless 304 until something changes, so an idle board costs one small query per poll.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/dossiers/[id]">) {
  const { id } = await ctx.params;
  const key = req.nextUrl.searchParams.get("k");
  try {
    const since = Number(req.nextUrl.searchParams.get("rev"));
    if (Number.isFinite(since) && since > 0) {
      const rev = await revFor(id, key);
      if (rev === null) return GONE();
      if (rev === since) return new Response(null, { status: 304, headers: NO_STORE });
    }
    const r = await openForWeb(id, key);
    if (!r) return GONE();
    return Response.json({ dossier: await boardFor(r.o, r.via, r.signedIn), rev: r.o.head.rev, updatedAt: r.o.head.updatedAt }, { headers: NO_STORE });
  } catch (e) {
    return repoFail(e);
  }
}
