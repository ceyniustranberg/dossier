import { createHash, randomBytes } from "node:crypto";
import { defaultAudience, ROLES, type ActName, type Kind, type Role } from "../../core/language.ts";
import { deriveState, type DossierState } from "../../core/state.ts";
import { checkAct, type ActRequest } from "../../core/rules.ts";
import { LINK_RIGHTS, OWNER_RIGHTS, canSee, narrow, describeRights, type Viewer } from "../../core/grants.ts";
import { findSecret } from "../../core/secrets.ts";
import type { DossierFile } from "../../core/format.ts";
import type { Act, DossierHead, Evidence, Holder, Item, Rights } from "../../core/types.ts";
import { hashToken, looksLikeId, looksLikeToken, newId, newToken } from "../token.ts";
import type { Db, Tx } from "./db.ts";

/**
 * Everything Dossier stores, on any `Db`. Every change to a dossier happens in `write()`, a transaction
 * that locks the dossier's row, replays its log, checks the act against the rules in src/core and
 * numbers it with the next revision. One writer at a time per dossier, so races have one winner.
 */

export const LIMITS = { itemsPerDossier: 250, dossiersPerUser: 100, actsPerDossier: 5000, codeMinutes: 15, codeMaxMinutes: 60, grantDays: 7, grantMaxDays: 30 } as const;

export class StoreError extends Error {
  status: number;
  rule?: string;
  constructor(status: number, message: string, rule?: string) { super(message); this.status = status; this.rule = rule; }
}

// ---- people, connections, tokens --------------------------------------------------------------

export async function upsertUser(db: Db, u: { id: string; email?: string | null; name?: string | null }) {
  await db.query(
    `insert into users (id, email, name, last_seen_at) values ($1, $2, $3, now())
     on conflict (id) do update set email = coalesce(excluded.email, users.email), name = coalesce(excluded.name, users.name), last_seen_at = now()`,
    [u.id, u.email ?? null, u.name ?? null]);
}

/** The connection for this person and client, created on first use. */
export async function findUser(db: Db, id: string): Promise<{ id: string; email: string | null; name: string | null } | null> {
  const [r] = await db.query<{ id: string; email: string | null; name: string | null }>("select id, email, name from users where id = $1", [id]);
  return r ?? null;
}
export async function connectionFor(db: Db, userId: string, clientId: string, clientName: string, kind: "oauth" | "token" | "dev"): Promise<string> {
  const rows = await db.query<{ id: string }>(
    `insert into connections (id, user_id, client_id, client_name, kind, last_seen_at) values ($1, $2, $3, $4, $5, now())
     on conflict (user_id, client_id) do update set client_name = excluded.client_name, last_seen_at = now() returning id`,
    [newId(16), userId, clientId, clientName.slice(0, 120), kind]);
  return rows[0].id;
}

export const personHolder = (userId: string, label?: string | null): Holder => ({ kind: "person", key: `person:${userId}`, user: userId, label: label || undefined });
export const agentHolder = (connectionId: string, userId: string, label: string): Holder => ({ kind: "agent", key: `agent:${connectionId}`, user: userId, label });
export const SERVER: Holder = { kind: "server", key: "server", label: "Dossier's own check" };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
export const linkHolder = (key: string): Holder => ({ kind: "link", key: `link:${sha(key)}`, label: "view link" });

export interface TokenOwner { tokenId: string; userId: string; email: string; lastUsedAt: number | null }

export async function issueToken(db: Db, userId: string, email: string): Promise<string> {
  await revokeTokens(db, userId);
  const token = newToken();
  await db.query("insert into api_tokens (id, user_id, email, token_hash) values ($1, $2, $3, $4)", [newId(16), userId, email, hashToken(token)]);
  return token;
}
export async function revokeTokens(db: Db, userId: string) {
  await db.query("update api_tokens set revoked_at = now() where user_id = $1 and revoked_at is null", [userId]);
}
export async function findToken(db: Db, token: string | undefined): Promise<TokenOwner | null> {
  if (!looksLikeToken(token)) return null;
  const [r] = await db.query<{ id: string; user_id: string; email: string; last_used_at: string | null }>(
    "select id, user_id, email, last_used_at from api_tokens where token_hash = $1 and revoked_at is null", [hashToken(token)]);
  return r ? { tokenId: r.id, userId: r.user_id, email: r.email, lastUsedAt: r.last_used_at ? Date.parse(r.last_used_at) : null } : null;
}
export async function touchToken(db: Db, tokenId: string) {
  await db.query("update api_tokens set last_used_at = now() where id = $1", [tokenId]);
}
export async function activeToken(db: Db, userId: string): Promise<{ createdAt: number; lastUsedAt: number | null } | null> {
  const [r] = await db.query<{ created_at: string; last_used_at: string | null }>(
    "select created_at, last_used_at from api_tokens where user_id = $1 and revoked_at is null order by created_at desc limit 1", [userId]);
  return r ? { createdAt: Date.parse(String(r.created_at)), lastUsedAt: r.last_used_at ? Date.parse(String(r.last_used_at)) : null } : null;
}

// ---- rows ---------------------------------------------------------------------------------------

