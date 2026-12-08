import type { NextRequest } from "next/server";
import { renderBrief } from "@/core/brief";
import { toFile } from "@/core/format";
import { repoFail } from "@/lib/auth";
import { openForWeb, shownActs } from "@/lib/board";
import { identify } from "@/lib/mcp-auth";
import { getDb, open, type Opened } from "@/lib/repo";
import { siteUrl } from "@/lib/env";

const HEADERS = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "Referrer-Policy": "no-referrer" };

/**
 * A dossier for an agent that has no MCP connection: the brief as text (`/d/<id>.md`) or the open
 * file format (`/d/<id>.json`). Reached with the view link's key (`?k=`), which shows the items marked
 * for anyone, or with the same bearer an MCP client would send.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/dossiers/[id]/brief">) {
  const { id } = await ctx.params;
  const sp = req.nextUrl.searchParams;
  try {
    let o: Opened | null = null;
    const [type, token] = req.headers.get("authorization")?.split(" ") ?? [];
    if (type?.toLowerCase() === "bearer" && token) {
      const who = await identify(req, token);
      if (!who) return Response.json({ error: "That token was not accepted." }, { status: 401, headers: HEADERS });
      o = await open(await getDb(), id, who.holder).catch(() => null);
    } else {
      o = (await openForWeb(id, sp.get("k")))?.o ?? null;
    }
    if (!o) return Response.json({ error: "No dossier here that you can read." }, { status: 404, headers: HEADERS });

    if (sp.get("format") === "json")
      return Response.json(toFile(o.head, o.visible, shownActs(o)), { headers: { ...HEADERS, "Content-Disposition": `inline; filename="${id}.dossier.json"` } });
    const budget = Math.min(Math.max(Number(sp.get("budget")) || 4000, 300), 60_000);
    const text = renderBrief({ head: o.head, items: o.items, acts: o.acts, st: o.st, viewer: o.viewer }, { budget, full: sp.get("full") === "1", origin: siteUrl() ?? req.nextUrl.origin });
    return new Response(text + "\n", { headers: { ...HEADERS, "Content-Type": "text/markdown; charset=utf-8" } });
  } catch (e) {
    return repoFail(e);
  }
}
