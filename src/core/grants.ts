import { ACTS, ROLES, type ActName, type Role } from "./language.ts";
import type { Holder, Item, Rights } from "./types.ts";

/**
 * Grants, in the dossier's own words: read, a list of acts, an optional scope, and how many more times
 * the rights may be passed on. Rights only narrow as they pass from hand to hand.
 */

export const OWNER_RIGHTS: Rights = { read: "all", acts: [...ACTS], handOff: 9 };
export const LINK_RIGHTS: Rights = { read: "anyone", acts: [], handOff: 0 };

/** Who is reading, with what. `owner` is true for the owner and the owner's own agents. */
export interface Viewer { holder: Holder; owner: boolean; rights: Rights }

export function roleRights(role: Role, handOff = 0): Rights {
  return { read: "all", acts: [...ROLES[role]], handOff };
}

export type NarrowResult = { ok: true; rights: Rights } | { ok: false; rule: string; message: string };

/**
 * Check that `want` is a subset of `have`, as it must be when `have`'s holder passes rights on.
 * The receiver's hand-off budget is always at most one less than the giver's.
 */
export function narrow(have: Rights, want: Partial<Rights>): NarrowResult {
  if (have.handOff < 1) return { ok: false, rule: "no_hand_off", message: "Your grant does not let you pass rights on." };
  const acts = want.acts ?? have.acts.filter((a) => a !== "close");
  const extra = acts.filter((a) => !have.acts.includes(a));
  if (extra.length) return { ok: false, rule: "acts_not_held", message: `You can't pass on acts you don't hold: ${extra.join(", ")}.` };
  const unknown = acts.filter((a) => !(ACTS as readonly string[]).includes(a));
  if (unknown.length) return { ok: false, rule: "unknown_act", message: `Unknown acts: ${unknown.join(", ")}. Acts are: ${ACTS.join(", ")}.` };
  const read = want.read ?? have.read;
  if (have.read === "anyone" && read === "all") return { ok: false, rule: "read_wider", message: "You can only pass on what the view link shows." };
  let items = want.items, clusters = want.clusters;
  if (have.items) {
    items = items ? items.filter((i) => have.items!.includes(i)) : have.items;
    if (want.items && items.length !== want.items.length) return { ok: false, rule: "scope_wider", message: "Some of those items are outside your own grant." };
  }
  if (have.clusters) {
    clusters = clusters ? clusters.filter((c) => have.clusters!.includes(c)) : have.clusters;
    if (want.clusters && clusters.length !== want.clusters.length) return { ok: false, rule: "scope_wider", message: "Some of those clusters are outside your own grant." };
  }
  const handOff = Math.min(want.handOff ?? 0, have.handOff - 1);
  if ((want.handOff ?? 0) > have.handOff - 1) return { ok: false, rule: "hand_off_wider", message: `You can let the receiver pass rights on at most ${have.handOff - 1} more time${have.handOff - 1 === 1 ? "" : "s"}.` };
  return { ok: true, rights: { read, acts: [...new Set(acts)] as ActName[], ...(items ? { items } : {}), ...(clusters ? { clusters } : {}), handOff } };
}

/** Is this item inside the grant's scope? The summary always is. Branches follow their parent. */
export function inScope(item: Item, rights: Rights, items: Map<string, Item>): boolean {
  if (item.t === "summary") return true;
  if (rights.clusters && !rights.clusters.includes(item.c)) return false;
  if (rights.items) {
    for (let cur: Item | undefined = item, hops = 0; cur && hops < 20; cur = cur.parent ? items.get(cur.parent) : undefined, hops++)
      if (rights.items.includes(cur.id)) return true;
    return false;
  }
  return true;
}

/** May this viewer see this item at all? Audience first, then the grant's scope. */
export function canSee(item: Item, v: Viewer, items: Map<string, Item>): boolean {
  if (v.owner) return true;
  const audience = item.audience ?? "grantees";
  if (audience === "owner") return false;
  if (v.rights.read === "anyone" && audience !== "anyone") return false;
  return inScope(item, v.rights, items);
}

/** "read; confirm, challenge" — how a grant reads in a log line or a tool result. */
export function describeRights(r: Rights): string {
  const scope = r.items ? ` on ${r.items.length} item${r.items.length === 1 ? "" : "s"}` : r.clusters ? ` in cluster${r.clusters.length === 1 ? "" : "s"} ${r.clusters.join(", ")}` : "";
  const acts = r.acts.length ? r.acts.join(", ") : "no acts";
  const pass = r.handOff ? `; may pass on ${r.handOff} more time${r.handOff === 1 ? "" : "s"}` : "";
  return `${r.read === "anyone" ? "read (view link)" : "read"}; ${acts}${scope}${pass}`;
}