type DossierRow = {
  id: string; owner: string; kind: Kind; title: string; query: string; brief: string; angle: string; clusters: string[];
  summary: DossierHead["summary"]; closed: DossierHead["closed"] | null; from_id: string | null; rev: string | number; created_at: string | Date; updated_at: string | Date;
};
type ItemRow = { id: string; content: Item; x: number | null; y: number | null; moved: boolean; ax: number | null; ay: number | null };
type ActRow = { rev: string | number; act: Act["act"]; target: string | null; anchor: Act["anchor"] | null; actor: Holder; reason: string | null; evidence: Evidence[] | null; payload: Record<string, unknown> | null; at: string | Date };
export type GrantRow = {
  id: string; dossier_id: string; holder_kind: "person" | "agent" | "link"; holder_key: string; holder_label: string | null; rights: Rights;
  parent_id: string | null; granted_by: Holder; pending: boolean; created_at: string | Date; expires_at: string | Date | null; revoked_at: string | Date | null;
};

const ms = (v: string | Date | null | undefined) => (v == null ? 0 : v instanceof Date ? v.getTime() : Date.parse(v));

const toHead = (d: DossierRow): DossierHead => ({
  id: d.id, owner: d.owner, kind: d.kind, title: d.title, query: d.query, brief: d.brief, angle: d.angle, clusters: d.clusters ?? [],
  summary: d.summary ?? {}, rev: Number(d.rev), createdAt: ms(d.created_at), updatedAt: ms(d.updated_at),
  ...(d.closed ? { closed: d.closed } : {}), ...(d.from_id ? { from: d.from_id } : {}),
});

/** An item with the board's position fields, when it has them. */
export type PlacedItem = Item & { x?: number; y?: number; moved?: boolean; ax?: number; ay?: number };

const toItem = (r: ItemRow): PlacedItem => ({
  ...r.content, id: r.id,
  ...(r.x != null && r.y != null ? { x: r.x, y: r.y } : {}),
  ...(r.moved ? { moved: true } : {}),
  ...(r.ax != null && r.ay != null ? { ax: r.ax, ay: r.ay } : {}),
});

const toAct = (r: ActRow): Act => JSON.parse(JSON.stringify({
  rev: Number(r.rev), act: r.act, target: r.target ?? undefined, anchor: r.anchor ?? undefined, actor: r.actor,
  reason: r.reason ?? undefined, evidence: r.evidence ?? undefined, payload: r.payload ?? undefined, at: ms(r.at),
}));

// ---- reading ------------------------------------------------------------------------------------

export interface Loaded { head: DossierHead; items: PlacedItem[]; acts: Act[] }

export async function meta(db: Tx, id: string): Promise<{ id: string; owner: string; rev: number; updatedAt: number; kind: Kind } | null> {
  if (!looksLikeId(id)) return null;
  const [d] = await db.query<{ id: string; owner: string; rev: string; updated_at: string; kind: Kind }>("select id, owner, rev, updated_at, kind from dossiers where id = $1", [id]);
  return d ? { id: d.id, owner: d.owner, rev: Number(d.rev), updatedAt: ms(d.updated_at), kind: d.kind } : null;
}

async function loadRows(db: Tx, id: string, lock = false): Promise<Loaded | null> {
  if (!looksLikeId(id)) return null;
  const [d] = await db.query<DossierRow>(`select * from dossiers where id = $1${lock ? " for update" : ""}`, [id]);
  if (!d) return null;
  const [items, acts] = await Promise.all([
    db.query<ItemRow>("select id, content, x, y, moved, ax, ay from items where dossier_id = $1 order by seq", [id]),
    db.query<ActRow>("select rev, act, target, anchor, actor, reason, evidence, payload, at from acts where dossier_id = $1 order by rev", [id]),
  ]);
  return { head: toHead(d), items: items.map(toItem), acts: acts.map(toAct) };
}

export const load = (db: Db, id: string) => loadRows(db, id);

/** Grants this holder holds on this dossier, active only. */
async function activeGrants(db: Tx, dossierId: string, holderKey: string): Promise<GrantRow[]> {
  return db.query<GrantRow>(
    `select * from grants where dossier_id = $1 and holder_key = $2 and revoked_at is null and not pending
     and (expires_at is null or expires_at > now())`, [dossierId, holderKey]);
}

/** Several grants held by one holder add up: the union of their acts, the widest read and scope. */
export function combine(grants: Rights[]): Rights | null {
  if (!grants.length) return null;
  const acts = [...new Set(grants.flatMap((g) => g.acts))] as ActName[];
  const unscoped = grants.some((g) => !g.items && !g.clusters);
  const items = unscoped ? undefined : [...new Set(grants.flatMap((g) => g.items ?? []))];
  const clusters = unscoped ? undefined : [...new Set(grants.flatMap((g) => g.clusters ?? []))];
  return {
    read: grants.some((g) => g.read === "all") ? "all" : "anyone", acts,
    ...(items?.length ? { items } : {}), ...(clusters?.length ? { clusters } : {}),
    handOff: Math.max(...grants.map((g) => g.handOff)),
  };
}

