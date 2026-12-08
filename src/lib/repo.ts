import "server-only";
import { DbConfigError, openDb, type Db } from "./store/db";
import { StoreError } from "./store/store";

/**
 * The server's database, opened once per instance from DATABASE_URL (Neon in production; `pglite:` for
 * local development). Everything else about storage lives in src/lib/store, which the tests run on PGlite.
 */

let pending: Promise<Db> | undefined;

export function getDb(): Promise<Db> {
  pending ??= openDb().catch((e) => {
    pending = undefined;
    throw e instanceof DbConfigError ? new StoreError(503, e.message) : e;
  });
  return pending;
}

export * from "./store/store";
export { StoreError as RepoError } from "./store/store";
