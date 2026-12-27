import type { NextRequest } from "next/server";
import { StoreError, loadDossier, meta } from "@/lib/store";

const NO_STORE = { "Cache-Control": "no-store" };

/**
 * Read-only: every change comes through MCP. Boards poll with `?rev=` and get a bodiless 304
 * until something changes, so an idle board costs one small file read per poll.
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
    if (e instanceof StoreError) return Response.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    console.error(e);
    return Response.json({ error: "Something went wrong on the server." }, { status: 500, headers: NO_STORE });
  }
}