export interface Access extends Viewer { grants: GrantRow[] }

/** What this holder may do on this dossier, or null when it may not even read it. */
export async function access(db: Tx, head: Pick<DossierHead, "id" | "owner">, holder: Holder): Promise<Access | null> {
  if (holder.user && holder.user === head.owner && (holder.kind === "person" || holder.kind === "agent"))
    return { holder, owner: true, rights: OWNER_RIGHTS, grants: [] };
  if (holder.kind === "server") return { holder, owner: true, rights: OWNER_RIGHTS, grants: [] };
  const grants = await activeGrants(db, head.id, holder.key);
  const rights = combine(grants.map((g) => (g.holder_kind === "link" ? { ...LINK_RIGHTS, ...g.rights, read: "anyone" as const, acts: [] } : g.rights)));
  return rights ? { holder, owner: false, rights, grants } : null;
}

export interface Opened extends Loaded { st: DossierState; viewer: Access; visible: PlacedItem[] }

/** The dossier as this holder may see it. 404 when it doesn't exist or this holder has no right to read it. */
export async function open(db: Db, id: string, holder: Holder): Promise<Opened> {
  const l = await loadRows(db, id);
  const viewer = l && (await access(db, l.head, holder));
  if (!l || !viewer) throw new StoreError(404, `No dossier "${id}" that you can read. list_dossiers shows yours and the ones handed to you.`);
  const st = deriveState(l.items, l.acts);
  return { ...l, st, viewer, visible: l.items.filter((i) => canSee(i, viewer, st.items)) };
}

export interface DossierListing { id: string; title: string; kind: Kind; createdAt: number; updatedAt: number; items: number; closed: boolean; owner?: string }

export async function listDossiers(db: Db, owner: string): Promise<DossierListing[]> {
  const rows = await db.query<{ id: string; title: string; kind: Kind; created_at: string; updated_at: string; closed: unknown; n: string }>(
    `select d.id, d.title, d.kind, d.created_at, d.updated_at, d.closed, (select count(*) from items i where i.dossier_id = d.id) as n
     from dossiers d where d.owner = $1 order by d.created_at desc limit $2`, [owner, LIMITS.dossiersPerUser]);
  return rows.map((d) => ({ id: d.id, title: d.title, kind: d.kind, createdAt: ms(d.created_at), updatedAt: ms(d.updated_at), items: Number(d.n), closed: !!d.closed }));
}

/** Dossiers someone else owns that this person, or one of their agent connections, holds a grant on. */
export async function listShared(db: Db, userId: string): Promise<DossierListing[]> {
  const rows = await db.query<{ id: string; title: string; kind: Kind; created_at: string; updated_at: string; closed: unknown; owner_email: string | null; n: string }>(
    `select distinct d.id, d.title, d.kind, d.created_at, d.updated_at, d.closed, u.email as owner_email,
       (select count(*) from items i where i.dossier_id = d.id) as n
     from grants g join dossiers d on d.id = g.dossier_id left join users u on u.id = d.owner
     where g.revoked_at is null and (g.expires_at is null or g.expires_at > now()) and d.owner <> $1
       and (g.holder_key = 'person:' || $1 or g.holder_key in (select 'agent:' || c.id from connections c where c.user_id = $1))
     order by d.updated_at desc limit 100`, [userId]);
  return rows.map((d) => ({ id: d.id, title: d.title, kind: d.kind, createdAt: ms(d.created_at), updatedAt: ms(d.updated_at), items: Number(d.n), closed: !!d.closed, owner: d.owner_email ?? undefined }));
}

// ---- writing ------------------------------------------------------------------------------------

export interface Writer {
  head: DossierHead;
  items: PlacedItem[];
  acts: Act[];
  viewer: Access;
  readonly st: DossierState;
  /** Check an act against the rules; throws a StoreError naming the rule. */
  check(req: ActRequest): void;
  /** Append an act to the log with the next revision. */
  log(a: Omit<Act, "rev" | "at" | "actor"> & { actor?: Holder }): Promise<Act>;
  /** Insert an item (its `add` act is logged separately by the caller). */
  putItem(item: Item): Promise<void>;
  patchHead(patch: Partial<Pick<DossierHead, "title" | "angle" | "brief" | "summary" | "closed">>): Promise<void>;
  tx: Tx;
}

