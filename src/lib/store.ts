import { mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import path from "node:path";
import type { CardContent } from "./cards.ts";
import { looksLikeId, newId } from "./ids.ts";
import type { Card, Dossier } from "./types";

/**
 * Where dossiers are kept: one JSON file each, in a folder on this machine. No database, no
 * account. `DOSSIER_DIR` moves the folder; the default is `~/.dossier`.
 */

export const LIMITS = { cardsPerDossier: 250 } as const;

export class StoreError extends Error {
  status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export const dataDir = () => process.env.DOSSIER_DIR || path.join(homedir(), ".dossier");

/** What one file holds. */
interface Stored {
  version: 1;
  id: string; title: string; query: string; brief: string; angle: string;
  clusters: string[];
  summary: { body?: string; takeaways?: string[] };
  rev: number; createdAt: number; updatedAt: number;
  cards: CardContent[];
}

export interface DossierMeta { id: string; rev: number; updatedAt: number }
export interface LoadedDossier extends DossierMeta { dossier: Dossier }

const fileOf = (id: string) => path.join(dataDir(), `${id}.json`);

async function read(id: string): Promise<Stored | null> {
  // The id becomes a file name, so anything that is not a plain id never reaches the disk.
  if (!looksLikeId(id)) return null;
  let text: string;
  try { text = await readFile(fileOf(id), "utf8"); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new StoreError(500, `Could not read ${fileOf(id)}: ${(e as Error).message}`);
  }
  try {
    const s = JSON.parse(text) as Stored;
    if (s?.id !== id || !Array.isArray(s.cards)) throw new Error("not a dossier file");
    return s;
  } catch (e) {
    throw new StoreError(500, `${fileOf(id)} is not a readable dossier file: ${(e as Error).message}`);
  }
}

/** Write to a temporary file and rename it over the old one, so a reader never sees half a file. */
async function write(s: Stored) {
  await mkdir(dataDir(), { recursive: true });
  const file = fileOf(s.id), tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tmp, JSON.stringify(s, null, 2) + "\n", "utf8");
  await rename(tmp, file);
}

// One writer at a time per dossier. Kept on globalThis so a reload in development keeps the queue.
const g = globalThis as { __dossierLocks?: Map<string, Promise<unknown>> };
const locks = (g.__dossierLocks ??= new Map());

async function locked<T>(id: string, fn: () => Promise<T>): Promise<T> {
  const run = (locks.get(id) ?? Promise.resolve()).then(fn);
  const tail = run.catch(() => {});
  locks.set(id, tail);
  try { return await run; } finally { if (locks.get(id) === tail) locks.delete(id); }
}

/** Read, change, bump the revision and write, as one step. */
async function change(id: string, fn: (s: Stored) => void): Promise<number> {
  return locked(id, async () => {
    const s = await read(id);
    if (!s) throw new StoreError(404, `No dossier "${id}". list_dossiers shows the ones on this machine.`);
    fn(s);
    s.rev += 1; s.updatedAt = Date.now();
    await write(s);
    return s.rev;
  });
}

// ---- dossiers --------------------------------------------------------------------------

export async function createDossier(d: { query: string; brief: string; title: string; angle: string; clusters: string[] }): Promise<string> {
  const id = newId(), now = Date.now();
  await write({ version: 1, id, ...d, summary: {}, rev: 1, createdAt: now, updatedAt: now, cards: [] });
  return id;
}

export async function meta(id: string): Promise<DossierMeta | null> {
  const s = await read(id);
  return s ? { id: s.id, rev: s.rev, updatedAt: s.updatedAt } : null;
}

/** The whole dossier in the shape the board uses. Positions are worked out in the browser. */
export async function loadDossier(id: string): Promise<LoadedDossier | null> {
  const s = await read(id);
  if (!s) return null;
  const root: Card = {
    id: "root", t: "summary", c: 0, x: 0, y: 0, title: s.title, angle: s.angle || undefined,
    body: s.summary.body ?? "", takeaways: s.summary.takeaways,
  };
  const cards: Card[] = s.cards.map((c) => ({ ...c, x: 0, y: 0 }));
  return {
    id: s.id, rev: s.rev, updatedAt: s.updatedAt,
    dossier: { id: s.id, query: s.query, brief: s.brief, title: s.title, createdAt: s.createdAt, clusters: s.clusters, tabs: [], cards: [root, ...cards] },
  };
}

export function updateDossier(id: string, patch: Partial<{ title: string; angle: string; summary: { body: string; takeaways: string[] } }>): Promise<number> {
  return change(id, (s) => {
    if (patch.title !== undefined) s.title = patch.title;
    if (patch.angle !== undefined) s.angle = patch.angle;
    if (patch.summary) s.summary = patch.summary;
  });
}

/** Every dossier in the folder, newest first. A file that can't be read is left out, not fatal. */
export async function listDossiers(): Promise<{ id: string; title: string; createdAt: number; updatedAt: number; cards: number }[]> {
  let names: string[];
  // The folder is outside the project and only known when the server runs; the comment tells
  // the bundler not to go looking for it at build time.
  try { names = await readdir(/* turbopackIgnore: true */ dataDir()); } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw new StoreError(500, `Could not read ${dataDir()}: ${(e as Error).message}`);
  }
  const all = await Promise.all(names.filter((n) => n.endsWith(".json")).map((n) => read(n.slice(0, -5)).catch(() => null)));
  return all.filter((s): s is Stored => !!s)
    .map((s) => ({ id: s.id, title: s.title, createdAt: s.createdAt, updatedAt: s.updatedAt, cards: s.cards.length }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function deleteDossier(id: string) {
  if (!looksLikeId(id)) return;
  await locked(id, () => rm(fileOf(id), { force: true }));
}

// ---- cards -----------------------------------------------------------------------------

/** Add cards, or replace the ones whose id is already there. Refuses to pass the card limit. */
export function addCards(id: string, cards: CardContent[]): Promise<number> {
  return change(id, (s) => {
    const at = new Map(s.cards.map((c, i) => [c.id, i]));
    const fresh = cards.filter((c) => !at.has(c.id)).length;
    if (s.cards.length + fresh > LIMITS.cardsPerDossier)
      throw new StoreError(409, `This dossier has ${s.cards.length} cards; adding ${fresh} would pass the limit of ${LIMITS.cardsPerDossier}.`);
    for (const c of cards) {
      const i = at.get(c.id);
      if (i === undefined) s.cards.push(c); else s.cards[i] = c;
    }
  });
}
