import type { NextRequest } from "next/server";
import { repoFail } from "@/lib/auth";
import { loadDossier, meta } from "@/lib/repo";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Public, read-only: the unlisted id is the access control. Every change comes through MCP. Boards poll with `?rev=` and get a bodiless
 * 304 until something changes, so an idle board costs one small query per poll.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/dossiers/[id]">) {
  const { id } = await ctx.params;
  try {
    const since = Number(req.nextUrl.searchParams.get("rev"));
    if (Number.isFinite(since) && since > 0) {
      const m = await meta(id);
      if (!m) return Response.json({ error: "No such dossier." }, { status: 404, headers: NO_STORE });
      if (m.rev === since) return new Response(null, { status: 304, headers: NO_STORE });
    }
    const d = await loadDossier(id);
    if (!d) return Response.json({ error: "No such dossier." }, { status: 404, headers: NO_STORE });
    return Response.json({ dossier: d.dossier, rev: d.rev, updatedAt: d.updatedAt }, { headers: NO_STORE });
  } catch (e) {
    return repoFail(e);
  }
}