/** Run `fn` as the one writer of this dossier: row locked, state replayed, acts numbered. */
export async function write<T>(db: Db, id: string, holder: Holder, fn: (w: Writer) => Promise<T>): Promise<T> {
  return db.tx(async (tx) => {
    const l = await loadRows(tx, id, true);
    const viewer = l && (await access(tx, l.head, holder));
    if (!l || !viewer) throw new StoreError(404, `No dossier "${id}" that you can read. list_dossiers shows yours and the ones handed to you.`);
    const { head, items, acts } = l;
    let st = deriveState(items, acts), dirty = false;
    const w: Writer = {
      head, items, acts, viewer, tx,
      get st() { if (dirty) { st = deriveState(items, acts); dirty = false; } return st; },
      check(req) {
        const r = checkAct(w.st, req, viewer);
        if (!r.ok) throw new StoreError(r.rule === "not_granted" || r.rule === "owner_only" || r.rule === "out_of_scope" ? 403 : 409, r.message, r.rule);
      },
      async log(a) {
        if (acts.length >= LIMITS.actsPerDossier) throw new StoreError(409, `This dossier's log is full (${LIMITS.actsPerDossier} acts). Close it and continue in a new one.`, "log_full");
        const act: Act = JSON.parse(JSON.stringify({ ...a, actor: a.actor ?? holder, rev: head.rev + 1, at: Date.now() }));
        await tx.query(
          "insert into acts (dossier_id, rev, act, target, anchor, actor, reason, evidence, payload) values ($1, $2, $3, $4, $5, $6, $7, $8, $9)",
          [id, act.rev, act.act, act.target ?? null, act.anchor ? JSON.stringify(act.anchor) : null, JSON.stringify(act.actor), act.reason ?? null,
            act.evidence ? JSON.stringify(act.evidence) : null, act.payload ? JSON.stringify(act.payload) : null]);
        head.rev = act.rev; acts.push(act); dirty = true;
        return act;
      },
      async putItem(item) {
        const { x: _x, y: _y, moved: _m, ax: _ax, ay: _ay, ...content } = item as PlacedItem;
        void [_x, _y, _m, _ax, _ay];
        await tx.query(
          "insert into items (dossier_id, id, content) values ($1, $2, $3) on conflict (dossier_id, id) do update set content = excluded.content",
          [id, item.id, JSON.stringify(content)]);
        const at = items.findIndex((i) => i.id === item.id);
        if (at >= 0) items[at] = item; else items.push(item);
        dirty = true;
      },
      async patchHead(patch) {
        Object.assign(head, patch);
        const cols = Object.keys(patch) as (keyof typeof patch)[];
        if (!cols.length) return;
        const json = (k: string) => k === "summary" || k === "closed";
        await tx.query(`update dossiers set ${cols.map((c, i) => `${c} = $${i + 2}${json(c) ? "::jsonb" : ""}`).join(", ")} where id = $1`,
          [id, ...cols.map((c) => (json(c) ? JSON.stringify(patch[c]) : patch[c]))]);
      },
    };
    const out = await fn(w);
    await tx.query("update dossiers set rev = $2, updated_at = now() where id = $1", [id, head.rev]);
    return out;
  });
}

// ---- dossiers -----------------------------------------------------------------------------------

export interface NewDossier { kind: Kind; title: string; brief: string; angle: string; query: string; clusters: string[]; from?: string; link?: boolean }

/** A new, empty dossier, with its `create` act. Research dossiers get a view link unless `link` is false. */
export async function createDossier(db: Db, holder: Holder, d: NewDossier): Promise<{ id: string; linkKey?: string }> {
  if (!holder.user) throw new StoreError(401, "Only a signed-in person or their agent can start a dossier.");
  const [{ n }] = await db.query<{ n: string }>("select count(*) as n from dossiers where owner = $1", [holder.user]);
  if (Number(n) >= LIMITS.dossiersPerUser) throw new StoreError(429, `You have ${n} dossiers, the limit is ${LIMITS.dossiersPerUser}. Delete some first.`);
  const id = newId();
  await db.query(
    "insert into dossiers (id, owner, kind, title, query, brief, angle, clusters, from_id) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)",
    [id, holder.user, d.kind, d.title, d.query, d.brief, d.angle, JSON.stringify(d.clusters), d.from ?? null]);
  let linkKey: string | undefined;
  await write(db, id, holder, async (w) => {
    await w.log({ act: "create", payload: { kind: d.kind, title: d.title, ...(d.from ? { from: d.from } : {}) } });
    if (d.link ?? d.kind === "research") linkKey = await setLinkIn(w, "on");
  });
  return { id, linkKey };
}

export async function deleteDossier(db: Db, id: string, holder: Holder) {
  const m = await meta(db, id);
  if (!m || holder.user !== m.owner) throw new StoreError(404, `No dossier "${id}" in your account. list_dossiers shows yours.`);
  await db.query("delete from dossiers where id = $1", [id]);
}

/** Change the title, angle, brief or summary: an `update` act. The owner's side, or a holder that may add items. */
export async function updateHead(db: Db, id: string, holder: Holder, patch: Partial<Pick<DossierHead, "title" | "angle" | "brief" | "summary">>) {
  return write(db, id, holder, async (w) => {
    if (w.st.closed) throw new StoreError(409, "This dossier is closed.", "closed");
    if (!w.viewer.owner && !w.viewer.rights.acts.includes("add")) throw new StoreError(403, 'Changing the summary or title needs "add" in your grant.', "not_granted");
    await w.patchHead(patch);
    await w.log({ act: "update", payload: { fields: Object.keys(patch) } });
    return w.head.rev;
  });
}

// ---- items --------------------------------------------------------------------------------------

export interface AddResult { rev: number; ids: Map<string, string>; added: string[]; dropped: string[]; total: number }

