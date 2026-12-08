// A tiny in-memory database with transactions. Writes are only visible to readers after commit,
// and commit takes a few milliseconds, like a real database round trip.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function createDb() {
  const rows = new Map();
  return {
    get: (id) => rows.get(id),
    begin() {
      const pending = new Map();
      return {
        put: (id, row) => pending.set(id, row),
        async commit() { await sleep(Math.random() * 6); for (const [k, v] of pending) rows.set(k, v); },
      };
    },
  };
}
