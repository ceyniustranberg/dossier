import type { Card, Dossier } from "./types";

/**
 * A hand-written coding handover, shown at /d/example: one agent found why a checkout test is flaky,
 * fixed half of it and handed the rest on. Every kind of handover item appears once or more, with the
 * statuses and step states the log would give them.
 */
const at = Date.UTC(2026, 10, 18, 16, 40);
const first = "laptop agent", next = "ci agent", you = "Sam";

const cards: Card[] = [
  {
    id: "root", t: "summary", c: 0, x: 0, y: 0, quiet: true,
    title: "Flaky checkout test",
    angle: "checkout.spec fails about one run in eight. The cause is found and half fixed; this is where to pick it up.",
  },
  {
    id: "g1", t: "goal", c: 0, x: 0, y: 0, author: first, status: "reported",
    title: "checkout.spec passes every time in CI",
    criteria: ["50 green runs in a row with --repeat-each=50", "No sleeps or longer timeouts added", "The root cause written up in the PR description"],
  },
  {
    id: "s1", t: "state", c: 0, x: 0, y: 0, author: first, status: "verified", confirmations: 1,
    title: "Root cause found, fix written, end-to-end suite not rerun",
    body: "The order confirmation email job reads the order before the payment transaction commits, so it sometimes sees a pending order and the test's email assertion fails. The fix moves the enqueue after the commit. Unit tests pass; the e2e suite has not been run since.",
    evidence: [{ kind: "note", value: "Sam reproduced it on their machine: 6 failures in 50 runs before the fix" }],
  },
  {
    id: "n1", t: "next_step", c: 0, x: 0, y: 0, author: first, step: { state: "done", claimant: first },
    title: "Reproduce the failure locally",
  },
  {
    id: "n2", t: "next_step", c: 0, x: 0, y: 0, author: first, step: { state: "claimed", claimant: next }, priority: 2,
    title: "Run the spec 50 times against the fix",
    body: "npm run e2e -- --repeat-each=50 tests/checkout.spec.ts (about 12 minutes). Run the whole file: see the pitfall about running the test alone.",
  },
  {
    id: "n3", t: "next_step", c: 0, x: 0, y: 0, author: first, step: { state: "open" }, priority: 1,
    title: "Write up the cause in PR #431 and mark it ready",
  },
  {
    id: "n4", t: "next_step", c: 0, x: 0, y: 0, author: first, step: { state: "blocked", claimant: next, reason: "Sam wants to keep the retry until the fix has been on main for a week" },
    title: "Remove the CI retry added as a workaround",
  },
  {
    id: "p1", t: "pitfall", c: 0, x: 0, y: 0, author: first, status: "verified", confirmations: 2,
    flags: [{ kind: "important", by: you, reason: "Lost an afternoon to this" }],
    title: "The test passes when run on its own",
    avoid: "Run the whole spec file. The race only shows when the cart test runs first and leaves the queue warm.",
  },
  {
    id: "p2", t: "pitfall", c: 0, x: 0, y: 0, author: first, status: "reported",
    title: "The shared staging database resets at 02:00 UTC",
    avoid: "Use docker compose up db-test. Fixtures break if a run straddles the reset.",
  },
  {
    id: "k1", t: "constraint", c: 0, x: 0, y: 0, author: you, status: "reported", source: "Sam",
    title: "No change to the public orders API",
    body: "Two mobile clients pin its response shape. Internal ordering only.",
  },
  {
    id: "q1", t: "question", c: 0, x: 0, y: 0, author: next, status: "reported", to: "owner",
    title: "Should the email still go out if payment capture takes more than a minute?",
    body: "With the fix, a slow capture delays the email by the same amount. Fine for the test, but is it fine for customers?",
  },
  {
    id: "d1", t: "decision", c: 0, x: 0, y: 0, author: first, status: "verified", confirmations: 1, decided_by: "Sam",
    title: "Fix the ordering; don't add waits to the test",
    alternatives: ["waitFor() on the email mock: hides the bug", "Retry the test in CI: already done as a stopgap, see the blocked step"],
  },
  {
    id: "a1", t: "attempt", c: 0, x: 0, y: 0, author: first, outcome: "failed", status: "reported",
    title: "Raised the test timeout to 30 seconds",
    body: "Still failed 3 of 40 runs. It isn't slowness, it's ordering.",
  },
  {
    id: "a2", t: "attempt", c: 0, x: 0, y: 0, author: first, outcome: "worked", status: "verified", confirmations: 1,
    title: "Logged commit time against job start time",
    body: "In every failing run the email job started 4 to 12 ms before the payment transaction committed.",
    evidence: [{ kind: "artifact", value: "logs/race-timing.txt" }],
  },
  {
    id: "x1", t: "state", c: 0, x: 0, y: 0, author: first, status: "disputed", challenges: 1,
    flags: [{ kind: "wrong", by: next, reason: "It also fails on the Node 20 runners; the upgrade only made it more frequent" }],
    title: "The flake started with the Node 22 upgrade",
  },
  {
    id: "f1", t: "artifact", c: 0, x: 0, y: 0, author: first, status: "reported",
    title: "The fix", body: "enqueueOrderEmail() now runs in the transaction's afterCommit hook.",
    ref: { kind: "file", value: "src/orders/confirm.ts:88" },
  },
  {
    id: "f2", t: "artifact", c: 0, x: 0, y: 0, author: first, status: "reported",
    title: "Draft pull request", ref: { kind: "pr", value: "#431 fix: send the order email after payment commits" },
  },
  {
    id: "e1", t: "entity", c: 0, x: 0, y: 0, author: first, status: "reported",
    title: "Email queue", aliases: ["mailer", "jobs:email"],
    body: "A Postgres-backed job queue. Jobs start as soon as they are inserted, not when the inserting transaction commits.",
  },
];

export const EXAMPLE_HANDOVER: Dossier = {
  id: "example", example: true, kind: "handover", query: "flaky checkout test", brief: "", title: "Flaky checkout test",
  createdAt: at, clusters: [], tabs: [], cards,
};