/**
 * Add sanitized items. The agent's own ids (`c1`…) map to stored ids, so `parent`, `rel`, `supersedes`,
 * `answers` and `depends_on` can point at items in the same call or already on the dossier. An item with
 * `supersedes` also logs a `supersede`; one with `answers` logs an `answer`. Refuses the whole call if any
 * item looks like it carries a credential.
 */
export async function addItems(db: Db, id: string, holder: Holder, input: Item[], opts: { parent?: string } = {}): Promise<AddResult> {
  for (const [n, it] of input.entries()) {
    const hit = findSecret(it);
    if (hit) throw new StoreError(422, `Item ${n + 1} (${it.title ?? it.t}): ${hit.field} looks like ${hit.what}. Leave credentials out of dossiers; say where the secret is kept instead.`, "credential");
  }
  return write(db, id, holder, async (w) => {
    w.check({ act: "add" });
    const have = w.items.length;
    if (have + input.length > LIMITS.itemsPerDossier)
      throw new StoreError(409, `This dossier has ${have} items; adding ${input.length} would pass the limit of ${LIMITS.itemsPerDossier}.`, "full");
    const existing = new Set(w.items.map((i) => i.id));
    const ids = new Map<string, string>();
    const real = input.map((it) => { const rid = "k" + newId(10); if (it.id) ids.set(it.id, rid); return rid; });
    const resolve = (ref?: string) => (ref ? ids.get(ref) ?? (existing.has(ref) ? ref : undefined) : undefined);
    const nClusters = Math.max(1, w.head.clusters.length);
    const added: string[] = [];
    for (const [n, it] of input.entries()) {
      const rid = real[n];
      const item: Item = JSON.parse(JSON.stringify({
        ...it, id: rid, c: Math.min(Math.max(0, it.c), nClusters - 1),
        parent: resolve(it.parent ?? opts.parent), rel: resolve(it.rel), supersedes: resolve(it.supersedes), answers: resolve(it.answers),
        depends_on: it.depends_on?.map(resolve).filter(Boolean),
        audience: it.audience ?? defaultAudience(w.head.kind),
        author: holder, rev: w.head.rev + 1, at: Date.now(),
      }));
      for (const k of ["parent", "rel", "supersedes", "answers"] as const) if (item[k] === rid) delete item[k];
      if (!w.viewer.owner && item.audience === "owner") item.audience = "grantees";
      if (item.supersedes) w.check({ act: "supersede", target: item.supersedes });
      if (item.answers) w.check({ act: "answer", target: item.answers });
      await w.putItem(item);
      await w.log({ act: "add", target: rid, payload: { type: item.t, ...(it.id ? { as: it.id } : {}) } });
      if (item.supersedes) await w.log({ act: "supersede", target: item.supersedes, payload: { by: rid } });
      if (item.answers) await w.log({ act: "answer", target: item.answers, payload: { by: rid } });
      added.push(rid);
    }
    return { rev: w.head.rev, ids, added, dropped: [], total: w.items.length };
  });
}

/** A server-made item (e.g. an image gallery), logged as an `add` by the holder who asked for it. */
export async function addServerItem(db: Db, id: string, holder: Holder, item: Item) {
  return write(db, id, holder, async (w) => {
    w.check({ act: "add" });
    const full: Item = { ...item, author: holder, rev: w.head.rev + 1, at: Date.now(), audience: item.audience ?? defaultAudience(w.head.kind) };
    await w.putItem(full);
    await w.log({ act: "add", target: item.id, payload: { type: item.t } });
    return w.head.rev;
  });
}

export interface ActInput extends ActRequest { anchor?: Act["anchor"]; evidence?: Evidence[]; item?: Item }

/**
 * Perform one act from the language. `ask` adds a question item; `answer` and `supersede` take a new
 * `item` (or, for answer, `payload.by` naming an item already there).
 */
