import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The one thing the store needs from a database: queries, and transactions in which a row lock holds.
 * Two implementations: Neon in production (HTTP for single queries, a WebSocket session for
 * transactions), and PGlite (Postgres in WebAssembly) for the tests and for running without Neon.
 */

export interface Tx {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Tx {
  tx<T>(fn: (tx: Tx) => Promise<T>): Promise<T>;
  close?(): Promise<void>;
}

export class DbConfigError extends Error {}

/** Neon: `neon()` over HTTP for single statements, a `Pool` session per transaction so `for update` holds. */
export async function neonDb(url: string): Promise<Db> {
  const { neon, Pool } = await import("@neondatabase/serverless");
  const sql = neon(url);
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await sql.query(text, params)) as T[];
    },
    async tx<T>(fn: (tx: Tx) => Promise<T>) {
      const pool = new Pool({ connectionString: url });
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: async <R>(text: string, params: unknown[] = []) => (await client.query(text, params)).rows as R[] });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
        await pool.end();
      }
    },
  };
}

/** PGlite: in memory (`pglite:memory`) or in a folder (`pglite:./.data/dossier`). One connection, so transactions queue. */
export async function pgliteDb(where: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  const pg = where === "memory" ? new PGlite() : new PGlite(where);
  let chain: Promise<unknown> = Promise.resolve();
  return {
    async query<T>(text: string, params: unknown[] = []) {
      return (await pg.query<T>(text, params)).rows;
    },
    tx<T>(fn: (tx: Tx) => Promise<T>) {
      const run = chain.then(() => pg.transaction(async (t) => fn({ query: async <R>(text: string, params: unknown[] = []) => (await t.query<R>(text, params)).rows })));
      chain = run.catch(() => {});
      return run as Promise<T>;
    },
    close: () => pg.close(),
  };
}

const MIGRATIONS = path.join(process.cwd(), "db", "migrations");

/** Apply the migrations in db/migrations that haven't run yet, in name order. */
export async function migrate(db: Db, dir = MIGRATIONS): Promise<string[]> {
  await db.query("create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())");
  const done = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  const applied: string[] = [];
  for (const name of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    if (done.has(name)) continue;
    const text = readFileSync(path.join(dir, name), "utf8").replace(/^create table schema_migrations[^;]*;\s*$/m, "");
    await db.tx(async (tx) => {
      for (const stmt of splitSql(text)) await tx.query(stmt);
      await tx.query("insert into schema_migrations (name) values ($1)", [name]);
    });
    applied.push(name);
  }
  return applied;
}

/** Split a migration into statements: on semicolons at the end of a line, outside dollar quotes. Enough for our own files. */
export function splitSql(text: string): string[] {
  const out: string[] = [];
  let cur = "", inDollar = false;
  for (const line of text.split("\n")) {
    const stripped = line.replace(/--.*$/, "");
    if ((stripped.match(/\$\$/g) ?? []).length % 2) inDollar = !inDollar;
    cur += line + "\n";
    if (!inDollar && /;\s*$/.test(stripped)) { if (cur.trim()) out.push(cur.trim()); cur = ""; }
  }
  if (cur.replace(/--.*$/gm, "").trim()) out.push(cur.trim());
  return out;
}

/** The database named by DATABASE_URL: a Neon/Postgres URL, or `pglite:memory` / `pglite:<folder>` outside production. */
export async function openDb(url = process.env.DATABASE_URL): Promise<Db> {
  if (!url) throw new DbConfigError("DATABASE_URL is not set, so dossiers cannot be stored.");
  if (url.startsWith("pglite:")) {
    if (process.env.NODE_ENV === "production") throw new DbConfigError("pglite: is for development and tests only; set DATABASE_URL to your Neon connection string.");
    const db = await pgliteDb(url.slice("pglite:".length) || "memory");
    await migrate(db);
    return db;
  }
  return neonDb(url);
}
