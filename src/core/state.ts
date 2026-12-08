import type { Act, DossierHead, Holder, Item, ItemState } from "./types.ts";
import type { FlagKind } from "./language.ts";
import { FLAG_KINDS } from "./language.ts";

/**
 * Status is derived from acts, never stored. This module replays a dossier's log over its items and
 * says where every item stands: its status, flags, pin, step state and answers. Pure and order-sensitive:
 * acts are applied in revision order.
 */

export interface DossierState {
  items: Map<string, Item>;
  state: Map<string, ItemState>;
  closed?: { outcome: string; successor?: string; rev: number };
  /** The custody chain: who handed to whom, in order. */
  custody: { from: Holder; to?: Holder; rev: number; grant?: string }[];
}

const fresh = (item: Item): ItemState => {
  const base = item.status ?? "reported";
  return {
    status: base, base, flags: [], pinned: false, confirmations: 0, challenges: 0, lastRev: item.rev ?? 0,
    ...(item.t === "next_step" ? { step: { state: "open" as const } } : {}),
  };
};

const isFlagKind = (k: unknown): k is FlagKind => typeof k === "string" && (FLAG_KINDS as readonly string[]).includes(k);

/** Is this date (ISO, or anything Date.parse reads) in the past? Unparseable dates never make an item stale. */
export function expired(validUntil: string | undefined, now: number): boolean {
  if (!validUntil) return false;
  const t = Date.parse(validUntil);
  return Number.isFinite(t) && t < now;
}

export function deriveState(items: Item[], acts: Act[], now = Date.now()): DossierState {
  const byId = new Map(items.map((i) => [i.id, i]));
  const state = new Map(items.map((i) => [i.id, fresh(i)]));
  const out: DossierState = { items: byId, state, custody: [] };

  for (const a of [...acts].sort((x, y) => x.rev - y.rev)) {
    const s = a.target ? state.get(a.target) : undefined;
    if (s) s.lastRev = Math.max(s.lastRev, a.rev);
    switch (a.act) {
      case "confirm":
        if (s && s.status !== "superseded") { s.status = "verified"; s.base = "verified"; s.confirmations++; }
        break;
      case "check": {
        // The server's own look at an item's evidence. A found quote counts as a confirmation by the server;
        // a dead link or a missing quote is flagged, not disputed: it may be the page that changed.
        if (!s || s.status === "superseded") break;
        if (a.payload?.ok === true && a.payload?.quoteFound === true) { s.status = "verified"; s.base = "verified"; s.confirmations++; }
        else if (a.payload?.ok === false) s.flags.push({ kind: "check_failed", by: a.actor, reason: a.reason, rev: a.rev });
        break;
      }
      case "challenge":
        if (s && s.status !== "superseded") { s.status = "disputed"; s.base = "disputed"; s.challenges++; }
        break;
      case "supersede":
        if (s) { s.status = "superseded"; s.base = "superseded"; s.supersededBy = typeof a.payload?.by === "string" ? a.payload.by : undefined; }
        break;
      case "answer":
        if (s) s.answeredBy = typeof a.payload?.by === "string" ? a.payload.by : s.answeredBy ?? "answered";
        break;
      case "flag":
        if (s && isFlagKind(a.payload?.kind)) s.flags.push({ kind: a.payload.kind, by: a.actor, reason: a.reason, rev: a.rev });
        break;
      case "pin": if (s) s.pinned = true; break;
      case "unpin": if (s) s.pinned = false; break;
      case "claim": if (s?.step) s.step = { state: "claimed", claimant: a.actor }; break;
      case "release": if (s?.step) s.step = { state: "open" }; break;
      case "complete": if (s?.step) s.step = { ...s.step, state: "done" }; break;
      case "block": if (s?.step) s.step = { ...s.step, state: "blocked", reason: a.reason }; break;
      case "pick_up":
        out.custody.push({ from: (a.payload?.from as Holder | undefined) ?? a.actor, to: a.actor, rev: a.rev, grant: a.payload?.grant as string | undefined });
        break;
      case "close":
        out.closed = { outcome: String(a.payload?.outcome ?? "done"), successor: a.payload?.successor as string | undefined, rev: a.rev };
        break;
    }
  }

  for (const [id, s] of state) {
    const item = byId.get(id)!;
    if (s.status !== "superseded" && expired(item.valid_until, now)) s.status = "stale";
  }
  return out;
}

/** Where the dossier as a whole stands, for headers. */
export function closedFrom(head: Pick<DossierHead, "closed">, st: DossierState) {
  return st.closed ?? (head.closed ? { ...head.closed, rev: 0 } : undefined);
}