export async function perform(db: Db, id: string, holder: Holder, req: ActInput): Promise<{ rev: number; act: Act; item?: string }> {
  if (req.item) {
    const hit = findSecret(req.item);
    if (hit) throw new StoreError(422, `${hit.field} looks like ${hit.what}. Leave credentials out of dossiers.`, "credential");
  }
  if (["hand_off", "pick_up", "add"].includes(req.act))
    throw new StoreError(400, `Use the ${req.act === "add" ? "add_items" : req.act} tool for "${req.act}".`, "use_tool");
  return write(db, id, holder, async (w) => {
    w.check(req);
    const base = { reason: req.reason, evidence: req.evidence as Evidence[] | undefined, anchor: req.anchor };
    const newItem = async (it: Item, extra: Partial<Item>) => {
      w.check({ act: "add" });
      const rid = "k" + newId(10);
      const item: Item = JSON.parse(JSON.stringify({ ...it, ...extra, id: rid, c: Math.min(Math.max(0, it.c ?? 0), Math.max(0, w.head.clusters.length - 1)),
        audience: it.audience ?? defaultAudience(w.head.kind), author: holder, rev: w.head.rev + 1, at: Date.now() }));
      await w.putItem(item);
      await w.log({ act: "add", target: rid, payload: { type: item.t } });
      return rid;
    };
    switch (req.act) {
      case "ask": {
        const about = req.target ? w.items.find((i) => i.id === req.target) : undefined;
        const qid = await newItem({ id: "", t: "question", c: about?.c ?? 0, title: String(req.payload!.question).slice(0, 200), body: req.reason, to: typeof req.payload?.to === "string" ? req.payload.to.slice(0, 80) : "anyone" } as Item,
          { parent: about?.id });
        const act = await w.log({ act: "ask", target: qid, payload: { ...(about ? { about: about.id } : {}), to: req.payload?.to ?? "anyone" }, ...base });
        return { rev: w.head.rev, act, item: qid };
      }
      case "answer": case "supersede": {
        let by = typeof req.payload?.by === "string" && w.items.some((i) => i.id === req.payload!.by) ? (req.payload.by as string) : undefined;
        if (!by) {
          if (!req.item) throw new StoreError(400, `"${req.act}" needs an item: the ${req.act === "answer" ? "answer" : "replacement"}.`, "item_required");
          const target = w.items.find((i) => i.id === req.target)!;
          by = await newItem({ ...req.item, c: req.item.c ?? target.c }, req.act === "answer" ? { answers: req.target, parent: req.target } : { supersedes: req.target });
        }
        const act = await w.log({ act: req.act, target: req.target, payload: { by }, ...base });
        return { rev: w.head.rev, act, item: by };
      }
      case "close": {
        const outcome = String(req.payload?.outcome ?? "done").slice(0, 200);
        const successor = typeof req.payload?.successor === "string" ? req.payload.successor.slice(0, 80) : undefined;
        const act = await w.log({ act: "close", payload: { outcome, ...(successor ? { successor } : {}) }, ...base });
        await w.patchHead({ closed: { outcome, ...(successor ? { successor } : {}), at: Date.now() } });
        return { rev: w.head.rev, act };
      }
      default: {
        const payload = req.act === "flag" ? { kind: req.payload!.kind } : undefined;
        const act = await w.log({ act: req.act, target: req.target, ...(payload ? { payload } : {}), ...base });
        return { rev: w.head.rev, act };
      }
    }
  });
}

/** The server's own look at an item: record what it found as a `check` act, and the evidence's check results. */
export async function recordCheck(db: Db, id: string, target: string, result: { ok: boolean; quoteFound: boolean; detail: string; evidence: Evidence[] }) {
  return write(db, id, SERVER, async (w) => {
    const item = w.items.find((i) => i.id === target);
    if (!item) throw new StoreError(404, `No item "${target}" on this dossier.`);
    await w.putItem({ ...item, evidence: result.evidence });
    await w.log({ act: "check", target, reason: result.detail, payload: { ok: result.ok, quoteFound: result.quoteFound } });
    return w.head.rev;
  });
}

// ---- grants, pairing codes, the view link ----------------------------------------------------------

const CROCKFORD = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
/** `DSR-XXXX-XXXX`: 40 random bits, no ambiguous letters. One use, minutes long, rate-limited. */
export function newCode(): string {
  const b = randomBytes(8);
  let s = "";
  for (let i = 0; i < 8; i++) s += CROCKFORD[b[i] & 31];
  return `DSR-${s.slice(0, 4)}-${s.slice(4)}`;
}
export const normCode = (code: string) => code.trim().toUpperCase().replace(/[^0-9A-Z]/g, "").replace(/^DSR/, "").replace(/O/g, "0").replace(/[IL]/g, "1");

export interface HandOffInput {
  role?: Role;
  acts?: ActName[];
  read?: "all" | "anyone";
  items?: string[];
  clusters?: number[];
  handOff?: number;
  codeMinutes?: number;
  grantDays?: number;
  needsApproval?: boolean;
  note?: string;
}

