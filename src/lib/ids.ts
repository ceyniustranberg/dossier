import { randomBytes } from "node:crypto";

/** Ids for dossiers and cards. Pure helpers, so the tests can run them directly. */

const BASE62 = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** A random base62 id. Bytes of 248 and above are skipped so every character is equally likely. */
export function newId(length = 22): string {
  let out = "";
  while (out.length < length) {
    for (const b of randomBytes(length * 2)) {
      if (b < 248) out += BASE62[b % 62];
      if (out.length === length) break;
    }
  }
  return out;
}

/** A dossier id is also a file name, so only letters and digits pass. */
export const looksLikeId = (id: string) => /^[0-9A-Za-z]{16,40}$/.test(id);
