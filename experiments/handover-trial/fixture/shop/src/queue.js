// A job queue: a job starts as soon as it is enqueued (after a short random pickup delay).
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export function createQueue() {
  const handlers = new Map(), running = [];
  return {
    on: (name, fn) => handlers.set(name, fn),
    enqueue(name, payload) { running.push(sleep(Math.random() * 6).then(() => handlers.get(name)(payload))); },
    drain: () => Promise.all(running),
  };
}