/** Start a handover: check the rights narrow the giver's own, log `hand_off`, return a one-time code. */
export async function handOff(db: Db, id: string, holder: Holder, h: HandOffInput): Promise<{ code: string; expiresAt: number; rights: Rights; rev: number }> {
  return write(db, id, holder, async (w) => {
    w.check({ act: "hand_off" });
    const want: Partial<Rights> = {
      ...(h.read ? { read: h.read } : {}),
      acts: h.acts ?? (h.role ? [...ROLES[h.role]] : undefined),
      ...(h.items ? { items: h.items } : {}), ...(h.clusters ? { clusters: h.clusters } : {}),
      handOff: h.handOff ?? 0,
    };
    // The giver's own grant (for a non-owner, the one with the most room to pass on) becomes the parent.
    const parent = w.viewer.owner ? null : [...w.viewer.grants].sort((a, b) => b.rights.handOff - a.rights.handOff)[0];
    const n = narrow(parent ? parent.rights : OWNER_RIGHTS, want);
    if (!n.ok) throw new StoreError(403, n.message, n.rule);
    const unknown = (n.rights.items ?? []).filter((i) => !w.items.some((x) => x.id === i));
    if (unknown.length) throw new StoreError(400, `No such items: ${unknown.join(", ")}.`, "no_such_item");
    const minutes = Math.min(Math.max(1, h.codeMinutes ?? LIMITS.codeMinutes), LIMITS.codeMaxMinutes);
    let days = Math.min(Math.max(1 / 24, h.grantDays ?? LIMITS.grantDays), LIMITS.grantMaxDays);
    if (parent?.expires_at) days = Math.min(days, (ms(parent.expires_at) - Date.now()) / 86_400_000);
    const code = newCode();
    const expiresAt = Date.now() + minutes * 60_000;
    await w.tx.query(
      `insert into pairing_codes (code_hash, dossier_id, parent_grant, rights, created_by, note, needs_approval, grant_ttl_s, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
      [sha(normCode(code)), id, parent?.id ?? null, JSON.stringify(n.rights), JSON.stringify(holder), h.note?.slice(0, 500) ?? null, !!h.needsApproval,
        Math.round(days * 86_400), new Date(expiresAt).toISOString()]);
    await w.log({ act: "hand_off", reason: h.note, payload: { rights: n.rights, describe: describeRights(n.rights), needs_approval: !!h.needsApproval, code_expires: expiresAt } });
    return { code, expiresAt, rights: n.rights, rev: w.head.rev };
  });
}

export interface PickedUp { dossierId: string; grantId?: string; pending: boolean; rights: Rights; owner: boolean; from: Holder; rev: number }

/**
 * Redeem a pairing code. The first holder to redeem it gets the grant and the code dies; the update that
 * marks it redeemed only matches while it is unredeemed, so two redeemers can't both win.
 */
export async function pickUp(db: Db, code: string, holder: Holder): Promise<PickedUp> {
  if (!holder.user || (holder.kind !== "agent" && holder.kind !== "person")) throw new StoreError(401, "Sign in to pick up a dossier.");
  const hash = sha(normCode(code));
  const [c] = await db.query<{ dossier_id: string; expires_at: string; redeemed_at: string | null }>("select dossier_id, expires_at, redeemed_at from pairing_codes where code_hash = $1", [hash]);
  if (!c || c.redeemed_at || ms(c.expires_at) < Date.now()) throw new StoreError(404, "That pairing code is unknown, used or expired. Ask whoever handed it to you for a new one.", "bad_code");
  return db.tx(async (tx) => {
    const [d] = await tx.query<DossierRow>("select * from dossiers where id = $1 for update", [c.dossier_id]);
    const [row] = await tx.query<{ parent_grant: string | null; rights: Rights; created_by: Holder; needs_approval: boolean; grant_ttl_s: number | null }>(
      "update pairing_codes set redeemed_at = now() where code_hash = $1 and redeemed_at is null and expires_at > now() returning parent_grant, rights, created_by, needs_approval, grant_ttl_s", [hash]);
    if (!d || !row) throw new StoreError(404, "That pairing code is unknown, used or expired. Ask whoever handed it to you for a new one.", "bad_code");
    if (d.closed) throw new StoreError(409, "That dossier is closed.", "closed");
    if (row.parent_grant) {
      const [p] = await tx.query<{ ok: boolean }>("select (revoked_at is null and (expires_at is null or expires_at > now())) as ok from grants where id = $1", [row.parent_grant]);
      if (!p?.ok) throw new StoreError(410, "The grant this code was passed on from has been revoked or has expired.", "parent_revoked");
    }
    const owner = holder.user === d.owner;
    let grantId: string | undefined;
    if (!owner) {
      grantId = newId(16);
      await tx.query(
        `insert into grants (id, dossier_id, holder_kind, holder_key, holder_label, rights, parent_id, granted_by, pending, expires_at)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [grantId, d.id, holder.kind, holder.key, holder.label ?? null, JSON.stringify(row.rights), row.parent_grant, JSON.stringify(row.created_by), row.needs_approval,
          row.grant_ttl_s ? new Date(Date.now() + row.grant_ttl_s * 1000).toISOString() : null]);
      await tx.query("update pairing_codes set redeemed_grant = $2 where code_hash = $1", [hash, grantId]);
    }
    const rev = Number(d.rev) + 1;
    await tx.query("insert into acts (dossier_id, rev, act, actor, payload) values ($1, $2, 'pick_up', $3, $4)",
      [d.id, rev, JSON.stringify(holder), JSON.stringify({ from: row.created_by, ...(grantId ? { grant: grantId } : {}), pending: owner ? false : row.needs_approval })]);
    await tx.query("update dossiers set rev = $2, updated_at = now() where id = $1", [d.id, rev]);
    return { dossierId: d.id, grantId, pending: owner ? false : row.needs_approval, rights: owner ? OWNER_RIGHTS : row.rights, owner, from: row.created_by, rev };
  });
}

/** Grants on a dossier: all of them for the owner's side, the holder's own otherwise. */
export async function listGrants(db: Db, id: string, holder: Holder): Promise<GrantRow[]> {
  const o = await open(db, id, holder);
  return o.viewer.owner
    ? db.query<GrantRow>("select * from grants where dossier_id = $1 order by created_at", [id])
    : db.query<GrantRow>("select * from grants where dossier_id = $1 and holder_key = $2 order by created_at", [id, holder.key]);
}

