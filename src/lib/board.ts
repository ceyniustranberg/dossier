import "server-only";
import { describeRights } from "@/core/grants";
import { ACTS } from "@/core/language";
import { sameHolder } from "@/core/rules";
import type { Act, Holder } from "@/core/types";
import { holderOf, verifySession } from "./auth";
import { RepoError, access, getDb, hasLink, linkHolder, listGrants, meta, open, type Opened } from "./repo";
import type { Card, Dossier, GrantView, LogLine, Me } from "./types";

const label = (h: Holder) => h.label ?? h.key;
const BOOKKEEPING = new Set(["hand_off", "approve", "revoke", "set_link"]);

/** Acts this viewer may see: none on items hidden from it, and grant bookkeeping only for the owner's side. */
export function shownActs(o: Opened, sinceRev = 0): Act[] {
  const ids = new Set(o.visible.map((i) => i.id));
  return o.acts.filter((a) => a.rev > sinceRev && (!a.target || ids.has(a.target)) && (o.viewer.owner || !BOOKKEEPING.has(a.act)));
}

/**
 * Who is looking at a board: the signed-in person if they may read it, else the view link in `?k=`.
 * A person who is not allowed in but holds the link still gets the link's view.
 */
export async function openForWeb(id: string, key?: string | null): Promise<{ o: Opened; via: Me["via"]; signedIn: boolean } | null> {
  const db = await getDb();
  const s = await verifySession();
  if (s.user) {
    try {
      const o = await open(db, id, holderOf(s.user));
      return { o, via: o.viewer.owner ? "owner" : "grant", signedIn: true };
    } catch (e) {
      if (!(e instanceof RepoError) || e.status !== 404) throw e;
    }
  }
  if (key && /^[A-Za-z0-9]{10,64}$/.test(key)) {
    try {
      return { o: await open(db, id, linkHolder(key)), via: "link", signedIn: !!s.user };
    } catch (e) {
      if (!(e instanceof RepoError) || e.status !== 404) throw e;
    }
  }
  return null;
}

/** The board's view of a dossier: visible items with what the log says about them, the log, and (for the owner) who holds what. */
export async function boardFor(o: Opened, via: Me["via"], signedIn: boolean): Promise<Dossier> {
  const { head, st, viewer } = o;
  const cards: Card[] = [{
    id: "root", t: "summary", c: 0, x: 0, y: 0, title: head.title, angle: head.angle || head.brief,
    body: head.summary?.body ?? "", takeaways: head.summary?.takeaways ?? [], ...(head.kind !== "research" ? { quiet: true } : {}),
  }];
  for (const i of o.visible) {
    const s = st.state.get(i.id);
    cards.push(JSON.parse(JSON.stringify({
      ...i, x: i.x ?? 0, y: i.y ?? 0, author: i.author ? label(i.author) : undefined,
      status: s?.status, pinned: s?.pinned || undefined, confirmations: s?.confirmations || undefined, challenges: s?.challenges || undefined,
      flags: s?.flags.length ? s.flags.map((f) => ({ kind: f.kind, by: label(f.by), reason: f.reason })) : undefined,
      step: s?.step ? { state: s.step.state, claimant: s.step.claimant ? label(s.step.claimant) : undefined, reason: s.step.reason, mine: (via !== "link" && sameHolder(s.step.claimant, viewer.holder)) || undefined } : undefined,
      supersededBy: s?.supersededBy, answeredBy: s?.answeredBy,
    })) as Card);
  }
  const log: LogLine[] = shownActs(o).slice(-300).map((a) => JSON.parse(JSON.stringify({
    rev: a.rev, act: a.act, target: a.target, actor: label(a.actor), reason: a.reason, at: a.at, kind: a.payload?.kind,
  })));
  // People act from the board as themselves; the view link never acts.
  const acts = via === "link" ? [] : viewer.owner ? [...ACTS] : viewer.rights.acts;
  const d: Dossier = {
    id: head.id, query: head.query, brief: head.brief, title: head.title, createdAt: head.createdAt, clusters: head.clusters,
    tabs: [], cards, kind: head.kind, rev: head.rev, log,
    ...(st.closed ?? head.closed ? { closed: { outcome: (st.closed ?? head.closed)!.outcome, successor: (st.closed ?? head.closed)!.successor } } : {}),
    me: { signedIn, owner: viewer.owner && via !== "link", acts: acts.filter((a) => !["add", "hand_off", "pick_up"].includes(a)), via },
  };
  if (viewer.owner && via === "owner") {
    const db = await getDb();
    const [rows, link] = await Promise.all([listGrants(db, head.id, viewer.holder), hasLink(db, head.id)]);
    d.hasLink = link;
    d.grants = rows.filter((g) => g.holder_kind !== "link").map((g): GrantView => ({
      id: g.id, holder: g.holder_label ?? g.holder_key, kind: g.holder_kind,
      state: g.revoked_at ? "revoked" : g.pending ? "pending" : g.expires_at && new Date(g.expires_at).getTime() < Date.now() ? "expired" : "active",
      rights: describeRights(g.rights), ...(g.parent_id ? { parent: g.parent_id } : {}),
    }));
  }
  return d;
}

/**
 * The cheap check behind polling: the dossier's rev, if this person or this view link may read it.
 * One grants lookup, no items.
 */
export async function revFor(id: string, key?: string | null): Promise<number | null> {
  const db = await getDb();
  const m = await meta(db, id);
  if (!m) return null;
  const s = await verifySession();
  const holders: Holder[] = [...(s.user ? [holderOf(s.user)] : []), ...(key && /^[A-Za-z0-9]{10,64}$/.test(key) ? [linkHolder(key)] : [])];
  for (const h of holders) if (await access(db, { id, owner: m.owner }, h)) return m.rev;
  return null;
}

/** Writes from the board must come from the board: same-origin requests only. */
export function sameOrigin(req: Request): boolean {
  const site = req.headers.get("sec-fetch-site");
  if (site) return site === "same-origin";
  const origin = req.headers.get("origin");
  return !!origin && origin === new URL(req.url).origin;
}
