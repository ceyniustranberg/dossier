import { publicUrl } from "../lib/og.ts";
import { AUDIENCES, HANDOVER_TYPES, ITEM_TYPES, OUTCOMES, WRITER_STATUSES, type ItemType } from "./language.ts";
import type { ArtifactRef, Evidence, Item, Source } from "./types.ts";

/**
 * The boundary between what an agent sent and what a dossier stores. Every string is cut to size,
 * every link must be an ordinary public http(s) address, enums must be one of their values, and
 * anything else is dropped. The server fills in author, revision, time and audience afterwards.
 */

const str = (v: unknown, max: number) => (typeof v === "string" || typeof v === "number" ? String(v).slice(0, max) : undefined);
const strs = (v: unknown, n: number, max: number) =>
  Array.isArray(v) ? v.map((x) => str(x, max)).filter((x): x is string => !!x).slice(0, n) : undefined;
const oneOf = <T extends string>(v: unknown, list: readonly T[]): T | undefined => (typeof v === "string" && (list as readonly string[]).includes(v) ? (v as T) : undefined);

const normUrl = (u: string) => u.trim().replace(/#.*$/, "").replace(/\/$/, "");

/** `sources` may be plain URLs or `{ url, title }` objects; agents tend to send the latter. */
const sourceList = (v: unknown): { url: unknown; title?: string }[] =>
  (Array.isArray(v) ? v : []).map((s) => (s && typeof s === "object" ? { url: (s as Record<string, unknown>).url, title: str((s as Record<string, unknown>).title, 200) } : { url: s }));

/** A link survives if it is an ordinary public http(s) URL; anything else (javascript:, localhost, private IPs) is dropped. */
export const okUrl = (u: unknown) => (typeof u === "string" ? publicUrl(u.trim())?.href : undefined);
const sourceTitle = (u: string, given?: string) => given || (publicUrl(u)?.hostname.replace(/^www\./, "") ?? "Source");

const EVIDENCE_KINDS = ["url", "quote", "artifact", "note"] as const;
const REF_KINDS = ["file", "commit", "pr", "url", "dossier", "other"] as const;

function evidenceList(v: unknown): Evidence[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: Evidence[] = [];
  for (const raw of v.slice(0, 5)) {
    const e = (typeof raw === "string" ? { kind: "url", value: raw } : raw) as Record<string, unknown> | null;
    if (!e || typeof e !== "object") continue;
    const kind = oneOf(e.kind, EVIDENCE_KINDS) ?? (okUrl(e.value ?? e.url) ? "url" : "note");
    const value = kind === "url" ? okUrl(e.value ?? e.url) : str(e.value, 500);
    if (!value) continue;
    out.push(JSON.parse(JSON.stringify({ kind, value, title: str(e.title, 200), quote: str(e.quote, 500) })));
  }
  return out.length ? out : undefined;
}

function artifactRef(v: unknown): ArtifactRef | undefined {
  if (!v || typeof v !== "object") return undefined;
  const r = v as Record<string, unknown>;
  const kind = oneOf(r.kind, REF_KINDS) ?? "other";
  const value = kind === "url" ? okUrl(r.value) : str(r.value, 400);
  return value ? { kind, value } : undefined;
}

const isHandover = (t: ItemType) => (HANDOVER_TYPES as readonly string[]).includes(t);

/** A sanitized item, or null when its type is not one an author may write. */
export function sanitizeItem(o: Record<string, unknown>): Item | null {
  let t = o.t as ItemType;
  if (!(ITEM_TYPES as readonly string[]).includes(t)) return null;
  let url = okUrl(o.url);
  if (t === "article" && !url) { t = "lead"; url = undefined; }
  const sources: Source[] = sourceList(o.sources)
    .map((s) => ({ url: okUrl(s.url), given: s.title }))
    .filter((s): s is { url: string; given: string | undefined } => !!s.url && normUrl(s.url) !== normUrl(url ?? "")).slice(0, 2)
    .map((s) => ({ url: s.url, title: sourceTitle(s.url, s.given) }));
  const priority = Number(o.priority);
  const item: Item = {
    id: str(o.id, 24) ?? "", t, c: Math.max(0, Math.trunc(Number(o.c)) || 0),
    title: str(o.title, 200), body: str(o.body, isHandover(t) ? 2000 : 1200),
    status: oneOf(o.status, WRITER_STATUSES), evidence: evidenceList(o.evidence),
    valid_until: str(o.valid_until, 40),
    priority: Number.isFinite(priority) ? Math.min(3, Math.max(0, Math.trunc(priority))) || undefined : undefined,
    audience: oneOf(o.audience, AUDIENCES),
    parent: str(o.parent, 24), rel: str(o.rel, 24), supersedes: str(o.supersedes, 24), answers: str(o.answers, 24),
    depends_on: strs(o.depends_on, 10, 24), cites: str(o.cites, 80),
    num: str(o.num, 40), role: str(o.role, 120),
    pro: strs(o.pro, 6, 200), con: strs(o.con, 6, 200), unit: str(o.unit, 20), note: str(o.note, 300),
    q: str(o.q, 200) ?? (t === "lead" ? str(o.title, 200) : undefined), url, outlet: str(o.outlet, 80), date: str(o.date, 40),
    items: Array.isArray(o.items)
      ? o.items.slice(0, 8).map((i) => ({ when: str((i as Record<string, unknown>)?.when, 40) ?? "", what: str((i as Record<string, unknown>)?.what, 300) ?? "" }))
      : undefined,
    bars: Array.isArray(o.bars)
      ? o.bars.slice(0, 6).map((b) => ({ label: str((b as Record<string, unknown>)?.label, 60) ?? "", value: Number((b as Record<string, unknown>)?.value) }))
          .filter((b) => Number.isFinite(b.value))
      : undefined,
    sources: sources.length ? sources : undefined,
    criteria: strs(o.criteria, 8, 200), alternatives: strs(o.alternatives, 6, 200), decided_by: str(o.decided_by, 80),
    outcome: oneOf(o.outcome, OUTCOMES), source: str(o.source, 80), avoid: str(o.avoid, 400),
    ref: artifactRef(o.ref), aliases: strs(o.aliases, 6, 80), to: str(o.to, 80),
    via: "agent",
  };
  return JSON.parse(JSON.stringify(item));
}

/** An href that is safe to render: http(s) only. A last line of defence behind the write-time checks. */
export function safeHref(u: string | undefined): string | undefined {
  if (!u) return undefined;
  try { const p = new URL(u); return p.protocol === "https:" || p.protocol === "http:" ? p.href : undefined; } catch { return undefined; }
}

/**
 * Text from other writers, flattened to one plain line for headers and prompts: no control or
 * bidi characters, no line breaks, and nothing that looks like the brief's own data fence.
 */
export function oneLine(text: string | undefined, max = 200): string {
  const line = (text ?? "")
    .replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, " ")
    .replace(/<{2,}|>{2,}/g, "")
    .replace(/\s+/g, " ").trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}