/** The owner's side approves a pickup that was waiting for it. */
export async function approve(db: Db, id: string, holder: Holder, grantId: string) {
  return write(db, id, holder, async (w) => {
    if (!w.viewer.owner) throw new StoreError(403, "Only the owner's side can approve a pickup.", "owner_only");
    const r = await w.tx.query("update grants set pending = false where id = $1 and dossier_id = $2 and pending and revoked_at is null returning id", [grantId, id]);
    if (!r.length) throw new StoreError(404, `No pickup "${grantId}" waiting for approval.`);
    await w.log({ act: "approve", payload: { grant: grantId } });
    return w.head.rev;
  });
}

/** Revoke a grant and everything passed on from it. The owner's side, or whoever holds the grant it came from. */
export async function revoke(db: Db, id: string, holder: Holder, grantId: string, reason?: string) {
  return write(db, id, holder, async (w) => {
    const [g] = await w.tx.query<GrantRow>("select * from grants where id = $1 and dossier_id = $2", [grantId, id]);
    if (!g) throw new StoreError(404, `No grant "${grantId}" on this dossier.`);
    const giver = g.parent_id && w.viewer.grants.some((x) => x.id === g.parent_id);
    if (!w.viewer.owner && !giver && g.holder_key !== holder.key) throw new StoreError(403, "Only the owner's side, whoever passed this grant on, or its holder can revoke it.", "not_giver");
    const gone = await w.tx.query<{ id: string }>(
      `with recursive tree as (select id from grants where id = $1 union all select g.id from grants g join tree t on g.parent_id = t.id)
       update grants set revoked_at = now() where id in (select id from tree) and revoked_at is null returning id`, [grantId]);
    await w.log({ act: "revoke", reason, payload: { grant: grantId, revoked: gone.length } });
    return gone.length;
  });
}

async function setLinkIn(w: Writer, mode: "on" | "off" | "rotate"): Promise<string | undefined> {
  if (!w.viewer.owner) throw new StoreError(403, "Only the owner's side can change the view link.", "owner_only");
  await w.tx.query("update grants set revoked_at = now() where dossier_id = $1 and holder_kind = 'link' and revoked_at is null", [w.head.id]);
  let key: string | undefined;
  if (mode !== "off") {
    key = newId(24);
    await w.tx.query(
      "insert into grants (id, dossier_id, holder_kind, holder_key, holder_label, rights, granted_by) values ($1, $2, 'link', $3, 'view link', $4, $5)",
      [newId(16), w.head.id, linkHolder(key).key, JSON.stringify(LINK_RIGHTS), JSON.stringify(w.viewer.holder)]);
  }
  await w.log({ act: "set_link", payload: { on: mode !== "off", replaced: mode === "rotate" } });
  return key;
}

/** Turn the view link on, off, or replace it (which kills the old one). Returns the new key. */
export async function setLink(db: Db, id: string, holder: Holder, mode: "on" | "off" | "rotate") {
  return write(db, id, holder, async (w) => ({ key: await setLinkIn(w, mode), rev: w.head.rev }));
}

/** Is there a live view link? (Its key is never stored, so it can't be shown again: rotate to get a new one.) */
export async function hasLink(db: Db, id: string): Promise<boolean> {
  const r = await db.query("select 1 from grants where dossier_id = $1 and holder_kind = 'link' and revoked_at is null limit 1", [id]);
  return r.length > 0;
}

// ---- import -------------------------------------------------------------------------------------------

/**
 * A dossier file becomes a new dossier of the importer's. Items keep their ids; the original actors are
 * recorded as `imported` holders, so the statuses their acts add up to survive. Grants never travel.
 */
export async function importFile(db: Db, holder: Holder, file: DossierFile): Promise<string> {
  const d = file.dossier;
  const { id } = await createDossier(db, holder, { kind: d.kind, title: d.title, brief: d.brief, angle: d.angle, query: d.query, clusters: d.clusters, from: d.id, link: false });
  const asImported = (h: Holder): Holder => (h.kind === "imported" ? h : { kind: "imported", key: `imported:${h.key}`, label: `${h.label ?? h.key} (imported)` });
  await write(db, id, holder, async (w) => {
    if (file.items.length > LIMITS.itemsPerDossier) throw new StoreError(409, `The file has ${file.items.length} items; the limit is ${LIMITS.itemsPerDossier}.`);
    for (const raw of file.items) {
      const hit = findSecret(raw);
      if (hit) throw new StoreError(422, `Item ${raw.id}: ${hit.field} looks like ${hit.what}.`, "credential");
      const item = raw as unknown as Item;
      await w.putItem({ ...item, ...(item.author ? { author: asImported(item.author) } : {}) });
    }
    for (const a of file.acts) {
      if (a.act === "create" || a.act === "hand_off" || a.act === "pick_up" || a.act === "set_link" || a.act === "approve" || a.act === "revoke") continue;
      await w.log({ ...(a as unknown as Act), actor: asImported(a.actor as Holder) });
    }
    await w.patchHead({ summary: d.summary, ...(d.closed ? { closed: d.closed } : {}) });
    await w.log({ act: "import", payload: { from: d.id, items: file.items.length, acts: file.acts.length } });
  });
  return id;
}
