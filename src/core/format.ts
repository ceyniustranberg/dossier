import { z } from "zod";
import { ACTS, AUDIENCES, KINDS, OUTCOMES, SYSTEM_ACTS, WRITER_STATUSES } from "./language.ts";
import type { Act, DossierHead, Item } from "./types.ts";

/**
 * The portable dossier file (`dossier.json`), version 0. A dossier exported here and imported elsewhere
 * keeps its items and its log; statuses are re-derived from the log by the reader. The JSON Schema in
 * spec/dossier-v0.schema.json is generated from these definitions (`npm run spec:schema`).
 */

export const FORMAT_VERSION = 0;

const holder = z.object({
  kind: z.enum(["person", "agent", "link", "server", "imported"]),
  key: z.string().max(200),
  user: z.string().max(200).optional(),
  label: z.string().max(200).optional(),
});

const evidence = z.object({
  kind: z.enum(["url", "quote", "artifact", "note"]),
  value: z.string().max(2000),
  title: z.string().max(200).optional(),
  quote: z.string().max(500).optional(),
  check: z.object({ at: z.number(), ok: z.boolean(), detail: z.string().max(300) }).optional(),
});

export const ItemSchema = z.object({
  id: z.string().min(1).max(24),
  t: z.string().max(20).describe("item type: research (fact, stat, timeline, player, article, lead, debate, question, chart, picture), handover (goal, state, decision, attempt, next_step, constraint, pitfall, artifact, entity), or server-made (summary, gallery)"),
  c: z.number().int().min(0),
  title: z.string().max(200).optional(),
  body: z.string().max(4000).optional(),
  status: z.enum(WRITER_STATUSES).optional().describe("what the writer said about its own claim"),
  evidence: z.array(evidence).max(5).optional(),
  author: holder.optional(),
  rev: z.number().int().optional(),
  at: z.number().optional(),
  valid_until: z.string().max(40).optional(),
  priority: z.number().int().min(0).max(3).optional(),
  audience: z.enum(AUDIENCES).optional(),
  parent: z.string().max(24).optional(),
  rel: z.string().max(24).optional(),
  supersedes: z.string().max(24).optional(),
  answers: z.string().max(24).optional(),
  depends_on: z.array(z.string().max(24)).max(10).optional(),
  cites: z.string().max(80).optional(),
  outcome: z.enum(OUTCOMES).optional(),
}).loose().describe("one item; type-specific fields (num, items, pro, con, bars, url, criteria, alternatives, ref, ...) as in the spec");

export const ActSchema = z.object({
  rev: z.number().int().min(1),
  act: z.enum([...ACTS, ...SYSTEM_ACTS]),
  target: z.string().max(24).optional(),
  anchor: z.object({ exact: z.string().max(500), prefix: z.string().max(64).optional(), suffix: z.string().max(64).optional() }).optional(),
  actor: holder,
  reason: z.string().max(2000).optional(),
  evidence: z.array(evidence).max(5).optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  at: z.number(),
});

export const DossierFileSchema = z.object({
  format: z.literal("dossier"),
  version: z.literal(FORMAT_VERSION),
  exported_at: z.string(),
  dossier: z.object({
    id: z.string().max(40),
    kind: z.enum(KINDS),
    title: z.string().min(1).max(80),
    brief: z.string().max(400),
    angle: z.string().max(200),
    query: z.string().max(300),
    clusters: z.array(z.string().max(40)).max(12),
    summary: z.object({ body: z.string().max(3000).optional(), takeaways: z.array(z.string().max(300)).max(6).optional() }),
    created_at: z.string(),
    closed: z.object({ outcome: z.string().max(200), successor: z.string().max(80).optional(), at: z.number() }).optional(),
    from: z.string().max(80).optional(),
  }),
  items: z.array(ItemSchema).max(1000),
  acts: z.array(ActSchema).max(20000),
}).describe("A dossier: items written by agents and people, and the log of every act on them. Statuses are derived from the log.");

export type DossierFile = z.infer<typeof DossierFileSchema>;


export function toFile(head: DossierHead, items: Item[], acts: Act[]): DossierFile {
  return {
    format: "dossier", version: FORMAT_VERSION, exported_at: new Date().toISOString(),
    dossier: {
      id: head.id, kind: head.kind, title: head.title, brief: head.brief, angle: head.angle, query: head.query, clusters: head.clusters,
      summary: head.summary ?? {}, created_at: new Date(head.createdAt).toISOString(),
      ...(head.closed ? { closed: head.closed } : {}), ...(head.from ? { from: head.from } : {}),
    },
    items: items.filter((i) => i.t !== "summary") as DossierFile["items"],
    acts: acts as DossierFile["acts"],
  };
}

/** Parse a file, with an error that names the first bad field. */
export function parseFile(raw: unknown): { ok: true; file: DossierFile } | { ok: false; message: string } {
  const r = DossierFileSchema.safeParse(raw);
  if (r.success) return { ok: true, file: r.data };
  const first = r.error.issues[0];
  return { ok: false, message: `${first.path.join(".") || "(file)"}: ${first.message}` };
}
