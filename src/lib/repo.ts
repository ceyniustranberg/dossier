import "server-only";
import { DbConfigError, openDb, type Db } from "./store/db";
import { StoreError } from "./store/store";

/**
 * The server's database, opened once per instance from DATABASE_URL (Neon in production; `pglite:` for
 * local development). Everything else about storage lives in src/lib/store, which the tests run on PGlite.
 */

// Kept on globalThis: Next.js bundles each route on its own, and with `pglite:memory` separate module
// copies would each open a separate, empty database.
const shared = globalThis as typeof globalThis & { __dossierDb?: Promise<Db> };

export function getDb(): Promise<Db> {
  shared.__dossierDb ??= openDb().catch((e) => {
    shared.__dossierDb = undefined;
    throw e instanceof DbConfigError ? new StoreError(503, e.message) : e;
  });
  return shared.__dossierDb;
}

export * from "./store/store";
export { StoreError as RepoError } from "./store/store";
